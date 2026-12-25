/**
 * What the calendar suggests comes next. Estimates only: they move as real periods are recorded.
 * NHS (nhs.uk/conditions/periods, and /fertility-in-the-menstrual-cycle): cycles of 21 to 35 days are normal,
 * and ovulation is about 10 to 16 days before the next period, so 14 is used here.
 */
import { USUAL_CYCLE, USUAL_PERIOD } from '../data/defaults';
import type { HealthData, MenstrualEvent } from '../db/types';
import { addDays, diffDays, plural, type ISODate } from '../lib/dates';
import { summariseCycles } from './cycle';

export interface Span { from: ISODate; to: ISODate }
export interface Prediction {
  cycle: number; bleed: number;
  /** How many recorded cycles the length comes from. 0 means it is what the person told us, or the usual 28. */
  learned: number;
  /** Days either side, from how much recent cycles have varied. */
  give: number;
  next: ISODate; late: number;
  /** The first and last day the next period is likely to start. */
  window: Span;
  ovulation: ISODate;
  periods: Span[];
  fertile: (Span & { peak: ISODate })[];
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const RECENT = 6, GIVE_UP_AFTER = 60;

/** A gap far outside this is more likely a period that wasn't recorded than one long cycle. */
export const plausible = (days: number) => days >= 15 && days <= 60;

export function usualLengths(data: HealthData, on: ISODate) {
  const odd = new Set(data.periods.filter((p) => p.skip).map((p) => p.startDate));
  const gaps = summariseCycles(data.periods, on).intervals.filter((i) => !odd.has(i.from)).map((i) => i.days).filter(plausible).slice(-RECENT);
  const lengths = data.periods.filter((p) => p.endDate && p.endDate <= on).map((p) => diffDays(p.startDate, p.endDate!) + 1).slice(-RECENT);
  const own = data.settings;
  return {
    cycle: Math.round(gaps.length >= 2 || (gaps.length && !own.cycleLength) ? mean(gaps) : own.cycleLength ?? USUAL_CYCLE),
    bleed: Math.round(lengths.length ? mean(lengths) : own.periodLength ?? USUAL_PERIOD),
    learned: gaps.length >= 2 || !own.cycleLength ? gaps.length : 0,
    give: gaps.length >= 2 ? Math.max(1, Math.ceil((Math.max(...gaps) - Math.min(...gaps)) / 2)) : 3,
  };
}

/** Null while predictions are paused, when there is no period to count from, or the last one is too long ago to mean anything. */
export function predict(data: HealthData, on: ISODate, count = 6): Prediction | null {
  if (data.settings.paused) return null;
  const last = summariseCycles(data.periods, on).last;
  if (!last) return null;
  const { cycle, bleed, learned, give } = usualLengths(data, on);
  const next = addDays(last.startDate, cycle), late = Math.max(0, diffDays(next, on));
  if (late > GIVE_UP_AFTER) return null;
  // Once a period is late it could start any day, so the calendar counts on from today.
  const start = late ? on : next;
  const starts = Array.from({ length: count }, (_, i) => addDays(start, i * cycle));
  const window = (s: ISODate) => { const peak = addDays(s, -14); return { from: addDays(peak, -5), to: addDays(peak, 1), peak }; };
  return {
    cycle, bleed, learned, give, next, late, window: { from: addDays(next, -give), to: addDays(next, give) }, ovulation: addDays(next, -14),
    periods: starts.map((from) => ({ from, to: addDays(from, bleed - 1) })),
    fertile: data.settings.fertile === false ? [] : [...(late ? [window(next)] : []), ...starts.slice(late ? 1 : 0).map(window)],
  };
}

/** `maybe`: the period could already have started, or still be going, if it comes a little early or late. */
export type Mark = 'period' | 'expected' | 'maybe' | 'ovulation' | 'fertile';
export const inside = (d: ISODate, s: Span) => d >= s.from && d <= s.to;
/** The recorded period a day belongs to. */
export const periodOn = (periods: MenstrualEvent[], d: ISODate, on: ISODate) =>
  periods.find((p) => d >= p.startDate && d <= on && (p.endDate ? d <= p.endDate : d === p.startDate || !!p.flow?.[d] || !!p.days?.[d] || (p.source === 'user' && diffDays(p.startDate, d) < 14 && diffDays(p.startDate, on) < 14))) ?? null;

/** How one day looks on the calendar. Recorded days always win over estimates. */
export function markDay(data: HealthData, p: Prediction | null, d: ISODate, on: ISODate): Mark | null {
  if (periodOn(data.periods, d, on)) return 'period';
  // A past period with no last day: the start is known, the rest is only likely.
  const open = data.periods.find((x) => !x.endDate && d > x.startDate && diffDays(x.startDate, d) < (p?.bleed ?? USUAL_PERIOD));
  if (open || p?.periods.some((s) => inside(d, s))) return 'expected';
  if (p?.fertile.some((s) => s.peak === d)) return 'ovulation';
  if (p?.fertile.some((s) => inside(d, s))) return 'fertile';
  return p && !p.late && d >= on && d >= p.window.from && d <= addDays(p.window.to, p.bleed - 1) ? 'maybe' : null;
}

// ---------- how far to trust it ----------
/** One past guess. `off` is how many days after the guess the period really came; negative means it came early. */
export interface Guess { start: ISODate; expected: ISODate; off: number }
/** Replays each past period, guessing it only from the periods recorded before it. Needs two cycles to learn from first. */
export function pastGuesses(data: HealthData, on: ISODate): Guess[] {
  const all = data.periods.filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate));
  return all.flatMap((p, i) => {
    const before = all.slice(0, i), last = before.at(-1); if (!last || last.skip || !plausible(diffDays(last.startDate, p.startDate))) return [];
    const u = usualLengths({ ...data, periods: before }, addDays(p.startDate, -1)); if (u.learned < 2) return [];
    const expected = addDays(last.startDate, u.cycle);
    return [{ start: p.startDate, expected, off: diffDays(expected, p.startDate) }];
  });
}
export const sayGuess = (off: number) => (off ? `${plural(Math.abs(off), 'day')} ${off < 0 ? 'early' : 'late'}` : 'on the day');

export type Trust = 'more' | 'learning' | 'steady' | 'varies';
export interface Outlook { trust: Trust; title: string; reason: string; /** Newest last, at most six. */ guesses: Guess[] }
/** How sure the next date is, in words. Never a percentage: a handful of cycles can't support one. */
export function outlook(data: HealthData, on: ISODate): Outlook {
  const u = usualLengths(data, on), guesses = pastGuesses(data, on).slice(-6), odd = new Set(data.periods.filter((p) => p.skip).map((p) => p.startDate));
  const gaps = summariseCycles(data.periods, on).intervals.filter((i) => !odd.has(i.from)).map((i) => i.days).filter(plausible).slice(-RECENT), n = gaps.length, lo = Math.min(...gaps), hi = Math.max(...gaps);
  const span = lo === hi ? `all ${lo} days` : `${lo} to ${hi} days`;
  if (n < 2) return { trust: 'more', title: 'More records needed', reason: `This uses ${n && !data.settings.cycleLength ? 'your only full cycle' : data.settings.cycleLength ? `the ${u.cycle} days you gave` : `a common ${u.cycle}-day cycle`}. Add 3 periods and it will use your own.`, guesses };
  if (n === 2) return { trust: 'learning', title: 'Still learning', reason: `Only 2 cycles so far, ${lo === hi ? `both ${lo} days` : `${lo} and ${hi} days`}. Each new one helps.`, guesses };
  return hi - lo <= 7 ? { trust: 'steady', title: 'Fairly steady', reason: `Your last ${n} cycles were ${span}.`, guesses }
    : { trust: 'varies', title: 'Varies', reason: `Your last ${n} cycles were ${span}, so the date can move.`, guesses };
}
