import test from 'node:test';
import assert from 'node:assert/strict';
import { routeOf, newPlaygroundId, PLAYGROUND_ID } from '../worker/route.js';

const LIVE = 'abcdefghijklmnop1234,short';

test('playground: /playground makes a new small random link', () => {
  const r = routeOf({ pathname: '/playground', room: null }, () => 'k3m9x2qa');
  assert.deepEqual(r, { kind: 'redirect', to: '/playground/k3m9x2qa' });
  const id = newPlaygroundId();
  assert.match(id, PLAYGROUND_ID);
  assert.equal(id.length, 8);
  assert.notEqual(newPlaygroundId(), newPlaygroundId());
  assert.doesNotMatch(newPlaygroundId(() => new Uint8Array(200).map((_, i) => i), 200), /[01lio]/);
});

test('playground: only a well-formed id gets its own copy, and a room code is never taken for one', () => {
  assert.deepEqual(routeOf({ pathname: '/api/me', room: 'pg~k3m9x2qa' }), { kind: 'playground', name: 'pg:k3m9x2qa' });
  assert.equal(routeOf({ pathname: '/api/me', room: 'pg~x' }).kind, 'invalid');
  assert.equal(routeOf({ pathname: '/api/me', room: 'pg~../../etc' }).kind, 'invalid');
  assert.equal(routeOf({ pathname: '/api/me', room: 'pg~' + 'a'.repeat(40) }).kind, 'invalid');
  // A playground and a private room can never be the same object, even with the same text.
  assert.notEqual(routeOf({ pathname: '/', room: 'pg~k3m9x2qa' }).name, routeOf({ pathname: '/', room: 'k3m9x2qa', liveRooms: 'k3m9x2qa' }).name);
});

test('rooms and the public copy are unchanged', () => {
  assert.deepEqual(routeOf({ pathname: '/api/me', room: null }), { kind: 'demo' });
  assert.deepEqual(routeOf({ pathname: '/api/me', room: 'abcdefghijklmnop1234', liveRooms: LIVE }), { kind: 'room', name: 'abcdefghijklmnop1234' });
  assert.equal(routeOf({ pathname: '/api/me', room: 'abcdefghijklmnop9999', liveRooms: LIVE }).kind, 'invalid');
  assert.equal(routeOf({ pathname: '/api/me', room: 'short', liveRooms: LIVE }).kind, 'invalid'); // too short to be a room code
});
