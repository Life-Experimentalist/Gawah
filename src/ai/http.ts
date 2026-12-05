// Shared by the Gemini REST callers: a time limit, and error text that can never carry a secret.

export interface HttpReply {
  status: number;
  /** Parsed JSON, or undefined when the body was not JSON. */
  body: unknown;
}

/** Throws on a network failure, when "dropped" fires or when the time limit passes, also while the body is arriving. */
export async function postJson(
  send: typeof fetch, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number, dropped?: AbortSignal,
): Promise<HttpReply> {
  const limit = AbortSignal.timeout(timeoutMs);
  const response = await send(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: dropped ? AbortSignal.any([limit, dropped]) : limit,
  });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: undefined };
  }
}

export function scrub(text: string, secrets: string[]): string {
  return secrets.filter(Boolean).reduce((out, secret) => out.split(secret).join('[secret]'), text).slice(0, 300);
}

export function describeStatus(reply: HttpReply, secrets: string[]): string {
  const error = (reply.body as { error?: { status?: string; message?: string } } | undefined)?.error;
  return scrub([`HTTP ${reply.status}`, error?.status, error?.message].filter(Boolean).join(' '), secrets);
}

export function describeThrown(error: unknown, timeoutMs: number, secrets: string[]): string {
  const { name, message } = error as Error;
  return name === 'TimeoutError' ? `no answer within ${timeoutMs} ms` : scrub(`request failed: ${message}`, secrets);
}
