import { forwardRef } from 'react';

export const W = 390;
export const H = 800;
const BEZEL = 11;

/** A phone: the real app in an iframe, drawn at 390 x 800 and scaled to fit. */
export const Phone = forwardRef(function Phone({ src, scale, name, role, sub, glow }, ref) {
  return (
    <figure className="flex flex-col items-center gap-2.5">
      <div className="rounded-[2.9rem] bg-neutral-900 shadow-2xl ring-1 ring-black/30 transition-shadow duration-500" style={{ padding: BEZEL, boxShadow: glow ? '0 0 0 3px rgba(16,185,129,.55), 0 25px 50px -12px rgba(0,0,0,.5)' : undefined }}>
        <div className="relative overflow-hidden bg-white" style={{ width: W * scale, height: H * scale, borderRadius: `${2.2 * scale}rem` }}>
          <iframe ref={ref} title={`${name}’s phone`} src={src} allow="autoplay; microphone; camera; clipboard-write"
            style={{ width: W, height: H, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-1.5 h-4 w-16 -translate-x-1/2 rounded-full bg-neutral-900" />
        </div>
      </div>
      <figcaption className="text-center leading-tight">
        <strong className="block text-[15px]">{name}<span className="ml-2 rounded-full bg-neutral-900 px-2 py-0.5 text-[11px] font-medium text-white">{role}</span></strong>
        <span className="text-xs text-kumo-subtle">{sub}</span>
      </figcaption>
    </figure>
  );
});
