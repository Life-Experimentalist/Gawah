#!/usr/bin/env node
// Checks which Gemini API keys work, without ever printing a key.
//
//   node scripts/check-keys.js keys.txt          one key per line (or comma separated)
//   GEMINI_API_KEYS=k1,k2 node scripts/check-keys.js
//   node scripts/check-keys.js keys.txt --model gemini-flash-latest --json
//   node scripts/check-keys.js keys.txt --env .env      also writes the working keys to .env as GEMINI_API_KEYS
//
// For each key it makes two calls:
//   1. list models            -> is the key accepted at all?
//   2. one tiny generation    -> does it have quota right now? (about 10 tokens)
//
// Result per key: ok | invalid | quota | blocked | error. Keys are shown as abcd…1234.
// The key goes in a request header, not the URL, so it does not end up in a proxy log.
// Do not commit the key file. keys.txt and *.keys are in .gitignore.

import fs from 'node:fs';

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const mi = argv.indexOf('--model');
const model = mi >= 0 && argv[mi + 1] ? argv[mi + 1] : 'gemini-flash-latest';
const ei = argv.indexOf('--env');
const envFile = ei >= 0 && argv[ei + 1] ? argv[ei + 1] : null;
const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--model' && argv[i - 1] !== '--env');

export const parseKeys = (text) =>
  [...new Set(String(text ?? '').split(/[\s,;]+/).map((k) => k.trim()).filter(Boolean))];

export const mask = (k) => (k.length > 10 ? `${k.slice(0, 4)}…${k.slice(-4)}` : '****');

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

/** Turns one API response into a short verdict. Exported so it can be tested without the network. */
export function classify(status, body) {
  const err = body?.error ?? {};
  const reason = err.details?.find((d) => d.reason)?.reason ?? '';
  const text = `${err.status ?? ''} ${reason} ${err.message ?? ''}`;
  if (status === 200) return { verdict: 'ok', note: '' };
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(text)) return { verdict: 'quota', note: 'key is valid but out of quota or rate limited' };
  if (/API_KEY_INVALID|API key not valid|expired/i.test(text) || (status === 400 && /key/i.test(text))) return { verdict: 'invalid', note: err.message ?? 'rejected' };
  if (status === 403 || /PERMISSION_DENIED|SERVICE_DISABLED|not been used|blocked/i.test(text)) return { verdict: 'blocked', note: err.message ?? 'permission denied' };
  return { verdict: 'error', note: `HTTP ${status} ${err.message ?? ''}`.trim() };
}

async function call(key, method, path, payload) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch { /* not json */ }
  return { status: res.status, body };
}

export async function checkKey(key) {
  const out = { key: mask(key), verdict: 'error', note: '', models: null, generate: null };
  try {
    const list = await call(key, 'GET', '/models?pageSize=50');
    const a = classify(list.status, list.body);
    if (a.verdict !== 'ok') return { ...out, ...a };
    out.models = (list.body.models ?? []).length;

    const gen = await call(key, 'POST', `/models/${model}:generateContent`, {
      contents: [{ parts: [{ text: 'Reply with the single word: ok' }] }],
      generationConfig: { maxOutputTokens: 8, temperature: 0 },
    });
    const g = classify(gen.status, gen.body);
    out.generate = g.verdict;
    // A key that lists models but cannot generate is not usable for Gawah.
    return { ...out, verdict: g.verdict, note: g.note };
  } catch (err) {
    return { ...out, note: String(err.cause?.code ?? err.message) };
  }
}

async function main() {
  const text = file ? fs.readFileSync(file, 'utf8') : process.env.GEMINI_API_KEYS ?? process.env.GEMINI_API_KEY ?? '';
  const keys = parseKeys(text);
  if (!keys.length) {
    console.error('No keys. Pass a file (one key per line), or set GEMINI_API_KEYS=key1,key2.');
    process.exit(2);
  }
  const results = [];
  for (const k of keys) results.push(await checkKey(k)); // one at a time: kinder to rate limits

  if (asJson) console.log(JSON.stringify({ model, results }, null, 2));
  else {
    console.log(`Model tried: ${model}`);
    for (const [i, r] of results.entries()) {
      console.log(`${String(i + 1).padStart(2)}. ${r.key.padEnd(10)} ${r.verdict.toUpperCase().padEnd(8)} ${r.models != null ? `${r.models} models listed. ` : ''}${r.note}`);
    }
    const n = (v) => results.filter((r) => r.verdict === v).length;
    console.log(`\n${n('ok')} working, ${n('quota')} out of quota, ${n('invalid')} invalid, ${n('blocked')} blocked, ${n('error')} other (of ${results.length}).`);
  }
  if (envFile) {
    const good = keys.filter((_, i) => results[i].verdict === 'ok');
    if (!good.length) console.log(`No working key, so ${envFile} was left alone.`);
    else {
      const old = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
      const rest = old.split('\n').filter((l) => l && !/^GEMINI_API_KEYS?=/.test(l));
      fs.writeFileSync(envFile, [...rest, `GEMINI_API_KEYS=${good.join(',')}`].join('\n') + '\n');
      console.log(`Wrote ${good.length} working key${good.length === 1 ? '' : 's'} to ${envFile}.`);
    }
  }
  process.exit(results.some((r) => r.verdict === 'ok') ? 0 : 1);
}

if (process.argv[1]?.endsWith('check-keys.js')) await main();
