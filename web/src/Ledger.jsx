import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Input, Surface, Table, Tabs, Text } from '@cloudflare/kumo';
import { ShieldCheck } from '@phosphor-icons/react';
import { describeTerm } from '../../src/messages.js';
import { api } from './api.js';

const FIELD = { amount: 'amount', dueInDays: 'days', daysWorked: 'days worked', quantity: 'quantity', term: 'term' };
const change = (c) => (c.field === 'term' ? (c.to ? `added ${c.to}` : `removed ${c.from}`) : `${FIELD[c.field]} ${c.from} → ${c.to}`);
const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

export default function Ledger() {
  const [scheme, setScheme] = useState('semver');
  const [records, setRecords] = useState(null);
  const [verify, setVerify] = useState(null);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [bal, setBal] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback((s) => api('GET', `/api/records?scheme=${s}`).then(setRecords).catch((e) => setErr(e.message)), []);
  useEffect(() => { api('GET', '/api/config').then((c) => { setScheme(c.versioning); load(c.versioning); }).catch(() => load('semver')); }, [load]);

  const showBalance = async () => {
    setErr('');
    try { setBal(await api('GET', `/api/balance?a=${encodeURIComponent(a.trim())}&b=${encodeURIComponent(b.trim())}`)); } catch (e) { setBal(null); setErr(e.message); }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 pt-8">
      <h1 className="text-2xl font-semibold tracking-tight">Ledger</h1>
      <p className="mt-1 max-w-2xl text-kumo-subtle">Filed records are sealed: they cannot be edited or deleted. A change is an amendment, which becomes a new version. The older version stays and is marked replaced.</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Tabs variant="segmented" size="sm" value={scheme} onValueChange={(v) => { setScheme(v); load(v); }} tabs={[{ value: 'semver', label: 'Plain (1.0.0, 2.0.0)' }, { value: 'legal', label: 'Legal (Original, Amendment 1)' }]} />
        <Button size="sm" variant="secondary" icon={<ShieldCheck />} onClick={() => api('GET', '/api/records/verify').then(setVerify)}>Check the chain</Button>
        {verify && <Badge variant={verify.ok ? 'success' : 'error'}>{verify.ok ? `Intact · ${verify.checked} record${verify.checked === 1 ? '' : 's'}` : `Broken at record #${verify.brokenAt}`}</Badge>}
      </div>

      <Surface className="mt-4 overflow-x-auto rounded-xl">
        {records && records.length === 0 ? <p className="p-6"><Text variant="secondary">Nothing filed yet. Play a deal on the first page.</Text></p> : (
          <Table>
            <Table.Header>
              <Table.Row><Table.Head>Record</Table.Head><Table.Head>Version</Table.Head><Table.Head>Terms</Table.Head><Table.Head>People</Table.Head><Table.Head>Seal</Table.Head></Table.Row>
            </Table.Header>
            <Table.Body>
              {(records ?? []).slice().reverse().map((r) => (
                <Table.Row key={r.id} className={r.latest ? '' : 'opacity-60'}>
                  <Table.Cell>#{r.id} <Badge variant={r.status === 'complete' ? 'success' : 'error'}>{r.status}</Badge>{r.demo && <> <Badge variant="outline">demo</Badge></>}</Table.Cell>
                  <Table.Cell><Badge variant="info">{r.label}</Badge>{!r.latest && <> <Badge variant="neutral">replaced</Badge></>}</Table.Cell>
                  <Table.Cell>
                    {r.terms.map((t) => describeTerm(t, 'en')).join('; ')}
                    {r.changes && <div className="text-xs text-kumo-subtle">Changed from #{r.supersedes}: {r.changes.map(change).join(', ')} ({r.bump})</div>}
                  </Table.Cell>
                  <Table.Cell>{r.parties.map((p) => p.name).join(' · ')}<div className="text-xs text-kumo-subtle">{new Date(r.createdAt).toLocaleString()}</div></Table.Cell>
                  <Table.Cell><code className="text-xs">{r.hash.slice(0, 10)}</code></Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Surface>

      <h2 className="mt-8 text-lg font-semibold">Balance for a worker</h2>
      <p className="text-sm text-kumo-subtle">Days × rate + materials − advances, from the newest version of each filed deal that everyone confirmed.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Input aria-label="Worker name" placeholder="Worker name" value={a} onChange={(e) => setA(e.target.value)} />
        <Input aria-label="Household name" placeholder="Household name" value={b} onChange={(e) => setB(e.target.value)} />
        <Button variant="primary" onClick={showBalance} disabled={!a.trim() || !b.trim()}>Show</Button>
      </div>
      {err && <p role="alert" className="mt-2 text-sm text-kumo-danger">{err}</p>}
      {bal && (
        <Surface className="mt-3 max-w-md rounded-xl p-4">
          <Table>
            <Table.Body>
              {bal.lines.map((l) => <Table.Row key={l.label}><Table.Cell>{l.label}{l.records.length ? ` (from #${l.records.join(', #')})` : ''}</Table.Cell><Table.Cell>{l.label === 'days' ? l.amount : rs(l.amount)}</Table.Cell></Table.Row>)}
              <Table.Row><Table.Cell><strong>{bal.days} days × {rs(bal.rate)} = {rs(bal.wages)}; due</strong></Table.Cell><Table.Cell><strong>{rs(bal.due)}</strong></Table.Cell></Table.Row>
            </Table.Body>
          </Table>
        </Surface>
      )}
    </div>
  );
}
