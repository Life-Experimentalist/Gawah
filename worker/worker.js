import { DurableObject } from 'cloudflare:workers';
import { httpServerHandler } from 'cloudflare:node';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';

// Demo-only copy of Gawah. The same Express app as the repo, with DEMO_ONLY on, so visitors can only
// play the labelled demos. State lives in memory inside one Durable Object; nothing real is stored.
let handler;
function getHandler() {
  if (!handler) {
    const config = loadConfig({ DEMO_ONLY: 'true', DATA_DIR: '/tmp/gawah', AI_MODE: 'off' });
    createApp({ config }).listen(8080);
    handler = httpServerHandler({ port: 8080 });
  }
  return handler;
}

export class GawahDemo extends DurableObject {
  fetch(request) {
    return getHandler().fetch(request, this.env, this.ctx);
  }
}

export default {
  fetch(request, env) {
    return env.DEMO.get(env.DEMO.idFromName('demo')).fetch(request);
  },
};
