import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tmpDir } from './helpers.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => fs.readFileSync(here(p), 'utf8');

test('the OpenAPI file only lists routes the server really has', () => {
  const api = read('../docs/interop/openapi.yaml');
  const app = read('../src/app.js');
  const paths = [...api.matchAll(/^ {2}(\/[^\s:]*):\s*$/gm)].map((m) => m[1]);
  assert.ok(paths.length >= 15, 'the file lists the two-person flow');
  for (const p of paths) {
    const express = p.replace(/\{(\w+)\}/g, ':$1');
    assert.ok(app.includes(`'${express}'`), `${p} is in openapi.yaml but not in src/app.js`);
  }
});

test('the evidence JSON has every field its schema requires, and the hashes are the real ones', async () => {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who, raw) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return raw ? res : { status: res.status, body: await res.json() };
  };
  try {
    const A = (await call('POST', '/api/people', { name: 'Ramesh', lang: 'hi' })).body;
    const B = (await call('POST', '/api/people', { name: 'Meera', lang: 'en' })).body;
    await call('POST', '/api/connect', { to: A.person.id }, B);
    const d = (await call('POST', '/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A)).body;
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40, 5)]);
    await call('POST', `/api/deals/${d.id}/statement`, { text: 'Main Meera ko 5000 dunga, 30 din mein', via: 'text', audio: wav.toString('base64'), mime: 'audio/wav' }, A);
    await call('POST', `/api/deals/${d.id}/send`, {}, A);
    await call('POST', `/api/deals/${d.id}/approve`, { via: 'tap' }, B);

    const res = await call('GET', `/api/deals/${d.id}/evidence?format=json`, null, B, true);
    assert.match(res.headers.get('content-type'), /application\/json/);
    const pack = await res.json();
    const schema = JSON.parse(read('../docs/interop/evidence.schema.json'));
    for (const key of schema.required) assert.ok(key in pack, `evidence JSON is missing "${key}"`);
    assert.equal(pack.schema, 'gawah.evidence/1');
    assert.equal(pack.recordings[0].sha256, createHash('sha256').update(wav).digest('hex'));
    assert.match(pack.record.hash, /^[0-9a-f]{64}$/);

    // The default is still the readable Markdown pack, and a stranger gets neither.
    assert.match((await call('GET', `/api/deals/${d.id}/evidence`, null, B, true)).headers.get('content-type'), /markdown/);
    const C = (await call('POST', '/api/people', { name: 'Suresh', lang: 'en' })).body;
    assert.equal((await call('GET', `/api/deals/${d.id}/evidence?format=json`, null, C)).status, 403);
  } finally { server.close(); }
});

test('the app can be installed: manifest, icons and a service worker that never keeps deals', () => {
  const m = JSON.parse(read('../web/public/manifest.webmanifest'));
  assert.equal(m.start_url, '/app');
  assert.equal(m.display, 'standalone');
  assert.ok(m.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(fs.existsSync(here(`../web/public${i.src}`)), `${i.src} exists`);
  assert.ok(fs.existsSync(here('../public/manifest.webmanifest')), 'the built copy is committed too');
  assert.ok(fs.existsSync(here('../public/sw.js')));
  const sw = read('../web/public/sw.js');
  assert.match(sw, /startsWith\('\/api\/'\)/); // /api is never cached
  assert.match(sw, /demo-audio/);
  assert.doesNotMatch(sw, /cache\.put\([^)]*api/i);
  assert.match(read('../web/index.html'), /rel="manifest"/);
});
