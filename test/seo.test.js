import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => fs.readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
const meta = (html, attr, name) => html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];

test('the page head carries a title, description, canonical link and share tags', () => {
  const html = read('web/index.html');
  assert.match(html, /<title>[^<]{10,70}<\/title>/);
  const desc = meta(html, 'name', 'description');
  assert.ok(desc && desc.length >= 70 && desc.length <= 160, `description length ${desc?.length}`);
  assert.match(html, /<link rel="canonical" href="https:\/\/gawah\.vkrishna04\.me\/">/);
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type']) assert.ok(meta(html, 'property', p), p);
  assert.equal(meta(html, 'name', 'twitter:card'), 'summary_large_image');
});

test('the description does not claim legal validity', () => {
  const html = read('web/index.html');
  assert.match(meta(html, 'name', 'description'), /not a legal contract/i);
  assert.doesNotMatch(html, /legally binding|court[- ]ready|guarantee/i);
});

test('structured data is valid JSON and points at the real site', () => {
  const html = read('web/index.html');
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'WebApplication');
  assert.equal(ld.url, 'https://gawah.vkrishna04.me/');
  assert.deepEqual(ld.inLanguage, ['hi', 'en']);
});

test('robots.txt, sitemap.xml and the share image exist, and the built page has the same head', () => {
  assert.match(read('web/public/robots.txt'), /Sitemap: https:\/\/gawah\.vkrishna04\.me\/sitemap\.xml/);
  assert.match(read('web/public/robots.txt'), /Disallow: \/api\//);
  assert.match(read('web/public/sitemap.xml'), /<loc>https:\/\/gawah\.vkrishna04\.me\/<\/loc>/);
  assert.ok(fs.statSync(fileURLToPath(new URL('../web/public/og.png', import.meta.url))).size > 5000);
  const built = read('public/index.html');
  assert.match(built, /rel="canonical" href="https:\/\/gawah\.vkrishna04\.me\/"/);
  assert.match(built, /og:image/);
});

test('the sitemap lists the front page and the demo stage', () => {
  const map = read('web/public/sitemap.xml');
  assert.match(map, /<loc>https:\/\/gawah\.vkrishna04\.me\/stage<\/loc>/);
});
