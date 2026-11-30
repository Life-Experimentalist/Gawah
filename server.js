import { loadConfig } from './src/config.js';
import { createApp } from './src/app.js';

const config = loadConfig();
createApp({ config }).listen(config.port, () => {
  console.log(`Gawah running at http://localhost:${config.port}`);
  console.log(`Data folder: ${config.dataDir}`);
  console.log(`AI mode: ${config.aiMode}${config.aiMode === 'off' ? ' (rules only)' : ` (Gemini fallback, ${config.geminiModel})`}`);
});
