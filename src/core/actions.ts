// The one door for changing a deal. The page (buttons and the relayed voice agent) and MCP
// clients all come through `dispatch`.

import { AiUnavailable, type Deps, type EarlierDeal } from './ports.ts';
import {
  clipKey, createDeal, Fault, finishSeal, loadDeal, logActivity, mutate, sideOf, statementOf, viewFor,
} from './service.ts';
import { actionNamed } from './tools.ts';
import type {
  ActionResult, ActivityEntry, Approval, Deal, ErrorCode, LawyerAdvice, ModelUse, PersonRef, Reply, Side, Summary, Terms,
} from './types.ts';
import { check, checkTerms, indiaDate, Invalid, termsHash } from './util.ts';

export type Via = 'agent' | 'tap' | 'type' | 'mcp';

interface Run {
  deps: Deps;
  me: PersonRef;
  side: Side;
  deal: Deal;
  args: Record<string, any>;
  via: Via;
  /** Model calls made while running, for the activity log and cost. */
  models: ModelUse[];
}

interface Done {
  result: ActionResult;
  summary: string;
  human?: boolean;
}

const ok = (summary: string, data: Record<string, unknown> = {}, human = false): Done => ({ result: { ok: true, ...data }, summary, human });
const no = (code: ErrorCode, message: string, data: Record<string, unknown> = {}, human = false): Done =>
  ({ result: { ok: false, code, message, ...data }, summary: message, human });

const need = (condition: unknown, code: Fault['code'], message: string): void => {
  if (!condition) throw new Fault(code, message);
};

const onlySide = (run: Run, side: Side, what: string): void =>
  need(run.side === side, 'forbidden', `Only the ${side === 'a' ? 'person who started the deal' : 'person who received the deal'} can ${what}`);

const consented = (run: Run): void => need(run.deal.consent[run.side], 'no_consent', `${run.me.name} has not agreed to be recorded yet`);

/** Sealed deals this draft could be repeating. Until the other person joins, any of the drafter's. */
async function earlierDeals(deps: Deps, deal: Deal): Promise<EarlierDeal[]> {
  const other = deal.parties.b?.id;
  return (await deps.deals.listFor(deal.parties.a.id))
    .filter((d) => d.id !== deal.id && d.status === 'sealed' && d.terms && (!other || d.parties.a.id === other || d.parties.b?.id === other))
    .slice(-5)
    .map((d) => ({ dealId: d.id, at: d.createdAt, parties: { a: d.parties.a.name, b: d.parties.b!.name }, terms: d.terms! }));
}

/** The newest audio of one side, within what one model request can carry. */
async function audioOf(deps: Deps, deal: Deal, side: Side): Promise<{ mime: string; bytes: Uint8Array }[]> {
  const out: { mime: string; bytes: Uint8Array }[] = [];
  let total = 0;
  for (const clip of deal.clips.filter((c) => c.by === side).reverse()) {
    if (out.length >= 12 || total + clip.bytes > 12 * 1024 * 1024) break;
    const blob = await deps.blobs.get(clipKey(deal.id, clip.sha256));
    if (blob) { out.unshift(blob); total += clip.bytes; }
  }
  return out;
}

/** Turns an answer to a read-back into an approval, or says why it is not one. */
async function verifyReply(run: Run, terms: Terms, hash: string, lawyer: LawyerAdvice, askedAt: string): Promise<{ approval: Approval } | { failed: Done }> {
  const { deps, side, deal } = run;
  const reply = run.args.reply as Reply | undefined;
  if (!reply) return { failed: no('invalid', 'No answer yet. Wait for the person to answer the read-back, then call again') };
  // A remote client is not the person, whatever it sends.
  if (run.via === 'mcp') return { failed: no('forbidden', 'An answer has to come from the person on their own phone') };
  const approval: Approval = { side, at: deps.now().toISOString(), via: reply.via, termsHash: hash, heard: '', lawyerAcknowledged: false };

  if (reply.via === 'tap') {
    // A tap is a button the person pressed. A model or a remote client cannot claim one.
    if (run.via !== 'tap') return { failed: no('invalid', 'A tap can only come from a button') };
    if (lawyer.level === 'strong' && !reply.lawyerAcknowledged) {
      return { failed: no('lawyer_not_acknowledged', 'Confirm that you have seen the advice to speak to a lawyer', { lawyer }, true) };
    }
    return { approval: { ...approval, lawyerAcknowledged: Boolean(reply.lawyerAcknowledged) } };
  }

  let audio: { mime: string; bytes: Uint8Array } | undefined;
  let text = '';
  if (reply.via === 'voice') {
    const clip = deal.clips.find((c) => c.sha256 === reply.clip && c.by === side);
    if (!clip) return { failed: no('invalid', 'The audio of the answer is missing') };
    if (clip.at < askedAt) return { failed: no('invalid', 'That audio was recorded before this read-back. Ask again') };
    audio = (await deps.blobs.get(clipKey(deal.id, clip.sha256))) ?? undefined;
    if (!audio) return { failed: no('invalid', 'The audio of the answer is missing') };
    text = reply.transcript ?? '';
    approval.clip = clip.sha256;
  } else {
    if (!reply.text?.trim()) return { failed: no('invalid', 'The typed answer is empty') };
    text = reply.text;
  }

  const { value, use } = await deps.ai.checkReply({ terms, parties: deal.parties, side, lawyer, readback: reply.readback ?? '', text, audio });
  run.models.push(use);
  if (value.decision !== 'yes') {
    return { failed: no('not_a_yes', 'That was not a clear yes', { decision: value.decision, heard: value.heard, ask: value.ask }, true) };
  }
  if (reply.via === 'voice' && !value.readbackComplete) {
    return { failed: no('not_a_yes', 'The read-back missed or changed a term. Read every term again', { decision: 'unclear', ask: value.ask }) };
  }
  if (lawyer.level === 'strong' && !value.acknowledgesLawyer) {
    return { failed: no('lawyer_not_acknowledged', 'Say the advice to speak to a lawyer and ask the person to acknowledge it', { lawyer, ask: value.ask }, true) };
  }
  return { approval: { ...approval, heard: value.heard || text, lawyerAcknowledged: value.acknowledgesLawyer } };
}

async function summariesFor(run: Run, deal: Deal): Promise<Record<string, Summary>> {
  const langs = [...new Set([deal.parties.a.lang, ...(deal.parties.b ? [deal.parties.b.lang] : [])])];
  const { value, use } = await run.deps.ai.summarise({ terms: deal.terms!, parties: deal.parties, langs });
  run.models.push(use);
  return Object.fromEntries(value.map((s) => [s.lang, s]));
}

/** The check heard the recording itself, so its words replace the phone's running transcript of that answer. */
function keepHeard(deal: Deal, approval: Approval): void {
  if (!approval.clip || !approval.heard) return;
  const first = deal.statements.find((s) => s.clip === approval.clip);
  if (!first) return;
  first.text = approval.heard;
  // A transcript piece that arrived late is a second statement on the same recording.
  deal.statements = deal.statements.filter((s) => s === first || s.clip !== approval.clip);
}

const handlers: Record<string, (run: Run) => Promise<Done>> = {
  async get_deal(run) {
    return ok('Read the deal', { deal: viewFor(await finishSeal(run.deps, run.deal), run.side) });
  },

  async add_statement(run) {
    consented(run);
    need(run.deal.status === 'drafting' || run.deal.status === 'sent', 'wrong_state', 'This deal is closed');
    const { text, via, clip } = run.args as { text: string; via: 'voice' | 'type'; clip?: string };
    if (!text.trim()) return no('invalid', 'Nothing was said');
    if (clip && !run.deal.clips.some((c) => c.sha256 === clip && c.by === run.side)) return no('invalid', 'That audio is not yours');
    const statement = statementOf(run.deps, run.side, text.trim(), via, clip);
    await mutate(run.deps, run.deal.id, (d) => {
      need(d.status === 'drafting' || d.status === 'sent', 'wrong_state', 'This deal is closed');
      need(d.statements.length < 300, 'wrong_state', 'This deal has too much talk. Start a new one');
      d.statements.push(statement);
    });
    return ok(`Heard ${run.me.name}: "${text.trim().slice(0, 120)}"`, { statement_id: statement.id }, true);
  },

  async save_draft(run) {
    onlySide(run, 'a', 'draft it');
    consented(run);
    need(run.deal.status === 'drafting', 'wrong_state', run.deal.status === 'sent' ? 'It is with the other person. Ask for a change first' : 'This deal is closed');
    const terms = checkTerms(run.args.terms as Terms);
    const hash = await termsHash(terms);

    if (!run.args.terms_hash) {
      const { value, use } = await run.deps.ai.assess({
        terms, parties: run.deal.parties, statements: run.deal.statements, audio: await audioOf(run.deps, run.deal, 'a'),
        earlier: await earlierDeals(run.deps, run.deal), today: indiaDate(run.deps.now()),
      });
      run.models.push(use);
      if (!value.allowed) return no('refused', value.refusal || 'Gawah cannot record this', {}, true);
      if (value.issues.length) return no('needs_work', value.issues.map((i) => i.why).join('; '), { issues: value.issues });
      const assessment = {
        termsHash: hash, strictness: value.strictness, lawyer: value.lawyer, sameAsDealId: value.sameAsDealId,
        model: use.model, at: run.deps.now().toISOString(),
      };
      await mutate(run.deps, run.deal.id, (d) => {
        need(d.status === 'drafting', 'wrong_state', 'The deal moved on');
        d.proposed = { terms, assessment };
        // Different terms: any earlier yes no longer counts.
        if (d.termsHash !== hash) d.approvals = {};
      });
      return ok(`Checked the draft (${value.strictness}). Ready to read back`, {
        stage: 'read_back', terms_hash: hash, strictness: value.strictness, lawyer: value.lawyer, same_as_deal: value.sameAsDealId || undefined,
      });
    }

    const proposed = run.deal.proposed;
    if (!proposed || run.args.terms_hash !== hash || proposed.assessment.termsHash !== hash) {
      return no('stale_terms', 'These are not the terms that were checked. Call again without terms_hash');
    }
    const verdict = await verifyReply(run, terms, hash, proposed.assessment.lawyer, proposed.assessment.at);
    if ('failed' in verdict) return verdict.failed;
    const saved = await mutate(run.deps, run.deal.id, (d) => {
      need(d.status === 'drafting' && d.proposed?.assessment.termsHash === hash, 'conflict', 'The draft changed while you answered');
      d.terms = terms;
      d.termsHash = hash;
      d.assessment = d.proposed!.assessment;
      d.version += 1;
      d.approvals = { a: verdict.approval };
      keepHeard(d, verdict.approval);
      delete d.proposed;
      delete d.changeRequest;
      delete d.summaries;
      delete d.brief;
    });
    return ok(`${run.me.name} said yes. Saved version ${saved.version}`, { stage: 'saved', version: saved.version }, true);
  },

  async send_to_other(run) {
    onlySide(run, 'a', 'send it');
    need(run.deal.status === 'drafting', 'wrong_state', 'It cannot be sent now');
    need(run.deal.termsHash && run.deal.approvals.a?.termsHash === run.deal.termsHash, 'wrong_state', 'Read it back and get a clear yes first');
    const summaries = await summariesFor(run, run.deal);
    const sent = await mutate(run.deps, run.deal.id, (d) => {
      need(d.status === 'drafting' && d.termsHash === run.deal.termsHash && d.approvals.a, 'conflict', 'The draft changed');
      d.status = 'sent';
      d.sentAt = run.deps.now().toISOString();
      d.summaries = summaries;
      delete d.proposed;
    });
    if (!sent.parties.b) return ok('Ready for the other person. Share the invite link', { invite_code: sent.inviteCode });
    await run.deps.notifier.notify(sent.parties.b.id, { dealId: sent.id, kind: 'proposal' });
    return ok(`Sent to ${sent.parties.b.name}`);
  },

  async record_approval(run) {
    onlySide(run, 'b', 'approve it here');
    consented(run);
    need(run.deal.status === 'sent', 'wrong_state', run.deal.status === 'sealed' ? 'Already sealed' : 'There is nothing to approve yet');
    const { deal } = run;
    if (run.args.terms_hash !== deal.termsHash) return no('stale_terms', 'The terms changed. Read the deal again');
    const verdict = await verifyReply(run, deal.terms!, deal.termsHash!, deal.assessment!.lawyer, deal.sentAt!);
    if ('failed' in verdict) return verdict.failed;
    // A person who joined after sending may not have a summary in their language yet.
    const summaries = deal.summaries?.[run.me.lang] ? deal.summaries : await summariesFor(run, deal);
    const agreed = await mutate(run.deps, deal.id, (d) => {
      need(d.status === 'sent' && d.termsHash === deal.termsHash && d.approvals.a, 'conflict', 'The deal changed while you answered');
      d.approvals.b = verdict.approval;
      // Both again, in case a late piece of the first person's yes arrived after it was saved.
      keepHeard(d, d.approvals.a!);
      keepHeard(d, verdict.approval);
      d.summaries = summaries;
      d.status = 'sealed';
    });
    const sealed = await finishSeal(run.deps, agreed);
    return ok(`${run.me.name} said yes. Sealed`, { stage: 'sealed', record: sealed.sealed }, true);
  },

  async request_change(run) {
    consented(run);
    need(run.deal.status === 'sent' || (run.side === 'a' && run.deal.status === 'drafting'), 'wrong_state', 'There is nothing to change now');
    const note = String(run.args.note).trim();
    if (!note) return no('invalid', 'Say what should change');
    // In a call the person's own words are already stored, and the note is the agent's wording of
    // them, so it is not added to what was said. Anywhere else the note is all there is.
    const statement = run.via === 'agent' ? undefined : statementOf(run.deps, run.side, note, 'type');
    const deal = await mutate(run.deps, run.deal.id, (d) => {
      need(d.status === 'sent' || d.status === 'drafting', 'wrong_state', 'This deal is closed');
      d.status = 'drafting';
      d.approvals = {};
      d.changeRequest = { by: run.side, note, at: run.deps.now().toISOString() };
      if (statement) d.statements.push(statement);
      delete d.proposed;
    });
    const other = run.side === 'a' ? deal.parties.b : deal.parties.a;
    if (other) await run.deps.notifier.notify(other.id, { dealId: deal.id, kind: 'change' });
    return ok(`${run.me.name} asked for a change: "${note.slice(0, 120)}"`, {}, true);
  },

  async withdraw(run) {
    onlySide(run, 'a', 'withdraw it');
    const deal = await mutate(run.deps, run.deal.id, (d) => {
      need(d.status === 'drafting' || d.status === 'sent', 'wrong_state', 'A sealed deal cannot be withdrawn. Start an amendment instead');
      d.status = 'withdrawn';
      delete d.proposed;
    });
    if (deal.parties.b) await run.deps.notifier.notify(deal.parties.b.id, { dealId: deal.id, kind: 'withdrawn' });
    return ok(`${run.me.name} withdrew the deal`, {}, true);
  },

  async lawyer_brief(run) {
    const terms = run.deal.terms ?? run.deal.proposed?.terms;
    if (!terms) return no('wrong_state', 'There are no terms yet');
    const lawyer = (run.deal.assessment ?? run.deal.proposed?.assessment)!.lawyer;
    const { value, use } = await run.deps.ai.brief({ terms, parties: run.deal.parties, statements: run.deal.statements, lawyer, lang: run.me.lang });
    run.models.push(use);
    const brief = { markdown: value, at: run.deps.now().toISOString(), model: use.model };
    await mutate(run.deps, run.deal.id, (d) => { d.brief = brief; });
    return ok('Wrote a brief for a lawyer', { brief });
  },

  async start_amendment(run) {
    need(run.deal.status === 'sealed', 'wrong_state', 'Only a sealed deal can be amended');
    const deal = await finishSeal(run.deps, run.deal);
    const other = run.side === 'a' ? deal.parties.b! : deal.parties.a;
    const next = await createDeal(run.deps, run.me, other.id, { dealId: deal.id, hash: deal.sealed!.hash });
    return ok('Started a new deal that will replace the sealed one', { deal_id: next.id }, true);
  },

  async log_step(run) {
    const a = run.args;
    const used = a.model && (a.input_tokens || a.output_tokens);
    if (used) {
      run.models.push({
        task: 'live', model: a.model, ms: a.reply_ms ?? 0, inputTokens: a.input_tokens ?? 0, outputTokens: a.output_tokens ?? 0,
        inputAudioTokens: a.input_audio_tokens ?? 0, outputAudioTokens: a.output_audio_tokens ?? 0, fake: false,
      });
    }
    return ok(String(a.step).slice(0, 200));
  },
};

export interface Context {
  via: Via;
}

export async function dispatch(deps: Deps, me: PersonRef, name: string, rawArgs: unknown, context: Context): Promise<ActionResult> {
  const def = actionNamed(name);
  const handler = def && handlers[name];
  if (!def || !handler) return { ok: false, code: 'invalid', message: `Unknown action ${name}` };
  const started = Date.now();
  const models: ModelUse[] = [];
  let dealId = '';
  let side: Side | undefined;
  let done: Done;
  let replyMs: number | undefined;
  try {
    const args = check(def.parameters, rawArgs) as Record<string, any>;
    replyMs = args.reply_ms;
    const { value } = await loadDeal(deps, args.deal_id);
    side = sideOf(value, me.id);
    dealId = value.id;
    done = await handler({ deps, me, side, deal: value, args, via: context.via, models });
  } catch (error) {
    if (error instanceof Invalid) done = no('invalid', error.message);
    else if (error instanceof Fault) done = no(error.code, error.message);
    else if (error instanceof AiUnavailable) done = no('ai_unavailable', 'Gawah could not check this just now, so nothing was saved. Try again, or use the button', { detail: error.message });
    else throw error;
  }
  if (dealId && name !== 'get_deal') {
    const actor: ActivityEntry['actor'] = context.via === 'tap' || context.via === 'type' ? 'person' : 'agent';
    await logActivity(deps, dealId, {
      action: name, actor, side, via: context.via, ok: done.result.ok, code: done.result.ok ? undefined : done.result.code,
      summary: done.summary, ms: Date.now() - started, replyMs, human: Boolean(done.human), models,
    });
  }
  return done.result;
}
