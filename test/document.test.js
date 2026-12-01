import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { crc32, zip } from '../src/zip.js';
import { tmpDir } from './helpers.js';

const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40, 7)]);
const sha = (b) => createHash('sha256').update(b).digest('hex');

/** Reads a stored zip back: [{ name, data }]. Checks every CRC. */
function unzip(buf) {
  const out = [];
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const crc = buf.readUInt32LE(p + 16); const size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28); const off = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(start, start + size);
    assert.equal(crc32(data), crc, `crc of ${name}`);
    out.push({ name, data });
    p += 46 + nlen;
  }
  return out;
}

test('the zip writer round-trips names and bytes, including non-ASCII', () => {
  const files = [{ name: 'a.txt', data: 'hello' }, { name: 'अ/b.bin', data: Buffer.from([0, 1, 2, 255]) }];
  const back = unzip(zip(files));
  assert.deepEqual(back.map((f) => f.name), ['a.txt', 'अ/b.bin']);
  assert.equal(back[0].data.toString(), 'hello');
  assert.deepEqual([...back[1].data], [0, 1, 2, 255]);
});

test('the deal document and bundle: terms in each language, the recording, the seal, and a hash list that checks out', async () => {
  const config = loadConfig({ DATA_DIR: tmpDir() });
  const server = createApp({ config, now: () => new Date('2026-12-01T10:00:00Z') }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, who) => {
    const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.person.id}.${who.key}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, type: res.headers.get('content-type'), disp: res.headers.get('content-disposition'), buf: Buffer.from(await res.arrayBuffer()) };
  };
  const post = async (p, body, who) => JSON.parse((await call('POST', p, body, who)).buf.toString());
  try {
    const A = await post('/api/people', { name: 'Ramesh', lang: 'hi' });
    const B = await post('/api/people', { name: 'Meera', lang: 'en' });
    await call('POST', '/api/connect', { to: A.person.id }, B);
    const C = await post('/api/people', { name: 'Suresh', lang: 'en' });
    const d = await post('/api/deals', { with: B.person.id, consent: true, strictness: 'casual' }, A);
    await post(`/api/deals/${d.id}/statement`, { text: 'Main Meera ko 5000 dunga, 30 din mein', via: 'text', audio: WAV.toString('base64'), mime: 'audio/wav' }, A);

    // Before it is sealed the page says so.
    let page = (await call('GET', `/api/deals/${d.id}/document`, null, A)).buf.toString();
    assert.match(page, /NOT SEALED YET/);

    await post(`/api/deals/${d.id}/send`, {}, A);
    await post(`/api/deals/${d.id}/approve`, {}, B);

    const doc = await call('GET', `/api/deals/${d.id}/document`, null, B);
    assert.match(doc.type, /text\/html/);
    assert.match(doc.disp, /gawah-deal-/);
    page = doc.buf.toString();
    assert.match(page, /SEALED · record #\d+ · version 1\.0\.0/);
    assert.match(page, /उधार ₹5,000/); // Ramesh's language
    assert.match(page, /Credit ₹5,000 \(Ramesh gave, Meera pays back\), due in 30 days/); // Meera's language, and English
    assert.match(page, /picked by Ramesh/); // the host picked the level
    assert.match(page, /not a contract/);
    assert.ok(page.includes(sha(WAV))); // the recording is listed by its hash
    assert.ok(!page.includes('<audio')); // no players outside the bundle

    // The bundle holds the page with players, the recording, and hashes that match.
    const z = await call('GET', `/api/deals/${d.id}/bundle`, null, A);
    assert.equal(z.type, 'application/zip');
    const files = Object.fromEntries(unzip(z.buf).map((f) => [f.name, f.data]));
    assert.ok(files[`audio/${sha(WAV)}.wav`]?.equals(WAV));
    assert.match(files[`gawah-deal-${d.id}.html`].toString(), new RegExp(`<audio controls[^>]+audio/${sha(WAV)}\\.wav`));
    for (const line of files['SHA256SUMS.txt'].toString().trim().split('\n')) {
      const [hash, name] = line.split(/\s{2}/);
      assert.equal(sha(files[name]), hash, name);
    }
    assert.ok(files['evidence.json'] && files['READ-ME.txt']);

    // The earlier-deals list points back to this deal, so its document can be opened later.
    const hist = JSON.parse((await call('GET', `/api/contacts/${A.person.id}`, null, B)).buf.toString()).history;
    assert.equal(hist[0].dealId, d.id);

    // Only the two people can have it.
    assert.equal((await call('GET', `/api/deals/${d.id}/document`, null, C)).status, 403);
    assert.equal((await call('GET', `/api/deals/${d.id}/bundle`, null, C)).status, 403);
    assert.equal((await call('GET', `/api/deals/${d.id}/bundle`)).status, 401);
  } finally { server.close(); }
});
