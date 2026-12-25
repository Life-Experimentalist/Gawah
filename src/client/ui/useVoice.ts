// The live call for one deal, as page state. The call itself is src/client/live.

import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { startVoice, type VoiceCall, type VoiceState } from '../live/index.ts';
import { browserAudio } from '../live/browser.ts';
import type { VoiceAudio } from '../live/types.ts';
import type { ActionResult } from '../../core/types.ts';

export interface Caption {
  who: 'me' | 'gawah';
  text: string;
  done: boolean;
}

export function useVoice(dealId: string, onTool: (result: ActionResult) => void) {
  const [state, setState] = useState<VoiceState | 'idle'>('idle');
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [replyMs, setReplyMs] = useState<number | null>(null);
  const [checkingSince, setCheckingSince] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const call = useRef<VoiceCall | null>(null);
  /** Where the mic level goes. It is written straight to the mic's style, so a sound never re-draws the page. */
  const levelSink = useRef<((level: number) => void) | null>(null);
  /** Goes up on every start and stop, so a call that arrives late is hung up. */
  const turn = useRef(0);
  const tool = useRef(onTool);
  tool.current = onTool;

  function stop(): void {
    turn.current += 1;
    call.current?.stop();
    call.current = null;
    setState('idle');
    setCheckingSince(null);
    levelSink.current?.(0);
  }

  /** Call from the tap itself. Pass `audio` when something has to be awaited first. */
  function start(audio: VoiceAudio = browserAudio()): void {
    stop();
    const mine = turn.current;
    const current = () => mine === turn.current;
    setProblem('');
    setCaptions([]);
    setReplyMs(null);
    setState('connecting');
    startVoice({
      dealId,
      audio,
      api: {
        act: (name, args) => api.act(dealId, name, args, 'agent'),
        uploadClip: (wav) => api.uploadClip(dealId, wav),
        session: () => api.liveSession(dealId),
      },
      events: {
        state: (next) => {
          if (!current()) return;
          setState(next);
          setCheckingSince((since) => (next === 'checking' ? (since ?? Date.now()) : null));
        },
        caption: (who, text, done) => {
          if (!current() || !text) return;
          setCaptions((list) => {
            const open = list.findLastIndex((c) => c.who === who && !c.done);
            const next = open < 0 ? [...list, { who, text, done }] : list.map((c, i) => (i === open ? { who, text, done } : c));
            return next.slice(-4);
          });
        },
        level: (value) => { if (current()) levelSink.current?.(value); },
        tool: (_name, result) => current() && tool.current(result),
        replyTime: (ms) => current() && setReplyMs(ms),
        problem: (message) => current() && setProblem(message),
      },
    }).then(
      (made) => {
        if (current()) call.current = made;
        else made.stop();
      },
      (error: Error) => {
        audio.close();
        if (!current()) return;
        setProblem(error.message);
        setState('idle');
      },
    );
  }

  function send(text: string): void {
    setCaptions((list) => [...list, { who: 'me' as const, text, done: true }].slice(-4));
    call.current?.sendText(text).catch((error: Error) => setProblem(error.message));
  }

  // Leaving the page ends the call.
  useEffect(() => () => {
    turn.current += 1;
    call.current?.stop();
  }, [dealId]);

  const live = state !== 'idle' && state !== 'closed';
  return { state, live, captions, levelSink, replyMs, checkingSince, problem, start, stop, send };
}

export type Voice = ReturnType<typeof useVoice>;
