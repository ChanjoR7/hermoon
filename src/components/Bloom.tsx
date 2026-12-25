import { cubicBezier, motion, useTransform, type MotionValue } from 'framer-motion';
import { FaceMarks } from './Faces';
import stem from '../assets/bloom/stem.webp';
import ring0 from '../assets/bloom/ring0.webp';
import ring1 from '../assets/bloom/ring1.webp';
import ring2 from '../assets/bloom/ring2.webp';
import ring3 from '../assets/bloom/ring3.webp';
import ring4 from '../assets/bloom/ring4.webp';
import leafL from '../assets/bloom/leafL.webp';
import leafT from '../assets/bloom/leafT.webp';
import petalA from '../assets/bloom/petalA.webp';
import petalB from '../assets/bloom/petalB.webp';
import petalC from '../assets/bloom/petalC.webp';
import sepal from '../assets/bloom/sepal.webp';
import garden from '../assets/bloom/garden.webp';

/*
 * One photograph, cut along its own petal edges. Every position below is in the photo's pixels (1920 × 1275).
 * Opening the app moves each piece from its place in the closed bud to its place in the photo.
 */
export const W = 1920, H = 1275;
export const BASE = [1262, 838]; // where the stem meets the flower
export const HEART = [1352, 452]; // the middle of the open flower
export const BUD = [1262, 672]; // the middle of the bud
const u = (px: number) => `${(px / H) * 100}cqh`;

type Pose = { x: number; y: number; rotate: number; scale: number; opacity?: number };
interface Piece {
  src: string; at: [number, number, number, number]; // left, top, width, height
  pin: [number, number]; // the point it turns around
  from: Pose; to?: Partial<Pose>; when: [number, number];
}
const OPEN: Pose = { x: 0, y: 0, rotate: 0, scale: 1 };

const ring = (src: string, at: Piece['at'], scale: number, rotate: number, when: Piece['when']): Piece =>
  ({ src, at, pin: [HEART[0] - at[0], HEART[1] - at[1]], from: { x: BUD[0] - HEART[0], y: BUD[1] - HEART[1], rotate, scale }, when });
const RINGS = [
  ring(ring0, [938, 122, 733, 717], 0.17, -64, [0.34, 1]),
  ring(ring1, [1002, 192, 592, 525], 0.2, -52, [0.27, 0.93]),
  ring(ring2, [1095, 217, 495, 498], 0.25, -40, [0.2, 0.86]),
  ring(ring3, [1155, 270, 352, 385], 0.33, -28, [0.14, 0.78]),
  ring(ring4, [1214, 318, 256, 255], 0.42, -18, [0.08, 0.7]),
];
/** Bud petals stand on the stem and fold down and outwards. */
const petal = (src: string, w: number, h: number, lean: number, dx: number, fall: number, when: Piece['when'], scale = 1): Piece =>
  ({ src, at: [BASE[0] - w / 2 + dx, BASE[1] - h * 0.955, w, h], pin: [w / 2, h * 0.955], from: { x: 0, y: 0, rotate: lean, scale, opacity: 1 }, to: { rotate: fall, scale: scale * 0.3, opacity: 0 }, when });
const BACK = [petal(petalC, 213, 371, -13, -8, -66, [0.1, 0.6]), petal(petalC, 213, 371, 14, 8, 70, [0.12, 0.62], 0.97), petal(petalA, 247, 354, 2, 0, 8, [0.16, 0.56], 1.02)];
const FRONT = [petal(petalB, 254, 330, 7, 14, 92, [0.06, 0.5], 0.93), petal(petalA, 247, 354, -6, -10, -88, [0.03, 0.47], 0.9)];
const SEPALS = [petal(sepal, 119, 118, -30, -20, -74, [0.05, 0.5], 0.8), petal(sepal, 119, 118, 32, 20, 78, [0.05, 0.5], 0.8), petal(sepal, 119, 118, 0, 0, 0, [0.05, 0.5], 0.86)];
/** Two leaves grow with the flower's outer petals, so they never come away from it. One small leaf belongs to the bud and tucks away. */
const LEAVES: Piece[] = [
  ring(leafL, [644, 400, 329, 207], 0.17, 0, [0.34, 1]),
  { ...ring(leafT, [1091, 1, 307, 172], 0.17, 0, [0.34, 1]), to: { y: 14 } },
  { src: leafL, at: [644, 400, 329, 207], pin: [325, 118], from: { x: 283, y: 316, rotate: 28, scale: 0.55 }, to: { x: 283, y: 316, rotate: 60, scale: 0 }, when: [0.1, 0.62] },
];

const ease = cubicBezier(0.45, 0.05, 0.25, 1);
function Layer({ piece: { src, at, pin, from, to, when }, p, posed }: { piece: Piece; p: MotionValue<number>; posed?: boolean }) {
  const end = { ...OPEN, ...to }, o = { ease };
  const x = useTransform(p, when, [u(from.x), u(end.x)], o), y = useTransform(p, when, [u(from.y), u(end.y)], o);
  const rotate = useTransform(p, when, [from.rotate, end.rotate], o), scale = useTransform(p, when, [from.scale, end.scale], o);
  // Petals stay solid while they fold away, and only fade at the very end.
  const opacity = useTransform(p, posed ? [when[0] + (when[1] - when[0]) * 0.3, when[0] + (when[1] - when[0]) * 0.6] : [when[0] + (when[1] - when[0]) * 0.82, when[1]], [1, from.opacity == null ? 1 : end.opacity ?? 1]);
  return <motion.img src={src} alt="" draggable={false} className="absolute max-w-none will-change-transform" style={{ left: `${(at[0] / W) * 100}%`, top: `${(at[1] / H) * 100}%`, width: `${(at[2] / W) * 100}%`, height: `${(at[3] / H) * 100}%`, transformOrigin: `${(pin[0] / at[2]) * 100}% ${(pin[1] / at[3]) * 100}%`, x, y, rotate, scale, opacity }} />;
}

const PIECES = [...LEAVES, ...BACK, ...RINGS, ...FRONT, ...SEPALS];

export const loadBloom = () => Promise.all([stem, ring0, ring1, ring2, ring3, ring4, leafL, leafT, petalA, petalB, petalC, sepal, garden].map((src) => { const i = new Image(); i.src = src; return i.decode().catch(() => {}); }));

/** Draws the open flower, without its stem, onto a canvas. `x`, `y` and `k` place the photo's corner and scale. */
export function drawBloom(c: CanvasRenderingContext2D, x: number, y: number, k: number) {
  const put = (src: string, l: number, t: number, w: number, h?: number) => { const i = new Image(); i.src = src; if (i.complete && i.naturalWidth) c.drawImage(i, x + l * k, y + t * k, w * k, (h ?? (w * i.naturalHeight) / i.naturalWidth) * k); };
  [LEAVES[0], LEAVES[1], ...RINGS].forEach(({ src, at, to }) => put(src, at[0], at[1] + (to?.y ?? 0), at[2], at[3]));
}

/** Part-way open, the flower hasn't reached down to its stem yet, so the stem comes up to meet it. */
const reach = (p: number) => {
  const t = (from: number, to: number) => ease(Math.min(1, Math.max(0, (p - from) / (to - from))));
  const bottom = (s: number, below: number, k: number) => HEART[1] + (BUD[1] - HEART[1]) * (1 - k) + below * (s + (1 - s) * k);
  const gap = BASE[1] - Math.max(bottom(0.17, 387, t(0.34, 1)), bottom(0.2, 265, t(0.27, 0.93)));
  return -Math.max(0, gap + 22) * Math.min(1, Math.max(0, (p - 0.2) / 0.2)) * (p === 1 ? 0 : 1);
};

/** `posed` is for a flower that rests part-way open, instead of passing through.
 * The whole flower, from closed bud (0) to open (1). Its parent sets the size and is a size container. */
export const Bloom = ({ p, posed }: { p: MotionValue<number>; posed?: boolean }) => <>
  <motion.img src={stem} alt="" className="stem absolute max-w-none" style={{ left: `${(1226 / W) * 100}%`, top: `${(806 / H) * 100}%`, width: `${(95 / W) * 100}%`, y: useTransform(p, (v) => u(reach(v))) }} />
  {PIECES.map((x, i) => <Layer key={i} piece={x} p={p} posed={posed} />)}
</>;

/** The face rides from the middle of the bud to the middle of the open flower. Same box as the flower. */
export function BloomFace({ p, mood, bend, talking, size = 1 }: { size?: number; p: MotionValue<number>; mood?: string | null; bend: number; talking?: boolean }) {
  const left = useTransform(p, [0, 1], [`${(BUD[0] / W) * 100}%`, `${(HEART[0] / W) * 100}%`]), top = useTransform(p, [0, 1], [`${((BUD[1] + 10) / H) * 100}%`, `${((HEART[1] + 30) / H) * 100}%`]);
  const scale = useTransform(p, [0, 1], [0.62 * size, size]);
  return <motion.svg viewBox="0 0 100 60" aria-hidden="true" style={{ left, top, scale, x: '-50%', y: '-50%' }} className="absolute w-[16%] overflow-visible"><FaceMarks mood={mood} bend={bend} talking={talking} /></motion.svg>;
}
