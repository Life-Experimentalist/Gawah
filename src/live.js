// Server side of the live voice layer: what the model is told, which tools it may call, and a short-lived
// token so the browser can open the Gemini Live socket without ever seeing the real key.
//
// Run against the real service from Node (2026-12-01): the token, the model lock, the session setup, tool calls and
// spoken replies all worked. The browser microphone and speaker path has not been run on a phone.

import { TOOLS } from './tools.js';

const clean = (s) => {
  // Gemini's function schema is a small subset: keep type, description, properties, required, enum.
  if (!s || typeof s !== 'object') return s;
  const out = {};
  if (s.type) out.type = String(s.type).toUpperCase();
  if (s.description) out.description = s.description;
  if (s.enum) out.enum = s.enum;
  if (s.required) out.required = s.required;
  if (s.properties) out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, clean(v)]));
  return out;
};

const SAVE = {
  name: 'save_statement',
  description: 'Save what the person said to their deal as a draft. Only works after read_terms on the same words, a spoken read-back, and a plain yes from the person. The rules check this; if they refuse, follow the message.',
  parameters: { type: 'OBJECT', properties: { text: { type: 'STRING', description: 'The words that were agreed, exactly as they were passed to read_terms.' } }, required: ['text'] },
};

/** The rules as Gemini function declarations, plus the one action. Same list /mcp serves, plus save_statement. */
// say_amount is left out of the live session: it invited the model to chain silent tool calls instead of speaking.
// The read-back words come inside the read_terms result. say_amount is still served over /mcp.
export const liveFunctions = () => [
  ...TOOLS.filter((t) => t.name !== 'say_amount').map(({ name, description, inputSchema }) => ({ name, description, parameters: clean(inputSchema) })),
  SAVE,
];

export const LIVE_INSTRUCTION = [
  'You are Gawah, a witness for a spoken deal between two people in India.',
  'Speak in the language the person speaks to you, and follow them if they switch (Hindi, Telugu, English or a mix). Keep sentences short.',
  'You decide nothing. The tools are the rules.',
  '1. Listen to what was agreed.',
  '2. Call read_terms with the person\'s words exactly as said.',
  '3. read_terms returns a sentence in "say". Speak that sentence out loud, word for word, in the language the person is using (Hindi or English). Add nothing and change no number. If the tool reports flags, ask what those numbers mean.',
  '4. Ask "Is that right?" and wait. If the person corrects you, call read_terms again with the corrected full sentence and read it back again.',
  '5. Only after the person says yes, call save_statement with the same words.',
  '6. If lawyer_check says required, do not save: tell the person this needs a lawyer or the court. If it says strong, say plainly that a lawyer is strongly advised.',
  'If you cannot hear or understand, say so and ask them to repeat. Never invent a name, amount, date or term. You are not a lawyer and give no legal advice.',
  'The two people approve the deal themselves on their phones. You never approve anything.',
].join('\n');

const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * Asks Google for a one-use token. The browser connects with it; the key stays here.
 * Tries with the model locked first, and once more without the lock if Google refuses that field.
 */
export async function createLiveToken({ apiKey, model, fetchImpl = fetch, now = Date.now }) {
  if (!apiKey) throw Object.assign(new Error('Live voice needs a Gemini key on this server.'), { status: 501 });
  const post = async (body) => {
    const r = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  };
  const t = now();
  const base = { uses: 1, expireTime: iso(t + 30 * 60_000), newSessionExpireTime: iso(t + 60_000) };
  let r = await post({ ...base, liveConnectConstraints: { model: `models/${model}` } });
  if (!r.ok && r.status === 400) r = await post(base);
  if (!r.ok || !r.j?.name) throw Object.assign(new Error(`Google refused to make a live token (${r.status}).`), { status: 502 });
  return { token: r.j.name, model, expiresAt: base.expireTime };
}
