import { ALL_LANGUAGES } from '../../src/langs.js';
export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data;
}

export const langName = (l) => ALL_LANGUAGES[l]?.native ?? 'English';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
