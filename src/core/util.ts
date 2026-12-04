// Hashing and shape checks. Web Crypto only, so the core runs on any host.

import type { JsonSchema } from './tools.ts';
import type { Terms } from './types.ts';

/** JSON with sorted keys and no undefined, so the same value always hashes the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function sha256(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class Invalid extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Invalid';
  }
}

/** Checks a value against a schema and returns a copy holding only the described properties. */
export function check(schema: JsonSchema, value: unknown, path = 'arguments'): unknown {
  const fail = (what: string): never => { throw new Invalid(`${path} ${what}`); };
  switch (schema.type) {
    case 'string':
      if (typeof value !== 'string') return fail('must be text');
      if (value.length > 4000) return fail('is too long');
      if (schema.enum && !schema.enum.includes(value)) return fail(`must be one of ${schema.enum.join(', ')}`);
      return value;
    case 'integer':
      return Number.isSafeInteger(value) && (value as number) >= 0 ? value : fail('must be a whole number');
    case 'number':
      return Number.isFinite(value) ? value : fail('must be a number');
    case 'boolean':
      return typeof value === 'boolean' ? value : fail('must be true or false');
    case 'array':
      if (!Array.isArray(value)) return fail('must be a list');
      if (value.length > 50) return fail('has too many entries');
      return value.map((v, i) => check(schema.items!, v, `${path}[${i}]`));
    default: {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('must be an object');
      const input = value as Record<string, unknown>;
      if (!schema.properties) return input;
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(schema.properties)) {
        // Models often send "" or null for "not given".
        if (input[key] === undefined || input[key] === null || (input[key] === '' && !schema.required?.includes(key))) {
          if (schema.required?.includes(key)) throw new Invalid(`${path}.${key} is required`);
          continue;
        }
        out[key] = check(child, input[key], `${path}.${key}`);
      }
      return out;
    }
  }
}

/** What a schema cannot say about terms. Integrity only: whether they match the talk is the Judge's job. */
export function checkTerms(terms: Terms): Terms {
  if (!terms.title.trim()) throw new Invalid('terms.title is empty');
  if (!terms.payments.length && !terms.obligations.length) throw new Invalid('terms need at least one payment or obligation');
  for (const p of terms.payments) {
    if (p.rupees < 1) throw new Invalid('a payment needs a positive whole number of rupees');
    if (p.from === p.to) throw new Invalid('a payment cannot be to the person who pays');
  }
  for (const item of [...terms.payments, ...terms.obligations]) {
    if (item.dueDate !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) || Number.isNaN(Date.parse(item.dueDate)))) {
      throw new Invalid('dueDate must be a real date written YYYY-MM-DD');
    }
  }
  return terms;
}

const INDIA_OFFSET_MS = 330 * 60_000;

/** The clock in India, where the deals are spoken: UTC+5:30 all year. The AI is given dates this way. */
export const indiaTime = (at: string | Date): string =>
  new Date(new Date(at).getTime() + INDIA_OFFSET_MS).toISOString().replace('Z', '+05:30');
export const indiaDate = (at: string | Date): string => indiaTime(at).slice(0, 10);

export const termsHash = (terms: Terms): Promise<string> => sha256(canonical(terms));
