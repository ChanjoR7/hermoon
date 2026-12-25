import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from 'framer-motion';
import { Check, X } from 'lucide-react';
import flower from '../assets/bloom/ring0.webp';
import petalA from '../assets/bloom/petalA.webp';
import petalB from '../assets/bloom/petalB.webp';
import petalC from '../assets/bloom/petalC.webp';
import { breathe, play } from '../lib/sound';
import { Bloom, BloomFace, BUD, H, HEART, loadBloom, W } from './Bloom';
import { Button, cx } from './ui';

/**
 * Small things for a hard moment. Nothing here is scored, timed against anyone, or saved.
 * Breathing: NHS, breathing exercises for stress (in for 5, out for 5). Grounding: NHS inform, panic self-help guide.
 */
export type Calm = 'breathe' | 'ground' | 'petals' | 'loosen';
export const CALM: Record<Calm, string> = { breathe: 'Breathe', ground: '5-4-3-2-1', petals: 'Let it go', loosen: 'Loosen up' };
export const ROUNDS = 5, HALF = 5;
export interface Breath { n: number; way: 'in' | 'out' }

/** In, out, five times round. */
export function useBreath(onEnd: () => void) {
  const [breath, setBreath] = useState<Breath | null>(null), end = useRef(onEnd); end.current = onEnd;
  useEffect(() => {
    if (!breath) return;
    const hush = breathe(breath.way, HALF), t = setTimeout(() => { if (breath.way === 'in') setBreath({ ...breath, way: 'out' }); else if (breath.n < ROUNDS) setBreath({ n: breath.n + 1, way: 'in' }); else { setBreath(null); end.current(); } }, HALF * 1000);
    return () => { clearTimeout(t); hush(); };
  }, [breath]);
  return [breath, setBreath] as const;
}
export const BreathWords = ({ breath, onStop }: { breath: Breath; onStop: () => void }) => <div className="text-center">
  <p role="status" className="font-display text-[2.5rem] leading-tight"><motion.span key={breath.way} className="inline-block" initial={{ opacity: 0, y: breath.way === 'in' ? 16 : -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: 'easeOut' }}>{breath.way === 'in' ? 'Breathe in' : 'Breathe out'}</motion.span></p>
  <p role="img" aria-label={`Round ${breath.n} of ${ROUNDS}`} className="mt-4 flex justify-center gap-2">{Array.from({ length: ROUNDS }, (_, i) => <span key={i} className={cx('size-2.5 rounded-full', i < breath.n ? 'bg-accent' : 'bg-edge')} />)}</p>
  <Button variant="soft" className="mt-6" onClick={onStop}>Stop</Button>
</div>;

const DRIFT = Array.from({ length: 12 }, (_, i) => ({ src: [petalA, petalB, petalC][i % 3], a: (i / 12) * 2 * Math.PI + (i % 2 ? 0.2 : 0), far: 40 + (i % 3) * 5 }));
/** A loose petal: pulled in with the breath, carried off by it. */
function Loose({ p, src, a, far }: { p: MotionValue<number>; src: string; a: number; far: number }) {
  const out = useTransform(p, [0, 1], [far, 13]);
  return <motion.img src={src} alt="" className="absolute w-[6%] max-w-none" style={{ left: useTransform(out, (r) => `${47 + r * Math.cos(a)}%`), top: useTransform(out, (r) => `${46 + r * Math.sin(a)}%`), rotate: useTransform(p, [0, 1], [a * 57 + 200, a * 57]), opacity: useTransform(p, [0, 0.12, 0.75, 1], [0, 0.85, 0.85, 0]) }} />;
}
/** The flower opens as the breath comes in and closes as it goes out, with a ring to follow. */
function BreathFlower({ way }: { way: 'in' | 'out' | null }) {
  const still = useReducedMotion(), p = useMotionValue(0), scale = useTransform(p, [0, 1], [0.78, 1]), ring = useTransform(p, [0, 1], [0.5, 1]), x = useTransform(p, [0, 1], [`${((HEART[0] - BUD[0]) / H) * 96}%`, '0%']), y = useTransform(p, [0, 1], ['-13%', '0%']);
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; void loadBloom().then(() => live && setReady(true)); return () => { live = false; }; }, []);
  useEffect(() => { if (!way) return; const a = animate(p, way === 'in' ? 1 : 0, { duration: still ? 0 : HALF, ease: [0.45, 0.05, 0.45, 0.95] }); return () => a.stop(); }, [way, still, p]);
  return <motion.div aria-hidden initial={{ opacity: 0 }} animate={{ opacity: ready ? 1 : 0 }} transition={{ duration: 0.6 }} className="relative mx-auto mb-7 aspect-square w-[min(86vw,24rem,48dvh)]">
    <motion.span className="absolute inset-0 rounded-full border-2 border-accent" style={{ scale: ring }} />
    {!still && DRIFT.map((d, i) => <Loose key={i} p={p} {...d} />)}
    {/* The stem ends at the ring, so it never crosses the words. */}
    <div className="absolute inset-0 [clip-path:inset(-20%_-20%_0_-20%)]"><motion.div className="absolute inset-0 [container-type:size]" style={{ scale, x, y }}>
      <div className="absolute [container-type:size]" style={{ height: '96cqh', width: `${(96 * W) / H}cqh`, left: `calc(50cqw - ${(HEART[0] / H) * 96}cqh)`, top: `calc(50cqh - ${((HEART[1] + 25) / H) * 96}cqh)` }}><Bloom p={p} /><BloomFace p={p} mood="calm" size={1.3} bend={3} /></div>
    </motion.div></div>
  </motion.div>;
}

function Breathe({ onDone }: { onDone: () => void }) {
  const [breath, setBreath] = useBreath(onDone);
  useEffect(() => { const t = setTimeout(() => setBreath({ n: 1, way: 'in' }), 1400); return () => clearTimeout(t); }, [setBreath]); // a moment to settle first
  return <><BreathFlower way={breath?.way ?? null} />{breath ? <BreathWords breath={breath} onStop={onDone} /> : <p role="status" className="min-h-38 text-center font-display text-[2.5rem] leading-tight">Get comfy</p>}</>;
}

const SENSES = [[5, 'things you can see'], [4, 'things you can feel'], [3, 'things you can hear'], [2, 'things you can smell'], [1, 'thing you can taste']] as const;
/** Tap a circle for each thing found. When they're all full, the next one comes by itself. */
export function Grounding({ onDone }: { onDone: () => void }) {
  const [at, setAt] = useState(0), [found, setFound] = useState(0), still = useReducedMotion(), [n, what] = SENSES[at], full = found >= n;
  const next = () => { if (at + 1 < SENSES.length) { setAt(at + 1); setFound(0); } else onDone(); };
  useEffect(() => { if (!full) return; const t = setTimeout(next, 650); return () => clearTimeout(t); }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="flex w-full flex-col items-center text-center">
    <AnimatePresence mode="wait"><motion.div key={at} role="status" initial={still ? false : { opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -24, transition: { duration: 0.2 } }}>
      <p className="font-display text-[4.5rem] leading-none">{n}</p><p className="mt-1 font-display text-[1.7rem] leading-tight">{what}</p>
    </motion.div></AnimatePresence>
    <div className="mt-6 flex justify-center gap-2">{Array.from({ length: n }, (_, i) => <button key={`${at}-${i}`} type="button" aria-label={`Found ${i + 1} of ${n}`} aria-pressed={i < found} data-sound="none" onClick={() => { play('pop', i + at); setFound(Math.max(found, i + 1)); }} className={cx('key grid size-12 place-items-center rounded-full', i < found && 'key-on')}>{i < found && <Check size={20} strokeWidth={3} aria-hidden />}</button>)}</div>
    <Button variant="soft" className="mt-6" onClick={next}>{at + 1 < SENSES.length ? 'Next' : 'Finish'}</Button>
  </div>;
}

const RING = [petalA, petalB, petalC, petalA, petalB, petalC];
function Petals({ onDone }: { onDone: () => void }) {
  const [gone, setGone] = useState<number[]>([]), still = useReducedMotion(), done = gone.length === RING.length;
  return <div className="flex flex-col items-center text-center">
    <p role="status" className="min-h-20 max-w-72 font-display text-[1.7rem] leading-tight text-balance">{done ? 'They can wait. You can rest.' : 'Give each petal one worry. Tap to let it go.'}</p>
    <div className="relative mt-6 size-64 max-[350px]:size-60">
      {done ? <motion.img src={flower} alt="" initial={still ? false : { scale: 0, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 60, damping: 12, delay: 0.5 }} className="absolute inset-8 w-48 max-[350px]:w-44" />
        : RING.map((src, i) => { const a = (i / RING.length) * 2 * Math.PI - Math.PI / 2, off = gone.includes(i); return <motion.button key={i} type="button" aria-label={`Petal ${i + 1}`} disabled={off} data-sound="none" onClick={() => { play('letgo'); setGone((g) => [...g, i]); }} style={{ left: `${50 + 34 * Math.cos(a)}%`, top: `${50 + 34 * Math.sin(a)}%` }} className="absolute -mt-9 -ml-9 grid size-18 place-items-center"
          animate={off ? (still ? { opacity: 0 } : { y: -420, x: i % 2 ? 50 : -50, rotate: 200, opacity: 0 }) : { opacity: 1 }} transition={{ duration: still ? 0 : 2.4, ease: 'easeOut' }}><img src={src} alt="" className="max-h-16 w-14 object-contain" style={{ rotate: `${i * 60}deg` }} /></motion.button>; })}
    </div>
    <Button variant="soft" className="mt-6" onClick={done ? () => setGone([]) : onDone}>{done ? 'Again' : 'Stop'}</Button>
  </div>;
}

const LOOSE = ['Drop your shoulders.', 'Unclench your jaw.', 'Open your hands.', 'Let your belly go soft.'];
function Loosen({ onDone }: { onDone: () => void }) {
  const [at, setAt] = useState(0), still = useReducedMotion();
  return <div className="flex flex-col items-center text-center">
    <AnimatePresence mode="wait"><motion.p key={at} role="status" initial={still ? false : { opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40, transition: { duration: 0.4 } }} transition={{ duration: 0.9, ease: 'easeOut' }} className="flex min-h-28 max-w-72 items-center font-display text-[2.3rem] leading-tight text-balance">{LOOSE[at]}</motion.p></AnimatePresence>
    <p role="img" aria-label={`${at + 1} of ${LOOSE.length}`} className="mt-4 flex gap-2">{LOOSE.map((_, i) => <span key={i} className={cx('size-2.5 rounded-full', i <= at ? 'bg-accent' : 'bg-edge')} />)}</p>
    <Button variant="soft" className="mt-6" onClick={() => (at + 1 < LOOSE.length ? setAt(at + 1) : onDone())}>{at + 1 < LOOSE.length ? 'Next' : 'Finish'}</Button>
  </div>;
}

/** Fills the screen, so there's only this one thing to look at. */
export function CalmStage({ what, onClose }: { what: Calm | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), [over, setOver] = useState(false);
  useEffect(() => { const d = ref.current; setOver(false); if (what && d && !d.open) d.showModal(); if (!what && d?.open) d.close(); }, [what]);
  const end = () => setOver(true), views: Record<Calm, ReactNode> = { breathe: <Breathe onDone={end} />, ground: <Grounding onDone={end} />, petals: <Petals onDone={onClose} />, loosen: <Loosen onDone={end} /> };
  return <dialog ref={ref} aria-label={what ? CALM[what] : 'Calm'} onClose={onClose} className="stage">{what && <div className="flex h-full flex-col px-5 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
    <div className="relative z-10 flex items-center justify-between"><h2 className="text-[1.75rem]">{CALM[what]}</h2><button type="button" onClick={onClose} aria-label="Close" className="key grid size-11 place-items-center rounded-full"><X size={20} /></button></div>
    <div className="flex min-h-0 flex-1 flex-col justify-center overflow-x-hidden overflow-y-auto">
      {over ? <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} onAnimationStart={() => play('bloom')} className="text-center"><p role="status" className="font-display text-[2.2rem] leading-tight">You’re here. That’s enough.</p><div className="mt-7 flex justify-center gap-3"><Button variant="soft" onClick={() => setOver(false)}>Again</Button><Button onClick={onClose}>Done</Button></div></motion.div> : views[what]}
    </div>
  </div>}</dialog>;
}
