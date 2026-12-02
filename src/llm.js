// Optional Gemini fallback for term extraction. OFF by default (AI_MODE=off).
//
// Rules run first. The model is asked only when the rules found no terms, and
// whatever it returns goes through validateTerms() before the session sees it.
// The read-back step still runs, so a model mistake still has to survive both
// people saying "yes" out loud.

import { MONEY_KINDS as KINDS } from './extract.js';

const MAX_AMOUNT = 100_000_000; // 10 crore rupees: anything above is rejected as a likely mishearing

const SCHEMA = {
  type: 'object',
  properties: {
    terms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: KINDS },
          amount: { type: 'integer', nullable: true, description: 'Whole rupees. null if not said.' },
          dueInDays: { type: 'integer', nullable: true },
          daysWorked: { type: 'integer', nullable: true },
          quantity: { type: 'number', nullable: true },
          unit: { type: 'string', nullable: true },
        },
        required: ['kind'],
      },
    },
  },
  required: ['terms'],
};

const SYSTEM =
  'You extract the terms of a spoken agreement from Hindi, English or mixed speech. ' +
  'Return only what was said. Never invent a value: use null when a number is not stated. ' +
  'Amounts are whole rupees. "dedh sau" is 150, "dhai hazaar" is 2500.';

const isInt = (v) => Number.isInteger(v) && v >= 0;

/** Keep only well-formed terms. Everything model-made is marked medium confidence. */
export function validateTerms(raw) {
  const out = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!t || !KINDS.includes(t.kind)) continue;
    const term = { kind: t.kind, confidence: 'medium', viaAi: true };
    for (const f of ['amount', 'dueInDays', 'daysWorked']) {
      if (t[f] == null) continue;
      if (!isInt(t[f]) || t[f] > MAX_AMOUNT) return [];
      term[f] = t[f];
    }
    if (t.quantity != null && Number.isFinite(t.quantity) && t.quantity >= 0) term.quantity = t.quantity;
    if (typeof t.unit === 'string' && t.unit.length < 20) term.unit = t.unit;
    if (t.kind === 'daily_rate') term.perDay = true;
    if (term.amount == null && term.dueInDays == null && term.daysWorked == null && term.quantity == null) continue;
    out.push(term);
  }
  return out;
}

export async function askGemini(text, { apiKey, model = 'gemini-flash-latest', fetchImpl = fetch, timeoutMs = 15_000 }) {
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text }] }],
      tools: [{ functionDeclarations: [{ name: 'record_terms', description: 'Record the terms that were said.', parameters: SCHEMA }] }],
      toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['record_terms'] } },
    }),
  });
  if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
  const data = await res.json();
  const call = data.candidates?.[0]?.content?.parts?.find((p) => p.functionCall)?.functionCall;
  return validateTerms(call?.args?.terms);
}

/**
 * Wrap a rule-based extractor. With mode 'off' it returns the rules unchanged.
 * With 'assist' it asks the model only when the rules found nothing.
 */
export function withAssist(rulesExtractor, { mode = 'off', apiKey, model, fetchImpl } = {}) {
  if (mode !== 'assist' || !apiKey) return async (t) => rulesExtractor(t);
  return async (text) => {
    const base = rulesExtractor(text);
    if (base.terms.length || base.pendingDue != null) return base;
    try {
      const terms = await askGemini(text, { apiKey, model, fetchImpl });
      return terms.length ? { ...base, terms, flags: [] } : base;
    } catch {
      return base; // the model failing never blocks the session
    }
  };
}
