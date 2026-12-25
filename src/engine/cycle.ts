import type { CheckIn, Flow, PeriodDay, MenstrualEvent } from '../db/types';
import { diffDays, type ISODate } from '../lib/dates';

export interface Interval { from: ISODate; to: ISODate; days: number }
export interface CycleSummary {
  starts: ISODate[];
  intervals: Interval[];
  average: number | null;
  shortest: number | null;
  longest: number | null;
  last: MenstrualEvent | null;
}

export function summariseCycles(periods: MenstrualEvent[], on: ISODate): CycleSummary {
  const known = periods.filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const intervals = known.slice(1).map((p, i): Interval => {
    const from = known[i].startDate;
    return { from, to: p.startDate, days: diffDays(from, p.startDate) };
  });
  const days = intervals.map((i) => i.days);
  const last = known.at(-1) ?? null;
  const has = days.length > 0;
  const shortest = has ? Math.min(...days) : null;
  const longest = has ? Math.max(...days) : null;
  return {
    starts: known.map((p) => p.startDate), intervals, shortest, longest, last,
    average: has ? days.reduce((a, b) => a + b, 0) / days.length : null,
  };
}

/** The period going on now: started within two weeks, and not ended before today. One added as past history is over. */
export const currentPeriod = (periods: MenstrualEvent[], on: ISODate) =>
  periods.find((p) => p.startDate <= on && (p.endDate ? p.endDate >= on : p.source === 'user' && diffDays(p.startDate, on) < 14)) ?? null;

export const FLOWS: readonly (readonly [Flow, string])[] = [['very-light', 'Very light'], ['light', 'Light'], ['moderate', 'Moderate'], ['heavy', 'Heavy'], ['very-heavy', 'Very heavy']];
/** 1 to 5, or 0 when it wasn't noted. */
export const flowLevel = (f?: string) => FLOWS.findIndex(([k]) => k === f) + 1;

/** Flow for each day of a period. What was noted on the period itself wins over period blood noted in a check-in. */
export function flowByDay(p: MenstrualEvent, checkIns: CheckIn[], on: ISODate): Record<ISODate, Flow> {
  const out: Record<ISODate, Flow> = {}, end = p.endDate ?? (diffDays(p.startDate, on) < 14 ? on : p.startDate);
  for (const c of checkIns) {
    const b = c.answers.bleeding, f = b?.details.amount as Flow | undefined;
    if (f && b.selected.includes('period') && c.date >= p.startDate && c.date <= end && flowLevel(f) > flowLevel(out[c.date])) out[c.date] = f;
  }
  return { ...out, ...p.flow };
}

const PAIN = { none: 'no pain', mild: 'mild pain', moderate: 'moderate pain', severe: 'severe pain' } as const;
const COLOUR = { 'bright-red': 'bright red', 'dark-red': 'dark red', brown: 'brown', pink: 'pink' } as const;
/** "Heavy flow, mild pain, dark red, small clots", or null when nothing was noted. */
export function describeDay(flow?: Flow, d: PeriodDay = {}): string | null {
  const out = [flow && `${FLOWS[flowLevel(flow) - 1][1].toLowerCase()} flow`, d.pain && PAIN[d.pain], d.colour && COLOUR[d.colour], d.clots && (d.clots === 'none' ? 'no clots' : `${d.clots} clots`)].filter(Boolean).join(', ');
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : null;
}

/** A period she started here but never ended, and which is now too long ago to still be going. */
export const forgottenPeriod = (periods: MenstrualEvent[], on: ISODate) => {
  const last = periods.filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate)).at(-1);
  return last && !last.endDate && last.source === 'user' && diffDays(last.startDate, on) >= 14 ? last : null;
};
