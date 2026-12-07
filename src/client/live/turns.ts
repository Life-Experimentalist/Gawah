// What the person said, turn by turn: the audio, its transcript, and storing both on the server
// in order. Only sound levels and message timing are looked at, never the words.

import { loudness, MIC_RATE, wavFile } from './pcm.ts';
import type { VoiceApi, VoiceClock } from './types.ts';

/** A frame at least this loud counts as speech. Used for trimming and timing only. */
export const SPEECH_LEVEL = 0.015;
/** Shorter bursts of loud sound are clicks, not a turn. */
const MIN_SPEECH = MIC_RATE * 0.12;
const PRE_ROLL = MIC_RATE * 0.3;
const POST_ROLL = MIC_RATE * 0.3;
/** 90 seconds is under 3 MB as WAV; the server takes 10 MB. The oldest audio goes first. */
export const MAX_TURN = MIC_RATE * 90;
/** With no frame loud enough to trim by, this much of the newest audio is kept. */
const MAX_QUIET = MIC_RATE * 30;

/** The transcript is complete enough once it has been quiet this long after the turn ended. */
const SETTLE_MS = 500;
/**
 * How long to wait for a first word of transcript. Kept short because a tool call waits on this:
 * the audio is uploaded either way, and words that come later still attach to the same clip (LATE_MS).
 */
const FIRST_WORD_MS = 1500;
const LONGEST_WAIT_MS = 3000;
/** Transcript this soon after a turn, with no new speech, still belongs to that turn. */
const LATE_MS = 5000;
const POLL_MS = 100;
/** The server refuses longer text. */
export const MAX_TEXT = 4000;

/**
 * The server answered and said no, so asking again would get the same answer. Read from the shape
 * of the HTTP error the page throws; anything else is treated as worth another try.
 */
function refused(error: unknown): boolean {
  const { status, code } = error as { status?: unknown; code?: unknown };
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429 && code !== 'conflict';
}

export function createTurnBuffer() {
  let frames: { pcm: Int16Array; loud: boolean }[] = [];
  let total = 0;
  let speech = 0;
  return {
    push(pcm: Int16Array): boolean {
      const loud = loudness(pcm) >= SPEECH_LEVEL;
      frames.push({ pcm, loud });
      total += pcm.length;
      if (loud) speech += pcm.length;
      while (total > MAX_TURN && frames.length > 1) {
        const old = frames.shift()!;
        total -= old.pcm.length;
        if (old.loud) speech -= old.pcm.length;
      }
      return loud;
    },
    get spoke(): boolean {
      return speech >= MIN_SPEECH;
    },
    /** The audio since the last take, with silence at both ends trimmed. */
    take(): Int16Array {
      const all = new Int16Array(total);
      let at = 0;
      let first = -1;
      let last = -1;
      for (const frame of frames) {
        all.set(frame.pcm, at);
        if (frame.loud) {
          if (first < 0) first = at;
          last = at + frame.pcm.length;
        }
        at += frame.pcm.length;
      }
      frames = [];
      total = 0;
      speech = 0;
      return first < 0 ? all.slice(-MAX_QUIET) : all.slice(Math.max(0, first - PRE_ROLL), last + POST_ROLL);
    },
  };
}

interface Turn {
  /** Order of the person's turns, spoken and typed together. */
  n: number;
  via: 'voice' | 'type';
  text: string;
  clip?: string;
  /** Voice only: kept until uploaded. */
  audio?: Int16Array;
  spoke: boolean;
  endedAt: number;
  /** Transcript not yet stored as a statement. */
  unsent: string;
}

export type Answer = { via: 'voice'; clip: string; transcript?: string } | { via: 'type'; text: string };

export interface TurnsOptions {
  dealId: string;
  api: VoiceApi;
  clock: VoiceClock;
  caption(text: string, done: boolean): void;
  problem(message: string): void;
}

export function createTurns({ dealId, api, clock, caption, problem }: TurnsOptions) {
  const buffer = createTurnBuffer();
  const said: Turn[] = [];
  let count = 0;
  let consumed = 0;
  /** The newest spoken turn, which late transcript goes back to. */
  let latest: Turn | undefined;
  /** Transcript not yet given to a turn. */
  let heard = '';
  let heardAt = 0;
  /** Turns still waiting for their transcript. */
  let collecting = 0;
  /** Storing jobs, in order. A job that throws stays at the front and is tried again. */
  const jobs: (() => Promise<void>)[] = [];
  let tail: Promise<boolean> = Promise.resolve(true);

  /** Resolves true once everything queued is stored. */
  function drain(): Promise<boolean> {
    tail = tail.then(async () => {
      try {
        while (jobs.length) {
          await jobs[0]!();
          jobs.shift();
        }
        return true;
      } catch {
        problem('What you said could not be saved just now. Gawah will try again');
        return false;
      }
    });
    return tail;
  }

  /** The last refusal reported, so that a closed deal does not repeat itself every turn. */
  let told = '';
  function tell(message: string): void {
    if (message !== told) problem(message);
    told = message;
  }

  /** Throws when it is worth trying again. Returns the reason when the server will not take the audio. */
  async function upload(turn: Turn): Promise<string | undefined> {
    if (turn.clip || !turn.audio) return undefined;
    let reason: string | undefined;
    try {
      turn.clip = (await api.uploadClip(wavFile(turn.audio))).sha256;
    } catch (error) {
      if (!refused(error)) throw error;
      reason = (error as Error).message;
    }
    delete turn.audio;
    return reason;
  }

  /** Input transcription has no fixed order against other messages, so wait for it to go quiet. */
  async function transcript(turn: Turn): Promise<void> {
    const from = clock.now();
    for (;;) {
      const now = clock.now();
      const done = heard.trim() ? now - Math.max(heardAt, turn.endedAt) >= SETTLE_MS : now - from >= FIRST_WORD_MS;
      if (done || now - from >= LONGEST_WAIT_MS) break;
      await clock.sleep(POLL_MS);
    }
    if (!heard.trim()) return;
    turn.text += heard;
    turn.unsent += heard;
    heard = '';
    caption(turn.text.trim(), true);
  }

  function store(turn: Turn): void {
    let waiting = true;
    collecting += 1;
    jobs.push(async () => {
      const uploaded = upload(turn).then(
        (noAudio) => ({ ok: true as const, noAudio }),
        (error: unknown) => ({ ok: false as const, error }),
      );
      if (waiting) {
        await transcript(turn);
        waiting = false;
        collecting -= 1;
      }
      const audio = await uploaded;
      if (!audio.ok) throw audio.error;
      const noAudio = audio.noAudio;
      // With no words there is nothing to store yet. The audio is still uploaded for the Judge.
      if (!turn.unsent.trim()) {
        if (noAudio) tell(`The audio of what you said was not saved. ${noAudio}`);
        return;
      }
      let result;
      try {
        result = await api.act('add_statement', {
          deal_id: dealId, text: turn.unsent.trim().slice(-MAX_TEXT), via: 'voice', ...(turn.clip ? { clip: turn.clip } : {}),
        });
      } catch (error) {
        if (!refused(error)) throw error;
        result = { ok: false as const, message: (error as Error).message };
      }
      turn.unsent = '';
      if (!result.ok) tell(String(result.message));
      else if (noAudio) tell(`Your words were saved without the audio. ${noAudio}`);
      else told = '';
    });
    void drain();
  }

  return {
    /** A microphone frame, PCM16 at 16 kHz. True when it counts as speech. */
    frame: (pcm: Int16Array): boolean => buffer.push(pcm),

    /** A piece of input transcription. */
    heard(chunk: string): void {
      heard += chunk;
      heardAt = clock.now();
      const late = latest && !collecting && !buffer.spoke && heardAt - latest.endedAt < LATE_MS;
      caption(`${late ? latest!.text : ''}${heard}`.trim(), false);
      if (late) store(latest!);
    },

    /** The person's turn is over: cut the audio here and store it. */
    end(): void {
      if (!buffer.spoke && (collecting || !heard.trim())) return;
      const spoke = buffer.spoke;
      latest = { n: (count += 1), via: 'voice', text: '', unsent: '', audio: buffer.take(), spoke, endedAt: clock.now() };
      said.push(latest);
      store(latest);
    },

    /** Stores a typed statement. Throws when it could not be stored. */
    async typed(text: string): Promise<void> {
      const n = (count += 1);
      if (!(await drain())) throw new Error('What you said before could not be saved, so this was not sent. Try again');
      const result = await api.act('add_statement', { deal_id: dealId, text: text.slice(-MAX_TEXT), via: 'type' });
      if (!result.ok) throw new Error(result.message);
      said.push({ n, via: 'type', text, unsent: '', spoke: false, endedAt: clock.now() });
    },

    /** Everything said so far is on the server when this resolves true. */
    async flush(): Promise<boolean> {
      if (!(await drain())) return false;
      // Speech that got no transcript still reaches the Judge as audio.
      if (latest?.spoke && !latest.text && !latest.clip) {
        try {
          const noAudio = await upload(latest);
          if (noAudio) tell(`The audio of what you said was not saved. ${noAudio}`);
        } catch {
          problem('What you said could not be saved just now. Gawah will try again');
          return false;
        }
      }
      return true;
    },

    count: (): number => count,

    /** The newest thing the person did after turn `mark` that has not been used as an answer. */
    answerAfter(mark: number): { n: number; answer: Answer } | undefined {
      const after = said.filter((t) => t.n > Math.max(mark, consumed) && (t.via === 'type' || t.clip)).sort((x, y) => x.n - y.n);
      // A turn with words beats a later one that may be only noise.
      const turn = after.findLast((t) => t.text.trim()) ?? after.at(-1);
      if (!turn) return undefined;
      const text = turn.text.trim().slice(-MAX_TEXT);
      return {
        n: turn.n,
        answer: turn.via === 'type' ? { via: 'type', text } : { via: 'voice', clip: turn.clip!, ...(text ? { transcript: text } : {}) },
      };
    },

    consume(n: number): void {
      consumed = Math.max(consumed, n);
    },
  };
}

export type Turns = ReturnType<typeof createTurns>;
