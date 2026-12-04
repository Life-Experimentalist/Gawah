// Everything the server reads from the environment, in one place.

export interface Config {
  production: boolean;
  ai: 'gemini' | 'fake';
  store: 'memory' | 'google';
  /** Asked for at sign-up. In production, sign-up is closed without it. */
  accessCode: string;
  /** A static operator credential for MCP. It can audit the ledger and nothing else. */
  mcpToken: string;
  /** OAuth client id whose Google access tokens MCP accepts. */
  mcpClientId: string;
  /** Google account email to the person it may act for through MCP. "" means audit only. */
  mcpAccounts: Record<string, string>;
}

type Env = Record<string, string | undefined>;

function choice<T extends string>(env: Env, name: string, options: readonly T[], fallback: T): T {
  const value = env[name]?.trim();
  if (!value) return fallback;
  if (!options.includes(value as T)) throw new Error(`${name} must be one of ${options.join(', ')}`);
  return value as T;
}

/** "a@x.com,b@y.com=p_123" */
function accounts(list: string): Record<string, string> {
  const pairs = list.split(',').map((entry) => entry.split('=').map((part) => part.trim()));
  return Object.fromEntries(pairs.filter(([email]) => email).map(([email, person]) => [email.toLowerCase(), person ?? '']));
}

export function readConfig(env: Env): Config {
  // Cloud Run sets K_SERVICE.
  const production = env.NODE_ENV === 'production' || Boolean(env.K_SERVICE);
  return {
    production,
    ai: choice(env, 'AI_PROVIDER', ['gemini', 'fake'], production ? 'gemini' : 'fake'),
    store: choice(env, 'STORE', ['memory', 'google'], production ? 'google' : 'memory'),
    accessCode: env.ACCESS_CODE?.trim() ?? '',
    mcpToken: env.MCP_TOKEN?.trim() ?? '',
    mcpClientId: env.MCP_GOOGLE_CLIENT_ID?.trim() ?? '',
    mcpAccounts: accounts(env.MCP_ALLOWED_EMAILS ?? ''),
  };
}
