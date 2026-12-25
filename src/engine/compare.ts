/** Two cycles side by side. It says what is different, never which is better, or why. */
import type { Flow, HealthData } from '../db/types';
import { addDays, diffDays, plural, type ISODate } from '../lib/dates';
import { flowByDay, flowLevel, FLOWS } from './cycle';
import { digestDay, recordedDays } from './digest';
import { plausible } from './predict';

export interface CycleFacts {
  id: string; from: ISODate;
  /** Null while the cycle is still going. */
  length: number | null;
  bleed: number | null;
  heaviest: Flow | null;
  /** Average of the days that were rated, and how many there were. */
  mood: number | null; rated: number;
  /** Days with a check-in, out of which symptoms are counted. */
  recorded: number;
  symptoms: Map<string, { label: string; days: number }>;
  odd: boolean;
}

/** Newest first. A gap too long to be one cycle is left out: a period is probably missing from the records there. */
export function cycleFacts(data: HealthData, on: ISODate): CycleFacts[] {
  const list = data.periods.filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate)), days = recordedDays(data.checkIns);
  return list.flatMap((p, i): CycleFacts[] => {
    const next = list[i + 1]?.startDate, length = next ? diffDays(p.startDate, next) : null;
    if (length != null ? !plausible(length) : diffDays(p.startDate, on) > 60) return [];
    const last = next ? addDays(next, -1) : on, digests = days.filter((d) => d >= p.startDate && d <= last).map((d) => digestDay(data.checkIns, d)), ratings = digests.flatMap((d) => d.moodRating ?? []);
    const heavy = Math.max(0, ...Object.values(flowByDay(p, data.checkIns, on)).map(flowLevel)), symptoms: CycleFacts['symptoms'] = new Map();
    for (const d of digests) for (const s of d.symptoms) if (s.category !== 'bleeding') { const x = symptoms.get(s.id) ?? { label: s.category === 'headache' ? 'headache' : s.label, days: 0 }; x.days++; symptoms.set(s.id, x); }
    return [{ id: p.id, from: p.startDate, length, bleed: p.endDate ? diffDays(p.startDate, p.endDate) + 1 : null, heaviest: heavy ? FLOWS[heavy - 1][0] : null, mood: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null, rated: ratings.length, recorded: digests.length, symptoms, odd: !!p.skip }];
  }).reverse();
}

const gap = (a: number | null, b: number | null) => (a != null && b != null ? b - a : null);
/** One or two calm sentences. `a` is the earlier cycle, `b` the later one. */
export function sayDifference(a: CycleFacts, b: CycleFacts): string {
  const length = gap(a.length, b.length), bleed = gap(a.bleed, b.bleed), out: string[] = [];
  if (length != null) out.push(length ? `The later cycle was ${plural(Math.abs(length), 'day')} ${length < 0 ? 'shorter' : 'longer'}.` : 'Both cycles were the same length.');
  else if (b.length == null) out.push('The later cycle is still going.');
  if (bleed != null) out.push(bleed ? `Its period was ${plural(Math.abs(bleed), 'day')} ${bleed < 0 ? 'shorter' : 'longer'}.` : `Both periods lasted ${plural(b.bleed!, 'day')}.`);
  return [...out, ...((length || bleed) && Math.abs(length ?? 0) <= 7 && Math.abs(bleed ?? 0) <= 3 ? ['A few days either way is common.'] : [])].join(' ');
}
/** The symptoms noted most across the two, with days noted out of days recorded for each. */
export const sharedSymptoms = (a: CycleFacts, b: CycleFacts, top = 5) =>
  [...new Set([...a.symptoms.keys(), ...b.symptoms.keys()])].map((id) => ({ id, label: (b.symptoms.get(id) ?? a.symptoms.get(id))!.label, a: a.symptoms.get(id)?.days ?? 0, b: b.symptoms.get(id)?.days ?? 0 })).sort((x, y) => y.a + y.b - x.a - x.b).slice(0, top);
