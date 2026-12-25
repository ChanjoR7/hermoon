import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { CATEGORY } from '../data/categories';

type Eyes = 'dot' | 'wide' | 'joy' | 'shut' | 'squeeze' | 'heavy' | 'wink';
/** `bend` is the smile, `brow` lifts (+) or lowers (-) the inner ends of the brows. */
interface Look { eyes: Eyes; bend: number; brow?: number; wavy?: boolean; tear?: boolean; blush?: number; color: string; petals: number; slim?: number; open?: boolean }
export const LOOK: Record<string, Look> = {
  happy: { eyes: 'joy', bend: 5.5, color: '#f4c542', petals: 8 },
  calm: { eyes: 'shut', bend: 3, color: '#79c8b8', petals: 6 },
  normal: { eyes: 'dot', bend: 1.6, color: '#c79be0', petals: 5 },
  sad: { eyes: 'dot', bend: -4, brow: 6, tear: true, color: '#86b0e8', petals: 5 },
  anxious: { eyes: 'wide', bend: 0, brow: 5, wavy: true, color: '#f5b27a', petals: 9, slim: 0.8 },
  irritable: { eyes: 'heavy', bend: -1.6, brow: -6, color: '#f08a78', petals: 10, slim: 0.7 },
  emotional: { eyes: 'wide', bend: 3, brow: 4, tear: true, color: '#f497c4', petals: 6 },
  stressed: { eyes: 'squeeze', bend: 0, wavy: true, color: '#ee9d5c', petals: 11, slim: 0.65 },
  low: { eyes: 'heavy', bend: -2.8, brow: 4, color: '#98a2dc', petals: 5 },
  sensitive: { eyes: 'wide', bend: 1, brow: 3, blush: 1, color: '#f8b8cb', petals: 7 },
  frustrated: { eyes: 'dot', bend: -4.5, brow: -8, color: '#e2766f', petals: 9, slim: 0.75 },
  energetic: { eyes: 'wide', bend: 6, brow: 2, color: '#f7a64f', petals: 10, slim: 0.8 },
  lonely: { eyes: 'dot', bend: -2.2, brow: 5, color: '#8fa3c9', petals: 4 },
  exhausted: { eyes: 'heavy', bend: -0.8, color: '#a89bb8', petals: 6 },
  other: { eyes: 'dot', bend: 2.4, brow: 3, color: '#a9cc7e', petals: 7 },
};
/** Passing looks, for reacting. They aren't feelings anyone can pick. */
const PASSING: Record<string, Look> = {
  wink: { eyes: 'wink', bend: 5, color: '', petals: 0 }, wow: { eyes: 'wide', bend: 0, open: true, color: '', petals: 0 }, sleepy: { eyes: 'heavy', bend: 1.5, color: '', petals: 0 },
};
const INK = '#281a33';

/** Drawn in a 100 × 60 box. A feeling sets the whole expression; otherwise `bend` sets only the smile. */
export function FaceMarks({ mood, bend = 2, talking }: { mood?: string | null; bend?: number; talking?: boolean }) {
  const l: Look = (mood && (LOOK[mood] ?? PASSING[mood])) || { eyes: 'dot', bend, color: '', petals: 0 };
  const eye = (x: number, side: 1 | -1) => {
    if (l.eyes === 'joy' || (l.eyes === 'wink' && side < 0)) return <path d={`M${x - 8} 25Q${x} 12 ${x + 8} 25`} />;
    if (l.eyes === 'shut') return <path d={`M${x - 8} 20Q${x} 29 ${x + 8} 20`} />;
    if (l.eyes === 'squeeze') return <path d={`M${x - 7 * side} 14L${x + 6 * side} 21L${x - 7 * side} 28`} />;
    const r = l.eyes === 'wide' ? 9 : 7;
    return <g stroke="none"><circle cx={x} cy="22" r={r} fill={INK} /><circle cx={x + 2.6} cy={19.5} r={r * 0.34} fill="#fff" />{l.eyes === 'wide' && <circle cx={x - 3} cy="25.5" r="1.7" fill="#fff" />}{l.eyes === 'heavy' && <path d={`M${x - 10} 20H${x + 10}`} stroke={INK} strokeWidth="4.5" />}</g>;
  };
  const b = l.brow ?? 0, y = 41 - l.bend * 0.9;
  return (
    <g fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <g fill="#f07fb2" stroke="none" opacity={l.blush ?? 0.65}><ellipse cx="9" cy="37" rx="8.5" ry="5.5" /><ellipse cx="91" cy="37" rx="8.5" ry="5.5" /></g>
      <g className="blink">{eye(24, 1)}{eye(76, -1)}</g>
      {b !== 0 && <path strokeWidth="4" d={`M14 ${7 + b / 2}L33 ${7 - b / 2}M86 ${7 + b / 2}L67 ${7 - b / 2}`} />}
      <g className={talking ? 'talk' : undefined}>{l.open ? <ellipse cx="50" cy="44" rx="6" ry="7.5" fill={INK} stroke="none" /> : l.wavy ? <path d="M34 43q5.3-7 10.6 0t10.6 0t10.6 0" /> : <motion.path initial={false} animate={{ d: `M36 ${y}Q50 ${y + l.bend * 5.2} 64 ${y}` }} />}</g>
      {l.tear && <path className="tear" d="M80 32c5 7 6 10 6 13a6 6 0 0 1-12 0c0-3 1-6 6-13z" fill="#7cc4f2" stroke="none" />}
    </g>
  );
}

/** One feeling as a small flower with its own colour, petals and face. */
export function Blossom({ mood, className }: { mood: string; className?: string }) {
  return <Petals look={LOOK[mood] ?? LOOK.other} className={className}><g transform="translate(-23 -15) scale(.46)"><FaceMarks mood={mood} /></g></Petals>;
}

/** The flower itself. Its middle holds a face for a feeling, or a picture for something in the body. */
export function Petals({ look: l, className, children }: { look: Pick<Look, 'color' | 'petals' | 'slim'>; className?: string; children: ReactNode }) {
  return (
    <svg viewBox="-50 -50 100 100" className={className} aria-hidden="true">
      <g className="petals">{Array.from({ length: l.petals }, (_, i) => <ellipse key={i} cy="-28" rx={(l.slim ?? 1) * (l.petals > 7 ? 13 : 18)} ry="20" fill={l.color} stroke="#281a3330" strokeWidth="1.2" transform={`rotate(${(i * 360) / l.petals})`} />)}</g>
      <circle r="28" fill="#fff8ea" />
      {children}
    </svg>
  );
}

// Where each newly planted flower stands: from the left in %, and stem height in rem.
const PLOT = [[17, 2.6], [83, 2.9], [30, 1.3], [70, 1.2], [6, 1.1], [94, 1.3], [24, 3.9], [77, 4.3], [10, 3.6], [90, 4.1], [40, 0.5], [60, 0.5]];
/** The chosen feelings grow around the big flower. */
export const Garden = ({ moods }: { moods: string[] }) => (
  <div className="pointer-events-none absolute inset-0" role="img" aria-label={moods.map((m) => CATEGORY.mood.options.find((o) => o.id === m)?.label).join(', ')}>
    {moods.map((m, i) => { const [x, h] = PLOT[i % PLOT.length]; return (
      <motion.div key={m} className="absolute bottom-0 flex w-12 -translate-x-1/2 flex-col items-center" style={{ left: `${x}%`, transformOrigin: '50% 100%', zIndex: 10 - Math.round(h) }} initial={{ scale: 0, rotate: i % 2 ? 25 : -25 }} animate={{ scale: 1, rotate: (x - 50) / 7 }} transition={{ type: 'spring', stiffness: 170, damping: 9 }}>
        <Blossom mood={m} className="relative z-10 -mb-2 size-12" />
        <span className="w-1 rounded-full bg-[var(--leaf)]" style={{ height: `${h + 0.6}rem` }} />
      </motion.div>
    ); })}
  </div>
);
