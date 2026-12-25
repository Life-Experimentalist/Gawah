import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { test } from 'node:test';
import { SITE_URL, privateHead, publicHead } from '../src/client/site.ts';

const pub = (name: string): string => new URL(`../public/${name}`, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const text = (name: string): string => readFileSync(pub(name), 'utf8');

test('the manifest is installable: names, standalone display and real icon files', () => {
  const m = JSON.parse(text('manifest.webmanifest'));
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.start_url && m.theme_color && m.background_color);
  const sizes = new Set<string>();
  for (const icon of m.icons) {
    assert.ok(existsSync(pub(icon.src.replace(/^\//, ''))), `${icon.src} exists`);
    sizes.add(`${icon.sizes}:${icon.purpose ?? 'any'}`);
  }
  assert.ok(sizes.has('192x192:any') && sizes.has('512x512:any'), 'any-purpose 192 and 512');
  assert.ok(sizes.has('192x192:maskable') && sizes.has('512x512:maskable'), 'maskable 192 and 512');
});

test('icons, social image and favicons exist and are not empty', () => {
  for (const f of ['favicon.ico', 'favicon.svg', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png', 'og-image.png', 'safari-pinned-tab.svg', 'offline.html']) {
    assert.ok(statSync(pub(f)).size > 100, f);
  }
});

test('robots.txt keeps private paths out and points to the sitemap; the sitemap lists only public pages', () => {
  const robots = text('robots.txt');
  for (const path of ['/api/', '/d/', '/join/', '/mcp']) assert.match(robots, new RegExp(`Disallow: ${path}`));
  assert.match(robots, new RegExp(`Sitemap: ${SITE_URL}/sitemap.xml`));
  const sitemap = text('sitemap.xml');
  assert.match(sitemap, new RegExp(`<loc>${SITE_URL}/</loc>`));
  assert.doesNotMatch(sitemap, /\/d\/|\/join\/|\/api\//);
});

test('public pages get an absolute canonical and are indexable; private pages are noindex with no canonical', () => {
  const pubHead = publicHead('/legal', 'Privacy | Gawah');
  assert.deepEqual(pubHead.links, [{ rel: 'canonical', href: `${SITE_URL}/legal` }]);
  assert.ok(pubHead.meta.some((m) => 'name' in m && m.name === 'robots' && /^index/.test(m.content)));
  const priv = privateHead('A deal') as unknown as { meta: Array<Record<string, string>>; links?: unknown };
  assert.ok(priv.meta.some((m) => m.name === 'robots' && /noindex/.test(m.content)));
  assert.equal(priv.links, undefined);
});

test('the service worker never caches deals, invites, the API or the voice endpoint', () => {
  const src = text('sw.js');
  const line = src.split('\n').find((l) => l.startsWith('const PRIVATE'));
  assert.ok(line);
  const re = new RegExp(line.slice(line.indexOf('/'), line.lastIndexOf('/')).slice(1));
  for (const p of ['/api/deals', '/mcp', '/health', '/d/abc', '/join/CODE', '/d']) assert.ok(re.test(p), p);
  for (const p of ['/', '/legal', '/assets/app.js', '/icon-192.png']) assert.ok(!re.test(p), p);
});
