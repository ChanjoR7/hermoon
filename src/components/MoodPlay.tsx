import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { Droplet, Droplets, Ellipsis, Hand, Heart, HeartHandshake, Moon, MoveHorizontal, PenLine, Plus, Soup, Thermometer, Toilet, Waves, Zap, type LucideIcon } from 'lucide-react';
import { CATEGORY } from '../data/categories';
import { BASE, Bloom, BloomFace, H, loadBloom, W } from './Bloom';
import { Blossom, Garden, Petals } from './Faces';
import { play } from '../lib/sound';
import { cx } from './ui';

/** How open the flower rests at each rating. It skips the moment where the bud's petals are half faded. */
const OPENNESS = [0.03, 0.1, 0.17, 0.5, 0.56, 0.64, 0.73, 0.82, 0.91, 1];
const openness = (v: number | null) => OPENNESS[(v ?? 6) - 1];

/** Rain for a low day, loose petals for a good one. */
function Weather({ value }: { value: number | null }) {
  const kind = value == null ? null : value <= 3 ? 'rain' : value >= 8 ? 'petals' : null;
  if (!kind) return null;
  return <div aria-hidden className="pointer-events-none absolute inset-0">{Array.from({ length: kind === 'rain' ? 16 : 9 }, (_, i) => (
    <span key={kind + i} className={cx('absolute top-0', kind === 'rain' ? 'h-5 w-[2px] rounded-full bg-ink' : 'h-5 w-3 rounded-[100%_0] bg-accent')}
      style={{ left: `${(i * 37 + 6) % 97}%`, opacity: 0, ['--o' as string]: kind === 'rain' ? 0.35 : 0.8, ['--dx' as string]: kind === 'rain' ? '-1rem' : `${((i * 53) % 90) - 45}px`, ['--spin' as string]: kind === 'rain' ? '3deg' : `${200 + i * 50}deg`, animation: `fall ${kind === 'rain' ? 1.1 + (i % 4) * 0.2 : 4 + (i % 4)}s linear ${-(i * 0.73)}s infinite` }} />
  ))}</div>;
}

/** The flower with its weather, its face and whatever has been planted around it. Fills the height it's given. */
export function FlowerFigure({ value, mood, moods, onTap }: { value: number | null; mood?: string | null; moods: string[]; onTap?: () => void }) {
  const still = useReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; loadBloom().then(() => live && setReady(true)); return () => { live = false; }; }, []);
  const target = useMotionValue(openness(value));
  const soft = useSpring(target, { stiffness: 90, damping: 16 });
  const p = useTransform(still ? target : soft, (v) => Math.min(1, Math.max(0, v)));
  useEffect(() => { target.set(openness(value)); }, [value, target]);
  const droop = useTransform(p, [0, 0.35, 1], [-13, -4, 0]);
  const wiggle = useMotionValue(0), hop = useMotionValue(1);
  const tickle = () => { if (!still) { animate(wiggle, [0, -7, 6, -4, 2, 0], { duration: 0.7 }); animate(hop, [1, 0.94, 1.05, 1], { duration: 0.5 }); } onTap?.(); };
  const planted = useRef(moods.length);
  // The big flower gives a little hop when a new one is planted.
  useEffect(() => { if (moods.length > planted.current && !still) animate(hop, [1, 0.94, 1.05, 1], { duration: 0.5 }); planted.current = moods.length; }, [moods.length, hop, still]);
  return (
    <div className="absolute inset-0 [container-type:size]">
      <Weather value={value} />
      <motion.button type="button" aria-label="Tickle the flower" onClick={tickle} style={{ rotate: wiggle, scale: hop }} className="absolute inset-x-12 inset-y-0 origin-bottom [clip-path:inset(-9rem_-9rem_-1.6rem_-9rem)]">
        <motion.span aria-hidden style={{ rotate: droop }} initial={{ opacity: 0 }} animate={{ opacity: ready ? 1 : 0 }} className="absolute inset-0 block origin-bottom">
          <span className="absolute bottom-10 left-1/2 block w-[min(38rem,calc((100cqh-2.2rem)*2.28))] [container-type:size]" style={{ aspectRatio: `${W} / ${H}`, transform: `translate(${(-1304 / W) * 100}%, ${((H - BASE[1]) / H) * 100}%)` }}>
            <Bloom p={p} posed /><BloomFace p={p} mood={mood} bend={((value ?? 6) - 5) * 0.85} />
          </span>
        </motion.span>
      </motion.button>
      <Garden moods={moods} />
    </div>
  );
}

/** Slide along the glass and the flower opens or closes with the mood. Leaving it alone records no rating. */
export function MoodSlider({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const still = useReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  const drag = (e: React.PointerEvent) => {
    const b = track.current!.getBoundingClientRect(), knob = b.height;
    const v = 1 + Math.round(Math.min(1, Math.max(0, (e.clientX - b.left - knob / 2) / (b.width - knob))) * 9);
    if (v !== value) { play('step', v - 1); onChange(v); }
  };
  const at = ((value ?? 6) - 1) / 9;
  const spring = { type: 'spring', stiffness: 420, damping: 26 } as const;
  return (
      <div ref={track} className="glass relative h-14 cursor-pointer [@media(max-height:600px)]:-my-0.5 touch-pan-y rounded-full select-none has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-second"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag(e); }} onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && drag(e)}>
        <input type="range" min={1} max={10} step={1} value={value ?? 6} aria-label="Overall mood" aria-valuetext={value == null ? 'Not set' : `${value} out of 10`} onChange={(e) => onChange(+e.target.value)} className="pointer-events-none absolute inset-0 size-full opacity-0" />
        <span aria-hidden className={cx('absolute inset-y-0 left-6 flex items-center font-semibold transition-opacity', value != null && value < 4 && 'opacity-0')}>Low</span>
        <span aria-hidden className={cx('absolute inset-y-0 right-6 flex items-center font-semibold transition-opacity', value != null && value > 7 && 'opacity-0')}>Good</span>
        <div className="pointer-events-none absolute inset-y-0 right-14 left-0">
          <motion.span aria-hidden initial={false} animate={{ left: `${at * 100}%` }} transition={spring} className="absolute inset-y-1 ml-1 grid w-12">
            <motion.span key={value} initial={still ? false : { scaleX: 1.3, scaleY: 0.84 }} animate={{ scaleX: 1, scaleY: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 12 }} className="drop-lens grid size-12 place-items-center rounded-full font-display text-2xl text-on-accent">{value ?? <MoveHorizontal size={22} />}</motion.span>
          </motion.span>
        </div>
      </div>
  );
}

const W4 = 22.2; // a bubble's place, as a share of the width
const SIZES = [1, 0.95, 0.98, 0.95, 0.96, 1, 0.95, 0.99, 1, 0.96, 1, 0.94, 0.98, 0.96, 1];
const FOUR = Array.from({ length: 12 }, (_, i) => { const row = Math.floor(i / 4); return { x: (i % 4) * W4 + (row % 2 ? W4 / 2 : 0) + W4 / 2 + 0.1, y: row * W4 * 0.9 + W4 / 2 }; });
/** The panel's height as a share of its width, in %. Every step of the check-in uses it. */
export const TALL = FOUR.at(-1)!.y + W4 / 2;
/** Fifteen feelings: three rows of five, each bobbing a little out of line. */
const FIVE = Array.from({ length: 15 }, (_, i) => ({ x: (i % 5) * 20 + 10, y: 10.6 + Math.floor(i / 5) * 20.4 + (i % 2 ? 0.8 : -0.8) }));

interface Bubble { id: string; label: string; name?: string; on: boolean; flower: ReactNode; toggles?: boolean }
/** Small flowers in glass bubbles. Tapping one makes it swell and nudges its neighbours. */
function Bubbles({ label, items, onTap, five }: { five?: boolean; label: string; items: Bubble[]; onTap: (id: string) => void }) {
  const SPOT = five ? FIVE : FOUR, D = five ? 20 : 22.2, drop = items.length <= 8 ? D * 0.45 : 0; // two rows sit in the middle
  const [poke, setPoke] = useState<{ i: number; n: number } | null>(null);
  const still = useReducedMotion();
  return (
    <div role="group" aria-label={label} className="relative w-full" style={{ aspectRatio: `100 / ${TALL}` }}>
      {items.map((o, i) => {
        const s = SPOT[i], from = poke && poke.i !== i ? SPOT[poke.i] : null;
        const dx = from ? s.x - from.x : 0, dy = from ? s.y - from.y : 0, far = Math.hypot(dx, dy), push = !still && from && far < D * 1.4 ? 11 / far : 0;
        return (
          <motion.div key={o.id} className={cx('absolute aspect-square', o.on && 'z-10')} style={{ width: `${D * SIZES[i]}%`, left: `${s.x - (D * SIZES[i]) / 2}%`, top: `${((s.y + drop - (D * SIZES[i]) / 2) / TALL) * 100}%` }} initial={{ scale: 0.4 }} animate={{ scale: o.on ? 1.06 : 0.95 }} transition={{ type: 'spring', stiffness: 320, damping: 11, delay: poke ? 0 : i * 0.025 }}>
            <motion.div key={push ? poke!.n : 'rest'} className="size-full" animate={push ? { x: [0, dx * push, dx * push * -0.3, 0], y: [0, dy * push, dy * push * -0.3, 0] } : undefined} transition={{ duration: 0.55, ease: 'easeOut' }}>
              <button type="button" aria-pressed={o.toggles ? o.on : undefined} aria-label={o.name} data-sound="none" onClick={() => { play('pop', i); setPoke({ i, n: (poke?.n ?? 0) + 1 }); onTap(o.id); }} className={cx('key grid size-full place-content-center rounded-full text-[clamp(0.6rem,3.05vw,0.82rem)] font-semibold', o.on && 'key-on')}><span className="grid justify-items-center"><span className={cx('blossom -mt-1 block max-h-13 max-w-13', five ? 'size-[10.8vw] max-h-11 max-w-11' : 'size-[12.5vw]', o.on && 'blossom-on')}>{o.flower}</span><span className="leading-tight">{o.label}</span></span></button>
            </motion.div>
          </motion.div>
        );
      })}
    </div>
  );
}

export const MoodBubbles = ({ selected, onToggle }: { selected: string[]; onToggle: (id: string) => void }) =>
  <Bubbles five label={CATEGORY.mood.title} onTap={onToggle} items={CATEGORY.mood.options.map((o) => ({ id: o.id, label: o.id === 'low' ? 'Low' : o.label, on: selected.includes(o.id), toggles: true, flower: <Blossom mood={o.id} className="size-full" /> }))} />;

/** Short enough to sit inside a bubble. The full name is read out, and heads the pop-up. */
const BODY: Record<string, { icon: LucideIcon; color: string; petals: number; slim?: number; label?: string }> = {
  bleeding: { icon: Droplet, color: '#ea7f93', petals: 6 }, discharge: { icon: Droplets, color: '#8ec7ea', petals: 8 }, headache: { icon: Zap, color: '#f4c542', petals: 10, slim: 0.75 }, abdomen: { icon: Waves, color: '#f5a57e', petals: 5 },
  breast: { icon: Heart, color: '#f4a3c8', petals: 7 }, digestion: { icon: Soup, color: '#a9cc7e', petals: 6 }, fever: { icon: Thermometer, color: '#f08a78', petals: 9, slim: 0.8 }, energy: { icon: Moon, color: '#98a2dc', petals: 5, label: 'Sleep' },
  intimacy: { icon: HeartHandshake, color: '#e58fa6', petals: 7, label: 'Sex' }, urination: { icon: Toilet, color: '#79c8b8', petals: 8 }, skin: { icon: Hand, color: '#f2bf98', petals: 6, label: 'Skin' }, other: { icon: Ellipsis, color: '#c79be0', petals: 7, label: 'Other' }, mood: { icon: PenLine, color: '#d9c7a4', petals: 5 }, more: { icon: Plus, color: '#c9c3d6', petals: 8 },
};
export const BodyBubbles = ({ items, onOpen, more }: { more: boolean; items: { id: string; label: string; on: boolean; note: string }[]; onOpen: (id: string) => void }) =>
  <Bubbles five={items.length > 12} label="Anything else?" onTap={onOpen} items={(more ? [...items, { id: 'more', label: 'More', on: false, note: '' }] : items).map((x) => { const { icon: Icon, label, ...look } = BODY[x.id]; return { id: x.id, label: label ?? x.label, name: x.on ? `${x.label}: ${x.note || 'noted'}` : x.label, on: x.on, flower: <Petals look={look} className="size-full"><Icon x={-17} y={-17} width={34} height={34} color="#281a33" strokeWidth={2.2} /></Petals> }; })} />;

/** A small flower that gains a petal for every part filled in. */
export const PetalCount = ({ total, filled }: { total: number; filled: number }) => (
  <svg viewBox="-50 -50 100 100" className="size-12 shrink-0" aria-hidden="true">
    {Array.from({ length: total }, (_, i) => <g key={i} transform={`rotate(${(i * 360) / total})`}>
      <ellipse cy="-31" rx="8" ry="15" fill="var(--tint-2)" stroke="var(--edge)" strokeWidth="1.5" />
      <motion.ellipse cy="-31" rx="8" ry="15" fill="var(--accent)" initial={false} animate={{ scale: i < filled ? 1 : 0 }} transition={{ type: 'spring', stiffness: 260, damping: 12 }} />
    </g>)}
    <circle r="11" fill="var(--third)" />
  </svg>
);
