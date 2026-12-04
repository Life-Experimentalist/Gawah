// What the route files call.

import { app } from './app.ts';
import { handle } from './http.ts';
import { handleMcp } from './mcp.ts';

type Context = { request: Request };

const every = (run: (context: Context) => Promise<Response>) => ({ GET: run, POST: run, PUT: run, PATCH: run, DELETE: run, OPTIONS: run, HEAD: run });

// Every method is claimed, or the framework answers the others with an HTML page.
export const api = every(({ request }) => handle(request, app()));
export const mcp = every(({ request }) => handleMcp(request, app()));
