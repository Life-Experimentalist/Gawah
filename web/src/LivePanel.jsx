import { useEffect, useRef, useState } from 'react';
import { Button } from '@cloudflare/kumo';
import { Broadcast, Stop, Warning } from '@phosphor-icons/react';
import { startLive } from './live.js';
import { Card } from './ui.jsx';

const pick = (lang, en, hi) => (lang === 'hi' ? hi : en);

// One line per thing the agent did: what the person said, what the agent said, which rule it asked, what was saved.
function Line({ e }) {
  const ms = (n) => `${n} ms`;
  switch (e.type) {
    case 'user': return <li><span className="text-kumo-subtle">You</span> {e.text}</li>;
    case 'agent': return <li><span className="text-kumo-subtle">Gawah</span> {e.text}</li>;
    case 'tool': return <li className="font-mono text-[13px]"><span className={e.ok ? 'text-kumo-success' : 'text-kumo-danger'}>{e.ok ? '✓' : '✕'}</span> {e.name} <span className="text-kumo-subtle">{ms(e.ms)}</span>{e.result?.error ? <span className="block text-kumo-danger">{e.result.error}</span> : null}</li>;
    case 'correction': return <li><span className="text-kumo-subtle">Correction heard, read back again</span></li>;
    case 'confirmed': return <li><span className="text-kumo-success">Plain yes heard</span></li>;
    case 'interrupt': return <li><span className="text-kumo-subtle">Interrupted: stopped speaking</span></li>;
    case 'saved': return <li><span className="text-kumo-success">Saved to the deal</span></li>;
    case 'handoff': return <li><span className="tag-seal"><Warning className="mr-1 inline" />Needs a person: lawyer or court</span></li>;
    case 'error': return <li className="text-kumo-danger">{e.message}</li>;
    default: return null;
  }
}

/** Talk to Gawah live. Shown only when the server has a key; the public demo has none. */
export function LivePanel({ d, ctx, run }) {
  const { me, lang } = ctx;
  const [phase, setPhase] = useState('idle'); // idle | connecting | on
  const [err, setErr] = useState('');
  const [, tick] = useState(0);
  const live = useRef(null);
  const log = useRef(null);
  useEffect(() => () => live.current?.stop(), []);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); });

  const begin = async () => {
    setErr(''); setPhase('connecting');
    try {
      live.current = await startLive({ me, dealId: d.id, run, onEvent: (e) => { if (e.type === 'closed') { setPhase('idle'); live.current = null; } else if (e.type === 'error') setErr(e.message); tick((n) => n + 1); } });
      setPhase('on');
    } catch (e) { setErr(e.message); setPhase('idle'); live.current?.stop(); live.current = null; }
  };
  const end = () => { live.current?.stop(); live.current = null; setPhase('idle'); };

  const agent = live.current?.agent;
  const s = agent?.stats();
  return (
    <Card>
      <Button className="w-full" size="lg" variant={phase === 'on' ? 'secondary' : 'primary'} loading={phase === 'connecting'} icon={phase === 'on' ? <Stop weight="fill" /> : <Broadcast weight="fill" />} onClick={phase === 'on' ? end : begin} data-live>
        {phase === 'on' ? pick(lang, 'Stop', 'रोकें') : pick(lang, 'Talk live', 'सीधे बोलें')}
      </Button>
      {phase === 'idle' && <p className="mt-2 text-sm text-kumo-subtle">{pick(lang, 'Speak in any language. Gawah reads it back, and saves only after you say yes. Use earphones so it does not hear itself.', 'किसी भी भाषा में बोलें। गवाह दोहराता है, और आपके हाँ कहने के बाद ही लिखता है। ईयरफ़ोन लगाएँ।')}</p>}
      {err && <p className="mt-2 text-sm text-kumo-danger" role="alert">{err}</p>}
      {phase === 'on' && s && (
        <>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-label="Live measurements">
            <div className="slip p-2"><dt className="text-xs text-kumo-subtle">Last reply</dt><dd className="serif text-lg">{s.lastMs != null ? `${s.lastMs} ms` : '–'}</dd></div>
            <div className="slip p-2"><dt className="text-xs text-kumo-subtle">Median</dt><dd className="serif text-lg">{s.medianMs != null ? `${s.medianMs} ms` : '–'}</dd></div>
            <div className="slip p-2"><dt className="text-xs text-kumo-subtle">Interrupted</dt><dd className="serif text-lg">{s.interruptions}</dd></div>
          </dl>
          <p className="mt-1 text-xs text-kumo-subtle">Time from your last word to the first sound back, measured in this browser. It includes the pause the model waits to be sure you stopped.</p>
          <ul ref={log} className="mt-3 max-h-56 space-y-1 overflow-y-auto text-[15px]" aria-live="polite">{agent.trace.map((e, i) => <Line key={i} e={e} />)}</ul>
        </>
      )}
    </Card>
  );
}
