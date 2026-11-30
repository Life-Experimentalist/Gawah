// Stand-in for iconv-lite on Workers: the demo only receives UTF-8 JSON.
const ok = (e) => /^utf-?8$/i.test(String(e));
export function encodingExists(enc) { return ok(enc); }
export function getDecoder(enc) {
  if (!ok(enc)) throw Object.assign(new Error('Only UTF-8 is supported'), { status: 415 });
  const d = new TextDecoder('utf-8');
  return { write: (buf) => d.decode(buf, { stream: true }), end: () => d.decode() };
}
export function decode(buf, enc) {
  if (!ok(enc)) throw Object.assign(new Error('Only UTF-8 is supported'), { status: 415 });
  return new TextDecoder('utf-8').decode(buf);
}
export function encode(str) { return Buffer.from(String(str), 'utf8'); }
export default { encodingExists, getDecoder, decode, encode };
