import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { CheckIn, Flow, MenstrualEvent, PeriodDay } from '../db/types';
import { deletePeriod, saveCheckIn, savePeriod } from '../db/db';
import { currentPeriod, describeDay, FLOWS, flowByDay, flowLevel, forgottenPeriod } from '../engine/cycle';
import { HEAVY, needsAdvice } from '../engine/safety';
import { usualLengths } from '../engine/predict';
import { addDays, diffDays, fmtDay, plural, today } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { Alerts } from './Guidance';
import { HoldButton } from './motion';
import { Button, cx, Modal, useAction } from './ui';

/** `day` opens it on one day of the period, to correct just that. */
export function PeriodModal({ value, day, onClose }: { value: Partial<MenstrualEvent> | null; day?: string; onClose: () => void }) {
  return <Modal open={!!value} onClose={onClose} title={day ? fmtDay(day) : value?.id ? 'Period' : 'Period started'}>{value && <PeriodForm key={value.id ?? 'new'} value={value} day={day} onClose={onClose} />}</Modal>;
}

const Pick = ({ on, children, onClick }: { on: boolean; children: ReactNode; onClick: () => void }) =>
  <button type="button" aria-pressed={on} onClick={onClick} className={cx('key min-h-12 rounded-full px-4 font-semibold', on && 'key-on')}>{children}</button>;

/** A drop that fills with the flow. */
export const Drop = ({ level, className, on }: { level: number; className?: string; on?: boolean }) => {
  const id = useId();
  return <svg viewBox="0 0 24 30" className={className} aria-hidden="true"><clipPath id={id}><path d="M12 1.5C16 8 22 13.5 22 19a10 10 0 0 1-20 0C2 13.5 8 8 12 1.5z" /></clipPath>
    <g clipPath={`url(#${id})`}><rect width="24" height="30" fill={on ? 'transparent' : 'var(--tint)'} /><rect className="transition-transform duration-500" width="24" height="30" fill={on ? 'currentColor' : 'var(--accent)'} style={{ transform: `translateY(${30 - level * 5.6 - (level ? 2 : 0)}px)` }} /></g>
    <path d="M12 1.5C16 8 22 13.5 22 19a10 10 0 0 1-20 0C2 13.5 8 8 12 1.5z" fill="none" stroke={on ? 'currentColor' : 'var(--accent)'} strokeWidth="1.5" /></svg>;
};

const PAINS = [['none', 'None'], ['mild', 'Mild'], ['moderate', 'Medium'], ['severe', 'Severe']] as const;
const CLOTS = [['none', 'None'], ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']] as const;
const COLOURS = [['bright-red', 'Bright red', '#d3202f'], ['dark-red', 'Dark red', '#7d1420'], ['brown', 'Brown', '#6b3f2a'], ['pink', 'Pink', '#ee8fa6']] as const;

type Log = Pick<MenstrualEvent, 'flow' | 'days'> & { /** Days whose flow came from a check-in and was taken off here. */ cleared?: string[] };
/** Saves the period. A flow that was noted in a check-in is taken off there too, so it can't come back. */
async function saveLog({ cleared = [], ...log }: Log, checkIns: CheckIn[], period: Parameters<typeof savePeriod>[0]) {
  await savePeriod({ ...period, ...log });
  for (const c of checkIns) {
    const b = c.answers.bleeding; if (!b?.details.amount || !b.selected.includes('period') || !cleared.includes(c.date) || log.flow?.[c.date]) continue;
    const { amount: _, ...details } = b.details; await saveCheckIn({ id: c.id, date: c.date, time: c.time, answers: { ...c.answers, bleeding: { ...b, details } } });
  }
}
/** Where today is in a period, next to what's usual. It never says the period should be over. */
function Progress({ day }: { day: number }) {
  const data = useHealth(), own = data.periods.some((p) => p.endDate) || !!data.settings.periodLength, usual = usualLengths(data, today()).bleed;
  if (day > 14) return null;
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span aria-hidden className="flex gap-1.5">{Array.from({ length: Math.max(day, usual) }, (_, i) => <Drop key={i} level={i < day ? 5 : 0} className={cx('h-5', i >= day && 'opacity-55')} />)}</span><span className="font-semibold">Day {day}{own && day <= usual ? ` of about ${usual}` : ''}</span>{own && day > usual && <span className="text-soft">Usually about {usual}</span>}</p>;
}
/** One period day by day: pick a day, then how it was. `log` holds only what was noted here; `known` adds flow from check-ins. */
function DayLog({ days, log, known, start = '', onChange }: { start?: string; days: string[]; log: Log; known: Record<string, Flow>; onChange: (l: Log) => void }) {
  const on = today(), [day, setDay] = useState(start);
  const chosen = days.includes(day) ? day : days.at(-1)!;
  const flowOf = (d: string) => log.flow?.[d] ?? (log.cleared?.includes(d) ? undefined : known[d]);
  const note = log.days?.[chosen] ?? {}, flow = flowOf(chosen);
  const [more, setMore] = useState(false);
  const open = more || !!note.colour || !!note.clots;
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { const s = strip.current, i = days.indexOf(chosen); s?.scrollTo({ left: i * 64 - s.clientWidth / 2 + 48 }); }, [days.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const without = () => { const { [chosen]: _, ...rest } = log.flow ?? {}; return { flow: rest, ...(known[chosen] && { cleared: [...new Set([...(log.cleared ?? []), chosen])] }) }; };
  const setFlow = (k: Flow) => onChange({ ...log, ...(flow === k ? without() : { flow: { ...log.flow, [chosen]: k } }) });
  const clear = () => { const { [chosen]: _, ...rest } = log.days ?? {}; onChange({ ...log, ...without(), days: rest }); };
  const set = (k: keyof PeriodDay, v: string) => { const { [k]: old, ...rest } = note; onChange({ ...log, days: { ...log.days, [chosen]: old === v ? rest : { ...rest, [k]: v } as PeriodDay } }); };
  const row = (k: 'pain' | 'clots', title: string, options: readonly (readonly [string, string])[]) => (
    <fieldset><legend className="mb-2 text-lg font-semibold">{title}</legend><div className="grid grid-cols-4 gap-1.5">{options.map(([v, label]) =>
      <button key={v} type="button" aria-pressed={note[k] === v} aria-label={`${title}: ${label.toLowerCase()}`} onClick={() => set(k, v)} className={cx('key min-h-12 rounded-full px-1 text-[0.95rem] font-semibold', note[k] === v && 'key-on')}>{label}</button>)}</div></fieldset>
  );
  return (
    <div className="space-y-5">
      <fieldset><legend className="mb-2 text-lg font-semibold">Flow <span className="text-base font-normal text-soft">{chosen === on ? 'today' : fmtDay(chosen)}</span></legend>
        {days.length > 1 && <div ref={strip} className="-mx-5 mb-3 flex gap-2 overflow-x-auto px-5 py-2">{days.map((d, i) => (
          <button key={d} type="button" aria-pressed={d === chosen} aria-label={`${fmtDay(d)}, ${describeDay(flowOf(d), log.days?.[d])?.toLowerCase() ?? 'flow not noted'}`} onClick={() => setDay(d)} className={cx('key grid h-19 w-14 shrink-0 place-items-center content-center gap-1 rounded-2xl text-sm font-semibold', d === chosen && 'outline-2 outline-accent')}><Drop level={flowLevel(flowOf(d))} className="h-7" />Day {i + 1}</button>
        ))}</div>}
        <div className="grid grid-cols-5 gap-1.5">{FLOWS.map(([k, label], i) => (
          <button key={k} type="button" aria-pressed={flow === k} aria-label={label} onClick={() => setFlow(k)} className={cx('key grid min-h-22 content-center justify-items-center gap-1 rounded-2xl px-0.5 text-[0.78rem] leading-tight font-semibold', flow === k && 'key-on')}><Drop level={i + 1} on={flow === k} className="h-8" />{label}</button>
        ))}</div>
      </fieldset>
      {row('pain', 'Pain', PAINS)}
      {(note.pain === 'mild' || note.pain === 'moderate') && <p className="!mt-3 text-soft">Warmth on your tummy, a bath or a gentle walk may ease it.</p>}
      {open ? <>
        <fieldset><legend className="mb-2 text-lg font-semibold">Colour</legend><div className="grid grid-cols-4 gap-1.5">{COLOURS.map(([v, label, c]) =>
          <button key={v} type="button" aria-pressed={note.colour === v} aria-label={`Colour: ${label.toLowerCase()}`} onClick={() => set('colour', v)} className={cx('key grid min-h-18 content-center justify-items-center gap-1.5 rounded-2xl px-0.5 text-[0.8rem] font-semibold', note.colour === v && 'key-on')}><span aria-hidden className="size-6 rounded-full border-2 border-white/70" style={{ background: c }} />{label}</button>)}</div></fieldset>
        {row('clots', 'Clots', CLOTS)}
        <p className="!mt-2 text-sm text-soft">Large is bigger than a 10p coin.</p>
      </> : null}
      <div className="flex flex-wrap gap-2">{!open && <Button variant="ghost" onClick={() => setMore(true)}>Colour and clots</Button>}{(flow || Object.keys(note).length > 0) && <Button variant="ghost" onClick={clear}>Clear this day</Button>}</div>
      {needsAdvice(flow, note) && chosen >= addDays(on, -1) && <Alerts alerts={[{ id: 'heavy', level: 'urgent', title: HEAVY[0], text: HEAVY[1] }]} />}
    </div>
  );
}
const range = (from: string, to: string) => (from && to >= from ? Array.from({ length: Math.min(31, diffDays(from, to) + 1) }, (_, i) => addDays(from, i)) : []);

const ASKED = 'fleur-period-asked';
const markAsked = (d: string) => { try { localStorage.setItem(ASKED, d); } catch { /* private window: it may ask again */ } };

/** Started, ended and every day between, in one place. Used for a new period, today's, and past ones. */
function PeriodForm({ value, day, onClose }: { value: Partial<MenstrualEvent>; day?: string; onClose: () => void }) {
  const { checkIns } = useHealth(), on = today(), yesterday = addDays(on, -1);
  const [start, setStart] = useState(value.startDate ?? on);
  const [end, setEnd] = useState(value.endDate ?? '');
  const [log, setLog] = useState<Log>({ flow: value.flow, days: value.days });
  const [skip, setSkip] = useState(!!value.skip);
  const run = useAction();
  const recent = !!start && diffDays(start, on) < 14; // an old period without an end isn't still going
  const days = range(start, end || (recent ? on : day ?? '')); // one day of an old period can still be corrected
  const dayLog = days.length > 0 && <DayLog days={days} start={day} log={log} known={flowByDay({ id: '', source: 'user', startDate: start, endDate: end || null }, checkIns, on)} onChange={setLog} />;
  return (
    <form className="space-y-6" onSubmit={async (e) => { e.preventDefault(); if (recent) markAsked(on); /* she has just been here, so no pop-up today */ if (await run(() => saveLog(log, checkIns, { id: value.id, startDate: start, endDate: end || null, skip }), 'Period saved')) onClose(); }}>
      {value.id && !end && recent && !day && <Progress day={diffDays(start, on) + 1} />}
      {day ? dayLog : <>
      <fieldset><legend className="mb-2 text-lg font-semibold">Started</legend><div className="flex flex-wrap gap-2">
        {!value.id && <><Pick on={start === on} onClick={() => setStart(on)}>Today</Pick><Pick on={start === yesterday} onClick={() => setStart(yesterday)}>Yesterday</Pick></>}
        <input aria-label="First day of the period" className="input !w-auto min-w-40 flex-1" type="date" required max={on} value={start} onChange={(e) => setStart(e.target.value)} />
      </div>{!value.id && <p className="mt-2 text-sm text-soft">Your usual flow, not spotting.</p>}</fieldset>
      <fieldset><legend className="mb-2 text-lg font-semibold">Ended</legend><div className="flex flex-wrap gap-2">
        <Pick on={!end} onClick={() => setEnd('')}>{recent ? 'Not yet' : 'Not sure'}</Pick>
        {recent && <Pick on={end === on} onClick={() => setEnd(on)}>Today</Pick>}
        <input aria-label="Last day of the period" className="input !w-auto min-w-40 flex-1" type="date" min={start} max={on} value={end} onChange={(e) => setEnd(e.target.value)} />
      </div></fieldset>
      {dayLog}
      {value.id && <label className="key flex min-h-15 items-center justify-between gap-4 rounded-2xl px-4 py-3"><span><span className="block font-semibold">Unusual cycle</span><span className="block text-sm text-soft">After illness, travel or a new pill. Predictions will ignore the cycle this period began.</span></span><input type="checkbox" className="size-6 shrink-0 accent-[var(--accent)]" checked={skip} onChange={(e) => setSkip(e.target.checked)} /></label>}
      </>}
      <Button type="submit" className="min-h-14 w-full !text-lg">{day ? 'Save' : 'Save period'}</Button>
      {value.id && !day && <div className="text-center"><HoldButton label="delete" onConfirm={() => run(() => deletePeriod(value.id!), 'Period deleted').then((ok) => { if (ok) onClose(); })} /></div>}
    </form>
  );
}

/** Asks about the period once a day, the first time the app is opened, from the day after it starts until it ends. */
export function DailyPeriod() {
  const { periods, checkIns } = useHealth(), on = useToday();
  const now = currentPeriod(periods, on), forgotten = now ? null : forgottenPeriod(periods, on);
  const ask = now && !now.endDate && now.startDate < on && !flowByDay(now, checkIns, on)[on] ? now : forgotten;
  const [shown, setShown] = useState<MenstrualEvent | null>(null);
  const id = ask?.id;
  useEffect(() => {
    if (!id) return;
    try { if (localStorage.getItem(ASKED) === on) return; } catch { /* asks again next time instead */ }
    // Waits for the flower to open, and never covers a warning or anything else that is already open.
    const t = setInterval(() => {
      if (document.hidden || document.documentElement.hasAttribute('data-opening') || document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea')) return;
      clearInterval(t);
      markAsked(on);
      setShown(ask);
    }, 1100);
    return () => clearInterval(t);
  }, [id, on]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = shown ? diffDays(shown.startDate, on) + 1 : 0;
  return <Modal open={!!shown} onClose={() => setShown(null)} title={day > 14 ? 'Has your period ended?' : `Day ${day} of your period`}>{shown && <DailyForm key={shown.id + on} period={shown} on={on} onClose={() => setShown(null)} />}</Modal>;
}

function DailyForm({ period, on, onClose }: { period: MenstrualEvent; on: string; onClose: () => void }) {
  const { checkIns } = useHealth(), old = diffDays(period.startDate, on) >= 14;
  const known = flowByDay({ ...period, flow: undefined }, checkIns, on);
  const [log, setLog] = useState<Log>({ flow: period.flow, days: period.days });
  const [ending, setEnding] = useState(old);
  // Best first guess for the last day: the last one with any flow noted, or else yesterday.
  const [end, setEnd] = useState('');
  const yesterday = addDays(on, -1), days = range(period.startDate, on);
  const run = useAction();
  const save = async () => { if (await run(() => saveLog(log, checkIns, { ...period, endDate: ending ? end : null }), ending ? 'Period ended' : 'Saved')) onClose(); };
  const missed = days.slice(0, -1).filter((d) => !(log.flow?.[d] ?? (log.cleared?.includes(d) ? undefined : known[d]))).length;
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {!ending && <Progress day={days.length} />}
      {!old && <div className="grid grid-cols-2 gap-2"><Pick on={!ending} onClick={() => setEnding(false)}>Still going</Pick><Pick on={ending} onClick={() => { setEnding(true); if (!end) setEnd(log.flow?.[on] ? on : yesterday); }}>It’s ended</Pick></div>}
      {ending ? <fieldset><legend className="mb-2 text-lg font-semibold">Last day</legend><div className="flex flex-wrap gap-2">
        {!old && <><Pick on={end === yesterday} onClick={() => setEnd(yesterday)}>Yesterday</Pick><Pick on={end === on} onClick={() => setEnd(on)}>Today</Pick></>}
        <input aria-label="Last day of the period" className="input !w-auto min-w-40 flex-1" type="date" required min={period.startDate} max={on} value={end} onChange={(e) => setEnd(e.target.value)} />
      </div></fieldset> : <>
        {missed > 0 && <p className="text-soft">{plural(missed, 'earlier day')} still empty. Tap one to fill it in.</p>}
        <DayLog days={days} log={log} known={known} onChange={setLog} />
      </>}
      <div className="sticky bottom-0 -mx-5 -mb-[max(1.5rem,env(safe-area-inset-bottom))] flex gap-2 bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><Button variant="ghost" className="min-h-14" onClick={onClose}>Later</Button><Button type="submit" className="min-h-14 flex-1 !text-lg">Save</Button></div>
    </form>
  );
}

