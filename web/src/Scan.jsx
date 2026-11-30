import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@cloudflare/kumo';
import { Camera } from '@phosphor-icons/react';
import { Screen, useQr } from './ui.jsx';

export const idFromCode = (s) => {
  const m = String(s).match(/\/j\/([\w-]+)/);
  return m ? m[1] : /^[\w-]{6,}$/.test(String(s).trim()) ? String(s).trim() : null;
};

/** What the other person's phone sees: a camera view, a code in it, a box closing in on the code. */
export function SimCamera({ url, onDone, label }) {
  const qr = useQr(url, 360);
  const [found, setFound] = useState(false);
  useEffect(() => {
    const a = setTimeout(() => setFound(true), 2300);
    const b = setTimeout(() => onDone?.(url), 3300);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [url, onDone]);
  return (
    <div className="relative mx-auto aspect-[3/4] w-full max-w-[19rem] overflow-hidden rounded-2xl bg-neutral-900" role="img" aria-label="Camera view of the other person’s code">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,#374151,#111827_70%)]" />
      {qr && <img src={qr} alt="" className="absolute left-1/2 top-1/2 w-[58%] -translate-x-1/2 -translate-y-1/2 rotate-[-4deg] rounded-md shadow-xl" />}
      <div className={`absolute left-1/2 top-1/2 aspect-square w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 transition-colors duration-300 ${found ? 'border-emerald-400' : 'border-white/70'}`} />
      {!found && <div className="scanline absolute left-[17%] right-[17%] h-0.5 bg-emerald-300 shadow-[0_0_12px_2px_rgba(110,231,183,.8)]" />}
      <div className="absolute inset-x-0 bottom-3 text-center text-sm font-medium text-white">{found ? `✓ ${label ?? ''}` : '…'}</div>
    </div>
  );
}

export function Scan({ ctx, onCode, simulate }) {
  const { t, lang, pop } = ctx;
  const video = useRef(null);
  const [err, setErr] = useState('');
  const [paste, setPaste] = useState('');
  const canDetect = typeof window !== 'undefined' && 'BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    if (simulate || !canDetect) return undefined;
    let stream; let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.current.srcObject = stream;
        await video.current.play();
        const det = new window.BarcodeDetector({ formats: ['qr_code'] });
        while (!stop) {
          const hit = (await det.detect(video.current).catch(() => []))[0];
          if (hit) { onCode(hit.rawValue); return; }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch (e) { setErr(e.message); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((x) => x.stop()); };
  }, [simulate, canDetect, onCode]);

  return (
    <Screen title={t('scan')} sub={t('scanning')} onBack={pop} lang={lang}>
      {simulate ? <SimCamera url={simulate.url} label={simulate.label} onDone={onCode} /> : canDetect ? (
        <div className="relative mx-auto aspect-[3/4] w-full max-w-[19rem] overflow-hidden rounded-2xl bg-neutral-900">
          <video ref={video} muted playsInline className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[66%] -translate-x-1/2 -translate-y-1/2 rounded-xl border-4 border-white/70" />
        </div>
      ) : <p className="flex items-center gap-2 text-sm text-kumo-subtle"><Camera /> Camera scanning needs Chrome on Android or a recent desktop Chrome.</p>}
      {err && <p className="text-sm text-kumo-danger" role="alert">{err}</p>}
      <div>
        <p className="mb-1.5 text-xs font-medium text-kumo-subtle">{t('scanPaste')}</p>
        <div className="flex gap-2">
          <Input className="flex-1" aria-label={t('scanPaste')} placeholder="…/j/abc123" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <Button variant="primary" disabled={!idFromCode(paste)} onClick={() => onCode(paste)}>{t('connect')}</Button>
        </div>
      </div>
    </Screen>
  );
}
