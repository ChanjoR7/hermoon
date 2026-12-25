import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronRight, Droplet, Search, X } from 'lucide-react';
import { Blossom } from '../components/Faces';
import { Journal } from '../components/Journal';
import { CATEGORIES, describeDetails, optionOf, phraseOf } from '../data/categories';
import { deleteCheckIn } from '../db/db';
import type { CheckIn, HealthData, MenstrualEvent } from '../db/types';
import { describeDay } from '../engine/cycle';
import { diffDays, fmtDay, fmtLong, fmtWeekday, plural, type ISODate } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { PeriodModal } from '../components/RecordForms';
import { buttonClass, cx, Modal, useAction } from '../components/ui';
import { HoldButton, Tabs } from '../components/motion';

/** One line: a check-in, or a day of a period. Only what was recorded. What's expected belongs to the calendar. */
interface Item { id: string; date: ISODate; time: string; title: string; note?: string; checkIn?: CheckIn; period?: MenstrualEvent }
const names = (c: CheckIn, id: string) => c.answers[id].selected.map((k) => optionOf(id, k)?.label).join(', ');

function build(data: HealthData, on: ISODate): Item[] {
  const items: Item[] = data.checkIns.map((x) => ({ id: x.id, date: x.date, time: x.time, checkIn: x, title: names(x, 'mood'), note: CATEGORIES.filter((k) => k.id !== 'mood' && x.answers[k.id]).map((k) => x.answers[k.id].selected.map((s) => phraseOf(k.id, s)).join(', ') || (Array.isArray(x.answers[k.id].details.tags) ? (x.answers[k.id].details.tags as string[]).join(', ') : k.title)).join(', ') || undefined }));
  for (const p of data.periods) {
    // The first and last day always show. Days between show once something was noted.
    const days = new Set([p.startDate, ...(p.endDate ? [p.endDate] : []), ...Object.keys(p.flow ?? {}), ...Object.keys(p.days ?? {})]);
    for (const d of days) if (d <= on) items.push({ id: `${p.id}-${d}`, date: d, time: '00:00', period: p, note: describeDay(p.flow?.[d], p.days?.[d]) ?? undefined,
      title: d === p.startDate ? 'Period started' : d === p.endDate ? `Period ended, ${plural(diffDays(p.startDate, d) + 1, 'day')}` : `Period day ${diffDays(p.startDate, d) + 1}` });
  }
  return items.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}
const haystack = (i: Item) => [i.title, i.note, fmtLong(i.date), ...(i.checkIn ? CATEGORIES.filter((k) => i.checkIn!.answers[k.id]).flatMap((k) => [k.title, ...describeDetails(k, i.checkIn!.answers[k.id]).map((d) => `${d.label} ${d.value}`)]) : [])].join(' ').toLowerCase();
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default function Timeline() {
  const data = useHealth(), on = useToday();
  // The address only ever says which tab is open, never anything written.
  const [params, setParams] = useSearchParams(), tab = params.get('tab') === 'journal' ? 'journal' : 'days';
  const [query, setQuery] = useState(''), [searching, setSearching] = useState(false);
  const [entry, setEntry] = useState<CheckIn | null>(null), [period, setPeriod] = useState<MenstrualEvent | null>(null);
  const input = useRef<HTMLInputElement>(null), opener = useRef<HTMLButtonElement>(null);
  const q = query.trim().toLowerCase();
  const all = useMemo(() => build(data, on), [data, on]);
  const months = new Map<string, Item[]>();
  for (const i of all) if (!q || haystack(i).includes(q)) months.set(i.date.slice(0, 7), [...(months.get(i.date.slice(0, 7)) ?? []), i]);
  const toggleSearch = () => { if (searching) { setQuery(''); setSearching(false); opener.current?.focus(); } else { setSearching(true); input.current?.focus(); } };
  return (
    <div>
      <div className="mb-5 flex items-center justify-between gap-3 pt-2">
        <h1 className="text-[2.9rem] leading-none max-[350px]:text-[2.2rem]">History</h1>
        <motion.div initial={false} animate={{ width: searching ? 210 : 46 }} transition={{ type: 'spring', stiffness: 360, damping: 32 }} className="key flex h-[46px] items-center overflow-hidden rounded-full" onKeyDown={(e) => e.key === 'Escape' && searching && toggleSearch()}>
          <button ref={opener} type="button" aria-label={searching ? 'Close search' : 'Search'} aria-expanded={searching} onClick={toggleSearch} className="grid size-11 shrink-0 place-items-center">{searching ? <X size={18} /> : <Search size={18} />}</button>
          <input ref={input} type="text" inputMode="search" aria-label={tab === 'journal' ? 'Search journal' : 'Search history'} placeholder="Search" tabIndex={searching ? 0 : -1} aria-hidden={!searching} value={query} onChange={(e) => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent pr-4 outline-none" />
        </motion.div>
      </div>
      <Tabs id="history" label="Show" tabs={[['days', 'Days'], ['journal', 'Journal']] as const} value={tab} onChange={(t) => { setQuery(''); setSearching(false); setParams(t === 'journal' ? { tab: t } : {}, { replace: true }); }} />
      {tab === 'journal' ? <div className="mt-4"><Journal query={query} write={params.get('write') === '1'} onWritten={() => setParams({ tab: 'journal' }, { replace: true })} /></div> : <div className="mt-4">
      {!months.size && (q ? <p className="py-10 text-xl text-soft">Nothing matches “{query.trim()}”.</p> : <div className="pt-12 text-center"><Blossom mood="calm" className="mx-auto size-28" /><p className="mt-5 font-display text-2xl">A flower grows here every day you check in.</p><Link to="/check-in" className={cx(buttonClass(), 'mt-6 !min-h-14 !px-9 !text-lg')}>Check in</Link></div>)}
      {[...months].map(([m, items]) => (
        <section key={m} className="month mt-9 first-of-type:mt-6">
          <h2 className="text-[1.9rem]">{MONTH.format(new Date(`${m}-01T00:00:00Z`)).split(' ')[0]} <span className="text-lg text-soft">{m.slice(0, 4)}</span></h2>
          {/* The month's moods, first to last, as one row of flowers. */}
          {!q && <div aria-hidden className="mt-2 mb-3 flex flex-wrap gap-1">{items.filter((i) => i.checkIn).reverse().map((i) => <Blossom key={i.id} mood={i.checkIn!.answers.mood.selected[0]} className="sprout size-7" />)}</div>}
          <ol>{items.map((i, n) => {
            const same = items[n - 1]?.date === i.date; // the date is written once per day
            return (
              <li key={i.id} data-tour="entry" className={cx(!same && 'border-t border-line')}><button type="button" aria-label={`${fmtDay(i.date)}: ${i.title}${i.note ? `. ${i.note}` : ''}`} onClick={() => (i.checkIn ? setEntry(i.checkIn) : setPeriod(i.period!))} className="grid min-h-18 w-full grid-cols-[2.6rem_3.25rem_1fr_auto] items-center gap-x-3 py-2.5 text-left transition-transform active:scale-[.98]">
                <span className="text-center">{!same && <><span className="block font-display text-[1.9rem] leading-none tabular-nums">{Number(i.date.slice(8))}</span><span className="text-xs text-soft">{fmtWeekday(i.date).slice(0, 3)}</span></>}</span>
                {i.checkIn ? <Blossom mood={i.checkIn.answers.mood.selected[0]} className="size-13" /> : <span className="grid size-13 place-items-center rounded-full bg-tint text-accent-text"><Droplet size={18} aria-hidden /></span>}
                <span className="min-w-0"><span className="block text-lg leading-snug font-semibold">{i.title}</span>{i.note && <span className="block truncate text-sm text-soft first-letter:uppercase">{i.note}</span>}</span>
                <ChevronRight size={18} aria-hidden className="text-soft" />
              </button></li>
            );
          })}</ol>
        </section>
      ))}</div>}
      <Modal open={!!entry} onClose={() => setEntry(null)} title={entry ? fmtWeekday(entry.date) : ''}>{entry && <Entry c={entry} onClose={() => setEntry(null)} />}</Modal>
      <PeriodModal value={period} onClose={() => setPeriod(null)} />
    </div>
  );
}

/** Everything in one check-in, with a way to change or delete it. */
function Entry({ c, onClose }: { c: CheckIn; onClose: () => void }) {
  const run = useAction();
  return (
    <div className="space-y-4">
      <p className="text-lg"><strong>{names(c, 'mood')}</strong> <span className="text-soft">at {c.time}</span></p>
      <dl className="space-y-3">{CATEGORIES.filter((x) => c.answers[x.id]).map((x) => {
        const more = describeDetails(x, c.answers[x.id]);
        return (x.id !== 'mood' || more.length > 0) && <div key={x.id}><dt className="font-semibold">{x.title}</dt>{x.id !== 'mood' && names(c, x.id) && <dd>{names(c, x.id)}</dd>}{more.map((y) => <dd key={y.label} className="break-words whitespace-pre-line text-soft">{y.label}: {y.value}</dd>)}</div>;
      })}</dl>
      <Link to={`/check-in/${c.id}`} className={cx(buttonClass(), '!min-h-13 w-full')}>Edit</Link>
      <div className="text-center"><HoldButton label="delete" onConfirm={() => run(() => deleteCheckIn(c.id), 'Check-in deleted').then((ok) => { if (ok) onClose(); })} /></div>
    </div>
  );
}
