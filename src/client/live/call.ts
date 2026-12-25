// One voice call: the Gemini Live socket, the microphone, playback and reconnecting.

import type { LiveSession } from '../../core/types.ts';
import { browserAudio, browserClock, browserSocket } from './browser.ts';
import { createResampler, fromBase64, loudness, MIC_RATE, pcmBytes, pcmFromBytes, toBase64, toPcm16 } from './pcm.ts';
import { createRelay, forAgent } from './relay.ts';
import { createTurns } from './turns.ts';
import type { VoiceCall, VoiceOptions, VoiceSocket, VoiceState } from './types.ts';
import { createUsageLog, type UsageMetadata } from './usage.ts';

const MAX_TRIES = 3;
/** A connection that lasted this long was healthy, so the retry count starts again. */
const HEALTHY_MS = 10_000;
const SETUP_MS = 10_000;

interface FunctionCall { id: string; name: string; args?: Record<string, unknown> }

interface ServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: FunctionCall[] };
  toolCallCancellation?: { ids?: string[] };
  goAway?: unknown;
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  usageMetadata?: UsageMetadata;
}

const why = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function usableLive(session: LiveSession): LiveSession {
  if (session.provider !== 'gemini' && session.provider !== 'vertex-relay') {
    throw new Error('Live voice needs Gemini, and this server is running without it. Use typing or the buttons');
  }
  return session;
}

function socketUrl(session: LiveSession): string {
  if (session.provider === 'vertex-relay') {
    const base = new URL(session.url, globalThis.location?.origin ?? 'http://localhost');
    base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
    base.searchParams.set('ticket', session.token);
    return base.href;
  }
  return `${session.url}?access_token=${session.token}`;
}

export async function startVoice(options: VoiceOptions): Promise<VoiceCall> {
  const { dealId, api, events } = options;
  const clock = options.clock ?? browserClock;
  const openSocket = options.socket ?? browserSocket;
  // Made before the first await, so the browser still counts it as part of the tap.
  const audio = options.audio ?? browserAudio();

  let closed = false;
  let ready = false;
  let readyAt = 0;
  let playing = false;
  let socket: VoiceSocket | undefined;
  /** Goes up whenever a socket is opened or given up, so nothing from an old one is acted on. */
  let generation = 0;
  let model = '';
  let handle: string | undefined;
  let tries = 0;
  let lastError = '';
  let shown: VoiceState | undefined;

  /** The agent is in the middle of an answer. */
  let responding = false;
  /** Something came back from the agent in this turn. */
  let answered = false;
  let interrupted = false;
  let heardAnswer = false;
  /** A tool result or the opening cue was sent and the agent has not finished answering it. */
  let owed = false;
  /** Still to be sent on this connection, so that the agent speaks first. */
  let opening: string | undefined;
  let leaving = false;
  let gawah = '';
  /** The last microphone frame that counted as speech, for the reply time. */
  let spokeAt: number | undefined;
  let working = 0;
  let toolTail: Promise<void> = Promise.resolve();
  const cancelled = new Set<string>();
  /** Tool calls the agent has made that are not finished here yet. */
  const open = new Set<string>();
  let typedWaiting: string[] = [];
  let started: { resolve(): void; reject(error: Error): void } | undefined;

  const turns = createTurns({
    dealId, api, clock,
    caption: (text, done) => events.caption('me', text, done),
    problem: (message) => events.problem(message),
  });
  const relay = createRelay({ dealId, api, turns });
  const usage = createUsageLog({ dealId, api, model: () => model });

  function show(): void {
    const state: VoiceState = closed ? 'closed' : !ready ? 'connecting' : working ? 'checking' : playing ? 'speaking' : 'listening';
    if (state === shown) return;
    shown = state;
    events.state(state);
  }

  const send = (message: unknown): void => socket?.send(JSON.stringify(message));

  let resample: ((input: Float32Array) => Float32Array) | undefined;
  let micRate = 0;
  // A frame comes every few tens of milliseconds, and each level re-draws the page. Eighths are
  // enough for the ring around the mic, and nothing is sent while the step stays the same.
  let shownLevel = 0;
  function showLevel(level: number): void {
    const step = Math.round(level * 8) / 8;
    if (step === shownLevel) return;
    shownLevel = step;
    events.level(step);
  }
  function frame(samples: Float32Array, rate: number): void {
    if (closed) return;
    if (!resample || rate !== micRate) {
      micRate = rate;
      resample = createResampler(rate, MIC_RATE);
    }
    const pcm = toPcm16(resample(samples));
    if (!pcm.length) return;
    // While the agent waits for a check, any speech or noise would cancel it and start it again.
    if ([...open].some((id) => !cancelled.has(id))) {
      showLevel(0);
      if (ready) sendAudio(new Int16Array(pcm.length));
      return;
    }
    showLevel(Math.min(1, loudness(pcm) * 5));
    if (!ready) return;
    // Loud frames during playback are mostly echo, and ones while an answer is owed are mostly
    // noise, so neither moves the reply timer.
    if (turns.frame(pcm) && !playing && !owed) spokeAt = clock.now();
    sendAudio(pcm);
  }

  const sendAudio = (pcm: Int16Array): void =>
    send({ realtimeInput: { audio: { data: toBase64(pcmBytes(pcm)), mimeType: `audio/pcm;rate=${MIC_RATE}` } } });

  function idle(): void {
    playing = false;
    show();
  }

  /** The first output of an answer: the person's turn is over. */
  function answering(): void {
    if (!responding) {
      responding = true;
      answered = true;
      interrupted = false;
      usage.begin();
      turns.end();
    }
    relay.agentSpeaks();
  }

  function endCaption(): void {
    if (gawah.trim()) events.caption('gawah', gawah.trim(), true);
    gawah = '';
  }

  function play(data: string): void {
    answering();
    if (!heardAnswer && spokeAt !== undefined) {
      const ms = Math.round(clock.now() - spokeAt);
      spokeAt = undefined;
      events.replyTime(ms);
      usage.replied(ms);
    }
    heardAnswer = true;
    playing = true;
    audio.play(pcmFromBytes(fromBase64(data)));
  }

  function content(c: NonNullable<ServerMessage['serverContent']>): void {
    if (c.inputTranscription?.text) turns.heard(c.inputTranscription.text);
    for (const part of c.modelTurn?.parts ?? []) {
      if (part.inlineData?.data && (part.inlineData.mimeType ?? 'audio/').startsWith('audio/')) play(part.inlineData.data);
    }
    if (c.outputTranscription?.text) {
      answering();
      gawah += c.outputTranscription.text;
      relay.agentSaid(c.outputTranscription.text);
      events.caption('gawah', gawah.trim(), false);
    }
    if (c.interrupted) {
      audio.flush();
      playing = false;
      interrupted = true;
      responding = false;
      heardAnswer = false;
      endCaption();
    }
    if (c.turnComplete) {
      // After an interruption the person is still talking, so their turn is not cut here.
      if (!answered && !interrupted) turns.end();
      if (heardAnswer) spokeAt = undefined;
      responding = answered = interrupted = heardAnswer = owed = false;
      endCaption();
      usage.turnComplete();
    }
  }

  function tool({ id, name, args }: FunctionCall): void {
    const born = generation;
    const wanted = () => !closed && born === generation && !cancelled.has(id);
    working += 1;
    open.add(id);
    toolTail = toolTail.then(async () => {
      if (!wanted()) return;
      const result = await relay.call(name, args ?? {}, wanted);
      if (!result) return;
      if (wanted()) {
        owed = true;
        send({ toolResponse: { functionResponses: [{ id, name, response: forAgent(result) }] } });
      }
      events.tool(name, result);
    }).catch((error: unknown) => events.problem(why(error))).finally(() => {
      working -= 1;
      open.delete(id);
      show();
      leaveIfAsked();
    });
  }

  function message(m: ServerMessage): void {
    if (m.setupComplete) {
      ready = true;
      readyAt = clock.now();
      // Sent straight to the agent: nobody said it, so it never becomes a statement or an answer.
      if (opening && !typedWaiting.length) {
        owed = true;
        send({ realtimeInput: { text: opening } });
      }
      opening = undefined;
      for (const text of typedWaiting) send({ realtimeInput: { text } });
      typedWaiting = [];
      started?.resolve();
      started = undefined;
    }
    const update = m.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) handle = update.newHandle;
    if (m.usageMetadata) usage.metadata(m.usageMetadata);
    if (m.serverContent) content(m.serverContent);
    if (m.toolCall) {
      // Cut the audio now; the relay waits until it is stored before calling the server.
      turns.end();
      responding = heardAnswer = false;
      answered = true;
      for (const call of m.toolCall.functionCalls ?? []) tool(call);
    }
    for (const id of m.toolCallCancellation?.ids ?? []) cancelled.add(id);
    if (m.goAway) leaving = true;
    show();
    leaveIfAsked();
  }

  /** After a goAway, move to a new connection at the next quiet moment. */
  function leaveIfAsked(): void {
    if (leaving && ready && !closed && !working && !responding && !owed) lost();
  }

  function take(born: number, data: unknown): void {
    if (closed || born !== generation) return;
    let parsed: ServerMessage;
    try {
      parsed = JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data as ArrayBuffer)) as ServerMessage;
    } catch {
      return;
    }
    message(parsed);
  }

  /** Blobs are read one after another, so messages keep their order. */
  let reading: Promise<void> | undefined;
  function receive(born: number, data: unknown): void {
    if (!reading && !(data instanceof Blob)) return take(born, data);
    const next: Promise<void> = (reading ?? Promise.resolve())
      .then(async () => take(born, data instanceof Blob ? await data.text() : data))
      .catch((error: unknown) => events.problem(why(error)))
      .finally(() => { if (reading === next) reading = undefined; });
    reading = next;
  }

  function dropSocket(): void {
    generation += 1;
    const old = socket;
    socket = undefined;
    ready = false;
    old?.close();
  }

  function connect(session: LiveSession): void {
    dropSocket();
    const born = generation;
    model = session.model;
    const next = openSocket(socketUrl(session));
    socket = next;
    next.onopen = () => {
      if (born !== generation) return;
      const setup = session.setup.setup as Record<string, unknown>;
      // A resumed conversation is already under way.
      opening = handle ? undefined : session.opening;
      send(handle ? { ...session.setup, setup: { ...setup, sessionResumption: { handle } } } : session.setup);
    };
    next.onmessage = (event) => receive(born, event.data);
    next.onerror = () => {};
    next.onclose = (event) => {
      if (closed || born !== generation) return;
      lastError = event.reason ?? '';
      lost();
    };
    void clock.sleep(SETUP_MS).then(() => {
      if (!closed && born === generation && !ready) lost();
    });
  }

  function lost(): void {
    if (ready && clock.now() - readyAt >= HEALTHY_MS) tries = 0;
    dropSocket();
    responding = answered = interrupted = heardAnswer = owed = leaving = false;
    spokeAt = undefined;
    cancelled.clear();
    open.clear();
    turns.end();
    endCaption();
    void reconnect();
  }

  async function reconnect(): Promise<void> {
    if (closed) return;
    tries += 1;
    if (tries > MAX_TRIES) {
      return fail(`The voice connection was lost. Start it again, or use the buttons${lastError ? ` (${lastError})` : ''}`);
    }
    // A handle the service will not take must not use up every try.
    if (tries === MAX_TRIES && handle) {
      handle = undefined;
      events.problem('Gawah could not pick up where the voice conversation stopped, so it starts again. What was saved is kept');
    }
    show();
    await clock.sleep((tries - 1) * 1000);
    if (closed) return;
    try {
      const session = usableLive(await api.session());
      if (!closed) connect(session);
    } catch (error) {
      lastError = why(error);
      await reconnect();
    }
  }

  function shutdown(): void {
    if (closed) return;
    closed = true;
    dropSocket();
    // What was already said is still stored.
    turns.end();
    usage.flush();
    endCaption();
    audio.close();
    show();
  }

  function fail(message: string): void {
    events.problem(message);
    shutdown();
    started?.reject(new Error(message));
    started = undefined;
  }

  try {
    show();
    const session = usableLive(await api.session());
    await audio.open({ frame, idle });
    await new Promise<void>((resolve, reject) => {
      started = { resolve, reject };
      connect(session);
    });
  } catch (error) {
    shutdown();
    throw error;
  }

  return {
    async sendText(text: string): Promise<void> {
      if (closed) throw new Error('The voice session is closed');
      const words = text.trim();
      if (!words) return;
      await turns.typed(words);
      spokeAt = undefined;
      if (ready) send({ realtimeInput: { text: words } });
      else typedWaiting.push(words);
    },
    stop: shutdown,
  };
}
