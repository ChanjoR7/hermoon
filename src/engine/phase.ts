/**
 * Where in the cycle a day probably falls, counted from recorded period starts. Symptoms are never used.
 * Only a recorded period is certain. Everything else is a calendar estimate and says so.
 */
import type { HealthData } from '../db/types';
import { diffDays, plural, type ISODate } from '../lib/dates';
import { summariseCycles } from './cycle';
import { predict } from './predict';

export type Phase = 'Menstrual' | 'Follicular' | 'Ovulatory' | 'Luteal' | 'Premenstrual';
export interface PhaseEstimate {
  phase: Phase | null;
  /** recorded: a confirmed period is under way. low: calendar only. none: no estimate. */
  confidence: 'recorded' | 'low' | 'none';
  cycleDay: number | null;
  reasons: string[];
}
export const PHASE_NAME: Record<Phase, string> = { Menstrual: 'Period', Follicular: 'Follicular', Ovulatory: 'Ovulation', Luteal: 'Luteal', Premenstrual: 'Pre-period' };
const LONG_PERIOD_DAYS = 10, PREMENSTRUAL_DAYS = 5;

export function estimatePhase(data: HealthData, on: ISODate): PhaseEstimate {
  const last = summariseCycles(data.periods, on).last;
  const none = (reason: string, cycleDay: number | null = null): PhaseEstimate => ({ phase: null, confidence: 'none', cycleDay, reasons: [reason] });
  if (!last) return none('Add the first day of a period to begin.');
  const day = diffDays(last.startDate, on) + 1, { endDate, source } = last;
  if (endDate && on <= endDate) return { phase: 'Menstrual', confidence: 'recorded', cycleDay: day, reasons: ['You recorded a period on this date.'] };
  if (!endDate && source === 'user' && day <= LONG_PERIOD_DAYS) return { phase: 'Menstrual', confidence: 'recorded', cycleDay: day, reasons: ['You recorded a period starting, and no last day yet.'] };
  if (data.settings.fertile === false) return none('Phases are off, because fertile days are turned off in Settings.', day);
  const p = predict(data, on);
  if (!p) return none('Your last recorded period is too long ago to estimate from.', day);
  if (p.late) return none(`Your period is ${plural(p.late, 'day')} later than estimated.`, day);
  const reasons = [p.learned ? `Based on your last ${plural(p.learned, 'cycle')}, about ${p.cycle} days each.` : `Based on a ${p.cycle}-day cycle. It gets better as you record periods.`, 'This is a calendar estimate. Ovulation hasn’t been confirmed.'];
  const at = (phase: Phase): PhaseEstimate => ({ phase, confidence: 'low', cycleDay: day, reasons });
  if (!endDate && day <= p.bleed) return at('Menstrual');
  const fromOvulation = diffDays(p.ovulation, on);
  return at(fromOvulation < -2 ? 'Follicular' : fromOvulation <= 2 ? 'Ovulatory' : diffDays(on, p.next) <= PREMENSTRUAL_DAYS ? 'Premenstrual' : 'Luteal');
}
