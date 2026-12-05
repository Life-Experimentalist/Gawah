import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strings } from '../src/client/strings.ts';
import { guideFor, offerFor, shareText, stepOf } from '../src/client/view.ts';
import { dispatch } from '../src/core/actions.ts';
import { openDeal } from '../src/core/service.ts';
import { pair, udhaar } from './helpers.ts';

test('the page offers one next step at a time, from draft to sealed', async () => {
  const w = await pair();
  const offer = async (who: typeof w.ramesh) => offerFor(await openDeal(w.deps, who, w.dealId));
  const act = (who: typeof w.ramesh, name: string, args: object) =>
    dispatch(w.deps, who, name, { deal_id: w.dealId, ...args }, { via: 'tap' });

  assert.equal((await offer(w.ramesh)).shown, null);
  const checked = await act(w.ramesh, 'save_draft', { terms: udhaar });
  const proposed = await offer(w.ramesh);
  assert.equal(proposed.shown?.stage, 'proposed');
  assert.deepEqual([proposed.confirmDraft, proposed.send, proposed.approve], [true, false, false]);
  const other = await offer(w.meera);
  assert.deepEqual([other.shown, other.waiting, other.talk, other.approve], [null, 'a', false, false]);

  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: checked.ok && checked.terms_hash, reply: { via: 'tap' } });
  const saved = await offer(w.ramesh);
  assert.deepEqual([saved.shown?.stage, saved.confirmDraft, saved.send], ['saved', false, true]);

  await act(w.ramesh, 'send_to_other', {});
  assert.deepEqual([(await offer(w.ramesh)).waiting, (await offer(w.ramesh)).send], ['b', false]);
  const asked = await offer(w.meera);
  assert.deepEqual([asked.shown?.stage, asked.approve, asked.askChange, asked.talk], ['sent', true, true, true]);

  await act(w.meera, 'request_change', { note: '60 days' });
  const back = await offer(w.ramesh);
  assert.deepEqual([back.shown?.stage, back.send, back.askChange], ['earlier', false, true]);

  const again = await act(w.ramesh, 'save_draft', { terms: udhaar });
  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: again.ok && again.terms_hash, reply: { via: 'tap' } });
  await act(w.ramesh, 'send_to_other', {});
  await act(w.meera, 'record_approval', { terms_hash: again.ok && again.terms_hash, reply: { via: 'tap' } });
  const done = await offer(w.meera);
  assert.deepEqual([done.shown?.stage, done.amend, done.approve, done.talk, done.withdraw], ['sealed', true, false, false, false]);
});

test('nothing but consent is offered before consent', async () => {
  const w = await pair();
  const view = await openDeal(w.deps, w.meera, w.dealId);
  const offer = offerFor({ ...view, consent: {}, status: 'sent' });
  assert.deepEqual([offer.needsConsent, offer.talk, offer.approve, offer.askChange], [true, false, false, false]);
});

test('the top line names the next step for each person', async () => {
  const w = await pair();
  const t = strings('en');
  const guide = async (who: typeof w.ramesh) => guideFor(await openDeal(w.deps, who, w.dealId), t);
  const act = (who: typeof w.ramesh, name: string, args: object) =>
    dispatch(w.deps, who, name, { deal_id: w.dealId, ...args }, { via: 'tap' });

  assert.equal(await guide(w.ramesh), t.next.say);
  assert.equal(await guide(w.meera), t.next.waitDraft(w.ramesh.name));
  const checked = await act(w.ramesh, 'save_draft', { terms: udhaar });
  assert.equal(await guide(w.ramesh), t.next.check);
  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: checked.ok && checked.terms_hash, reply: { via: 'tap' } });
  assert.equal(await guide(w.ramesh), t.next.send(w.meera.name));
  await act(w.ramesh, 'send_to_other', {});
  assert.equal(await guide(w.ramesh), t.next.waitFor(w.meera.name));
  assert.equal(await guide(w.meera), t.next.answer);
  await act(w.meera, 'request_change', { note: '60 days' });
  assert.equal(await guide(w.ramesh), t.next.changed(w.meera.name));
});

test('the step track follows the deal from first words to the seal', async () => {
  const w = await pair();
  const step = async (who: typeof w.ramesh) => stepOf(await openDeal(w.deps, who, w.dealId));
  const act = (who: typeof w.ramesh, name: string, args: object) =>
    dispatch(w.deps, who, name, { deal_id: w.dealId, ...args }, { via: 'tap' });

  assert.deepEqual([await step(w.ramesh), await step(w.meera)], ['say', 'say']);
  const checked = await act(w.ramesh, 'save_draft', { terms: udhaar });
  assert.equal(await step(w.ramesh), 'check');
  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: checked.ok && checked.terms_hash, reply: { via: 'tap' } });
  assert.equal(await step(w.ramesh), 'check');
  await act(w.ramesh, 'send_to_other', {});
  assert.deepEqual([await step(w.ramesh), await step(w.meera)], ['answer', 'answer']);
  await act(w.meera, 'request_change', { note: '60 days' });
  assert.equal(await step(w.ramesh), 'say');
  const again = await act(w.ramesh, 'save_draft', { terms: udhaar });
  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: again.ok && again.terms_hash, reply: { via: 'tap' } });
  await act(w.ramesh, 'send_to_other', {});
  await act(w.meera, 'record_approval', { terms_hash: again.ok && again.terms_hash, reply: { via: 'tap' } });
  assert.equal(await step(w.meera), 'sealed');
  const view = await openDeal(w.deps, w.meera, w.dealId);
  assert.equal(stepOf({ ...view, status: 'withdrawn' }), null);
});

test('only a sealed deal can be passed on, in either language, with its fingerprint', async () => {
  const w = await pair();
  const view = () => openDeal(w.deps, w.meera, w.dealId);
  const act = (who: typeof w.ramesh, name: string, args: object) =>
    dispatch(w.deps, who, name, { deal_id: w.dealId, ...args }, { via: 'tap' });

  const checked = await act(w.ramesh, 'save_draft', { terms: udhaar });
  const hash = checked.ok && checked.terms_hash;
  await act(w.ramesh, 'save_draft', { terms: udhaar, terms_hash: hash, reply: { via: 'tap' } });
  await act(w.ramesh, 'send_to_other', {});
  assert.equal(shareText(await view(), w.meera.lang), null);

  await act(w.meera, 'record_approval', { terms_hash: hash, reply: { via: 'tap' } });
  const sealed = await view();
  for (const lang of [w.ramesh.lang, w.meera.lang]) {
    const message = shareText(sealed, lang)!;
    const summary = sealed.summaries![lang];
    assert.ok(message.startsWith(summary.title));
    for (const line of summary.lines) assert.ok(message.includes(line));
    assert.ok(message.includes(sealed.sealed!.hash.slice(0, 16)));
    assert.ok(message.endsWith(strings(lang).notContract));
  }
  assert.notEqual(shareText(sealed, w.ramesh.lang), shareText(sealed, w.meera.lang));
  assert.equal(shareText(sealed, 'xx'), null);
});
