import { ALL_LANGUAGES } from '../../src/langs.js';
// One phone = one stored identity. Two frames on the stage get different `?dev=` names, so they
// behave as two separate phones even though they share a browser.
const q = new URLSearchParams(location.search);
export const DEV = q.get('dev') || 'main';
export const EMBED = q.get('embed') === '1';
// A private live room: the link carries ?room=<code>. It is remembered for this browser, sent with every
// request, and put in the code you show to the other person, so both phones land in the same room.
// /playground/<id> is a room too: a demo-only copy of its own, made by the Worker for that id.
const pg = /^\/playground\/([a-z0-9]{6,16})\/?$/i.exec(location.pathname);
export const PLAYGROUND = pg ? pg[1].toLowerCase() : null;
const roomFromUrl = q.get('room') || (PLAYGROUND ? `pg~${PLAYGROUND}` : null);
if (PLAYGROUND) { const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m); }
if (roomFromUrl) { try { localStorage.setItem('gawah.room', roomFromUrl); } catch { /* storage blocked */ } }
export const ROOM = roomFromUrl || (() => { try { return localStorage.getItem('gawah.room'); } catch { return null; } })() || null;
const roomHeader = ROOM ? { 'x-gawah-room': ROOM } : {};
const ME = `gawah.me.${ROOM ? `${ROOM.slice(0, 8)}.` : ''}${DEV}`;
const SET = `gawah.settings.${DEV}`;

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
export const loadMe = () => read(ME);
export const saveMe = (m) => localStorage.setItem(ME, JSON.stringify(m));
export const clearMe = () => { localStorage.removeItem(ME); localStorage.removeItem(SET); };
export const loadSettings = () => ({ stt: 'auto', voice: 'auto', ...(read(SET) ?? {}) });
export const saveSettings = (s) => localStorage.setItem(SET, JSON.stringify(s));

/** JSON call. `me` is {person, key}; without it the call is anonymous. */
export async function call(method, path, body, me) {
  const res = await fetch(path, {
    method,
    headers: { ...roomHeader, ...(body ? { 'content-type': 'application/json' } : {}), ...(me ? { authorization: `Bearer ${me.person.id}.${me.key}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) throw Object.assign(new Error(data?.error ?? `Request failed (${res.status})`), { status: res.status });
  return data;
}

/** Fetch a protected file (audio, brief) with the phone's key, as a Blob. */
export async function blobCall(method, path, body, me) {
  const res = await fetch(path, {
    method,
    headers: { ...roomHeader, ...(body ? { 'content-type': 'application/json' } : {}), authorization: `Bearer ${me.person.id}.${me.key}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { msg = (await res.json()).error ?? msg; } catch { /* not JSON */ }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return res.blob();
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const langName = (l) => ALL_LANGUAGES[l]?.native ?? 'English';
