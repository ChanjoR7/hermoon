/** "Will I be on my period then?" for any day ahead, and what this person usually notes around that point. Estimates only. */
import type { HealthData } from '../db/types';
import { addDays, diffDays, fmtDay, type ISODate } from '../lib/dates';
import { currentPeriod } from './cycle';
import { findPatterns, type Part } from './patterns';
import { predict, type Prediction } from './predict';

export interface Plan { chance: 'likely' | 'possible' | 'unlikely'; far: boolean; usual: string[] }
/** Each cycle ahead adds its own uncertainty, so the window widens the further away it is. After three, nothing is called likely. */
export function planDay(data: HealthData, on: ISODate, d: ISODate): Plan | null {
  const p = predict(data, on, 16); if (!p || d <= on) return null;
  const now = currentPeriod(data.periods, on), i = p.periods.findIndex((s, k) => d <= addDays(s.to, p.give * (k + 1))); if (i < 0) return null;
  const s = p.periods[i], slack = p.give * (i + 1), far = i >= 3;
  const still = !!now && !now.endDate && diffDays(now.startDate, d) < p.bleed;
  const chance = still || (!far && d >= s.from && d <= s.to) ? 'likely' : d >= addDays(s.from, -slack) ? 'possible' : 'unlikely';
  const lastEnd = i ? p.periods[i - 1].to : now ? addDays(now.startDate, p.bleed - 1) : null, before = diffDays(d, s.from);
  const part: Part = still || (d >= s.from && d <= s.to) ? 'during' : before > 0 && before <= 7 ? 'before' : lastEnd && d > lastEnd && diffDays(lastEnd, d) <= 7 ? 'after' : 'middle';
  return { chance, far, usual: far ? [] : findPatterns(data, on).filter((x) => x.part === part).slice(0, 3).map((x) => x.label) };
}

/** The next dates in words, to send to someone. Only the dates: nothing else recorded goes with them. */
export function shareText(p: Prediction): string {
  const next = (p.late ? p.periods.slice(1) : p.periods).slice(0, 3);
  return `My next periods, roughly:\n${next.map((s) => `${fmtDay(s.from)} to ${fmtDay(s.to)}`).join('\n')}`;
}
