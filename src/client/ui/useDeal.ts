// One deal as the server has it, kept fresh, and the actions the buttons take. What the server
// answers to an action is kept as it is and shown to the person.

import { useRef, useState } from 'react';
import { ApiError, api } from '../api.ts';
import type { ActionResult, ActivityEntry, DealView } from '../../core/types.ts';
import { usePoll } from './usePoll.ts';

export type Failure = Extract<ActionResult, { ok: false }>;

export function useDeal(id: string) {
  const [deal, setDeal] = useState<DealView | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<Failure | null>(null);
  const [busySince, setBusySince] = useState<number | null>(null);
  const acting = useRef(false);

  const refresh = usePoll(async () => {
    try {
      const [nextDeal, nextActivity] = await Promise.all([api.deal(id), api.activity(id)]);
      setDeal(nextDeal);
      setActivity(nextActivity);
      setLoadError(null);
    } catch (error) {
      setLoadError(error as ApiError);
    }
  }, 3000);

  /** What a finished call said, whether a button or the voice agent made it. */
  function settle(result: ActionResult): void {
    setNotice(result.ok ? null : result);
    void refresh();
  }

  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    // A second tap while the first is being checked does nothing.
    if (acting.current) return undefined;
    acting.current = true;
    setBusySince(Date.now());
    setNotice(null);
    try {
      return await work();
    } catch (error) {
      setNotice({ ok: false, code: 'ai_unavailable', message: (error as Error).message });
      return undefined;
    } finally {
      acting.current = false;
      setBusySince(null);
      await refresh();
    }
  }

  async function call(name: string, args: Record<string, unknown> = {}, via: 'tap' | 'type' = 'tap'): Promise<ActionResult> {
    const result = await api.act(id, name, args, via);
    if (!result.ok) setNotice(result);
    return result;
  }

  return {
    deal,
    activity,
    loadError,
    notice,
    busySince,
    refresh,
    settle,
    run,
    call,
    act: (name: string, args: Record<string, unknown> = {}, via: 'tap' | 'type' = 'tap') => run(() => call(name, args, via)),
  };
}

export type DealHandle = ReturnType<typeof useDeal>;
