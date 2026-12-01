// The browser end of the live voice layer: microphone in, speaker out, and the Gemini Live socket between.
// The rules and the gate on saving are in src/live-agent.js; this file only moves sound and messages.
//
// The same protocol (token, setup, tool calls, spoken read-back, save) was run from Node against the real Gemini Live
// service. The microphone and speaker parts (AudioWorklet, playback) have not been tried on a real phone yet.
// It needs a Gemini key on the server (see /api/live/token).

import { LiveAgent } from '../../src/live-agent.js';
import { call } from './device.js';

const WORKLET = `class Tap extends AudioWorkletProcessor { process(i) { const c = i[0][0]; if (c) this.port.postMessage(c.slice(0)); return true; } } registerProcessor('pcm-tap', Tap);`;
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const VOICE_RMS = 0.02; // loud enough to count as the person speaking

function makePlayer() {
  const ctx = new AudioContext({ sampleRate: 24000 });
  const live = new Set();
  let next = 0;
  return {
    push(data) {
      const bin = atob(data); const n = bin.length >> 1;
      const buf = ctx.createBuffer(1, n, 24000); const ch = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { const v = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16; ch[i] = v / 32768; }
      const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination);
      const at = Math.max(next, ctx.currentTime + 0.02); src.start(at); next = at + buf.duration;
      live.add(src); src.onended = () => live.delete(src);
    },
    /** The person spoke over the agent: stop at once and drop what was queued. */
    flush() { for (const s of live) { try { s.stop(); } catch { /* already ended */ } } live.clear(); next = 0; },
    close() { this.flush(); ctx.close().catch(() => {}); },
  };
}

/**
 * Opens a live session on a deal. `run` is the app's own call to the server (so a saved statement refreshes the
 * deal). `onEvent(event, agent)` fires for every event; read `agent.stats()` and `agent.trace` to draw them.
 */
export async function startLive({ me, dealId, run, onEvent }) {
  const tok = await call('POST', '/api/live/token', {}, me);
  const { GoogleGenAI, Modality } = await import('@google/genai');
  // The SDK says ephemeral tokens work on v1alpha.
  const ai = new GoogleGenAI({ apiKey: tok.token, httpOptions: { apiVersion: 'v1alpha' } });
  const player = makePlayer();
  let session = null;
  const agent = new LiveAgent({
    // The same rules that /mcp serves to any assistant.
    callTool: async (name, args) => {
      const r = await fetch('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
      const j = await r.json();
      if (j.result?.isError) throw new Error(j.result.content?.[0]?.text ?? 'tool error');
      return j.result?.structuredContent ?? {};
    },
    save: (text) => run(`/api/deals/${dealId}/statement`, { text, via: 'voice' }),
    sendToolResponse: (functionResponses) => session?.sendToolResponse({ functionResponses }),
    onEvent: (e) => { if (e.type === 'audio') player.push(e.audio.data); if (e.type === 'interrupt') player.flush(); onEvent?.(e, agent); },
  });

  session = await ai.live.connect({
    model: tok.model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: tok.instruction,
      tools: [{ functionDeclarations: tok.functions }],
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
    callbacks: {
      onmessage: (m) => { agent.onMessage(m).catch((e) => onEvent?.({ type: 'error', message: String(e.message ?? e) }, agent)); },
      onerror: (e) => onEvent?.({ type: 'error', message: String(e?.message ?? 'The live connection failed.') }, agent),
      onclose: () => onEvent?.({ type: 'closed' }, agent),
    },
  });

  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const mic = new AudioContext({ sampleRate: 16000 });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await mic.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(mic, 'pcm-tap');
  mic.createMediaStreamSource(stream).connect(node);
  let pending = [];
  let held = 0;
  node.port.onmessage = ({ data }) => {
    let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    if (Math.sqrt(sum / data.length) > VOICE_RMS) agent.voice();
    pending.push(data); held += data.length;
    if (held < 1600) return; // about 100 ms per message
    const pcm = new Int16Array(held); let o = 0;
    for (const c of pending) for (let i = 0; i < c.length; i++) pcm[o++] = Math.max(-1, Math.min(1, c[i])) * 32767;
    pending = []; held = 0;
    session?.sendRealtimeInput({ audio: { data: b64(new Uint8Array(pcm.buffer)), mimeType: 'audio/pcm;rate=16000' } });
  };

  return {
    agent,
    stop() {
      try { node.disconnect(); } catch { /* gone */ }
      stream.getTracks().forEach((t) => t.stop());
      mic.close().catch(() => {});
      player.close();
      try { session?.close(); } catch { /* closed */ }
    },
  };
}
