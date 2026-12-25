import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import petalA from '../assets/bloom/petalA.webp';
import petalB from '../assets/bloom/petalB.webp';
import petalC from '../assets/bloom/petalC.webp';
import { makePetals, step, type Petal, type Spot } from '../lib/petals';

const PICS = [petalA, petalB, petalC];

/** Real petals drifting behind everything. They slip away from a finger, then settle back into falling. */
export function Petals({ count = 15, up = false, edges = false }: { count?: number; up?: boolean; edges?: boolean }) {
  const still = useReducedMotion(), ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current, c = el?.getContext('2d'); if (still || !el || !c) return;
    const dpr = Math.min(devicePixelRatio || 1, 2), pics = PICS.map((src) => { const i = new Image(); i.src = src; return i; }), small: (HTMLCanvasElement | null)[] = [null, null, null];
    let w = 0, h = 0, petals: Petal[] = [], touch: Spot | null = null, frame = 0, last = 0;
    const size = () => { const nw = el.clientWidth, nh = el.clientHeight; if (!nw || !nh || (nw === w && nh === h)) return; if (!petals.length) petals = makePetals(count, nw, nh, edges); w = nw; h = nh; el.width = w * dpr; el.height = h * dpr; };
    // The photos are large, so each is made small once instead of on every frame.
    const pic = (n: number) => { const i = pics[n]; if (small[n] || !i.complete || !i.naturalWidth) return small[n]; const s = document.createElement('canvas'), k = (46 * dpr) / Math.max(i.naturalWidth, i.naturalHeight); s.width = Math.ceil(i.naturalWidth * k); s.height = Math.ceil(i.naturalHeight * k); s.getContext('2d')!.drawImage(i, 0, 0, s.width, s.height); return (small[n] = s); };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw); const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
      for (const p of petals) {
        step(p, dt, now / 1000, w, h, touch, up); const i = pic(p.pic); if (!i) continue; const k = p.size / Math.max(i.width, i.height);
        c.save(); c.translate(p.x, p.y); c.rotate(p.turn); c.scale(0.55 + 0.45 * Math.abs(Math.cos(now / 1400 + p.phase)), 1); c.globalAlpha = 0.9; c.drawImage(i, (-i.width * k) / 2, (-i.height * k) / 2, i.width * k, i.height * k); c.restore();
      }
    };
    const at = (x: number, y: number) => { const b = el.getBoundingClientRect(); touch = { x: x - b.left, y: y - b.top }; }, gone = () => { touch = null; };
    // Touch events keep coming while the page scrolls; pointer events stop.
    const finger = (e: TouchEvent) => { const f = e.touches[0]; if (f) at(f.clientX, f.clientY); }, mouse = (e: PointerEvent) => { if (e.pointerType !== 'touch') at(e.clientX, e.clientY); };
    const run = () => { cancelAnimationFrame(frame); if (!document.hidden) { last = performance.now(); frame = requestAnimationFrame(draw); } };
    const ro = new ResizeObserver(size); ro.observe(el); size(); run();
    const o = { passive: true }; addEventListener('touchstart', finger, o); addEventListener('touchmove', finger, o); addEventListener('touchend', gone, o); addEventListener('touchcancel', gone, o); addEventListener('pointermove', mouse, o); document.documentElement.addEventListener('pointerleave', gone); document.addEventListener('visibilitychange', run);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); removeEventListener('touchstart', finger); removeEventListener('touchmove', finger); removeEventListener('touchend', gone); removeEventListener('touchcancel', gone); removeEventListener('pointermove', mouse); document.documentElement.removeEventListener('pointerleave', gone); document.removeEventListener('visibilitychange', run); };
  }, [still, count, up, edges]);
  return still ? null : <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
}
