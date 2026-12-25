import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import type { Line } from '../engine/chatter';
import { Bubble, useWomb } from './WombTalk';
import { BASE, Bloom, BloomFace, H, loadBloom, W } from './Bloom';
import { play } from '../lib/sound';
import { Logo } from './Logo';
import garden from '../assets/bloom/garden.webp';

/** True until the flower has opened once. Coming back to Today later shows it already open. */
let opening = true;
const FLOWER = 0.8; // share of the screen's width the flower takes while the app opens
const STAGE_W = (FLOWER * W) / 733; // 733 is the flower's own width in the photo
const MIDDLE = ((BASE[1] - 480) / W) * STAGE_W; // from the stem's top up to the flower's middle, in screen widths
/*
 * Once open, the flower is the middle of a womb made of flowers. Everything here is in % of the ring, a square as wide as the screen.
 * `garden.webp` holds the tubes, the ovaries and the neck; it covers GARDEN (left, top, width, height).
 */
const RING = 0.42; // the flower's share of the ring once it has settled
const CENTRE = 42; // how far down the ring its middle is
const GARDEN = [-6, 0, 112, 96];

/**
 * Today, on one screen. The app opens on a closed bud, which blooms while everything loads.
 * Then the flower settles into the garden and the day's words arrive. Nothing sits on top of the flowers. Tapping skips ahead.
 */
export function Hero({ word, hello, date, line, onFlower, onArrive, children, lines, onLine, gentle, away, aside, corner }: {
  word: string; hello?: string; date: string; line: ReactNode; onFlower: () => void; onArrive: () => void; children: ReactNode; lines: Line[]; onLine: (l: Line) => void; gentle?: boolean; away?: boolean; aside?: ReactNode; corner?: ReactNode;
}) {
  const still = useReducedMotion();
  const [ready, setReady] = useState(false);
  const [arrived, setArrived] = useState(!opening);
  const p = useMotionValue(opening && !still ? 0 : 1);
  const run = useRef<ReturnType<typeof animate>>(undefined);
  useEffect(() => {
    let live = true;
    const done = () => { if (opening) play('bloom'); opening = false; if (live) setArrived(true); };
    loadBloom().then(() => {
      if (!live) return;
      setReady(true);
      if (p.get() === 1) return done();
      run.current = animate(p, 1, { duration: 2.9, delay: 0.45, ease: [0.4, 0, 0.3, 1], onUpdate: (v) => v > 0.88 && done(), onComplete: done });
    });
    return () => { live = false; run.current?.stop(); };
  }, [p]);
  const arrive = useRef(onArrive); arrive.current = onArrive;
  // The header and tab bar wait outside the screen until the flower has opened.
  useEffect(() => { document.documentElement.toggleAttribute('data-opening', !arrived); if (arrived) arrive.current(); return () => document.documentElement.removeAttribute('data-opening'); }, [arrived]);

  // Where the flower settles: the middle of the ring, whatever the size of the screen.
  const grow = useRef(opening); // the garden grows out of the flower the first time, and is simply there afterwards
  const stage = useRef<HTMLElement>(null), ring = useRef<HTMLDivElement>(null);
  const [home, setHome] = useState<{ y: number; scale: number; from: number; top: number; size: number } | null>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const s = stage.current!, r = ring.current!, w = s.offsetWidth, from = s.offsetHeight * 0.66 - MIDDLE * w;
      const size = Math.min(w * 0.93, r.offsetHeight * 1.08), top = r.offsetTop + (r.offsetHeight - size) / 2;
      setHome({ from, top, size, y: top + (size * CENTRE) / 100 - from, scale: (RING * size) / (FLOWER * w) });
    };
    fit();
    const o = new ResizeObserver(fit); o.observe(ring.current!); o.observe(stage.current!);
    return () => o.disconnect();
  }, []);

  const womb = useWomb(arrived, lines);
  // Everything leans towards the finger, near things more than far ones.
  const mx = useSpring(0, { stiffness: 120, damping: 14 }), my = useSpring(0, { stiffness: 120, damping: 14 });
  const lean = (e: React.PointerEvent) => { if (still || !arrived) return; const b = stage.current!.getBoundingClientRect(); mx.set((e.clientX - b.left) / b.width - 0.5); my.set((e.clientY - b.top) / b.height - 0.5); };
  const rest = () => { mx.set(0); my.set(0); };
  const wordX = useTransform(mx, (v) => v * -12);
  const faceX = useTransform(mx, (v) => v * 46), faceY = useTransform(my, (v) => v * 30); // it looks where the finger is
  const rotateY = useTransform(mx, (v) => v * 14), rotateX = useTransform(my, (v) => v * -10);
  // The name shows above the bud, and is gone before the day's own words arrive.
  const nameFade = useTransform(p, [0.68, 0.86], [1, 0]), nameY = useTransform(p, [0.6, 0.86], [0, -26]);
  const settle = { type: 'spring', stiffness: 75, damping: 14 } as const;

  return (
    <section ref={stage} onPointerDown={() => { if (!arrived && ready) run.current?.complete(); }} onPointerMove={lean} onPointerUp={rest} onPointerCancel={rest} onPointerLeave={rest}
      className="relative flex h-svh min-h-[34rem] flex-col overflow-hidden pt-[var(--head)] pb-[calc(var(--nav)+0.75rem)]">
      <motion.p initial={false} animate={{ opacity: arrived ? 1 : 0 }} transition={{ duration: 0.6 }} className="flex items-baseline justify-between gap-3 px-5 pt-1">{hello && <span className={`min-w-0 max-w-[62%] truncate font-display leading-tight ${hello.length > 13 ? 'text-xl' : 'text-[1.65rem]'}`}>{hello}</span>}{!hello && <span className="font-semibold">{date}</span>}</motion.p>
      {arrived && corner && <motion.div initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 18, delay: 0.7 }} className="absolute top-[var(--head)] right-4 z-20">{corner}</motion.div>}
      <motion.h1 aria-label={word} style={{ x: wordX, ...(word.length > 7 && { fontSize: `min(${Math.floor(155 / word.length)}vw, ${Math.floor(46 / word.length * 10) / 10}rem, 12svh)` }) }} className="px-5 text-[min(23vw,7rem,12svh)] [@media(max-height:620px)]:text-[9svh] leading-[1.14] tracking-[-0.03em] whitespace-nowrap">
        {[...word].map((ch, i) => <motion.span key={i} aria-hidden className="inline-block whitespace-pre" initial={{ y: '40%', opacity: 0 }} animate={arrived ? { y: '0%', opacity: 1 } : {}} transition={{ duration: 0.7, ease: [0.2, 0.8, 0.2, 1], delay: i * 0.045 }}>{ch}</motion.span>)}
      </motion.h1>
      <motion.div initial={false} animate={{ opacity: arrived ? 1 : 0 }} transition={{ duration: 0.6, delay: arrived ? 0.35 : 0 }} className="relative z-10 px-5">{line}</motion.div>

      {/* While she has come forward to talk, her place here is empty. */}
      <motion.div initial={false} animate={{ opacity: away ? 0 : 1 }} transition={{ duration: away ? 0.12 : 0.4 }} className="pointer-events-none absolute inset-0" style={{ ...womb.body, transformOrigin: home ? `50% ${home.top + home.size * 0.9}px` : undefined }}>
      <motion.div role="img" aria-label="A womb made of flowers, with a little face" initial={{ opacity: 0 }} animate={{ opacity: ready ? 1 : 0 }} transition={{ duration: 0.35 }} className="pointer-events-none absolute inset-0 [perspective:900px]">
        {home && <motion.div className="absolute inset-0" style={{ transformOrigin: `50% ${home.from}px`, rotateX, rotateY }} initial={arrived ? { y: home.y, scale: home.scale } : { y: 0, scale: 1 }} animate={arrived ? { y: home.y, scale: home.scale } : { y: 0, scale: 1 }} transition={settle}>
          <div className="absolute [container-type:size]" style={{ width: `${STAGE_W * 100}%`, aspectRatio: `${W} / ${H}`, left: `${50 - (1304 / W) * STAGE_W * 100}%`, top: '66%', transform: `translateY(${(-BASE[1] / H) * 100}%)` }}>
            <div className={`bud absolute inset-0 ${arrived ? 'settled' : ''}`}><Bloom p={p} />{arrived && <motion.span aria-hidden className="absolute inset-0 block" style={{ x: faceX, y: faceY }} initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: still ? 0 : 0.7, duration: 0.5 }}><BloomFace p={p} size={1.42} mood={womb.look ?? (gentle ? 'calm' : null)} bend={3.2} talking={womb.talking} /></motion.span>}</div>
          </div>
        </motion.div>}
        {home && arrived && <motion.img data-womb src={garden} alt="" className={`absolute max-w-none ${grow.current && !still ? 'garden-grow' : ''}`} style={{ left: `calc(50% + ${((GARDEN[0] - 50) * home.size) / 100}px)`, top: home.top + (GARDEN[1] * home.size) / 100, width: (GARDEN[2] * home.size) / 100, height: (GARDEN[3] * home.size) / 100, transformOrigin: `50% ${((CENTRE - GARDEN[1]) / GARDEN[3]) * 100}%`, rotateX, rotateY }} />}
      </motion.div>
      </motion.div>

      {ready && !arrived && <motion.div aria-hidden style={{ opacity: nameFade, y: nameY }} className="pointer-events-none absolute inset-x-0 bottom-[calc(34%+min(100vw,30rem)*0.86)] flex justify-center"><Logo intro className="w-[74%]" /></motion.div>}

      <div ref={ring} className="relative mt-1 min-h-0 flex-1">
        <button type="button" aria-label="Talk to Lutéa" onClick={() => { womb.react('wow'); womb.hush(); onFlower(); }} className="absolute top-1/2 left-1/2 h-1/2 min-h-11 w-1/3 -translate-1/2 rounded-full" />
        {arrived && <Bubble line={womb.line} missed={womb.missed} onTap={(l) => { womb.hush(); if (l.go) onLine(l); else womb.react('happy', 0); }} />}
        {arrived && aside && <motion.div initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.9 }} className="absolute right-4 bottom-2 z-20">{aside}</motion.div>}
      </div>

      <motion.div initial={false} animate={arrived ? { opacity: 1, y: 0 } : { opacity: 0, y: 40 }} transition={{ type: 'spring', stiffness: 170, damping: 20 }} className="relative z-10 px-4">{children}</motion.div>
    </section>
  );
}
