import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { asciiDigits } from '../web/src/digits.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('numeric inputs normalize Unicode decimal digits and remove separators', () => {
  assert.equal(asciiDigits('७००'), '700'); // Devanagari
  assert.equal(asciiDigits('౭౦౦'), '700'); // Telugu
  assert.equal(asciiDigits('٧٠٠'), '700'); // Arabic-Indic
  assert.equal(asciiDigits('１２３'), '123'); // Fullwidth
  assert.equal(asciiDigits('₹ 7,00,500'), '700500');
  assert.equal(asciiDigits('no digits'), '');
});

test('clip playback toggles and contact polling clears recovered errors', () => {
  const dealScreen = fs.readFileSync(path.join(here, '../web/src/DealScreen.jsx'), 'utf8');
  assert.match(dealScreen, /audio\.current\?\.pause\(\)/);
  assert.match(dealScreen, /ctx\.t\(on \? 'stop' : 'play'\)/);
  const phoneApp = fs.readFileSync(path.join(here, '../web/src/PhoneApp.jsx'), 'utf8');
  assert.match(phoneApp, /setData\(d\); setErr\(''\)/);
});

test('service worker pre-caches the app shell and its built assets on install', () => {
  const sw = fs.readFileSync(path.join(here, '../web/public/sw.js'), 'utf8');
  const install = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.match(install, /fetch\(['"]\/app['"]\)/);
  assert.match(install, /cache\.put\(['"]\/app['"],\s*response\)/);
  assert.match(install, /assets/);
  assert.match(install, /cache\.put\(url,\s*asset\)/);
  assert.match(install, /cache\.put\(font,\s*fontResponse\)/);
});
