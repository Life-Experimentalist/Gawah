// The dock at the bottom of the deal: tap to talk, see what is heard, type if the shop is loud.

import { Button } from '@cloudflare/kumo/components/button';
import { Input } from '@cloudflare/kumo/components/input';
import { Microphone, Stop } from '@phosphor-icons/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Strings } from '../strings.ts';
import { Elapsed } from './Elapsed.tsx';
import { Note } from './Shell.tsx';
import type { Voice } from './useVoice.ts';

export function Talk({ voice, canStart, t }: { voice: Voice; canStart: boolean; t: Strings }) {
  const [text, setText] = useState('');
  const captions = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const mic = useRef<HTMLButtonElement>(null);

  // The dock floats over the page, so the page keeps room for it. Its height is told to the page
  // here, and a dock that grows never pushes what the person is reading.
  useEffect(() => {
    const root = document.documentElement.style;
    const element = dock.current;
    if (!element) return;
    const measure = () => root.setProperty('--dock-h', `${element.offsetHeight}px`);
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(element);
    return () => {
      watcher.disconnect();
      root.removeProperty('--dock-h');
    };
  }, []);

  // The voice level goes straight to the mic, not through the page.
  useEffect(() => {
    voice.levelSink.current = (level) => mic.current?.style.setProperty('--level', String(level));
    return () => {
      voice.levelSink.current = null;
    };
  }, [voice.levelSink]);

  // The box is short on a phone, so keep the newest words in view.
  useEffect(() => {
    if (captions.current) captions.current.scrollTop = captions.current.scrollHeight;
  }, [voice.captions]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    voice.send(text.trim());
    setText('');
  }

  return (
    <section className="dock" aria-label={t.talk} ref={dock}>
      <div className="dock-in">
        {voice.live || voice.captions.length ? (
          <div className="captions" aria-live="polite" ref={captions}>
            {voice.captions.map((c, i) => <p key={i} className={c.who}>{c.text}</p>)}
          </div>
        ) : null}
        {voice.problem ? <Note tone="bad" alert><p>{voice.problem}</p></Note> : null}
        <div className="mic-row">
          <div className="mic-state">
            <strong>{voice.state === 'idle' ? t.talk : t.voice[voice.state]}</strong>
            {voice.checkingSince ? <Elapsed since={voice.checkingSince} t={t} /> : null}
            {voice.replyMs !== null ? <span className="quiet small">{t.replyTime}: {(voice.replyMs / 1000).toFixed(1)} s</span> : null}
          </div>
          {voice.live || canStart ? (
            <button
              type="button"
              className="mic"
              ref={mic}
              data-state={voice.state}
              aria-label={voice.live ? t.stopTalk : t.talk}
              onClick={() => (voice.live ? voice.stop() : voice.start())}
            >
              {voice.live ? <Stop size={30} weight="fill" aria-hidden /> : <Microphone size={34} weight="fill" aria-hidden />}
            </button>
          ) : null}
        </div>
        {voice.live ? (
          <form className="say" onSubmit={submit}>
            <Input size="lg" className="big-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t.typeInCall} aria-label={t.typeInCall} maxLength={1000} />
            <Button type="submit" variant="secondary" size="lg" className="big">{t.say}</Button>
          </form>
        ) : null}
      </div>
    </section>
  );
}
