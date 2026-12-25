import { useEffect, useId, useRef, useState } from 'react';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { play } from '../lib/sound';
import { Check, Moon, Sun } from 'lucide-react';
import { useTheme } from '../lib/theme';
import { buttonClass, cx } from './ui';

/** Light and dark switch. The thumb stretches and flattens as it travels. */
export function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const dark = theme === 'dark', still = useReducedMotion();
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={toggle} className="grid h-11 w-16 place-items-center rounded-full">
      <span className="relative block h-8 w-14 rounded-full glass">
        <motion.span key={theme} className="absolute top-[3px] left-[3px] grid size-6 place-items-center rounded-full drop-lens text-on-accent"
          initial={still ? false : { x: dark ? 0 : 24 }} animate={still ? { x: dark ? 24 : 0 } : { x: dark ? 24 : 0, scaleX: [1, 1.5, 0.85, 1], scaleY: [1, 0.66, 1.12, 1] }} transition={{ duration: 0.45, ease: [0.3, 0.7, 0.3, 1] }}>
          {dark ? <Moon size={13} aria-hidden /> : <Sun size={13} aria-hidden />}
        </motion.span>
      </span>
    </button>
  );
}

/** One thing at a time. The drop glides to the chosen tab. */
export function Tabs<T extends string>({ id, label, tabs, value, onChange }: { id: string; label: string; tabs: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex w-full gap-1 pb-1">
      {tabs.map(([k, text]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={cx('key relative min-h-12 min-w-11 flex-auto rounded-full px-[clamp(0.3rem,1.7vw,0.7rem)] text-[clamp(0.8rem,3.6vw,1rem)] font-semibold whitespace-nowrap', value === k && 'text-on-accent')}>
        {value === k && <motion.span layoutId={id} className="drop-lens absolute inset-0 rounded-full" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span className="relative">{text}</span></button>)}
    </div>
  );
}

const HOLD_MS = 1100;
/** For actions that can't be undone. Works by press, or by holding Enter or Space. */
export function HoldButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number>(undefined), pressed = useRef(false);
  const start = () => { if (timer.current) return; pressed.current = true; setHolding(true); timer.current = window.setTimeout(() => { stop(); play('switch'); onConfirm(); }, HOLD_MS); };
  const stop = () => { clearTimeout(timer.current); timer.current = undefined; setHolding(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button type="button" className="key relative min-h-12 touch-none overflow-hidden rounded-full px-6 font-semibold text-accent-text select-none"
      onPointerDown={(e) => e.button === 0 && start()} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onBlur={stop} onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); start(); } }} onKeyUp={stop}
      // Screen readers and switch controls send a bare click and can't hold, so that click counts.
      onClick={(e) => { if (e.detail === 0 && !pressed.current) onConfirm(); pressed.current = false; }}>
      <span aria-hidden className="absolute inset-0 origin-left bg-accent" style={{ transform: `scaleX(${holding ? 1 : 0})`, transition: `transform ${holding ? HOLD_MS : 200}ms linear` }} />
      <span className={cx('relative transition-colors duration-300', holding && 'text-on-accent')}>{holding ? 'Keep holding' : `Hold to ${label}`}</span>
    </button>
  );
}

/** The button becomes its own progress bar, then a tick. `run` returns false if it didn't work. */
export function ProgressButton({ label, done, run, onDone, className }: { label: string; done: string; run: () => Promise<boolean>; onDone?: () => void; className?: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async () => {
    if (state !== 'idle') return;
    setState('busy');
    const [ok] = await Promise.all([run(), new Promise((r) => setTimeout(r, 550))]);
    if (!live.current) return;
    if (!ok) return setState('idle');
    setState('done'); play('save');
    setTimeout(() => { if (live.current) { setState('idle'); onDone?.(); } }, 650);
  };
  return (
    <button type="button" onClick={go} aria-busy={state === 'busy'} className={cx(buttonClass(), 'relative overflow-hidden', state !== 'idle' && 'key-on !bg-tint2 !text-ink', className)}>
      {state !== 'idle' && <motion.span aria-hidden className="absolute inset-0 origin-left bg-accent" initial={{ scaleX: 0 }} animate={{ scaleX: state === 'done' ? 1 : 0.85 }} transition={{ duration: state === 'done' ? 0.18 : 0.55, ease: 'easeOut' }} />}
      <span className={cx('relative inline-flex items-center gap-2', state === 'done' && 'text-on-accent')} aria-live="polite">{state === 'done' ? <><Check size={17} aria-hidden />{done}</> : state === 'busy' ? 'Saving' : label}</span>
    </button>
  );
}

/** A heart that fills to a mood rating out of 10. */
export function LiquidHeart({ value, className, face }: { value: number | null; className?: string; face?: boolean }) {
  const id = useId();
  const top = 92 - (value ?? 0) * 7.8;
  const wave = (o: number) => `M-60 ${o}${Array.from({ length: 4 }, () => 'q15 -7 30 0t30 0').join('')}V110H-60z`;
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={value == null ? 'No mood rating' : `Mood ${value} out of 10`}>
      <defs><clipPath id={id}><path d="M50 90C22 68 8 53 8 34 8 20 18 11 30 11c9 0 16 5 20 13 4-8 11-13 20-13 12 0 22 9 22 23 0 19-14 34-42 56z" /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={face ? 'var(--tint-2)' : 'var(--tint)'} />
        {value != null && <motion.g initial={{ y: 95 }} animate={{ y: top }} transition={{ type: 'spring', stiffness: 45, damping: 9 }}>
          <path d={wave(-2)} fill={face ? 'var(--heart)' : 'var(--accent)'} opacity=".45" style={{ animation: 'wave 4.2s linear infinite reverse' }} />
          <path d={wave(2)} fill={face ? 'var(--heart)' : 'var(--accent)'} style={{ animation: 'wave 2.8s linear infinite' }} />
        </motion.g>}
      </g>
      {face ? <g fill="none" stroke="var(--ink)" strokeWidth="3.4" strokeLinecap="round">
        <g className="blink" fill="var(--ink)" stroke="none"><circle cx="35" cy="41" r="4.2" /><circle cx="65" cy="41" r="4.2" /></g>
        <motion.path initial={false} animate={{ d: `M41 54Q50 ${54 + ((value ?? 7) - 4) * 2.2} 59 54` }} />
      </g> : <text x="50" y="55" textAnchor="middle" fontSize="26" fontFamily="var(--font-display)" fill={value != null && value >= 5 ? 'var(--on-accent)' : 'var(--ink)'}>{value ?? '–'}</text>}
    </svg>
  );
}

/** A number that counts up to where it belongs. Screen readers get the final one straight away. */
export function CountUp({ to }: { to: number }) {
  const still = useReducedMotion(), [n, setN] = useState(still ? to : 0), from = useRef(0);
  useEffect(() => { if (still) return setN(to); const a = animate(from.current, to, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: (v) => { from.current = v; setN(Math.round(v)); } }); return () => a.stop(); }, [to, still]);
  return <><span aria-hidden>{n}</span><span className="sr-only">{to}</span></>;
}

/** Petals thrown up once, for something finished. */
export function PetalBurst({ src }: { src: string[] }) {
  const still = useReducedMotion(); if (still) return null;
  return <span aria-hidden className="pointer-events-none absolute inset-0 z-10 overflow-hidden">{Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * 2 * Math.PI, far = 110 + (i % 4) * 28; return <motion.img key={i} src={src[i % src.length]} alt="" className="absolute top-1/2 left-1/2 w-5" initial={{ x: 0, y: 0, scale: 0, rotate: 0, opacity: 1 }} animate={{ x: Math.cos(a) * far, y: [0, Math.sin(a) * far - 50, Math.sin(a) * far + 110], scale: 1, rotate: 200 + i * 40, opacity: [1, 1, 0] }} transition={{ duration: 2.1, ease: 'easeOut', delay: (i % 4) * 0.05 }} />; })}</span>;
}
