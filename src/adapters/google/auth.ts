// The access token of the service account Cloud Run (or any Google Cloud machine) runs as, from
// the metadata server. It is kept until shortly before it expires.

const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const EARLY_MS = 60_000;

export interface MetadataTokenOptions {
  fetch?: typeof fetch;
  /** Milliseconds since 1970. */
  now?: () => number;
  timeoutMs?: number;
}

export function createMetadataToken(options: MetadataTokenOptions = {}): () => Promise<string> {
  const send = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  let cached: { token: string; until: number } | undefined;
  let pending: Promise<string> | undefined;

  async function read(): Promise<string> {
    const asked = now();
    const response = await send(TOKEN_URL, {
      headers: { 'Metadata-Flavor': 'Google' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 5_000),
    });
    if (!response.ok) throw new Error(`The metadata server gave no token: HTTP ${response.status}`);
    const { access_token: token, expires_in: seconds } = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!token || !seconds) throw new Error('The metadata server answered without a token');
    cached = { token, until: asked + seconds * 1000 - EARLY_MS };
    return token;
  }

  return async () => {
    if (cached && now() < cached.until) return cached.token;
    // Requests that arrive together share one fetch.
    pending ??= read().finally(() => { pending = undefined; });
    return pending;
  };
}
