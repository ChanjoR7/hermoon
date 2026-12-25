import { useEffect } from 'react';
import { motion, useReducedMotion, useSpring, useTransform, type MotionValue } from 'framer-motion';
import { Bloom, H, W } from './Bloom';
import garden from '../assets/bloom/garden.webp';
import lake from '../assets/scenes/home.webp';

/** The real Moon on its way from a thin crescent to full, in January 2024. NASA's Scientific Visualization Studio. */
export const PHASES = Object.entries(import.meta.glob<string>('../assets/moon/*.webp', { eager: true, import: 'default' })).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, src]) => src);

/** Each photograph lies on top of the one before, and fades in when its turn comes. */
function Phase({ src, i, at }: { src: string; i: number; at: MotionValue<number> }) {
  const opacity = useTransform(at, (v) => (i ? Math.min(1, Math.max(0, v * (PHASES.length - 1) - i + 1)) : 1));
  return <motion.img src={src} alt="" draggable={false} style={{ opacity }} className="absolute inset-0 size-full" />;
}

/** `full` goes from 0, a crescent, to 1, a full moon. */
export function useMoon(full: number) {
  const still = useReducedMotion(), at = useSpring(full, { stiffness: 38, damping: 14 });
  useEffect(() => { if (still) at.jump(full); else at.set(full); }, [full, still, at]);
  return at;
}
/** The womb made of flowers from Today, in front of the moon. Its flower opens as the moon fills. */
export function Moon({ at }: { at: MotionValue<number> }) {
  // The flower starts part-way open, big enough to join the two sides.
  const open = useTransform(at, [0, 0.95], [0.66, 1]), light = useTransform(at, (v) => `brightness(${0.78 + v * 0.2})`);
  const enter = { duration: 1.8, ease: [0.2, 0.7, 0.2, 1] } as const;
  return (
    <div role="img" aria-label="A womb made of flowers in front of the moon" className="pointer-events-none relative aspect-square h-full max-h-[86vw] max-w-full min-[30rem]:max-h-[26rem]">
      {/* Only the moon's light shows, so its dark side is the sky itself. */}
      <motion.div initial={{ opacity: 0, y: 70 }} animate={{ opacity: 1, y: 0 }} transition={enter} className="absolute inset-0 mix-blend-screen">
        <div className="absolute inset-0 isolate">{PHASES.map((src, i) => <Phase key={src} src={src} i={i} at={at} />)}</div>
      </motion.div>
      <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...enter, delay: 0.5 }} style={{ filter: light }} className="absolute inset-x-[4%] top-[8%] aspect-square">
        {/* The flower's middle sits at 50%, 42%, as it does on Today. */}
        <div className="absolute [container-type:size]" style={{ width: '110%', aspectRatio: `${W} / ${H}`, left: '-24.7%', top: '14.5%' }}><div className="bud settled absolute inset-0"><Bloom p={open} posed /></div></div>
        <img src={garden} alt="" className="absolute max-w-none" style={{ left: '-6%', top: 0, width: '112%', height: '96%' }} />
      </motion.div>
    </div>
  );
}
/** The lake at night. The fuller the moon, the more of it there is to see. */
export function NightLake({ at }: { at: MotionValue<number> }) {
  const opacity = useTransform(at, [0, 1], [0.78, 0.6]);
  return <div aria-hidden className="fixed top-0 left-1/2 -z-10 h-lvh w-full max-w-[30rem] -translate-x-1/2 overflow-hidden bg-[#0e0a18]">
    <img src={lake} alt="" className="size-full object-cover hue-rotate-[-18deg] saturate-[.8]" /><motion.div style={{ opacity }} className="absolute inset-0 bg-[#100b2b]" />
  </div>;
}
