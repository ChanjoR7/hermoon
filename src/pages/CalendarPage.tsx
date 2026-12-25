import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell, ChevronLeft, ChevronRight, Droplet, Pencil, Share2 } from 'lucide-react';
import { optionOf } from '../data/categories';
import { savePeriod, updateSettings } from '../db/db';
import { saveFile } from '../db/backup';
import type { MenstrualEvent } from '../db/types';
import { describeDay, flowByDay } from '../engine/cycle';
import { digestDay } from '../engine/digest';
import { markDay, outlook, periodOn, predict, sayGuess, type Mark } from '../engine/predict';
import { planDay, shareText } from '../engine/plan';
import { reminderFile } from '../engine/summary';
import { addDays, diffDays, fmtDay, fmtWeekday, listText, type ISODate } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { PeriodOutlook } from '../components/CycleCharts';
import { say } from '../components/ForecastPanel';
import { forecast } from '../engine/forecast';
import { CountUp } from '../components/motion';
import { PeriodModal } from '../components/RecordForms';
import { Button, buttonClass, cx, Modal, useAction, useToast } from '../components/ui';

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const first = (d: ISODate) => `${d.slice(0, 7)}-01`;
const shift = (m: ISODate, n: number) => first(n > 0 ? addDays(m, 32) : addDays(m, -1));
const weekday = (d: ISODate) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday first
const LOOK: Record<Mark, string> = {
  period: 'bg-accent text-on-accent', expected: 'border-dashed border-accent bg-accent/10', maybe: 'border-dotted border-edge',
  fertile: 'bg-second/20', ovulation: 'bg-second/20',
};
const kindOf = (m: Mark | null) => (m === 'ovulation' ? 'fertile' : m);
const EDGE: Partial<Record<Mark, [string, string, string]>> = { expected: ['border-y-2', 'border-l-2', 'border-r-2'], maybe: ['border-y', 'border-l', 'border-r'] };
const SAY: Record<Mark, string> = { period: 'period', expected: 'period expected, estimate', maybe: 'period possible, estimate', fertile: 'fertile, estimate', ovulation: 'ovulation, estimate' };

export default function CalendarPage() {
  const data = useHealth(), on = useToday();
  const [month, setMonth] = useState(first(on)), [way, setWay] = useState(0);
  const [day, setDay] = useState<ISODate | null>(null);
  const [edit, setEdit] = useState<Partial<MenstrualEvent> | null>(null);
  const [editDay, setEditDay] = useState<ISODate | undefined>();
  const [remind, setRemind] = useState(false), [why, setWhy] = useState(false);
  // Far enough ahead to fill the month being looked at.
  const p = useMemo(() => predict(data, on, 16), [data, on]), trust = useMemo(() => outlook(data, on), [data, on]);
  const logged = useMemo(() => new Set(data.checkIns.map((c) => c.date)), [data]);
  const days = Array.from({ length: diffDays(month, shift(month, 1)) }, (_, i) => addDays(month, i));
  const move = (n: number) => { const m = shift(month, n); if (m < '2000' || diffDays(on, m) > 340) return; setWay(n); setMonth(m); };
  const run = useAction(), toast = useToast();
  const share = () => run(async () => {
    const text = shareText(p!);
    if (navigator.share) { try { return await navigator.share({ text }); } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    await navigator.clipboard.writeText(text); toast('Dates copied');
  });
  return (
    <div className="space-y-2.5">
      <header className="flex items-center justify-between gap-2 pt-2">
        <h1 className="min-w-0 leading-none" aria-live="polite"><span className="block text-[2.7rem] leading-none max-[390px]:text-[2.2rem] max-[350px]:text-[1.8rem]">{MONTH.format(new Date(`${month}T00:00:00Z`)).split(' ')[0]}</span><span className="mt-1 block text-lg text-soft">{month.slice(0, 4)}</span></h1>
        <div data-tour="months" className="flex shrink-0 gap-1.5 max-[350px]:gap-1">{month !== first(on) && <Button variant="ghost" className="!px-3.5 max-[350px]:!px-2.5" onClick={() => { setWay(month > on ? -1 : 1); setMonth(first(on)); }}>Today</Button>}
          <button type="button" aria-label="Previous month" onClick={() => move(-1)} className="key grid size-11 place-items-center rounded-full"><ChevronLeft size={20} /></button>
          <button type="button" aria-label="Next month" onClick={() => move(1)} className="key grid size-11 place-items-center rounded-full"><ChevronRight size={20} /></button></div>
      </header>
      <div className="-mx-2.5 overflow-hidden px-0.5">
        <div aria-hidden className="grid grid-cols-7 pb-1 text-center text-sm text-soft">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((x, i) => <span key={i}>{x}</span>)}</div>
        <motion.ol key={month} initial={way ? { x: way * 60, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 27 }} drag="x" dragSnapToOrigin dragElastic={0.2} dragConstraints={{ left: 0, right: 0 }} dragDirectionLock
          onDragEnd={(_, i) => { if (Math.abs(i.offset.x) > 60) move(i.offset.x < 0 ? 1 : -1); }} style={{ touchAction: 'pan-y' }} className="grid grid-cols-7 gap-y-0.5">
          {days.map((d, i) => {
            const mark = markDay(data, p, d, on), label = [fmtWeekday(d), d === on && 'today', mark && SAY[mark], logged.has(d) && 'check-in saved'].filter(Boolean).join(', ');
            // Days of the same kind join into one ribbon, which breaks only at the end of a week or month.
            const same = (n: number) => kindOf(markDay(data, p, addDays(d, n), on)) === kindOf(mark), col = weekday(d), starts = !i || !col || !same(-1), ends = i === days.length - 1 || col === 6 || !same(1), edge = mark && EDGE[mark];
            return <li key={d} style={i ? undefined : { gridColumnStart: col + 1 }}><button type="button" data-tour={d === on ? 'today' : undefined} aria-label={label} onClick={() => setDay(d)} className={cx('relative grid h-12 w-full place-items-center active:scale-90', mark === 'period' && 'text-on-accent')}>
              {mark && <span aria-hidden style={{ animationDelay: `${i * 18}ms` }} className={cx('ribbon absolute inset-y-1', starts ? 'left-0.5 rounded-l-full' : 'left-0', ends ? 'right-0.5 rounded-r-full' : 'right-0', LOOK[mark], edge && [edge[0], starts && edge[1], ends && edge[2]].filter(Boolean).join(' '))} />}
              <span className={cx('relative grid size-9 place-items-center rounded-full font-display text-[1.3rem] leading-none tabular-nums', d === on && (mark === 'period' ? 'bg-on-accent text-accent-text' : 'bg-ink text-bg'))}>{Number(d.slice(8))}{logged.has(d) && <span className="absolute bottom-0.5 size-1 rounded-full bg-current" />}</span>
            </button></li>;
          })}
        </motion.ol>
      </div>
      <ul data-tour="colours" className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-soft">
        {([['period', 'Period'], ['expected', 'Expected'], ...(days.some((d) => markDay(data, p, d, on) === 'maybe') ? [['maybe', 'Possible']] : []), ...(data.settings.fertile ? [['fertile', 'Fertile']] : [])] as [Mark, string][]).map(([k, t]) => <li key={k} className="flex items-center gap-1.5"><span className={cx('h-3.5 w-6 rounded-full', LOOK[k], EDGE[k]?.join(' '))} />{t}</li>)}
        <li className="flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-ink" />Check-in</li>
      </ul>
      <div data-tour="next-period" className="card flex items-center justify-between gap-3 p-4">
        {p ? <><button type="button" onClick={() => setWhy(true)} className="flex min-h-11 min-w-0 flex-1 items-center gap-4 text-left active:opacity-60">
            <span className="shrink-0 text-center"><span className="block font-display text-[3.6rem] leading-[.9] tabular-nums max-[350px]:text-[2.8rem]"><CountUp to={p.late || diffDays(on, p.next)} /></span><span className="block text-sm text-soft">{(p.late || diffDays(on, p.next)) === 1 ? 'day' : 'days'}{p.late ? ' late' : ''}</span></span>
            <span className="min-w-0"><span className="block text-sm text-soft">{p.late ? 'Expected' : 'Next period'}</span><span className="block font-display text-[1.6rem] leading-tight max-[350px]:text-[1.3rem]">{fmtDay(p.next)}</span><span className="inline-flex items-center gap-0.5 font-semibold">{trust.title}{!p.late && `, ± ${p.give}`}<ChevronRight size={17} aria-hidden /></span></span></button>
          </>
          : data.settings.paused ? <><p className="text-soft">Predictions are paused.</p><Button variant="soft" onClick={() => run(() => updateSettings({ paused: false }))}>Turn on</Button></>
          : <p className="text-soft">{data.periods.length ? 'It’s been a while. Add your latest period.' : 'Add your last period to see what’s next.'}</p>}
      </div>
      {p && trust.guesses.length > 0 && <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="text-sm text-soft">Last guesses</span>{trust.guesses.slice(-3).map((g) => <span key={g.start} className="text-[0.95rem] font-semibold">{g.off ? sayGuess(g.off) : 'spot on'}</span>)}</p>}
      {p && <div className="grid grid-cols-2 gap-2.5 pt-1"><Button variant="soft" className="min-h-13 !px-2" onClick={() => setRemind(true)}><Bell size={18} aria-hidden />Remind me</Button><Button variant="soft" data-tour="share" className="min-h-13 !px-2" onClick={share}><Share2 size={18} aria-hidden />Share dates</Button></div>}
      <Button data-tour="add" className="min-h-13 w-full" onClick={() => setEdit({})}><Droplet size={18} aria-hidden />Add a period</Button>
      <p className="!mt-2.5 text-center text-sm text-soft">Estimates only, not birth control.</p>

      <Modal open={!!day} onClose={() => setDay(null)} title={day ? fmtWeekday(day) : ''}>{day && <DaySheet day={day} mark={markDay(data, p, day, on)} onEdit={(v, d) => { setDay(null); setEditDay(d); setEdit(v); }} onClose={() => setDay(null)} />}</Modal>
      <PeriodModal value={edit} day={editDay} onClose={() => { setEdit(null); setEditDay(undefined); }} />
      <Modal open={why} onClose={() => setWhy(false)} title={p?.late ? 'Period late' : 'Next period'}>{why && <PeriodOutlook />}</Modal>
      <Modal open={remind} onClose={() => setRemind(false)} title="Remind me">
        <p>Adds your next 3 expected periods to your phone’s calendar, with a reminder 2 days before each.</p>
        <p className="mt-2 text-soft">They’re only called “Hermoon”. If your calendar is shared or synced, others may see them. They won’t move by themselves if your dates change.</p>
        <Button className="mt-5 min-h-14 w-full" onClick={() => run(async () => { await saveFile('hermoon-reminders.ics', reminderFile((p!.late ? p!.periods.slice(1) : p!.periods).slice(0, 3).map((x) => x.from), (d) => addDays(d, 1)), 'text/calendar'); setRemind(false); })}>Add to my calendar</Button>
      </Modal>
    </div>
  );
}

/** Everything about one day, and everything that can be done with it. */
function DaySheet({ day, mark, onEdit, onClose }: { day: ISODate; mark: Mark | null; onEdit: (p: Partial<MenstrualEvent>, day?: ISODate) => void; onClose: () => void }) {
  const data = useHealth(), on = useToday(), run = useAction();
  const p = periodOn(data.periods, day, on), future = day > on;
  // A period from the last two weeks with no last day yet can be ended here.
  const open = data.periods.find((x) => !x.endDate && x.startDate <= day && diffDays(x.startDate, day) < 14);
  const plan = future ? planDay(data, on, day) : null;
  const digest = digestDay(data.checkIns, day), checkIns = data.checkIns.filter((c) => c.date === day);
  const f = future ? forecast(data, on) : null, ahead = f?.state === 'ready' ? f.week.find((d) => d.date === day) : null, feel = ahead && say(ahead);
  const note = p && describeDay(flowByDay(p, data.checkIns, on)[day], p.days?.[day]);
  return (
    <div className="space-y-4">
      {p ? <p className="text-lg"><strong>Period, day {diffDays(p.startDate, day) + 1}.</strong> {note ? `${note}.` : ''}</p>
        : plan ? <div><p className="font-display text-[1.7rem] leading-tight">{{ likely: 'Period likely', possible: 'Period possible', unlikely: 'Period unlikely' }[plan.chance]}</p><p className="text-soft">{plan.far ? 'A long way off, so only a rough guess.' : 'An estimate.'}{(mark === 'fertile' || mark === 'ovulation') && ' Likely fertile, not birth control.'}</p>
          {plan.usual.length > 0 && <p className="mt-3"><span className="text-soft">You often note</span> <strong className="font-semibold">{listText(plan.usual)}</strong> <span className="text-soft">around then.</span></p>}</div>
        : mark ? <p className="text-lg"><strong>{{ period: '', expected: day < on ? 'Probably your period.' : 'Period expected.', maybe: 'Your period is possible.', fertile: 'Likely fertile.', ovulation: 'Ovulation is likely around now.' }[mark]}</strong> <span className="text-soft">An estimate.</span></p>
        : <p className="text-soft">{future ? (feel ? '' : 'Nothing expected.') : checkIns.length ? '' : 'Nothing noted.'}</p>}
      {feel && <p>{feel}. <span className="text-soft">Likely, from your forecast.</span></p>}
      {digest.symptoms.length > 0 && <p className="first-letter:uppercase">{listText(digest.symptoms.map((s) => (s.category === 'headache' ? 'headache' : s.label)))}.</p>}
      {checkIns.map((c) => <Link key={c.id} to={`/check-in/${c.id}`} className="key flex min-h-13 items-center justify-between gap-3 rounded-2xl px-4 py-2"><span className="font-semibold">{c.answers.mood.selected.map((m) => optionOf('mood', m)?.label).join(', ')}</span><span className="flex items-center gap-2 text-soft">{c.time}<Pencil size={15} aria-hidden /></span></Link>)}
      {!future && <div className="grid gap-2">
        {p ? <><Button className="min-h-13" onClick={() => onEdit(p, day)}><Pencil size={16} aria-hidden />{note ? 'Change this day' : 'Add flow and pain'}</Button><Button variant="soft" className="min-h-13" onClick={() => onEdit(p)}>Change the dates</Button></> : !open && <Button className="min-h-13" onClick={() => onEdit({ startDate: day })}><Droplet size={18} aria-hidden />Period started</Button>}
        {open && <Button variant={p ? 'soft' : 'primary'} className="min-h-13" onClick={() => run(() => savePeriod({ id: open.id, startDate: open.startDate, endDate: day }), 'Period ended').then((ok) => { if (ok) onClose(); })}>Period ended this day</Button>}
        <Link to={day === on ? '/check-in' : `/check-in?date=${day}`} className={cx(buttonClass('soft'), '!min-h-13')}>Check in for this day</Link>
      </div>}
    </div>
  );
}
