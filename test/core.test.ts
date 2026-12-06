import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dispatch, type Via } from '../src/core/actions.ts';
import { verifyChain } from '../src/core/ledger.ts';
import { AiUnavailable, type AssessInput } from '../src/core/ports.ts';
import { addClip, authenticate, createDeal, createPerson, dealActivity, giveConsent, joinDeal, openDeal, readClip, signIn } from '../src/core/service.ts';
import type { ActionResult, PersonRef } from '../src/core/types.ts';
import { goodDraft, pair, testWorld, udhaar, wav, yes } from './helpers.ts';

type Pair = Awaited<ReturnType<typeof pair>>;

const act = (w: Pair, who: PersonRef, name: string, args: Record<string, unknown> = {}, via: Via = 'agent') =>
  dispatch(w.deps, who, name, { deal_id: w.dealId, ...args }, { via });

const okay = (result: ActionResult) => {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result as Record<string, any>;
};
const code = (result: ActionResult) => (result.ok ? 'ok' : result.code);

/** Draft, read back, and Krishna's spoken yes. Returns the terms hash. */
async function drafted(w: Pair, terms = udhaar) {
  const check = okay(await act(w, w.krishna, 'save_draft', { terms }));
  const clip = await w.clip(w.krishna, `yes ${check.terms_hash}`);
  okay(await act(w, w.krishna, 'save_draft', {
    terms, terms_hash: check.terms_hash, reply: { via: 'voice', clip: clip.sha256, transcript: 'haan', readback: 'read' },
  }));
  return check.terms_hash as string;
}

async function sealed(w: Pair) {
  const hash = await drafted(w);
  okay(await act(w, w.krishna, 'send_to_other'));
  const clip = await w.clip(w.komal, 'avunu');
  return okay(await act(w, w.komal, 'record_approval', { terms_hash: hash, reply: { via: 'voice', clip: clip.sha256, readback: 'read' } }));
}

test('a draft is checked, read back, approved, sent, approved and sealed', async () => {
  const w = await pair();
  okay(await act(w, w.krishna, 'add_statement', { text: '18000 ka maal, 45 din mein', via: 'voice' }));
  const result = await sealed(w);
  assert.equal(result.stage, 'sealed');
  assert.equal(result.record.seq, 1);

  const deal = await w.deal();
  assert.equal(deal.status, 'sealed');
  assert.equal(deal.version, 1);
  assert.deepEqual(Object.keys(deal.summaries!).sort(), ['hi', 'te']);

  const records = await w.deps.ledger.all();
  assert.deepEqual(await verifyChain(records), { ok: true, count: 1 });
  assert.equal(records[0].body.terms.payments[0].rupees, 18000);
  assert.equal(records[0].body.approvals.b.heard, yes.heard);

  const log = await dealActivity(w.deps, w.komal, w.dealId);
  assert.ok(log.some((e) => e.action === 'record_approval' && e.human && e.models.length === 1));
  assert.ok(log.some((e) => e.action === 'seal' && !e.human));
});

test('a spoken yes is kept in the words the Judge heard, not the phone transcript', async () => {
  const w = await pair();
  const check = okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  const mine = await w.clip(w.krishna, 'haan');
  okay(await act(w, w.krishna, 'add_statement', { text: 'Aun no', via: 'voice', clip: mine.sha256 }));
  okay(await act(w, w.krishna, 'save_draft', {
    terms: udhaar, terms_hash: check.terms_hash, reply: { via: 'voice', clip: mine.sha256, transcript: 'Aun no', readback: 'read' },
  }));
  assert.deepEqual((await w.deal()).statements.map((s) => s.text), [yes.heard]);

  okay(await act(w, w.krishna, 'send_to_other'));
  const theirs = await w.clip(w.komal, 'avunu');
  // A piece of transcript that arrived late is stored as a second statement on the same clip.
  okay(await act(w, w.komal, 'add_statement', { text: 'Oh, no.', via: 'voice', clip: theirs.sha256 }));
  okay(await act(w, w.komal, 'add_statement', { text: 'Pantalla.', via: 'voice', clip: theirs.sha256 }));
  w.script.reply = { ...yes, heard: 'avunu, sare' };
  okay(await act(w, w.komal, 'record_approval', { terms_hash: check.terms_hash, reply: { via: 'voice', clip: theirs.sha256, readback: 'read' } }));

  const [record] = await w.deps.ledger.all();
  assert.deepEqual(record!.body.statements.map((s) => [s.clip, s.text]), [[mine.sha256, yes.heard], [theirs.sha256, 'avunu, sare']]);
});

test('a changed record breaks the chain', async () => {
  const w = await pair();
  await sealed(w);
  const records = await w.deps.ledger.all();
  records[0].body.terms.payments[0].rupees = 1;
  assert.equal((await verifyChain(records)).ok, false);
});

test('a repeat can be spotted before the other person joins, and only the drafter gets the pointer', async () => {
  const w = await pair();
  await sealed(w);
  const again = await createDeal(w.deps, w.krishna);
  await giveConsent(w.deps, w.krishna, again.id);
  w.script.draft = { ...goodDraft, sameAsDealId: w.dealId };
  const check = okay(await dispatch(w.deps, w.krishna, 'save_draft', { deal_id: again.id, terms: udhaar }, { via: 'agent' }));
  assert.equal(check.same_as_deal, w.dealId);
  const asked = w.calls.filter((c) => c.task === 'judge-draft').at(-1)!.input as AssessInput;
  assert.deepEqual(asked.earlier.map((d) => [d.dealId, d.parties]), [[w.dealId, { a: 'Krishna', b: 'Komal' }]]);

  const sita = (await createPerson(w.deps, 'Sita', 'hi')).person;
  await joinDeal(w.deps, sita, again.inviteCode!);
  assert.equal((await openDeal(w.deps, sita, again.id)).proposed!.assessment.sameAsDealId, '');
  assert.equal((await openDeal(w.deps, w.krishna, again.id)).proposed!.assessment.sameAsDealId, w.dealId);
});

test('what the Judge questions is not saved', async () => {
  const w = await pair();
  w.script.draft = { ...goodDraft, issues: [{ kind: 'missing', field: 'payments.0.dueDate', why: 'no date was said', ask: 'Kab tak?' }] };
  const result = await act(w, w.krishna, 'save_draft', { terms: udhaar });
  assert.equal(code(result), 'needs_work');
  assert.equal((result as any).issues[0].ask, 'Kab tak?');
  assert.equal((await w.deal()).proposed, undefined);
});

test('a refused deal is not saved and the reason is returned', async () => {
  const w = await pair();
  w.script.draft = { ...goodDraft, allowed: false, refusal: 'Yeh record nahi ho sakta' };
  const result = await act(w, w.krishna, 'save_draft', { terms: udhaar });
  assert.equal(code(result), 'refused');
  assert.equal((await w.deal()).terms, undefined);
});

test('nothing is saved when the Judge cannot answer', async () => {
  const w = await pair();
  w.script.fail = new AiUnavailable('down');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { terms: udhaar })), 'ai_unavailable');
  assert.equal((await w.deal()).proposed, undefined);
});

test('only a clear yes saves a version', async () => {
  const w = await pair();
  const check = okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  const clip = await w.clip(w.krishna, 'hmm');
  w.script.reply = { ...yes, decision: 'unclear', ask: 'Haan ya na?' };
  const reply = { via: 'voice', clip: clip.sha256, readback: 'read' };
  assert.equal(code(await act(w, w.krishna, 'save_draft', { terms: udhaar, terms_hash: check.terms_hash, reply })), 'not_a_yes');
  w.script.reply = { ...yes, readbackComplete: false };
  assert.equal(code(await act(w, w.krishna, 'save_draft', { terms: udhaar, terms_hash: check.terms_hash, reply })), 'not_a_yes');
  assert.equal((await w.deal()).version, 0);
});

test('terms changed after the check are stale', async () => {
  const w = await pair();
  const check = okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  const changed = { ...udhaar, payments: [{ ...udhaar.payments[0], rupees: 28000 }] };
  const result = await act(w, w.krishna, 'save_draft', { terms: changed, terms_hash: check.terms_hash, reply: { via: 'tap' } }, 'tap');
  assert.equal(code(result), 'stale_terms');
});

test('a model cannot claim a tap, and old audio cannot answer a new read-back', async () => {
  const w = await pair();
  const early = await w.clip(w.krishna, 'haan');
  const check = okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  const base = { terms: udhaar, terms_hash: check.terms_hash };
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'tap' } }, 'agent')), 'invalid');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'tap' } }, 'mcp')), 'forbidden');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'type', text: 'haan' } }, 'mcp')), 'forbidden');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'voice', clip: early.sha256 } })), 'invalid');
  okay(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'tap' } }, 'tap'));
});

test('strong lawyer advice must be acknowledged', async () => {
  const w = await pair();
  w.script.draft = { ...goodDraft, strictness: 'important', lawyer: { level: 'strong', reasons: ['land'] } };
  const check = okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  const base = { terms: udhaar, terms_hash: check.terms_hash };
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'tap' } }, 'tap')), 'lawyer_not_acknowledged');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'type', text: 'haan' } }, 'type')), 'lawyer_not_acknowledged');
  okay(await act(w, w.krishna, 'save_draft', { ...base, reply: { via: 'tap', lawyerAcknowledged: true } }, 'tap'));
});

test('a change request hands the deal back and clears approvals', async () => {
  const w = await pair();
  const hash = await drafted(w);
  okay(await act(w, w.krishna, 'send_to_other'));
  okay(await act(w, w.komal, 'request_change', { note: '60 din chahiye' }));
  const deal = await w.deal();
  assert.equal(deal.status, 'drafting');
  assert.deepEqual(deal.approvals, {});
  assert.equal(deal.changeRequest!.by, 'b');
  assert.equal(code(await act(w, w.komal, 'record_approval', { terms_hash: hash, reply: { via: 'tap' } }, 'tap')), 'wrong_state');
});

test('a change asked for in a call is not written down as said a second time', async () => {
  const w = await pair();
  await drafted(w);
  okay(await act(w, w.krishna, 'send_to_other'));
  const clip = await w.clip(w.komal, 'saath din');
  okay(await act(w, w.komal, 'add_statement', { text: 'saath din kar dijiye', via: 'voice', clip: clip.sha256 }));
  const before = (await w.deal()).statements.length;
  okay(await act(w, w.komal, 'request_change', { note: 'Komal wants 60 days' }));
  const deal = await w.deal();
  assert.equal(deal.statements.length, before);
  assert.equal(deal.changeRequest!.note, 'Komal wants 60 days');
});

test('a typed change request is kept as what the person wrote', async () => {
  const w = await pair();
  await drafted(w);
  okay(await act(w, w.krishna, 'send_to_other'));
  okay(await act(w, w.komal, 'request_change', { note: '60 din chahiye' }, 'type'));
  const last = (await w.deal()).statements.at(-1)!;
  assert.deepEqual([last.by, last.via, last.text], ['b', 'type', '60 din chahiye']);
});

test('each side can only do its own part', async () => {
  const w = await pair();
  const hash = await drafted(w);
  assert.equal(code(await act(w, w.komal, 'save_draft', { terms: udhaar })), 'forbidden');
  assert.equal(code(await act(w, w.komal, 'send_to_other')), 'forbidden');
  okay(await act(w, w.krishna, 'send_to_other'));
  assert.equal(code(await act(w, w.krishna, 'record_approval', { terms_hash: hash, reply: { via: 'tap' } }, 'tap')), 'forbidden');
});

test('a stranger sees nothing of a deal', async () => {
  const w = await pair();
  const stranger = (await createPerson(w.deps, 'Someone', 'en')).person;
  const clip = await w.clip(w.krishna, 'private');
  assert.equal(code(await act(w, stranger, 'get_deal')), 'not_found');
  await assert.rejects(openDeal(w.deps, stranger, w.dealId), { code: 'not_found' });
  await assert.rejects(readClip(w.deps, stranger, w.dealId, clip.sha256), { code: 'not_found' });
});

test('nothing is recorded before consent', async () => {
  const w = await pair();
  const fresh = await createDeal(w.deps, w.krishna);
  await assert.rejects(addClip(w.deps, w.krishna, fresh.id, wav('x'), 'audio/wav'), { code: 'no_consent' });
  const result = await dispatch(w.deps, w.krishna, 'add_statement', { deal_id: fresh.id, text: 'hello', via: 'type' }, { via: 'type' });
  assert.equal(code(result), 'no_consent');
});

test('a sealed deal cannot be changed, only amended', async () => {
  const w = await pair();
  await sealed(w);
  assert.equal(code(await act(w, w.krishna, 'withdraw')), 'wrong_state');
  assert.equal(code(await act(w, w.krishna, 'save_draft', { terms: udhaar })), 'wrong_state');
  assert.equal(code(await act(w, w.komal, 'request_change', { note: 'x' })), 'wrong_state');
  const amendment = okay(await act(w, w.komal, 'start_amendment'));
  const next = (await w.deps.deals.get(amendment.deal_id))!.value;
  assert.equal(next.amends!.dealId, w.dealId);
  assert.equal(next.parties.b!.id, w.krishna.id);
});

test('a seal that failed half way is finished on the next read', async () => {
  const w = await pair();
  const hash = await drafted(w);
  okay(await act(w, w.krishna, 'send_to_other'));
  const append = w.deps.ledger.append;
  w.deps.ledger.append = async () => { throw new Error('store down'); };
  await assert.rejects(act(w, w.komal, 'record_approval', { terms_hash: hash, reply: { via: 'tap' } }, 'tap'), /store down/);
  w.deps.ledger.append = append;
  const view = await openDeal(w.deps, w.krishna, w.dealId);
  assert.equal(view.sealed!.seq, 1);
});

test('arguments that do not fit the schema are rejected before anything runs', async () => {
  const w = await pair();
  const bad = { ...udhaar, payments: [{ ...udhaar.payments[0], rupees: 18000.5 }] };
  assert.equal(code(await act(w, w.krishna, 'save_draft', { terms: bad })), 'invalid');
  assert.equal(code(await act(w, w.krishna, 'nonsense')), 'invalid');
  assert.equal(w.calls.length, 0);
});

test('someone who joins after the deal was sent gets it in their own language', async () => {
  const w = testWorld();
  const krishna = (await createPerson(w.deps, 'Krishna', 'hi')).person;
  const komal = (await createPerson(w.deps, 'Komal', 'te')).person;
  const started = await createDeal(w.deps, krishna);
  await giveConsent(w.deps, krishna, started.id);
  const on = (name: string, args: Record<string, unknown>) => dispatch(w.deps, krishna, name, { deal_id: started.id, ...args }, { via: 'tap' });
  const check = okay(await on('save_draft', { terms: udhaar }));
  okay(await on('save_draft', { terms: udhaar, terms_hash: check.terms_hash, reply: { via: 'tap' } }));
  okay(await on('send_to_other', {}));

  // The Writer being away does not stop anyone joining, and the next step tries again.
  w.script.fail = new AiUnavailable('down');
  const joined = await joinDeal(w.deps, komal, started.inviteCode);
  assert.equal(joined.summaries!.te, undefined);
  delete w.script.fail;
  const agreed = await giveConsent(w.deps, komal, started.id);
  assert.deepEqual(Object.keys(agreed.summaries!).sort(), ['hi', 'te']);
  const log = await dealActivity(w.deps, komal, started.id);
  assert.deepEqual(log.filter((e) => e.action === 'summary').map((e) => e.ok).sort(), [false, true]);
});

test('after midnight in India the Judge is given the new date, not the date in UTC', async () => {
  const w = await pair();
  w.deps.now = () => new Date('2026-12-04T19:00:00.000Z');
  okay(await act(w, w.krishna, 'save_draft', { terms: udhaar }));
  assert.equal((w.calls.find((c) => c.task === 'judge-draft')!.input as AssessInput).today, '2026-12-05');
});

test('a sign-in code signs the same person back in, and nothing else does', async () => {
  const w = testWorld();
  const { person, signInCode } = await createPerson(w.deps, 'Asha', 'te');
  assert.match(signInCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
  const back = await signIn(w.deps, signInCode.toLowerCase().replace(/-/g, ' '));
  assert.equal(back?.person.id, person.id);
  assert.equal((await authenticate(w.deps, back!.token))?.id, person.id);
  assert.equal(await signIn(w.deps, 'AAAA-BBBB-CCCC-DDDD'), null);
  assert.equal(await signIn(w.deps, ''), null);
  // The code is never stored as it is, and a made-up token with the right id still fails.
  assert.equal(await authenticate(w.deps, `${person.id}.AAAABBBBCCCCDDDD`), null);
});
