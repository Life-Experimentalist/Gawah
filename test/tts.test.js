import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProviders } from '../src/providers.js';
import { loadConfig } from '../src/config.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('speech sends only the text: an instruction in front would be spoken aloud', async () => {
  let sent;
  const pcm = Buffer.alloc(4800).toString('base64');
  const fetchImpl = async (url, init) => { sent = JSON.parse(init.body); return json({ candidates: [{ content: { parts: [{ inlineData: { data: pcm } }] } }] }); };
  const cfg = loadConfig({ GEMINI_API_KEYS: 'KEYEXAMPLE000000000001' });
  const out = await makeProviders(cfg, fetchImpl).tts.speak({ text: 'रमेश ने मीरा को पचास हज़ार रुपये दिए हैं।', lang: 'hi' });
  assert.equal(sent.contents[0].parts.length, 1);
  assert.equal(sent.contents[0].parts[0].text, 'रमेश ने मीरा को पचास हज़ार रुपये दिए हैं।');
  assert.deepEqual(sent.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(out.wav.subarray(0, 4).toString(), 'RIFF');
});
