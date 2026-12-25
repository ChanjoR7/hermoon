import { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import home from '../assets/scenes/home.webp';
import checkin from '../assets/scenes/checkin.webp';
import history from '../assets/scenes/history.webp';
import charts from '../assets/scenes/charts.webp';
import plan from '../assets/scenes/plan.webp';
import settings from '../assets/scenes/settings.webp';
import { Petals } from './Petals';

const SCENES: [string, string][] = [['/check-in', checkin], ['/timeline', history], ['/insights', charts], ['/calendar', plan], ['/settings', settings]];

/** A real photograph behind every page. It drifts a little as the page scrolls. */
export function Scene({ path }: { path: string }) {
  const src = SCENES.find(([p]) => path.startsWith(p))?.[1] ?? home;
  const still = useReducedMotion();
  const { scrollY } = useScroll();
  const y = useTransform(scrollY, [0, 1600], ['0%', still ? '0%' : '-5%']);
  // Fetch the others once this page has settled, so changing page never shows a gap.
  useEffect(() => { const t = setTimeout(() => [home, ...SCENES.map((s) => s[1])].forEach((s) => { new Image().src = s; }), 4500); return () => clearTimeout(t); }, []);
  return (
    <div aria-hidden className="scene fixed top-0 left-1/2 -z-10 h-lvh w-full max-w-[30rem] -translate-x-1/2 overflow-hidden bg-tint2">
      <AnimatePresence initial={false}>
        <motion.img key={src} src={src} alt="" style={{ y }} initial={{ opacity: 0, scale: 1.08 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: 'easeOut' }} className="absolute inset-x-0 top-0 h-[106%] w-full object-cover" />
      </AnimatePresence>
      <Petals />
    </div>
  );
}
