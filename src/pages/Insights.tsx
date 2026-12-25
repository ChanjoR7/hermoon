import { useMemo, useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Columns2, Droplet, FileText, Plus } from 'lucide-react';
import { digestDay, recordedDays } from '../engine/digest';
import { currentPeriod, flowByDay, flowLevel, summariseCycles } from '../engine/cycle';
import { plausible, usualLengths } from '../engine/predict';
import { addDays, diffDays, fmtDay, fmtLong, fmtShort, plural } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import type { MenstrualEvent } from '../db/types';
import { CompareCycles, Patterns } from '../components/CycleCharts';
import { CycleLine, type Petal } from '../components/CycleLine';
import { ReportModal } from '../components/Report';
import { PeriodModal } from '../components/RecordForms';
import { Button, Card, Modal } from '../components/ui';
import { CountUp, Tabs } from '../components/motion';

// Checked for colour-vision separation and contrast on the card surface.
const C = { rose: 'var(--accent)', lilac: 'var(--second)' };
const axis = { tick: { fill: 'var(--soft)', fontSize: 13 }, tickLine: false, axisLine: { stroke: 'var(--line)' } } as const;
const grid = <CartesianGrid stroke="var(--line)" vertical={false} />;
const tip = { contentStyle: { borderRadius: 14, border: '1px solid var(--edge)', background: 'var(--surface)', color: 'var(--ink)' }, itemStyle: { color: 'var(--ink)' }, cursor: { fill: 'var(--tint-2)', fillOpacity: 0.5 } };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function ChartCard({ title, text, head, rows, empty, children }: { title: string; text: string; head: string[]; rows: (string | number)[][]; empty?: string; children: ReactNode}) {
  return (
    <Card>
      <h2 className="text-xl">{title}</h2><p className="mt-1 text-[0.95rem] text-soft">{text}</p>
      {empty ? <p className="my-8 text-soft">{empty}</p> : <>
        <div className="mt-4">{children}</div>
        <table className="sr-only"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{x}</td>)}</tr>)}</tbody></table>
      </>}
    </Card>
  );
}

const AMOUNTS = ['', 'Very light', 'Light', 'Moderate', 'Heavy', 'Very heavy'];

export default function Insights() {
  const data = useHealth(), on = useToday();
  const [tab, setTab] = useState<'cycle' | 'mood' | 'symptoms' | 'patterns'>('cycle');
  const [report, setReport] = useState(false);
  const digests = useMemo(() => recordedDays(data.checkIns).filter((d) => d <= on).map((d) => digestDay(data.checkIns, d)), [data, on]);

  const moods = digests.filter((d) => d.moodRating != null).map((d) => ({ x: diffDays('2020-01-01', d.date), date: d.date, rating: d.moodRating! }));
  const counts = new Map<string, { label: string; days: number }>();
  digests.forEach((d) => d.symptoms.forEach((s) => { const c = counts.get(s.id) ?? { label: s.category === 'headache' ? 'headache' : s.label, days: 0 }; c.days++; counts.set(s.id, c); }));
  const symptoms = [...counts.values()].sort((a, b) => b.days - a.days);
  const top = symptoms.slice(0, 8);

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between gap-3 pt-2"><h1 className="text-[2.9rem] leading-none max-[350px]:text-[2.2rem]">Charts</h1>
        {(data.periods.length > 0 || data.checkIns.length > 0) && <Button variant="soft" data-tour="report" className="min-h-13 shrink-0 max-[350px]:!px-3.5" onClick={() => setReport(true)}><FileText size={18} aria-hidden />Doctor’s report</Button>}</header>
      <Tabs id="charts" label="Chart" tabs={[['cycle', 'Periods'], ['mood', 'Mood'], ['symptoms', 'Symptoms'], ['patterns', 'Patterns']] as const} value={tab} onChange={setTab} />
        {tab === 'cycle' && <Periods />}

        {tab === 'mood' && <ChartCard title="Mood" text="Out of 10." head={['Day', 'Rating']} rows={moods.map((m) => [fmtDay(m.date), m.rating])} empty={moods.length ? undefined : 'No ratings yet.'}>
          <ResponsiveContainer width="100%" height={230}>
            <LineChart data={moods} margin={{ top: 12, right: 14, left: -22, bottom: 0 }}>{grid}
              <XAxis dataKey="x" type="number" domain={moods.length === 1 ? [moods[0].x - 1, moods[0].x + 1] : ['dataMin', 'dataMax']} allowDecimals={false} tickFormatter={(n: number) => fmtShort(addDays('2020-01-01', n))} {...axis} minTickGap={24} />
              <YAxis domain={[1, 10]} ticks={[1, 4, 7, 10]} {...axis} axisLine={false} />
              <Tooltip {...tip} cursor={{ stroke: 'var(--edge)' }} labelFormatter={(n) => fmtDay(addDays('2020-01-01', Number(n)))} formatter={(v) => [`${v} out of 10`, 'Mood']} />
              <Line dataKey="rating" stroke={C.lilac} strokeWidth={2} strokeLinecap="round" dot={{ r: 4, fill: C.lilac, stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={!still} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>}

        {tab === 'symptoms' && <ChartCard title="Symptoms" text={`Days noted, out of ${digests.length}.`} head={['Symptom', 'Days']} rows={symptoms.map((s) => [s.label, s.days])} empty={top.length ? undefined : 'No symptoms recorded yet.'}>
          <ResponsiveContainer width="100%" height={Math.max(90, top.length * 38 + 20)}>
            <BarChart data={top.map((t) => ({ ...t, label: t.label.charAt(0).toUpperCase() + t.label.slice(1) }))} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }}><XAxis type="number" hide allowDecimals={false} domain={[0, 'dataMax']} /><YAxis type="category" dataKey="label" width={136} {...axis} axisLine={false} />
              <Tooltip {...tip} formatter={(v) => [`${v}`, 'Days']} /><Bar dataKey="days" fill={C.rose} maxBarSize={18} radius={[0, 4, 4, 0]} isAnimationActive={!still}><LabelList dataKey="days" position="right" fill="var(--ink)" fontSize={14} /></Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>}

        {tab === 'patterns' && <Patterns />}
        <ReportModal open={report} onClose={() => setReport(false)} />
    </div>
  );
}

/** Every period: the day it started, the day it ended, and how heavy each day was. Tapping one edits it. */
function Periods() {
  const data = useHealth(), on = useToday();
  const [edit, setEdit] = useState<Partial<MenstrualEvent> | null>(null);
  const [all, setAll] = useState(false), [compare, setCompare] = useState(false);
  const cycles = summariseCycles(data.periods, on).intervals.filter((i) => plausible(i.days)).length;
  const now = currentPeriod(data.periods, on), list = [...data.periods].reverse(), u = usualLengths(data, on);
  // Each cycle runs to the day before the next period; the newest one runs to today. All share one scale, so a longer cycle is a longer row.
  const shown = (all ? list : list.slice(0, 5)).map((p, i) => { const next = list[i - 1]?.startDate, n = diffDays(p.startDate, next ?? on) + (next ? 0 : 1); return { p, next, n: plausible(n) || (!next && n <= 60) ? n : null }; });
  const widest = Math.max(28, ...shown.map((x) => x.n ?? 0));
  const when = (label: string, d: string) => <span><span className="block text-sm text-soft">{label}</span><span className="block font-display text-[1.6rem] leading-tight whitespace-nowrap max-[350px]:text-[1.3rem]">{fmtShort(d)}</span></span>;
  return (
    <section>
      <p data-tour="periods" className="flex gap-9 pt-1">{[[u.cycle, u.learned >= 2 ? 'day cycle' : 'day cycle, first guess'], ...(list.some((p) => p.endDate) ? [[u.bleed, 'day period']] : [])].map(([n, t]) => <span key={t}><span className="block font-display text-[4.6rem] leading-[.95] tabular-nums max-[350px]:text-[3.6rem]"><CountUp to={+n} /></span><span className="block text-soft">{t}</span></span>)}</p>
      {!list.length && <p className="mt-5 text-soft">Your cycles will grow here, one petal a day.</p>}
      <ol className="mt-5 grid gap-3">{shown.map(({ p, next, n }) => {
        const flow = flowByDay(p, data.checkIns, on), going = p.id === now?.id && !p.endDate, end = p.endDate ?? (going ? on : null);
        const days = end ? diffDays(p.startDate, end) + 1 : null, noted = Object.values(flow).length > 0;
        const heaviest = noted ? AMOUNTS[Math.max(...Object.values(flow).map(flowLevel))].toLowerCase() : '';
        const petals = Array.from({ length: n ?? days ?? 1 }, (_, i): Petal => { const l = flowLevel(flow[addDays(p.startDate, i)]); return { kind: i < (days ?? 1) ? 'period' : 'plain', flow: l || undefined }; });
        return (
          <li key={p.id} data-tour="one-period" className="reveal"><button type="button" onClick={() => setEdit(p)} aria-label={`Period, started ${fmtLong(p.startDate)}, ${p.endDate ? `ended ${fmtLong(p.endDate)}` : going ? 'still going' : 'end not added'}${days ? `, ${days} ${days === 1 ? 'day' : 'days'}` : ''}${noted ? `, heaviest: ${heaviest}` : ''}${n && next ? `, cycle ${n} days` : ''}. Edit`} className="key block w-full rounded-3xl px-4 pt-3 pb-3.5 text-left">
            <span className="flex items-start justify-between gap-3"><span className="flex gap-6 max-[350px]:gap-4">{when('Started', p.startDate)}{p.endDate ? when('Ended', p.endDate) : <span><span className="block text-sm text-soft">Ended</span>{going ? <span className="block font-display text-[1.6rem] leading-tight">Not yet</span> : <span className="inline-flex items-center gap-1 pt-1 font-semibold text-accent-text"><Plus size={18} aria-hidden />Add</span>}</span>}</span>
              <span className="pt-0.5 text-right text-sm leading-relaxed font-semibold">{days && <span className="block">{plural(days, 'day')}</span>}{n && <span className="block font-normal text-soft">{next ? `${n}-day cycle` : `day ${n} now`}</span>}</span></span>
            <span className="mt-3 block" style={{ width: `${(petals.length / widest) * 100}%` }}><CycleLine petals={petals} className="h-10" /></span>
          </button></li>
        );
      })}</ol>
      <div className="mt-4 flex flex-wrap gap-2">{cycles > 0 && <Button variant="soft" data-tour="compare" onClick={() => setCompare(true)}><Columns2 size={17} aria-hidden />Compare</Button>}{!now && <Button onClick={() => setEdit({})}><Droplet size={17} aria-hidden />Add a period</Button>}{list.length > 5 && <Button variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Less' : `All ${list.length}`}</Button>}</div>
      <Modal open={compare} onClose={() => setCompare(false)} title="Compare two cycles">{compare && <CompareCycles />}</Modal>
      <PeriodModal value={edit} onClose={() => setEdit(null)} />
    </section>
  );
}
