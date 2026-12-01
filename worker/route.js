// Which Durable Object a request goes to. Plain code, so it can be tested without a Worker.
//
//   /playground          -> redirect to a new small random link, /playground/<id>
//   x-gawah-room: pg~<id> -> a playground: its own demo-only copy with its own short life
//   x-gawah-room: <code>  -> a private live room, only if the owner listed that code in LIVE_ROOMS
//   anything else         -> the public demo

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes: no 0/o, 1/l/i
export const PLAYGROUND_ID = /^[a-z0-9]{6,16}$/;

/** A small random id, from the platform's random numbers. */
export function newPlaygroundId(random = (n) => crypto.getRandomValues(new Uint8Array(n)), length = 8) {
  return [...random(length)].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}

/**
 * @param {{pathname:string, room:string|null, liveRooms?:string}} x
 * @returns {{kind:'redirect', to:string}|{kind:'playground', name:string}|{kind:'room', name:string}|{kind:'demo'}|{kind:'invalid'}}
 */
export function routeOf({ pathname, room, liveRooms = '' }, makeId = newPlaygroundId) {
  if (pathname === '/playground' || pathname === '/playground/') return { kind: 'redirect', to: `/playground/${makeId()}` };
  if (!room) return { kind: 'demo' };
  const pg = /^pg~(.+)$/.exec(room);
  if (pg) return PLAYGROUND_ID.test(pg[1]) ? { kind: 'playground', name: `pg:${pg[1]}` } : { kind: 'invalid' };
  const allowed = String(liveRooms).split(',').map((s) => s.trim()).filter((s) => s.length >= 16);
  return allowed.includes(room) ? { kind: 'room', name: room } : { kind: 'invalid' };
}
