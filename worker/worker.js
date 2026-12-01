import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { sqlStorage } from '../src/storage.js';
import { routeOf } from './route.js';

// Two things run here, both the same Express app as the repo.
//
//   GawahDemo  the public copy. DEMO_ONLY is on, nobody can start a real deal, and state is in memory,
//              so it resets. Nothing real is stored.
//   GawahRoom  a private live room. Only a room code that the owner put in the LIVE_ROOMS secret opens
//              one. State lives in that room's own SQLite database (not shared with any other room),
//              and the whole room is wiped when it expires. Real voices can be recorded here, with the
//              consent step the app already asks for.
//   playground gawah.vkrishna04.me/playground/<id>: a GawahRoom run in playground mode. Demo-only like the
//              public copy (nobody can start a real deal, no provider keys are used, Live voice is off),
//              but with its own state, shareable by a small link, and gone after PLAYGROUND_TTL_DAYS
//              (default 3, at most 7). Anyone with the id can use it, so nothing real should go in.

// Each Durable Object instance builds its own app on its own port, so two rooms never share state.
let nextPort = 8080;
const serve = (app) => {
  const port = nextPort++;
  app.listen(port);
  return httpServerHandler({ port });
};

export class GawahDemo extends DurableObject {
  #handler;
  fetch(request) {
    if (!this.#handler) this.#handler = serve(createApp({ config: loadConfig({ DEMO_ONLY: 'true', DATA_DIR: '/tmp/gawah', AI_MODE: 'off' }) }));
    return this.#handler.fetch(request, this.env, this.ctx);
  }
}

const DAY = 86_400_000;
const json = (body, status) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export class GawahRoom extends DurableObject {
  #handler;
  #storage;

  #playground = false;

  #ttlMs() {
    if (this.#playground) return Math.min(Math.max(Number(this.env.PLAYGROUND_TTL_DAYS ?? 3), 1), 7) * DAY;
    const days = Number(this.env.ROOM_TTL_DAYS ?? 7);
    return Math.min(Math.max(days, 1), 30) * DAY;
  }
  #maxBytes() {
    if (this.#playground) return 10_000_000;
    return Math.max(Number(this.env.ROOM_MAX_MB ?? 50), 5) * 1_000_000;
  }

  async fetch(request) {
    // Only the Worker below sets this header, after it has checked the id. A client's own copy is removed there.
    this.#playground = request.headers.get('x-gawah-mode') === 'playground';
    const kv = this.ctx.storage;
    if (await kv.get('expired')) return json({ error: 'This room has expired and its recordings were deleted.' }, 410);
    if (!(await kv.get('createdAt'))) {
      const at = Date.now();
      await kv.put('createdAt', at);
      await kv.setAlarm(at + this.#ttlMs());
    }
    if (!this.#handler) {
      this.#storage = sqlStorage(kv.sql);
      const config = loadConfig(this.#playground
        ? { DATA_DIR: '/tmp/room', AI_MODE: 'off', DEMO_ONLY: 'true' } // no keys, no real deals
        : {
          DATA_DIR: '/tmp/room', AI_MODE: 'off',
          // Provider keys are optional secrets. Without them the phone's own speech and typing are used.
          ...(this.env.GEMINI_API_KEYS ? { GEMINI_API_KEYS: this.env.GEMINI_API_KEYS, AI_PROVIDER: 'gemini' } : {}),
        });
      this.#handler = serve(createApp({ config, storage: this.#storage }));
    }
    if (request.method === 'POST' && this.#storage.bytes() > this.#maxBytes()) {
      return json({ error: 'This room is full. Start a new room.' }, 507);
    }
    return this.#handler.fetch(request, this.env, this.ctx);
  }

  /** The room's time is up: delete everything in it, and keep only a note that it expired. */
  async alarm() {
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put('expired', true);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    const route = routeOf({ pathname: url.pathname, room: request.headers.get('x-gawah-room'), liveRooms: env.LIVE_ROOMS });
    if (route.kind === 'redirect') return new Response(null, { status: 302, headers: { location: route.to, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    if (route.kind === 'invalid') return json({ error: 'That room code is not valid.' }, 403);
    if (route.kind === 'demo') return env.DEMO.get(env.DEMO.idFromName('demo')).fetch(request);
    const headers = new Headers(request.headers);
    headers.delete('x-gawah-mode');
    if (route.kind === 'playground') headers.set('x-gawah-mode', 'playground');
    return env.ROOM.get(env.ROOM.idFromName(route.name)).fetch(new Request(request, { headers }));
  },
};
