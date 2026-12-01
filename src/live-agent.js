// The rules around a live voice session. No network and no browser here: a transport (the Gemini Live
// socket in the browser, or a fake in a test) feeds it messages and gets function responses back.
//
// What the model may do: listen, speak, and call tools. What it may not do: decide a number, a term, a
// lawyer flag, an approval, or what is saved. `save_statement` is the one action, and this file is the
// gate on it: the words must have been through read_terms, the model must have spoken the read-back,
// and the person must have said a plain yes afterwards. A correction (a number, or "no") resets the gate.
//
// It also keeps the numbers a judge wants to see: time to first audio, interruptions, and the list of
// actions taken, with where a human had to step in. Times come from the clock it is given.

import { isConfirmation, isRefusal } from './confirm.js';
import { describeTerm } from './messages.js';

const key = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

export class LiveAgent {
  /**
   * callTool(name, args) -> result object (the rules; /mcp in the app).
   * save(text) -> saves the confirmed words to the deal (the app's statement endpoint).
   * sendToolResponse([{id,name,response}]) -> back to the model.
   * onEvent(event) -> for the screen: every event is also kept in `trace`.
   */
  constructor({ callTool, save, sendToolResponse, onEvent = () => {}, now = () => Date.now() }) {
    Object.assign(this, { callTool, save, sendToolResponse, onEvent, now });
    this.trace = [];
    this.latencies = [];
    this.interruptions = 0;
    this.handoffs = 0;
    this.saved = 0;
    this.lastVoiceAt = null;
    this.firstAudioSeen = false;
    this.userText = '';
    this.agentText = '';
    this.cancelled = new Set();
    this.#resetGate();
  }

  #resetGate() {
    this.read = null; // { text, terms, flags } from the last read_terms
    this.spokenBack = false; // the model has finished a turn after read_terms
    this.pendingReadback = false;
    this.agentSpoke = false; // sound or words from the model since read_terms: a silent turn is not a read-back
    this.confirmed = false;
    this.lawyer = null;
  }

  #log(event) {
    const e = { at: this.now(), ...event };
    if (e.type === 'audio') { this.onEvent(e); return e; } // sound is played, not kept
    this.trace.push(e);
    if (this.trace.length > 200) this.trace.shift();
    this.onEvent(e);
    return e;
  }

  /** The microphone heard the person's voice just now (call on each loud-enough audio frame). */
  voice() { this.lastVoiceAt = this.now(); this.firstAudioSeen = false; }

  stats() {
    return {
      turns: this.latencies.length,
      lastMs: this.latencies.at(-1) ?? null,
      medianMs: median(this.latencies),
      interruptions: this.interruptions,
      handoffs: this.handoffs,
      saved: this.saved,
      tools: this.trace.filter((e) => e.type === 'tool').length,
    };
  }

  /** One message from the model's side of the socket. Same shape the Gemini Live API sends. */
  async onMessage(msg) {
    if (msg?.setupComplete) this.#log({ type: 'ready' });
    const sc = msg?.serverContent;
    if (sc) {
      if (sc.interrupted) {
        this.interruptions += 1;
        this.agentText = '';
        this.pendingReadback = false; // a read-back that was cut off was not heard
        this.#log({ type: 'interrupt', count: this.interruptions });
      }
      if (sc.inputTranscription?.text) this.userText += sc.inputTranscription.text;
      if (sc.outputTranscription?.text) { this.#flushUser(); this.agentText += sc.outputTranscription.text; if (this.pendingReadback) this.agentSpoke = true; }
      for (const p of sc.modelTurn?.parts ?? []) {
        if (p.inlineData?.data) {
          this.#flushUser();
          if (this.pendingReadback) this.agentSpoke = true;
          if (!this.firstAudioSeen) {
            this.firstAudioSeen = true;
            if (this.lastVoiceAt != null) {
              const ms = Math.max(0, this.now() - this.lastVoiceAt);
              this.latencies.push(ms);
              this.#log({ type: 'latency', ms });
            }
          }
          this.#log({ type: 'audio', audio: p.inlineData });
        }
      }
      if (sc.turnComplete) {
        this.#flushUser();
        if (this.agentText.trim()) this.#log({ type: 'agent', text: this.agentText.trim() });
        this.agentText = '';
        if (this.pendingReadback && this.agentSpoke) { this.spokenBack = true; this.pendingReadback = false; }
        this.firstAudioSeen = false;
      }
    }
    if (msg?.toolCallCancellation?.ids) for (const id of msg.toolCallCancellation.ids) this.cancelled.add(id);
    if (msg?.toolCall?.functionCalls?.length) {
      this.#flushUser();
      const responses = [];
      for (const fc of msg.toolCall.functionCalls) responses.push({ id: fc.id, name: fc.name, response: await this.#run(fc) });
      const live = responses.filter((r) => !this.cancelled.has(r.id));
      if (live.length) this.sendToolResponse(live);
    }
    if (msg?.goAway) this.#log({ type: 'goaway' });
  }

  /** The person's words so far are done: log them, and read them against the gate. */
  #flushUser() {
    const text = this.userText.trim();
    this.userText = '';
    if (!text) return;
    this.#log({ type: 'user', text });
    if (this.spokenBack && !this.confirmed) {
      if (isConfirmation(text)) { this.confirmed = true; this.#log({ type: 'confirmed' }); }
      else if (isRefusal(text) || /\d/.test(text)) { this.spokenBack = false; this.read = null; this.#log({ type: 'correction', text }); }
    }
  }

  async #run({ id, name, args = {} }) {
    const t0 = this.now();
    let out;
    try {
      out = await this.#dispatch(name, args);
    } catch (e) {
      out = { error: String(e?.message ?? e) };
    }
    this.#log({ type: 'tool', name, args: name === 'save_statement' ? { text: args.text } : args, ok: !out.error, ms: this.now() - t0, result: out });
    return out;
  }

  async #dispatch(name, args) {
    if (name === 'read_terms') {
      const r = await this.callTool('read_terms', { text: args.text });
      this.read = { text: args.text, terms: r.terms ?? [], flags: r.flags ?? [] };
      this.spokenBack = false; this.confirmed = false; this.pendingReadback = true; this.agentSpoke = false;
      // The words to say come from the rules, with amounts as words, so the model reads and does not compose.
      const line = (lang, head, tail) => `${head} ${(r.terms ?? []).map((t) => describeTerm(t, lang, { words: lang })).join('; ')}${tail}`;
      const say = (r.terms ?? []).length ? { en: line('en', 'I heard:', '. Is that right?'), hi: line('hi', 'मैंने सुना:', '। क्या यह सही है?') } : null;
      return say
        ? { ...r, say, next: 'Say the "say" sentence out loud now, word for word, in Hindi if the person speaks Hindi, otherwise in English. Add nothing. Then stop and wait for their answer.' }
        : { ...r, next: 'Nothing was found. Tell the person you could not pick out an amount or a term, and ask them to say it again.' };
    }
    if (name === 'lawyer_check') {
      const r = await this.callTool('lawyer_check', { text: args.text });
      this.lawyer = { text: args.text, level: r.level };
      if (r.level === 'required') this.#handoff(r);
      return r.level === 'required' ? { ...r, next: 'Do not save. Tell the person this needs a lawyer or the court.' } : r;
    }
    if (name === 'say_amount') return this.callTool('say_amount', args);
    if (name === 'save_statement') return this.#save(args.text);
    return { error: `Unknown tool: ${name}` };
  }

  #handoff(r) {
    this.handoffs += 1;
    this.#log({ type: 'handoff', level: r.level, reasons: r.reasons });
  }

  async #save(text) {
    // Gate 1: the same words went through the rules.
    if (!this.read || key(this.read.text) !== key(text)) return { error: 'Not saved. Call read_terms with these exact words first.' };
    if (!this.read.terms.length) return { error: 'Not saved. The rules found no amount or term in these words. Ask the person to say it again.' };
    if (this.read.flags.length) return { error: 'Not saved. Some numbers could not be placed. Ask the person what they mean.' };
    // Gate 2: it was read back, and the person said a plain yes after that.
    if (!this.spokenBack) return { error: 'Not saved. Read the terms back to the person first, then wait for their answer.' };
    if (!this.confirmed) return { error: 'Not saved. The person has not said yes to the read-back.' };
    // Gate 3: the lawyer rule is checked here, by rules, whatever the model did.
    const l = await this.callTool('lawyer_check', { text });
    this.lawyer = { text, level: l.level };
    if (l.level === 'required') { this.#handoff(l); return { error: 'Not saved. This needs a lawyer or the court; Gawah does not record it.', ...l }; }
    await this.save(text);
    this.saved += 1;
    this.#resetGate();
    this.#log({ type: 'saved', text, lawyer: l.level });
    return { saved: true, lawyer: l.level, next: l.level === 'strong' ? 'Tell the person a lawyer is strongly advised before they send it. The people approve on their phones.' : 'Tell the person it is written down. The people approve on their phones.' };
  }
}
