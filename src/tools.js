// The rules, offered as tools. No model, no stored data: every call is a pure function of what it is given.
//
// The same list is served over MCP (POST /mcp), so any assistant that can call tools can use Gawah's
// rules, and it is the list a Gemini Live session would be given as function declarations. A tool
// returns facts from the rules; the assistant decides nothing on Gawah's behalf.

import { extractTerms } from './extract.js';
import { lawyerCheck } from './lawyer.js';
import { speakWords } from './numbers.js';
import { isKnownLang } from './langs.js';

const text = { type: 'string', description: 'What a person said, in Hindi, Telugu, English or a mix. Digits or number words.', maxLength: 2000 };

export const TOOLS = [
  {
    name: 'read_terms',
    description: 'Find amounts, days and conditions in a spoken sentence, by fixed rules. Returns what was found and anything it could not place. Always read the result back to the speaker before relying on it.',
    inputSchema: { type: 'object', properties: { text }, required: ['text'], additionalProperties: false },
    run: ({ text: t }) => {
      const { terms, flags } = extractTerms(String(t ?? '').slice(0, 2000));
      return { terms, flags };
    },
  },
  {
    name: 'lawyer_check',
    description: 'Say whether a spoken deal needs a lawyer. Level is none, recommend, strong (record only after a warning is confirmed) or required (a court or legal case; do not record). Fixed rules, with the reasons.',
    inputSchema: { type: 'object', properties: { text }, required: ['text'], additionalProperties: false },
    run: ({ text: t }) => {
      const body = String(t ?? '').slice(0, 2000);
      const { terms } = extractTerms(body);
      const { level, reasons } = lawyerCheck({ text: body, terms, policy: { escalateAbove: 500000 } });
      return { level, reasons: reasons.map(({ id, level: l, en }) => ({ id, level: l, reason: en })) };
    },
  },
  {
    name: 'say_amount',
    description: 'An amount in rupees as words, for reading back aloud, in English, Hindi or Telugu.',
    inputSchema: {
      type: 'object',
      properties: { amount: { type: 'integer', minimum: 0, maximum: 1000000000 }, lang: { type: 'string', enum: ['en', 'hi', 'te'] } },
      required: ['amount'], additionalProperties: false,
    },
    run: ({ amount, lang = 'en' }) => {
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1e9) throw new Error('amount must be a whole number of rupees');
      return { words: speakWords(amount, isKnownLang(lang) && ['en', 'hi', 'te'].includes(lang) ? lang : 'en') };
    },
  },
];

const PUBLIC = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** One JSON-RPC message in, one out (or null for a notification). Stateless: nothing is kept between calls. */
export function handleMcp(msg) {
  const id = msg?.id ?? null;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const error = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return error(-32600, 'Not a JSON-RPC 2.0 request');
  if (msg.id === undefined) return null; // a notification such as notifications/initialized
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion;
      return reply({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'gawah-rules', version: '1.0.0' },
        instructions: 'Gawah\'s fixed rules for spoken deals. Results are from rules, not a model. Read amounts back to the speaker before relying on them. Not legal advice.',
      });
    }
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: PUBLIC });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return error(-32602, `Unknown tool: ${msg.params?.name}`);
      try {
        const out = tool.run(msg.params?.arguments ?? {});
        return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out, isError: false });
      } catch (e) {
        return reply({ content: [{ type: 'text', text: String(e.message) }], isError: true });
      }
    }
    default: return error(-32601, `Method not found: ${msg.method}`);
  }
}
