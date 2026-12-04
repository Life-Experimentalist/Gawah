import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMetadataToken } from '../src/adapters/google/auth.ts';

function metadata(status = 200) {
  const seen: Record<string, string>[] = [];
  const send = (async (url: string, init: RequestInit) => {
    assert.ok(url.startsWith('http://metadata.google.internal/computeMetadata/v1/'));
    seen.push(init.headers as Record<string, string>);
    return new Response(JSON.stringify({ access_token: `tok-${seen.length}`, expires_in: 3600 }), { status });
  }) as typeof fetch;
  return { send, seen };
}

test('the token is shared, kept, and renewed a minute before it ends', async () => {
  const { send, seen } = metadata();
  let at = 1_000_000;
  const token = createMetadataToken({ fetch: send, now: () => at });
  assert.deepEqual(await Promise.all([token(), token()]), ['tok-1', 'tok-1']);
  at += 3_539_000;
  assert.equal(await token(), 'tok-1');
  at += 2_000;
  assert.equal(await token(), 'tok-2');
  assert.equal(seen.length, 2);
  assert.equal(seen[0]!['Metadata-Flavor'], 'Google');
});

test('a failure is not kept', async () => {
  let fail = true;
  const working = metadata();
  const token = createMetadataToken({
    fetch: (async (url: string, init: RequestInit) => (fail ? new Response('no', { status: 500 }) : working.send(url, init))) as typeof fetch,
  });
  await assert.rejects(token(), /HTTP 500/);
  fail = false;
  assert.equal(await token(), 'tok-1');
});
