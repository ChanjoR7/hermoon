/**
 * How things change: this week beside the last one, and one cycle beside the next. Only counts what was recorded, and stays silent when there
 * isn't enough. It says what was seen, never why.
 */
import type { HealthData } from '../db/types';
import { addDays, diffDays, plural, type ISODate } from '../lib/dates';
import { flowByDay, flowLevel, summariseCycles } from './cycle';
import { digestDay, recordedDays } from './digest';
import { placed, type Pattern } from './patterns';

const MIN_WEEK = 3, CYCLES = 3, tenth = (n: number) => Math.round(n * 10) / 10, mean = (xs: number[]) => (xs.length ? tenth(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const nameOf = (s: { category: string; label: string }) => (s.category === 'headache' ? 'headache' : s.label);
/** Typed names stay out: they're the person's own words. */
const sure = (s: { key: string }) => s.key !== 'other' && s.key !== 'custom';

export interface Span { days: number; symptoms: { label: string; days: number }[]; mood: number | null; sleep: number | null; energy: number | null }
function span(data: HealthData, from: ISODate, to: ISODate): Span {
  const days = recordedDays(data.checkIns).filter((d) => d >= from && d <= to), n = new Map<string, number>(), all = data.checkIns.filter((c) => c.date >= from && c.date <= to);
  const nums = (k: string) => all.flatMap((c) => { const v = c.answers.energy?.details[k]; return typeof v === 'number' ? [v] : []; });
  const moods = days.flatMap((d) => { const x = digestDay(data.checkIns, d); new Set(x.symptoms.filter((s) => s.category !== 'bleeding' && sure(s)).map(nameOf)).forEach((l) => n.set(l, (n.get(l) ?? 0) + 1)); return x.moodRating ?? []; });
  return { days: days.length, symptoms: [...n].map(([label, days]) => ({ label, days })).sort((a, b) => b.days - a.days), mood: moods.length >= MIN_WEEK ? mean(moods) : null, sleep: nums('hours').length >= MIN_WEEK ? mean(nums('hours')) : null, energy: nums('rating').length >= MIN_WEEK ? mean(nums('rating')) : null };
}
/** The last 7 days and the 7 before. `enough` is false when there are too few check-ins to sum up. */
export function week(data: HealthData, on: ISODate): { now: Span; before: Span; enough: boolean; compare: boolean } {
  const now = span(data, addDays(on, -6), on), before = span(data, addDays(on, -13), addDays(on, -7));
  return { now, before, enough: now.days >= MIN_WEEK, compare: now.days >= MIN_WEEK && before.days >= MIN_WEEK };
}
/** The week in up to three short lines. */
export function sayWeek(data: HealthData, on: ISODate): string[] {
  const { now, before, enough, compare } = week(data, on); if (!enough) return [];
  const top = now.symptoms.slice(0, 2).map((s) => `${s.label} on ${plural(s.days, 'day')}`), gap = compare && now.mood !== null && before.mood !== null ? tenth(now.mood - before.mood) : 0;
  return [
    top.length ? `You checked in on ${plural(now.days, 'day')}. Most noted: ${top.join(' and ')}.` : `You checked in on ${plural(now.days, 'day')}, and noted no symptoms.`,
    ...(now.mood !== null ? [`Your mood was about ${now.mood} out of 10${Math.abs(gap) >= 1 ? `, ${gap > 0 ? 'up' : 'down'} from ${before.mood} the week before` : ''}.`] : []),
    ...(now.sleep !== null ? [`You slept about ${now.sleep} hours a night.`] : []),
  ];
}

/** Of the last few cycles where that part was recorded, how many had it. */
export function cyclesWith(data: HealthData, on: ISODate, p: Pattern): { hit: number; of: number } {
  const here = placed(data, on).filter((r) => r.part === p.part), cycles = [...new Set(here.map((r) => r.cycle))].sort().slice(-CYCLES);
  return { hit: cycles.filter((c) => here.some((r) => r.cycle === c && r.d.symptoms.some((s) => s.id === p.id))).length, of: cycles.length };
}

export interface Rise { label: string; from: string; to: string }
const HOW = ['', 'mild', 'moderate', 'severe'], FLOW = ['', 'very light', 'light', 'moderate', 'heavy', 'very heavy'];
const climbs = (xs: number[]) => xs.length === CYCLES && xs[2] > xs[0] && xs[1] >= xs[0] && xs[2] >= xs[1];
/** Recorded as stronger over three cycles or periods in a row. Missing one means nothing is said. */
export function rising(data: HealthData, on: ISODate): Rise[] {
  const { intervals, last } = summariseCycles(data.periods, on), starts = [...intervals.map((i) => i.from), ...(last ? [last.startDate] : [])].slice(-CYCLES), out: Rise[] = []; if (starts.length < CYCLES) return out;
  const best = new Map<string, { label: string; by: number[] }>();
  for (const d of recordedDays(data.checkIns)) {
    const i = starts.findLastIndex((s) => s <= d); if (i < 0 || d > on || diffDays(starts[i], d) > 60) continue;
    for (const s of digestDay(data.checkIns, d).symptoms) if (s.severity && sure(s)) { const b = best.get(s.id) ?? { label: nameOf(s), by: [0, 0, 0] }; b.by[i] = Math.max(b.by[i], s.severity); best.set(s.id, b); }
  }
  for (const { label, by } of best.values()) if (by.every(Boolean) && climbs(by)) out.push({ label, from: HOW[by[0]], to: HOW[by[2]] });
  const flow = starts.map((s) => { const p = data.periods.find((x) => x.startDate === s); return p ? Math.max(0, ...Object.values(flowByDay(p, data.checkIns, on)).map(flowLevel)) : 0; });
  if (flow.every(Boolean) && climbs(flow)) out.push({ label: 'your heaviest day', from: FLOW[flow[0]], to: FLOW[flow[2]] });
  return out;
}
