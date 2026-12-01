import { useEffect, useRef, useState } from 'react';
import { Badge, Button } from '@cloudflare/kumo';
import { CaretLeft, Clock } from '@phosphor-icons/react';
import QRCode from 'qrcode';

/** A phone screen: header with back, scrolling body, and an optional pinned footer. */
export function Screen({ title, sub, onBack, right, children, footer, lang }) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-kumo-canvas" lang={lang}>
      <header className="flex items-center gap-2 border-b-2 border-kumo-contrast bg-kumo-base px-3 py-3">
        {onBack && <Button size="lg" shape="square" variant="ghost" aria-label="Back" onClick={onBack} icon={<CaretLeft weight="bold" />} />}
        <div className="min-w-0 flex-1 pl-1">
          <h1 className="truncate text-[22px] leading-tight">{title}</h1>
          {sub && <p className="truncate text-sm text-kumo-subtle">{sub}</p>}
        </div>
        {right}
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">{children}</div>
      {footer && <footer className="border-t border-kumo-line bg-kumo-base px-4 pb-[max(.9rem,env(safe-area-inset-bottom))] pt-3"><div className="mx-auto w-full max-w-xl">{footer}</div></footer>}
    </div>
  );
}

export const Avatar = ({ name, size = 40 }) => (
  <span aria-hidden style={{ width: size, height: size }} className="serif flex shrink-0 items-center justify-center rounded-full bg-kumo-contrast text-lg text-kumo-inverse">{String(name ?? '?').trim().slice(0, 1).toUpperCase()}</span>
);

export const Card = ({ className = '', children, ...p }) => <div className={`slip p-4 ${className}`} {...p}>{children}</div>;
export const Label = ({ children }) => <p className="mb-2 text-[13px] font-semibold text-kumo-subtle">{children}</p>;

export function useQr(text, width = 320) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    if (text) QRCode.toDataURL(text, { margin: 1, width, color: { dark: '#1b2a38', light: '#ffffff' } }).then((u) => live && setSrc(u));
    return () => { live = false; };
  }, [text, width]);
  return src;
}

/** Moving bars that follow the microphone level (or a given function). */
export function Wave({ active, level, bars = 30 }) {
  const [vals, setVals] = useState(() => Array(bars).fill(0.06));
  const ref = useRef(level);
  ref.current = level;
  useEffect(() => {
    if (!active) { setVals(Array(bars).fill(0.06)); return undefined; }
    const id = setInterval(() => setVals((v) => [...v.slice(1), Math.max(0.06, ref.current?.() ?? 0)]), 70);
    return () => clearInterval(id);
  }, [active, bars]);
  return (
    <div className="flex h-12 items-center justify-center gap-[3px]" aria-hidden>
      {vals.map((v, i) => <span key={i} className={`w-1 rounded-full ${active ? 'bg-kumo-danger' : 'bg-kumo-line'}`} style={{ height: `${Math.round(8 + v * 40)}px`, transition: 'height 70ms linear' }} />)}
    </div>
  );
}

export const StatusBadge = ({ status, t }) => {
  const map = { draft: ['neutral', t('draft')], sent: ['info', <Clock key="c" weight="bold" aria-hidden />], filed: ['success', t('sealed')], cancelled: ['neutral', '×'] };
  const [variant, label] = map[status] ?? ['neutral', status];
  return <Badge variant={variant}>{label}</Badge>;
};

/** Lets the stage drive a screen: register a named action that always sees the latest props. */
export function useAction(reg, name, fn) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => { reg?.(name, (...a) => latest.current(...a)); return () => reg?.(name, null); }, [reg, name]);
}
