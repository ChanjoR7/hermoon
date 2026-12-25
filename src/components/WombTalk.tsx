import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import { ChevronRight, MessageCircle } from 'lucide-react';
import { mayTalk, type Line } from '../engine/chatter';
import { play } from '../lib/sound';
import leaf from '../assets/bloom/leafL.webp';
import { Dots, Words } from './Carer';

const TICK = 500, FIRST = 1500, GAP = 20000, STAY = 10500, TYPE = 1700, BACK = 2500, HELLO = 6500; // she says hi soon after the flower opens
const IDLE = ['wink', 'happy', 'wow', 'calm', 'happy'];
const heard = new Set<string>(); // each line is said once each time the app is opened
const busy = () => document.hidden || !!document.querySelector('dialog[open]');

/** Gives the womb a life of its own: it pulls a face now and then, moves, and says something. */
export function useWomb(awake: boolean, lines: Line[]) {
  const still = useReducedMotion(), [look, setLook] = useState<string | null>(null), [line, setLine] = useState<Line | null>(null), [missed, setMissed] = useState<Line | null>(null);
  const rotate = useMotionValue(0), scaleY = useMotionValue(1), y = useMotionValue(0);
  const all = useRef(lines); all.current = lines;
  const move = useCallback((kind: number) => {
    if (still) return;
    if (kind % 3 === 0) animate(rotate, [0, -3.5, 3, -2, 1, 0], { duration: 1.1 });
    else if (kind % 3 === 1) { animate(scaleY, [1, 0.95, 1.03, 0.99, 1], { duration: 0.8 }); animate(y, [0, 3, -9, 0], { duration: 0.8 }); }
    else animate(rotate, [0, 3, 3, 0], { duration: 1.7, times: [0, 0.25, 0.7, 1] }); // tilts its head
  }, [still, rotate, scaleY, y]);
  const react = useCallback((face: string, kind = 1) => { setLook(face); move(kind); }, [move]);
  useEffect(() => { if (!look || line) return; const t = setTimeout(() => setLook(null), 1900); return () => clearTimeout(t); }, [look, line]);
  useEffect(() => {
    if (!awake) return;
    let talk = heard.size ? BACK : FIRST, idle = 3200, n = 0, showing = 0, hello = false;
    const t = setInterval(() => {
      if (busy()) return;
      if (showing) { showing -= TICK; if (showing <= 0) { showing = 0; setLine((l) => { if (l?.go && !l.hi) setMissed(l); return null; }); talk = hello ? BACK : GAP; hello = false; idle = 5000; } return; }
      if ((talk -= TICK) <= 0) {
        const next = mayTalk() ? all.current.find((l) => !heard.has(l.text)) : undefined; talk = GAP;
        if (next) { play('leaf'); heard.add(next.text); setLine(next); react(next.look, n++); hello = !!next.hi; showing = hello ? HELLO : STAY; return; }
      }
      if ((idle -= TICK) <= 0) { react(IDLE[n % IDLE.length], n); n++; idle = 6500 + (n % 3) * 2000; }
    }, TICK);
    return () => clearInterval(t);
  }, [awake, react]);
  return { look: line ? line.look : look, line, talking: !!line, react, missed: missed && lines.some((l) => l.text === missed.text) ? missed : null, hush: () => { setLine(null); setMissed(null); }, body: { rotate, scaleY, y } };
}

/**
 * What Lutéa says grows out of her: a stalk comes from the neck of the womb, a leaf opens at its end, and her words are on the leaf.
 * When she's done it folds back in. What wasn't answered stays as a small leaf to tap.
 */
export function Bubble({ line, missed, onTap }: { line: Line | null; missed: Line | null; onTap: (l: Line) => void }) {
  return <div className="pointer-events-none absolute bottom-2 left-4 z-20 flex w-[43%] justify-end">
    <AnimatePresence mode="wait">{line ? <Leaf key={line.text}><Says line={line} onTap={() => onTap(line)} /></Leaf>
      : missed && <Leaf key="missed" calm><button type="button" aria-label="Lutéa has a message" onClick={() => onTap(missed)} style={shape(22)} className="pointer-events-auto relative grid size-12 place-items-center bg-surface text-accent shadow-[var(--lift)]"><MessageCircle size={20} aria-hidden /></button></Leaf>}</AnimatePresence>
  </div>;
}

/** Pointed where the stalk joins and at the far tip, round on the other two corners. */
const shape = (r: number) => ({ borderTopLeftRadius: r, borderTopRightRadius: 3, borderBottomRightRadius: r, borderBottomLeftRadius: 7 });

function Leaf({ calm, children }: { calm?: boolean; children: ReactNode }) {
  const still = useReducedMotion(), fold = { type: 'spring' as const, stiffness: 95, damping: 11 };
  const sprout = (delay: number, from: number, to: number) => ({ initial: { scale: 0, rotate: from }, animate: { scale: 1, rotate: to }, exit: { scale: 0, rotate: from, transition: { duration: 0.2 } }, transition: { ...fold, delay } });
  if (still) return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative">{children}</motion.div>;
  return <motion.div className="relative" exit={{ opacity: 1, transition: { duration: 0.42 } }}>
    <div aria-hidden className="absolute top-0 right-0 z-10 size-0" style={{ transform: 'scale(var(--sprig, 1))' }}>
      <svg viewBox="0 0 40 40" className="absolute -top-9 -left-1 size-10 overflow-visible" fill="none" stroke="#5d8a3c" strokeWidth="3.5" strokeLinecap="round"><motion.path d="M34 2C36 18 22 24 4 36" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} exit={{ pathLength: 0, opacity: 0, transition: { duration: 0.22, delay: 0.18 } }} transition={{ pathLength: { duration: 0.45, ease: 'easeOut' }, opacity: { duration: 0.05 } }} /></svg>
      <motion.img src={leaf} alt="" className="absolute -top-7 -left-9 w-10 max-w-none" style={{ transformOrigin: '96% 80%' }} {...sprout(0.3, 80, 16)} />
      <motion.img src={leaf} alt="" className="absolute -top-3 left-1 w-7 max-w-none" style={{ transformOrigin: '96% 80%' }} {...sprout(0.42, 110, 196)} />
    </div>
    <motion.div style={{ transformOrigin: '100% 0%' }} initial={{ scaleX: 0.05, scaleY: 0, rotate: 62, opacity: 0 }} animate={{ scaleX: 1, scaleY: 1, rotate: 0, opacity: 1 }} exit={{ scaleX: 0.05, scaleY: 0, rotate: 50, opacity: 0, transition: { duration: 0.26, ease: 'easeIn' } }} transition={{ ...fold, delay: 0.34, opacity: { duration: 0.12, delay: 0.34 } }}>
      <div className={calm ? undefined : 'leaf-sway'}>{children}</div>
    </motion.div>
  </motion.div>;
}

/** She types first, on a small leaf. Then it grows to fit her words. */
function Says({ line, onTap }: { line: Line; onTap: () => void }) {
  const still = useReducedMotion(), [typed, setTyped] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTyped(true), still ? 0 : TYPE); return () => clearTimeout(t); }, [still]);
  return <motion.button layout={!still} transition={{ type: 'spring', stiffness: 170, damping: 17 }} type="button" aria-label={line.text} onClick={onTap} style={shape(24)}
    className="womb-says pointer-events-auto block min-h-11 bg-surface px-4 py-2.5 text-left text-[0.95rem] leading-snug font-semibold text-balance text-ink shadow-[var(--lift)] max-[350px]:px-3 max-[350px]:py-2 max-[350px]:text-sm">
    {typed ? <motion.span layout={still ? false : 'position'} className="block"><Words text={line.text} />{line.go && <ChevronRight size={16} aria-hidden className="ml-0.5 inline align-[-0.2em]" />}</motion.span> : <Dots />}
  </motion.button>;
}
