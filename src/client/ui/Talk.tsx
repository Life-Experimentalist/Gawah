// The seal at the bottom of the deal: tap to talk, see what is heard, type if the shop is loud.

import { Button } from '@cloudflare/kumo/components/button';
import { Microphone, Stop } from '@phosphor-icons/react';
import { useState, type CSSProperties, type FormEvent } from 'react';
import type { Strings } from '../strings.ts';
import { Elapsed } from './Elapsed.tsx';
import type { Voice } from './useVoice.ts';

export function Talk({ voice, canStart, t }: { voice: Voice; canStart: boolean; t: Strings }) {
  const [text, setText] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    voice.send(text.trim());
    setText('');
  }

  return (
    <section className="dock stack" aria-label={t.talk}>
      {voice.captions.length ? (
        <div className="captions stack tight" aria-live="polite">
          {voice.captions.map((c, i) => <p key={i} className={c.who}>{c.text}</p>)}
        </div>
      ) : null}
      {voice.problem ? <p className="note bad" role="alert">{voice.problem}</p> : null}
      <div className="mic-row">
        {voice.live || canStart ? (
          <button
            type="button"
            className="mic"
            data-state={voice.state}
            style={{ '--level': voice.level } as CSSProperties}
            aria-label={voice.live ? t.stopTalk : t.talk}
            onClick={() => (voice.live ? voice.stop() : voice.start())}
          >
            {voice.live ? <Stop size={30} weight="fill" aria-hidden /> : <Microphone size={34} weight="fill" aria-hidden />}
          </button>
        ) : null}
        <div className="stack tight">
          <strong>{voice.state === 'idle' ? t.talk : t.voice[voice.state]}</strong>
          {voice.checkingSince ? <Elapsed since={voice.checkingSince} t={t} /> : null}
          {voice.replyMs !== null ? <span className="quiet">{t.replyTime}: {(voice.replyMs / 1000).toFixed(1)} s</span> : null}
        </div>
      </div>
      {voice.live ? (
        <form className="say" onSubmit={submit}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t.typeInCall} aria-label={t.typeInCall} maxLength={1000} />
          <Button type="submit" variant="secondary" size="lg">{t.say}</Button>
        </form>
      ) : null}
    </section>
  );
}
