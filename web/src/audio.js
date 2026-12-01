import { ALL_LANGUAGES } from '../../src/langs.js';
// Recording for proof. The phone records the voice and turns it into a 16 kHz mono WAV, which
// is what the speech providers expect and is also what is stored as evidence.

export function encodeWav(samples, rate = 16000) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 0x7fff, true);
  return buf;
}

/** Any audio the browser can decode -> { wav: ArrayBuffer (16 kHz mono), samples: Float32Array, seconds } */
export async function toWav16k(arrayBuffer) {
  const ac = new AudioContext();
  const decoded = await ac.decodeAudioData(arrayBuffer.slice(0));
  ac.close();
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 16000)), 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const out = (await off.startRendering()).getChannelData(0);
  return { wav: encodeWav(out, 16000), samples: out, seconds: decoded.duration };
}

export function toBase64(ab) {
  const u = new Uint8Array(ab);
  let bin = '';
  for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(bin);
}

export const micAvailable = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

/** Starts the microphone. Returns { level(), stop(), cancel() }. */
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(250);
  const end = () => { stream.getTracks().forEach((t) => t.stop()); ctx.close(); };
  return {
    level() {
      const a = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteTimeDomainData(a);
      let s = 0;
      for (const x of a) s += Math.abs(x - 128);
      return Math.min(1, s / a.length / 30);
    },
    async stop() {
      await new Promise((r) => { rec.onstop = r; rec.stop(); });
      end();
      return toWav16k(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer());
    },
    cancel() { try { rec.stop(); } catch { /* already stopped */ } end(); },
  };
}

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
export const liveTextAvailable = Boolean(Recognition);

/** The phone's own speech recognition, running while the recorder records. onText gets everything heard so far. */
export function listen(lang, onText) {
  if (!Recognition) return { stop() {} };
  const r = new Recognition();
  r.lang = ALL_LANGUAGES[lang]?.bcp47 ?? 'en-IN';
  r.continuous = true;
  r.interimResults = true;
  let done = '';
  r.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) done += `${e.results[i][0].transcript} `;
      else interim += e.results[i][0].transcript;
    }
    onText((done + interim).trim());
  };
  r.onend = () => { if (r.keep) try { r.start(); } catch { /* already started */ } };
  r.keep = true;
  try { r.start(); } catch { /* not allowed */ }
  return { stop() { r.keep = false; try { r.stop(); } catch { /* already stopped */ } }, get text() { return done.trim(); } };
}
