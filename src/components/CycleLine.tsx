import { motion, useReducedMotion } from 'framer-motion';
import { cx } from './ui';

export type Petal = { kind: 'period' | 'expected' | 'fertile' | 'plain'; /** 1 to 5, how heavy that day was. */ flow?: number; ahead?: boolean; today?: boolean };
const LOOK = { period: 'bg-accent', expected: 'border-[1.5px] border-dashed border-accent', fertile: 'bg-second', plain: 'bg-edge' };
const tall = (p: Petal) => (p.kind === 'period' ? (p.flow ? 48 + p.flow * 10 : 74) : p.kind === 'expected' ? 74 : p.kind === 'fertile' ? 44 : 27);

/** A cycle as a row of petals, one a day. Taller is heavier. Days still to come are pale. Always described in words beside it. */
export function CycleLine({ petals, className }: { petals: Petal[]; className?: string }) {
  const still = useReducedMotion();
  return (
    <span aria-hidden className={cx('flex items-end gap-[2px]', className)}>
      {petals.map((p, i) => <motion.span key={i} initial={still ? false : { scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18, delay: i * 0.012 }}
        className={cx('relative min-w-0 max-w-3 flex-1 origin-bottom rounded-[99px_99px_4px_4px]', p.today && p.kind === 'plain' ? 'bg-ink' : LOOK[p.kind], p.ahead && p.kind !== 'expected' && 'opacity-40')} style={{ height: `${tall(p)}%` }}>
        {p.today && <span className="absolute -top-3 left-1/2 size-2 -translate-x-1/2 rounded-full bg-ink" />}
      </motion.span>)}
    </span>
  );
}
