// Small helpers for reading requests and writing answers.

import { Invalid } from '../core/util.ts';

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

export const fail = (status: number, code: string, message: string, headers?: Record<string, string>): Response =>
  json({ ok: false, code, message }, status, headers);

/** Reads a body, giving up as soon as it passes the limit. */
export async function readBytes(request: Request, max: number): Promise<Uint8Array> {
  const tooBig = () => new Invalid('the request is too large');
  if (Number(request.headers.get('content-length') ?? 0) > max) throw tooBig();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of request.body ?? []) {
    total += chunk.length;
    if (total > max) throw tooBig();
    chunks.push(chunk);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** A JSON object body. An empty body counts as {}. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const raw = new TextDecoder().decode(await readBytes(request, 128 * 1024));
  if (!raw) return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Invalid('the body is not JSON');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Invalid('the body must be a JSON object');
  return value as Record<string, unknown>;
}
