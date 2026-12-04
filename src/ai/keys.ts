// Gemini API keys come from GEMINI_API_KEYS (or GEMINI_API_KEY), and on a laptop also from the
// file named by GEMINI_KEYS_FILE. Nothing here prints a key.

import { readFileSync } from 'node:fs';

export function readGeminiKeys(env: Record<string, string | undefined>): string[] {
  let fromFile = '';
  if (env.GEMINI_KEYS_FILE) {
    try {
      fromFile = readFileSync(env.GEMINI_KEYS_FILE, 'utf8');
    } catch {
      throw new Error('GEMINI_KEYS_FILE could not be read');
    }
  }
  const all = `${env.GEMINI_API_KEYS ?? env.GEMINI_API_KEY ?? ''},${fromFile}`.split(/[\s,;]+/);
  return [...new Set(all.filter(Boolean))];
}
