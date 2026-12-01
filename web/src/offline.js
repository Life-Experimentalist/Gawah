// Speech to text and text to speech that run inside the browser, with no server and no key.
//
//   Whisper (MIT)        speech to text, English and Hindi
//   Kokoro-82M (Apache)  text to speech, English
//   Transformers.js and ONNX Runtime Web (Apache-2.0) run them.
//
// Nothing here is bundled into the page: the runtime and the models are plain files under /offline,
// put there once by `node scripts/fetch-offline.js`. If they are not there, these functions throw and
// the callers fall back to the phone's own recogniser or voice, so a missing download never breaks a screen.

const BASE = '/offline';
let runtime = null;
let asr = null;
let kokoro = null;

async function load() {
  if (runtime) return runtime;
  const mod = await import(/* @vite-ignore */ `${BASE}/transformers.min.js`);
  mod.env.allowRemoteModels = false;
  mod.env.allowLocalModels = true;
  mod.env.localModelPath = `${BASE}/models/`;
  mod.env.backends.onnx.wasm.wasmPaths = `${BASE}/ort/`;
  runtime = mod;
  return mod;
}

/** Float32Array at 16 kHz -> text. The first call downloads the model from /offline (about 150 MB). */
export async function transcribeOffline(samples, lang) {
  const { pipeline } = await load();
  asr ??= await pipeline('automatic-speech-recognition', 'whisper-base', { dtype: 'q8' });
  const out = await asr(samples, { language: ({ hi: 'hindi', te: 'telugu' })[lang] ?? 'english', task: 'transcribe', chunk_length_s: 30 });
  return String(out.text ?? '').trim();
}

/** English only. Returns { stop, done } once the model is ready. */
export async function speakOffline(text) {
  const { KokoroTTS } = await import(/* @vite-ignore */ `${BASE}/kokoro.web.js`);
  kokoro ??= await KokoroTTS.from_pretrained('Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm' });
  const audio = await kokoro.generate(text, { voice: 'af_heart' });
  const ctx = new AudioContext();
  const buf = ctx.createBuffer(1, audio.audio.length, audio.sampling_rate);
  buf.copyToChannel(audio.audio, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  const done = new Promise((r) => { src.onended = r; });
  src.start();
  return { stop: () => { try { src.stop(); } catch { /* already ended */ } ctx.close(); }, done };
}
