import { motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { forecast, NEED_CYCLES, NEED_DAYS, type ForecastDay } from '../engine/forecast';
import { outlook, predict, sayGuess } from '../engine/predict';
import { fmtDay, fmtWeekday, plural } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { FaceMarks, Petals } from './Faces';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const dayName = (d: string) => fmtWeekday(d).split(/[ ,]/)[0];
/** "Cramps, tiredness, lower mood", or null when nothing stands out. */
export const say = (d: ForecastDay) => cap([...d.likely, d.mood && `${d.mood} mood`].filter(Boolean).join(', ')) || null;

export function headline(week: ForecastDay[]) {
  const i = week.findIndex((d) => d.likely.length);
  if (i >= 0) return `${cap(week[i].likely[0])} likely ${i === 0 ? 'today' : i === 1 ? 'from tomorrow' : `from ${dayName(week[i].date)}`}`;
  const m = week.find((d) => d.mood);
  return m ? `${cap(m.mood!)} days ahead` : 'Nothing stands out this week';
}

/** The next period, how sure that is, and how the last guesses went. */
function PeriodLine() {
  const data = useHealth(), on = useToday(), p = predict(data, on), o = outlook(data, on); if (!p) return null;
  return <section className="mt-5 border-t border-line pt-4"><h3 className="text-xl">{p.late ? `Period ${plural(p.late, 'day')} late` : `Period around ${fmtDay(p.next)}`}</h3>
    <p className="mt-1"><strong className="font-semibold">{o.title}.</strong> <span className="text-soft">{o.reason}</span></p>
    {o.guesses.length > 0 && <p className="mt-1 text-soft">{o.guesses.length === 1 ? 'Last guess' : `Last ${Math.min(4, o.guesses.length)} guesses`}: {o.guesses.slice(-4).map((g) => sayGuess(g.off)).join(', ')}.</p>}</section>;
}

/** The next seven days, learned from this person's own check-ins. While there isn't enough to go on, it says so. */
export function ForecastPanel() {
  const data = useHealth(), on = useToday(), f = forecast(data, on);
  if (f.state === 'learning') return (
    <div>
      <p className="font-display text-[1.9rem] leading-tight">Getting to know you</p>
      <p className="mt-2 text-soft">Soon it can tell you which days cramps, tiredness or a low mood are likely.</p>
      <dl className="mt-5 grid gap-4">{([['Check-in days', f.days, NEED_DAYS], ['Cycles', f.cycles, NEED_CYCLES]] as const).map(([t, n, of]) => (
        <div key={t}><div className="flex justify-between font-semibold"><dt>{t}</dt><dd className="tabular-nums">{Math.min(n, of)} of {of}</dd></div>
          <div aria-hidden className="mt-1.5 h-3 overflow-hidden rounded-full bg-tint2"><motion.div className="h-full origin-left rounded-full bg-accent" initial={{ scaleX: 0 }} animate={{ scaleX: Math.min(1, n / of) }} transition={{ type: 'spring', stiffness: 90, damping: 18 }} /></div></div>
      ))}</dl>
      <PeriodLine />
      <p className="mt-5 text-sm text-soft">The AI runs on this phone and learns only from you.</p>
    </div>
  );
  const silent = !f.scores.length && !f.mood;
  return (
    <div>
      <p className="font-display text-[1.9rem] leading-tight">{silent ? 'No clear pattern yet' : headline(f.week)}</p>
      {silent ? <p className="mt-2 text-soft">It tested itself on your last {plural(f.tested, 'check-in')} and couldn’t beat a guess, so it won’t make one. It tries again after each check-in.</p> : <>
        <ol className="mt-4 divide-y divide-line">{f.week.map((d, i) => {
          const text = say({ ...d, likely: d.period ? ['period', ...d.likely] : d.likely }), rough = d.likely.length > 0 || d.mood === 'lower';
          return (
            <motion.li key={d.date} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 190, damping: 21, delay: i * 0.05 }} className="grid grid-cols-[2.75rem_5.6rem_1fr] items-center gap-2.5 py-1.5">
              <Petals look={{ color: rough ? 'var(--accent)' : 'var(--heart)', petals: 8 }} className="size-11"><g transform="translate(-23 -15) scale(.46)"><FaceMarks bend={d.mood === 'lower' ? -1.8 : d.mood === 'brighter' ? 5 : rough ? 0.4 : 2.4} /></g></Petals>
              <span className="font-semibold">{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayName(d.date)}</span>
              <span className={text ? '' : 'text-soft'}>{text ?? '–'}</span>
            </motion.li>
          );
        })}</ol>
        <details className="group mt-3"><summary className="key flex min-h-12 list-none items-center justify-between rounded-2xl px-4 font-semibold [&::-webkit-details-marker]:hidden">How often is it right?<ChevronDown size={18} aria-hidden className="text-soft transition-transform group-open:rotate-180" /></summary>
          <div className="px-4 pt-3"><p className="text-soft">Tested on your last {plural(f.tested, 'check-in')}, without seeing the answers first.</p>
            <ul className="mt-2 grid gap-1.5">{f.scores.map((s) => <li key={s.label}><strong>{cap(s.label)}:</strong> right on {s.right} of the {plural(s.right + s.wrong, 'day')} it said likely{s.missed ? `, missed ${s.missed}` : ''}.</li>)}{f.mood && <li><strong>Mood:</strong> closer than guessing your average.</li>}</ul></div></details>
      </>}
      <PeriodLine />
      <p className="mt-4 text-sm text-soft">The AI runs on this phone and learns only from you. A guess, not medical advice.</p>
    </div>
  );
}
