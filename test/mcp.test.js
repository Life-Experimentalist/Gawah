import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { tmpDir } from './helpers.js';

async function withServer(fn) {
  const server = createApp({ config: loadConfig({ DATA_DIR: tmpDir(), DEMO_ONLY: 'true' }) }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const rpc = async (body) => { const r = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: r.status === 202 ? null : await r.json() }; };
  try { await fn(rpc, base); } finally { server.close(); }
}

test('MCP: an assistant can list the rules as tools and call them, with no data kept', async () => {
  await withServer(async (rpc, base) => {
    const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
    assert.equal(init.body.result.serverInfo.name, 'gawah-rules');
    assert.equal((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    const list = (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).body.result.tools;
    assert.deepEqual(list.map((t) => t.name).sort(), ['lawyer_check', 'read_terms', 'say_amount']);
    for (const t of list) assert.equal(t.inputSchema.type, 'object');
    const terms = (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'read_terms', arguments: { text: 'Ramesh ko dedh sau rupaye udhaar, 30 din mein' } } })).body.result;
    assert.equal(terms.isError, false);
    assert.equal(terms.structuredContent.terms[0].amount, 150);
    const lawyer = (await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'lawyer_check', arguments: { text: 'court mein case hai' } } })).body.result;
    assert.equal(lawyer.structuredContent.level, 'required');
    const fine = (await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'lawyer_check', arguments: { text: 'I will pay you 500 on Friday' } } })).body.result;
    assert.equal(fine.structuredContent.level, 'none');
    const bad = (await rpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'say_amount', arguments: { amount: -5 } } })).body.result;
    assert.equal(bad.isError, true);
    assert.equal((await rpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'nope' } })).body.error.code, -32602);
    assert.equal((await rpc({ jsonrpc: '2.0', id: 8, method: 'nothing' })).body.error.code, -32601);
    assert.equal((await fetch(base + '/mcp')).status, 405);
  });
});
