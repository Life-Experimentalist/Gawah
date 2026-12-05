// Passes the voice agent's tool calls to the server. The phone supplies the deal id and the
// person's answer; whether that answer is a yes is for the server to decide.

import type { ActionResult } from '../../core/types.ts';
import { MAX_TEXT, type Turns } from './turns.ts';
import type { VoiceApi } from './types.ts';

const notSaved = (message: string): ActionResult => ({ ok: false, code: 'ai_unavailable', message });

/** What the voice agent is given. The invite link is on the screen, and a code it never gets cannot be read aloud. */
export function forAgent({ invite_code, deal, ...rest }: ActionResult): Record<string, unknown> {
  return {
    ...rest,
    ...(invite_code ? { share_invite_link: true } : {}),
    ...(deal ? { deal: { ...(deal as object), inviteCode: undefined } } : {}),
  };
}

export function createRelay({ dealId, api, turns }: { dealId: string; api: VoiceApi; turns: Turns }) {
  /** The last of the person's turns before the read-back began. Unset until the agent speaks. */
  let mark: number | undefined;
  let readback = '';
  /** The last answer sent, and the terms it was sent for. */
  let sent: { n: number; terms: unknown } | undefined;

  return {
    /** The agent is answering. After a check, or at the start of the call, the read-back starts here. */
    agentSpeaks(): void {
      mark ??= turns.count();
    },
    agentSaid(chunk: string): void {
      readback += chunk;
    },

    /** Returns null when the call was dropped before reaching the server. */
    async call(name: string, modelArgs: Record<string, unknown>, wanted: () => boolean): Promise<ActionResult | null> {
      const stored = await turns.flush();
      if (!wanted()) return null;
      if (!stored) return notSaved('What was just said could not be stored, so nothing was saved. Try again, or use the button');

      // A model never writes the deal id or a person's answer.
      const { deal_id: _id, reply: _reply, ...args } = modelArgs;
      const check = name === 'save_draft' && !args.terms_hash;
      const answers = name === 'record_approval' || (name === 'save_draft' && !check);
      let given = answers && mark !== undefined ? turns.answerAfter(mark) : undefined;
      // An answer kept for another try is only ever tried against the same terms.
      if (given && sent && given.n <= sent.n && sent.terms !== args.terms_hash) {
        turns.consume(sent.n);
        given = turns.answerAfter(mark!);
      }
      if (given) sent = { n: given.n, terms: args.terms_hash };
      const reply = given ? { reply: { ...given.answer, readback: readback.trim().slice(-MAX_TEXT) } } : {};

      let result: ActionResult;
      try {
        result = await api.act(name, { ...args, ...reply, deal_id: dealId });
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        return notSaved(`The server did not confirm this, so treat it as not saved. ${why}`);
      }
      // A read-out belongs to one version of the terms. It starts again after a check, when the
      // server says the terms changed, and when the person hands them back.
      if (check || result.code === 'stale_terms' || (name === 'request_change' && result.ok)) {
        mark = undefined;
        readback = '';
      }
      // An answer is used once. If the server could not judge it, it can be sent again for the same terms.
      if (given && (result.ok || (result.code !== 'ai_unavailable' && result.code !== 'conflict'))) turns.consume(given.n);
      return result;
    },
  };
}
