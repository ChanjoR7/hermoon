import { useEffect, useId, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { endTour, keepTour, tour, tourAt, tourDone, type Step } from '../data/tour';
import { PHASES } from './Moon';
import { Button } from './ui';

interface Box { x: number; y: number; w: number; h: number }
const PAD = 7, EDGE = 14;
const find = (s: Step) => { for (const q of s.at ?? []) { const e = [...document.querySelectorAll<HTMLElement>(q)].find((x) => x.getClientRects().length > 0); if (e) return e; } };

/** Starts the guide on Today, once the page has settled, the first questions are answered and nothing else is open. */
export function Tour({ path, name }: { path: string; name: string }) {
  const [steps, setSteps] = useState<Step[] | null>(null), [again, setAgain] = useState(0);
  useEffect(() => { const f = () => setAgain((n) => n + 1); addEventListener('hermoon-guide', f); return () => removeEventListener('hermoon-guide', f); }, []);
  useEffect(() => {
    if (steps || path !== '/' || tourDone()) return;
    let calm = 0;
    const t = setInterval(() => {
      const busy = document.hidden || document.documentElement.hasAttribute('data-opening') || document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea') || !document.querySelector('[data-tour="check-in"]');
      calm = busy ? 0 : calm + 1;
      if (calm < 5) return;
      clearInterval(t); setSteps(tour(name));
    }, 250);
    return () => clearInterval(t);
  }, [path, again, name, steps]);
  return steps && <Guide steps={steps} path={path} onEnd={() => { endTour(); setSteps(null); }} />;
}

/** The page goes dark except for one thing. A line runs to it from a card that says what it does. It changes page by itself. */
function Guide({ steps, path, onEnd }: { steps: Step[]; path: string; onEnd: () => void }) {
  const [i, setI] = useState(() => Math.min(tourAt(), steps.length - 1)), [box, setBox] = useState<Box | null>(null), [size, setSize] = useState({ w: innerWidth, h: innerHeight, card: 190 });
  const ref = useRef<HTMLDialogElement>(null), card = useRef<HTMLDivElement>(null), hole = useRef<SVGPathElement>(null), ring = useRef<SVGRectElement>(null), id = useId(), still = useReducedMotion();
  const step = steps[i], last = i === steps.length - 1, travel = useNavigate(), way = useRef(1), held = useRef<number | null>(null);
  const to = (n: number) => { way.current = n < i ? -1 : 1; if (n >= steps.length) onEnd(); else setI(Math.max(0, n)); };
  const goOn = useRef(to); goOn.current = to;
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  useEffect(() => { keepTour(i); }, [i]);
  useEffect(() => { if (path !== step.page) travel(step.page, { replace: true }); }, [path, step.page, travel]);

  // Finds the thing, which may be on a page that is still opening, and follows it while it moves into place.
  useEffect(() => {
    if (path !== step.page) { setBox(null); return; }
    let el: HTMLElement | undefined, frame = 0, was = '', placed = 0; const began = performance.now();
    const place = () => {
      if (!el || el.closest('nav, header.topbar')) return;
      const need = (card.current?.offsetHeight ?? 190) + 50 + 2 * EDGE;
      // The bars at the bottom float over the page, so the thing has to end above them.
      const bar = document.querySelector('.savebar'), floor = (bar && !bar.contains(el) ? bar : document.querySelector('nav.tabbar'))?.getBoundingClientRect().top ?? innerHeight;
      // Something too big to leave room for the card is pointed out by its heading.
      if (el.offsetHeight > floor - need) el = el.querySelector<HTMLElement>('h2') ?? el;
      const r = el.getBoundingClientRect(), fits = r.top >= 0 && r.bottom <= floor && Math.max(r.top, innerHeight - r.bottom) >= need;
      // As low as it can go with the card above it, or else as high as it can go.
      if (!fits) { const y = scrollY + r.bottom - floor + 14, most = document.documentElement.scrollHeight - innerHeight; scrollTo({ top: Math.min(most, y >= 0 && r.top - (y - scrollY) >= need ? y : scrollY + r.top - 24), behavior: still ? 'auto' : 'smooth' }); }
    };
    const look = () => {
      const ms = performance.now() - began;
      if (step.stage && ms < 1500) dispatchEvent(new CustomEvent('hermoon-guide-step', { detail: step.stage }));
      if (step.at && !el?.isConnected) { el = find(step); placed = el ? 1 : 0; if (el) place(); else if (ms > 5000) return goOn.current(i + way.current); }
      // Once more when the page has finished sliding in.
      if (placed === 1 && ms > 600) { placed = 2; place(); }
      const r = el?.getBoundingClientRect(), l = r ? Math.max(3, r.left - PAD) : 0, t = r ? Math.max(3, r.top - PAD) : 0, b = r && { x: l, y: t, w: Math.min(innerWidth - 3, r.right + PAD) - l, h: Math.min(innerHeight - 3, r.bottom + PAD) - t }, s = { w: innerWidth, h: innerHeight, card: card.current?.offsetHeight ?? 190 };
      const now = JSON.stringify([b, s]);
      if (now !== was) { was = now; setBox(b ?? null); setSize(s); }
      frame = requestAnimationFrame(look);
    };
    look(); card.current?.focus({ preventScroll: true });
    return () => cancelAnimationFrame(frame);
  }, [step, path, i, still]);

  // The light glides from one thing to the next.
  const x = useMotionValue(innerWidth / 2), y = useMotionValue(innerHeight / 2), w = useMotionValue(0), h = useMotionValue(0);
  const draw = () => {
    const [X, Y, W, H] = [x, y, w, h].map((v) => v.get()), r = Math.max(0, Math.min(W / 2, H / 2, 26));
    hole.current?.setAttribute('d', `M0 0H${innerWidth}V${innerHeight}H0Z${W > 1 && H > 1 ? `M${X + r} ${Y}h${W - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${H - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - W}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - H}a${r} ${r} 0 0 1 ${r} ${-r}Z` : ''}`);
    const k = ring.current; if (k) { k.setAttribute('x', `${X}`); k.setAttribute('y', `${Y}`); k.setAttribute('width', `${Math.max(0, W)}`); k.setAttribute('height', `${Math.max(0, H)}`); k.setAttribute('rx', `${r}`); }
  };
  useMotionValueEvent(x, 'change', draw); useMotionValueEvent(y, 'change', draw); useMotionValueEvent(w, 'change', draw); useMotionValueEvent(h, 'change', draw);
  useEffect(() => {
    const to = box ?? { x: innerWidth / 2, y: innerHeight * 0.4, w: 0, h: 0 }, o = still ? { duration: 0 } : ({ type: 'spring', stiffness: 210, damping: 27 } as const);
    const runs = [animate(x, to.x, o), animate(y, to.y, o), animate(w, to.w, o), animate(h, to.h, o)]; draw();
    return () => runs.forEach((r) => r.stop());
  }, [box?.x, box?.y, box?.w, box?.h, size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps

  // The card goes where there's more room, with a gap for the pointer.
  const col = Math.min(size.w, 480), left = (size.w - col) / 2 + EDGE, width = col - 2 * EDGE;
  const above = box ? box.y : 0, below = box ? size.h - box.y - box.h : 0, under = below >= above, room = Math.max(above, below) - size.card - EDGE;
  const gap = Math.max(10, Math.min(64, room));
  // While the next page opens, the card waits where it was.
  const top = !box ? (step.at && held.current != null ? held.current : (size.h - size.card) / 2) : Math.max(EDGE, Math.min(size.h - size.card - EDGE, under ? box.y + box.h + gap : box.y - gap - size.card));
  held.current = top;
  const tx = box ? box.x + box.w / 2 : 0, ty = box ? (under ? box.y + box.h + 5 : box.y - 5) : 0, sy = under ? top : top + size.card;
  const mid = left + width / 2, sx = Math.max(left + 40, Math.min(left + width - 40, tx + (tx > mid ? -46 : 46))), dir = under ? 1 : -1;
  const points = !!box && gap > 26;

  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onEnd(); }} className="tour">
      <svg aria-hidden className="absolute inset-0 size-full"><path ref={hole} fillRule="evenodd" fill="rgb(14 10 24 / .8)" /><rect ref={ring} fill="none" stroke="#fff" strokeWidth="2.5" />
        {points && <motion.g key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.28, duration: 0.2 }} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <motion.path initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.28, duration: 0.4, ease: 'easeOut' }} d={`M${sx} ${sy}C${sx} ${sy - dir * gap * 0.55} ${tx} ${ty + dir * gap * 0.6} ${tx} ${ty + dir * 2}`} />
          <path d={`M${tx - 8} ${ty + dir * 10}L${tx} ${ty}L${tx + 8} ${ty + dir * 10}`} />
        </motion.g>}
      </svg>
      {/* Tapping the lit thing goes on, like Next. */}
      {box && <button type="button" tabIndex={-1} aria-hidden onClick={() => to(i + 1)} className="absolute" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
      <motion.div ref={card} tabIndex={-1} initial={false} animate={{ top }} transition={still ? { duration: 0 } : { type: 'spring', stiffness: 210, damping: 27 }} style={{ left, width }} className="absolute rounded-[1.75rem] bg-surface p-4 text-ink outline-none">
        <div aria-live="polite" className="flex items-start gap-3.5">
          <div className="shrink-0"><span aria-hidden className="block size-12 overflow-hidden rounded-full bg-black"><img src={PHASES[Math.round((i / Math.max(1, steps.length - 1)) * (PHASES.length - 1))]} alt="" className="size-full" /></span><p className="mt-1 text-center text-sm text-soft tabular-nums"><span aria-hidden>{i + 1}/{steps.length}</span><span className="sr-only">{i + 1} of {steps.length}</span></p></div>
          <div key={i} className="min-w-0 flex-1"><h2 id={id} className="text-2xl">{step.title}</h2><p className="mt-0.5">{step.text}</p></div>
        </div>
        <div className="mt-3.5 flex items-center gap-2">
          {!last && <Button variant="ghost" className="!px-4" onClick={() => onEnd()}>Skip</Button>}<span className="flex-1" />
          {i > 0 && <Button variant="ghost" className="!px-4" onClick={() => to(i - 1)}>Back</Button>}
          <Button className="min-w-24" onClick={() => to(i + 1)}>{last ? 'Done' : 'Next'}</Button>
        </div>
      </motion.div>
    </dialog>
  );
}
