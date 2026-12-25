import { useMemo, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { FLOWS, flowLevel } from '../engine/cycle';
import { cycleFacts, sayDifference, sharedSymptoms, type CycleFacts } from '../engine/compare';
import { helpedRows } from '../engine/carer';
import { cycleMap, insights, PART_NAME, PARTS } from '../engine/patterns';
import { outlook, predict, sayGuess } from '../engine/predict';
import { fmtDay, fmtShort, fmtWeekday, plural } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { CycleLine } from './CycleLine';
import { Card, cx } from './ui';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** When the next period is likely, how sure that is, and how the earlier guesses turned out. */
export function PeriodOutlook() {
  const data = useHealth(), on = useToday(), p = useMemo(() => predict(data, on), [data, on]), o = useMemo(() => outlook(data, on), [data, on]);
  if (!p) return <p className="text-soft">Add your latest period first.</p>;
  return (
    <div className="space-y-5">
      <div><p className="text-soft">{p.late ? 'It was expected between' : 'Likely to start between'}</p><p className="font-display text-[1.7rem] leading-tight">{fmtDay(p.window.from)} and {fmtDay(p.window.to)}</p><p className="mt-1">{p.late ? `Best guess was ${fmtWeekday(p.next)}.` : `Best guess: ${fmtWeekday(p.next)}.`}</p></div>
      <section className="border-t border-line pt-4"><h3 className="text-xl">{o.title}</h3><p className="mt-1 text-soft">{o.reason}</p></section>
      <section className="border-t border-line pt-4"><h3 className="text-xl">Past guesses</h3>
        {o.guesses.length ? <ol className="mt-1 divide-y divide-line">{[...o.guesses].reverse().map((g) => <li key={g.start} className="flex items-baseline justify-between gap-3 py-2"><span className="text-soft">Came {fmtDay(g.start)}</span><strong className="font-semibold">{cap(sayGuess(g.off))}</strong></li>)}</ol>
          : <p className="mt-1 text-soft">After 4 periods, you’ll see how close it was each time.</p>}
      </section>
      <p className="text-sm text-soft">An estimate, not birth control.</p>
    </div>
  );
}

/** One hue, pale to strong: how often something was noted, out of the days recorded then. */
const SHADE = [0, 22, 42, 64, 92];
const shade = (rate: number) => (rate === 0 ? 0 : rate <= 0.25 ? 1 : rate <= 0.5 ? 2 : rate <= 0.75 ? 3 : 4);
const paint = (l: number) => (l ? { background: `color-mix(in srgb, var(--accent) ${SHADE[l]}%, var(--surface))`, color: l === 4 ? 'var(--on-accent)' : 'var(--ink)' } : { background: 'var(--tint-2)' });

export function Patterns() {
  const data = useHealth(), on = useToday(), found = useMemo(() => insights(data, on), [data, on]), rows = useMemo(() => cycleMap(data, on), [data, on]);
  const helps = useMemo(() => helpedRows(data), [data]);
  return <>
    <Card><div data-tour="patterns"><h2 className="text-2xl">What tends to happen</h2>
      {found.length ? <ul className="mt-2 divide-y divide-line">{found.map((x) => <li key={x.id} className="reveal py-3"><p className="font-semibold">{x.text}</p><p className="text-[0.95rem] text-soft">{x.proof}{x.now && <strong className="font-semibold text-accent-text"> That’s about now.</strong>}</p></li>)}</ul>
        : <p className="mt-1 text-soft">Your patterns show here after about two cycles of check-ins.</p>}
      {found.length > 0 && <p className="border-t border-line pt-3 text-sm text-soft">Only what you noted. It can’t say why.</p>}</div>
    </Card>
    {helps.length > 0 && <Card><h2 className="text-2xl">What works for you</h2>
      <ul className="mt-2 divide-y divide-line">{helps.map((h) => <li key={h.id} className="reveal flex items-center justify-between gap-4 py-3"><span className="min-w-0"><span className="block font-semibold break-words">{h.name}</span><span className="text-[0.95rem] text-soft">helped {h.yes} of {plural(h.of, 'time')}</span></span><CycleLine className="h-7 w-16 shrink-0 justify-end" petals={Array.from({ length: Math.min(h.of, 8) }, (_, i) => ({ kind: i < Math.round((h.yes / h.of) * Math.min(h.of, 8)) ? 'period' : 'plain' }))} /></li>)}</ul></Card>}
    {rows.length > 0 && <Card>
      <h2 className="text-2xl">Your cycle map</h2><p className="mt-1 text-[0.95rem] text-soft">Days noted, out of days you checked in.</p>
      <table className="mt-3 w-full table-fixed border-separate border-spacing-0.5 text-sm max-[350px]:text-[0.7rem] max-[350px]:tracking-tight">
        <caption className="sr-only">How often each thing was noted in each part of your cycle</caption>
        <thead><tr><th className="w-[31%]"><span className="sr-only">Noted</span></th>{PARTS.map((k) => <th key={k} scope="col" className="px-0.5 pb-1 align-bottom leading-tight font-normal text-soft">{PART_NAME[k]}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><th scope="row" className="pr-1 text-left leading-tight font-semibold [overflow-wrap:anywhere]">{r.label}</th>
          {r.cells.map((c) => <td key={c.part} className={cx('h-11 rounded-lg text-center tabular-nums', !c.of && 'text-soft')} style={c.of ? paint(shade(c.noted / c.of)) : undefined}>{c.of ? <><span aria-hidden>{c.noted}/{c.of}</span><span className="sr-only">{c.noted} of {plural(c.of, 'day')}</span></> : <span className="sr-only">Not recorded</span>}</td>)}</tr>)}</tbody>
      </table>
      <p aria-hidden className="mt-3 flex items-center gap-1.5 text-sm text-soft">Never{SHADE.map((_, l) => <span key={l} className="h-3.5 w-6 rounded" style={paint(l)} />)}Often</p>
    </Card>}
  </>;
}

const name = (c: CycleFacts, year: boolean) => `${fmtShort(c.from)}${year ? ` ${c.from.slice(0, 4)}` : ''}${c.length ? '' : ', now'}`;
const flowName = (c: CycleFacts) => (c.heaviest ? FLOWS[flowLevel(c.heaviest) - 1][1] : null);

/** Any two cycles next to each other, starting with the last two finished ones. */
export function CompareCycles() {
  const data = useHealth(), on = useToday(), all = useMemo(() => cycleFacts(data, on), [data, on]), done = all.filter((c) => c.length);
  const first = done.length > 1 ? done : all, [one, setOne] = useState(first[1]?.id), [two, setTwo] = useState(first[0]?.id);
  const picked = [one, two].flatMap((id) => all.find((c) => c.id === id) ?? []).sort((a, b) => a.from.localeCompare(b.from)), [a, b] = picked;
  if (all.length < 2 || !a || !b) return <p className="text-soft">Needs two cycles.</p>;
  const years = new Set(all.map((c) => c.from.slice(0, 4))).size > 1, symptoms = sharedSymptoms(a, b), dash = <span className="text-soft">Not noted</span>;
  const choose = (label: string, value: string, other: string, set: (id: string) => void) => <label className="min-w-0"><span className="mb-1.5 block font-semibold">{label}</span><span className="relative block"><select className="key min-h-13 w-full appearance-none rounded-2xl pr-9 pl-4 font-semibold" value={value} onChange={(e) => set(e.target.value)}>{all.filter((c) => c.id !== other).map((c) => <option key={c.id} value={c.id}>{name(c, years)}</option>)}</select><ChevronDown size={18} aria-hidden className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" /></span></label>;
  const row = (label: string, f: (c: CycleFacts) => ReactNode) => <tr className="border-t border-line"><th scope="row" className="py-2.5 pr-2 text-left font-normal text-soft">{label}</th>{[a, b].map((c) => <td key={c.id} className="py-2.5 pr-1 font-semibold">{f(c) ?? dash}</td>)}</tr>;
  return (
    <div className="space-y-4">
      {/* The earlier one always stays on the left, whichever way round they were picked. */}
      <div className="grid grid-cols-2 gap-3">{choose('Earlier', a.id, b.id, (id) => { setOne(id); setTwo(b.id); })}{choose('Later', b.id, a.id, (id) => { setOne(a.id); setTwo(id); })}</div>
      <p className="font-display text-[1.35rem] leading-snug">{sayDifference(a, b)}</p>
      <table className="w-full table-fixed text-[0.95rem]"><thead className="sr-only"><tr><th>What</th><th>{name(a, true)}</th><th>{name(b, true)}</th></tr></thead><tbody>
        {row('Cycle', (c) => (c.length ? plural(c.length, 'day') : 'Still going'))}
        {row('Period', (c) => c.bleed && plural(c.bleed, 'day'))}
        {row('Heaviest flow', flowName)}
        {row('Mood', (c) => c.mood != null && c.rated > 0 ? <>{c.mood} <span className="font-normal text-soft">/ 10</span></> : null)}
        {row('Check-ins', (c) => plural(c.recorded, 'day'))}
      </tbody></table>
      {symptoms.length > 0 && <section><h3 className="text-xl">Symptoms</h3><p className="text-sm text-soft">Days noted, out of days you checked in.</p>
        <table className="mt-1 w-full table-fixed text-[0.95rem]"><thead className="sr-only"><tr><th>Symptom</th><th>{name(a, true)}</th><th>{name(b, true)}</th></tr></thead><tbody>{symptoms.map((s) => <tr key={s.id} className="border-t border-line"><th scope="row" className="py-2.5 pr-2 text-left font-normal text-soft first-letter:uppercase">{cap(s.label)}</th>{([[s.a, a], [s.b, b]] as const).map(([n, c]) => <td key={c.id} className="py-2.5 pr-1 font-semibold">{c.recorded ? `${n} of ${c.recorded}` : dash}</td>)}</tr>)}</tbody></table></section>}
      {(a.odd || b.odd) && <p className="text-sm text-soft">You marked {a.odd && b.odd ? 'both' : 'one'} of these as unusual.</p>}
    </div>
  );
}
