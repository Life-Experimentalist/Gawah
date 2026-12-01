import test from 'node:test';
import assert from 'node:assert/strict';
import { makeProviders } from '../src/providers.js';
import { loadConfig } from '../src/config.js';
import { MACHINE_LANGUAGES, ALL_LANGUAGES } from '../src/langs.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const config = (extra = {}) => loadConfig({ GEMINI_API_KEYS: 'KEYEXAMPLE000000000001', STT_PROVIDER: 'gemini', ...extra });
const wav = Buffer.from('RIFFxxxxWAVE');

test('speech to text tries the transcribe model first, with no language hint, and reads steps[].content[].text', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) });
    return json({ id: 'interactions/1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Ramesh ko dedh sau rupaye' }] }] });
  };
  const out = await makeProviders(config(), fetchImpl).stt.transcribe({ wav, lang: 'hi' });
  assert.equal(out.text, 'Ramesh ko dedh sau rupaye');
  assert.equal(out.model, 'gemini-3.5-transcribe');
  assert.match(calls[0].url, /\/v1beta\/interactions$/);
  assert.equal(calls[0].body.model, 'models/gemini-3.5-transcribe');
  assert.deepEqual(calls[0].body.generation_config.transcription_config.language_codes, []);
  assert.equal(calls.length, 1);
});

test('if the transcribe call fails for any reason, the older generateContent path is used', async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(String(url));
    if (/interactions/.test(String(url))) return json({ error: { message: 'bad request' } }, 400);
    return json({ candidates: [{ content: { parts: [{ text: 'dedh sau' }] } }] });
  };
  const out = await makeProviders(config(), fetchImpl).stt.transcribe({ wav, lang: 'hi' });
  assert.equal(out.text, 'dedh sau');
  assert.ok(urls.some((u) => /generateContent/.test(u)));
});

test('the transcribe model can be switched off', async () => {
  const urls = [];
  const fetchImpl = async (url) => { urls.push(String(url)); return json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }); };
  await makeProviders(config({ GEMINI_TRANSCRIBE_MODEL: '' }), fetchImpl).stt.transcribe({ wav });
  assert.ok(urls.every((u) => !/interactions/.test(u)));
});

test('every language on the transcribe page is selectable', () => {
  for (const id of ['as', 'bs', 'yue', 'km', 'ha', 'kea', 'kk', 'ky', 'ln', 'mt', 'rup', 'tg', 'uz', 'ta', 'kn', 'ml', 'gu', 'mr', 'bn', 'pa', 'or', 'ne', 'sd']) assert.ok(ALL_LANGUAGES[id], id);
  assert.equal(MACHINE_LANGUAGES.as.speech, 'hear');
  assert.ok(Object.keys(MACHINE_LANGUAGES).length >= 86);
});
