import { useState } from 'react';
import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import type { Overview, SectionId } from '../engine/interpret';
import { Button, cx } from './ui';

const KIND = { recorded: 'Recorded', estimate: 'Estimate', possible: 'Possible', unknown: 'Unknown' };
const FIRST: SectionId[] = ['attention', 'phase', 'changes'];

/** The three most useful lines. The rest open with "More", and each line opens to show its reasoning. */
export function OverviewPanel({ overview }: { overview: Overview }) {
  const [all, setAll] = useState(false);
  const pick = (ids: SectionId[]) => ids.map((i) => overview.sections.find((x) => x.id === i)!);
  const rows = [...pick(FIRST), ...(all ? pick(['monitor', 'hormones', 'recorded']) : [])];
  return (
    <div>
      <div className="grid gap-3">
    {rows.map((x, i) => (
      <motion.div key={x.id} initial={{ opacity: 0, y: 22 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ type: 'spring', stiffness: 170, damping: 19, delay: (i % 4) * 0.07 }}><details className="group">
        <summary className="key grid min-h-15 rounded-2xl px-5 list-none grid-cols-[1fr_auto] items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <span><span className="block text-sm text-soft">{x.title}</span><span className={cx('block font-semibold', x.id === 'attention' && overview.alerts.length > 0 && 'text-accent-text')}>{x.short}</span></span>
          <ChevronDown size={18} aria-hidden className="text-soft transition-transform group-open:rotate-180" />
        </summary>
        <ul className="space-y-2 px-5 pt-5 pb-4">{x.items.map((i) => <li key={i.text} className="grid grid-cols-[1fr_auto] gap-4"><span>{i.text}</span><span className="text-sm text-soft">{KIND[i.kind]}</span></li>)}</ul>
      </details></motion.div>
    ))}
      </div>
      <Button variant="ghost" className="mt-5" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Less' : 'More'}</Button>
    </div>
  );
}
