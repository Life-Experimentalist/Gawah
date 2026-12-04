// Authorised calls to Google Cloud REST APIs, and their errors.

export class GoogleError extends Error {
  http: number;
  /** The canonical status, for example "ALREADY_EXISTS". "" when the body named none. */
  status: string;

  constructor(message: string, http: number, status: string) {
    super(message);
    this.name = 'GoogleError';
    this.http = http;
    this.status = status;
  }
}

export interface CallOptions {
  fetch: typeof fetch;
  getAccessToken: () => Promise<string>;
  timeoutMs?: number;
}

export type Call = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer> }) => Promise<Response>;

export function createCall({ fetch: send, getAccessToken, timeoutMs = 15_000 }: CallOptions): Call {
  return async (url, init = {}) => send(url, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${await getAccessToken()}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export async function googleError(what: string, response: Response): Promise<GoogleError> {
  const body = (await response.json().catch(() => undefined)) as unknown;
  // Streaming methods such as runQuery wrap the error in a list.
  const error = ((Array.isArray(body) ? body[0] : body) as { error?: { status?: string; message?: string } } | undefined)?.error;
  const detail = [`HTTP ${response.status}`, error?.status, error?.message].filter(Boolean).join(' ').slice(0, 300);
  return new GoogleError(`${what} failed: ${detail}`, response.status, error?.status ?? '');
}
