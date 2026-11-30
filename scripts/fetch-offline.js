// Downloads the offline speech files into public/offline (git-ignored, about 250 MB). Run once:
//   node scripts/fetch-offline.js
// Needs network for this step only. After it, the Offline model choice in the app works with the
// network off. Licences: Whisper MIT, Kokoro-82M Apache-2.0, Transformers.js Apache-2.0, ONNX Runtime MIT.
//
// This script has not been run against the real servers by the author yet; if a URL has moved, the
// error names it. File names follow the published layouts of the Hugging Face model repos.
import fs from 'node:fs';
import path from 'node:path';

const out = path.resolve(new URL('../public/offline', import.meta.url).pathname);
const HF = (repo, file) => `https://huggingface.co/${repo}/resolve/main/${file}`;
const NPM = (pkg, file) => `https://cdn.jsdelivr.net/npm/${pkg}/${file}`;

const files = [
  // runtimes
  [NPM('@huggingface/transformers@3', 'dist/transformers.min.js'), 'transformers.min.js'],
  [NPM('@huggingface/transformers@3', 'dist/ort-wasm-simd-threaded.jsep.wasm'), 'ort/ort-wasm-simd-threaded.jsep.wasm'],
  [NPM('@huggingface/transformers@3', 'dist/ort-wasm-simd-threaded.jsep.mjs'), 'ort/ort-wasm-simd-threaded.jsep.mjs'],
  [NPM('kokoro-js@1', 'dist/kokoro.web.js'), 'kokoro.web.js'],
  // Whisper base (MIT), ONNX build for Transformers.js
  ...['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx']
    .map((f) => [HF('Xenova/whisper-base', f), `models/whisper-base/${f}`]),
  // Kokoro 82M (Apache-2.0)
  ...['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx', 'voices/af_heart.bin']
    .map((f) => [HF('onnx-community/Kokoro-82M-v1.0-ONNX', f), `models/Kokoro-82M-v1.0-ONNX/${f}`]),
];

for (const [url, rel] of files) {
  const to = path.join(out, rel);
  if (fs.existsSync(to)) { console.log('have', rel); continue; }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) { console.error(`FAILED ${res.status} ${url}`); process.exitCode = 1; continue; }
  fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
  console.log('got ', rel);
}
