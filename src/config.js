import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const num = (v, d) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export function loadConfig(env = process.env) {
  // Keys come from GEMINI_API_KEYS (comma separated) and/or GEMINI_KEYS_FILE (one per line, or comma separated).
  // The file keeps them out of the environment and out of compose files; docker-compose.keys.yml mounts one.
  let fromFile = '';
  if (env.GEMINI_KEYS_FILE) { try { fromFile = fs.readFileSync(env.GEMINI_KEYS_FILE, 'utf8'); } catch { /* unreadable file: run without those keys */ } }
  const keys = [...new Set(`${env.GEMINI_API_KEYS ?? env.GEMINI_API_KEY ?? ''},${fromFile}`
    .split(/[\s,;]+/)
    .map((k) => k.trim())
    .filter(Boolean))];
  return {
    port: num(env.PORT, 3000),
    // fileURLToPath, not URL.pathname: on Windows the latter gives "/V:/Code/..." and mkdir fails.
    dataDir: env.DATA_DIR ? path.resolve(env.DATA_DIR) : fileURLToPath(new URL('../data/', import.meta.url)),
    // A public copy has no login, so it only plays the labelled demos. Set DEMO_ONLY=true when hosting.
    demoOnly: String(env.DEMO_ONLY ?? '').toLowerCase() === 'true',
    versioning: env.VERSIONING === 'legal' ? 'legal' : 'semver',
    aiMode: env.AI_MODE === 'assist' && keys.length ? 'assist' : 'off',
    geminiApiKey: keys[0] ?? null,
    geminiKeys: keys,
    geminiModel: env.GEMINI_MODEL || 'gemini-3.5-flash-lite', // the busiest alias (gemini-flash-latest) answered 503 in real use; Flash-Lite is enough for translate and summarise
    // Optional cloud providers. All off without keys; the app works with none.
    // Speech to text tries the transcription model first (Interactions API), then this one as a fallback.
    geminiTranscribeModel: env.GEMINI_TRANSCRIBE_MODEL ?? 'gemini-3.5-transcribe',
    geminiSttModel: env.GEMINI_STT_MODEL || env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    // The Live voice model. gemini-3.8-live is Google's default low-latency voice model.
    geminiLiveModel: env.GEMINI_LIVE_MODEL || 'gemini-3.8-live',
    geminiTtsModel: env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts',
    geminiVoice: env.GEMINI_VOICE || 'Kore',
    wisprApiKey: String(env.WISPR_API_KEY ?? '').trim() || null,
    anthropicApiKey: String(env.ANTHROPIC_API_KEY ?? '').trim() || null,
    anthropicModel: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    anthropicVersion: env.ANTHROPIC_VERSION || '2023-06-01',
    // A public demo copy keeps providers off so nobody can spend your keys. Set PROVIDERS_IN_DEMO=true to allow.
    providersInDemo: String(env.PROVIDERS_IN_DEMO ?? '').toLowerCase() === 'true',
    // AI_PROVIDER=gemini runs every model task on Gemini alone. Each of the three below can still be set on its own.
    sttProvider: env.STT_PROVIDER || env.AI_PROVIDER || 'auto',
    llmProvider: env.LLM_PROVIDER || env.AI_PROVIDER || 'auto',
    ttsProvider: env.TTS_PROVIDER || env.AI_PROVIDER || 'auto',
    // The strictness level a new deal starts with: casual, standard or important.
    defaultStrictness: ['casual', 'standard', 'important'].includes(env.DEFAULT_STRICTNESS) ? env.DEFAULT_STRICTNESS : 'standard',
    policy: {
      minConfidence: num(env.MIN_CONFIDENCE, 0.7),
      maxRetries: num(env.MAX_RETRIES, 2),
      voiceRequiredAbove: num(env.VOICE_REQUIRED_ABOVE, 500),
      escalateAbove: num(env.ESCALATE_ABOVE, 500000),
      // When the details raise a deal to a stricter level on their own (src/escalation.js). My starting values: change them for your users.
      escalateStandardFrom: num(env.ESCALATE_STANDARD_FROM, 10000),
      escalateImportantFrom: num(env.ESCALATE_IMPORTANT_FROM, 100000),
      escalateDueDays: num(env.ESCALATE_DUE_DAYS, 30),
      escalateDueDaysImportant: num(env.ESCALATE_DUE_DAYS_IMPORTANT, 180),
    },
  };
}
