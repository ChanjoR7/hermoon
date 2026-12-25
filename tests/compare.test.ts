import { describe, expect, it } from 'vitest';
import type { CheckIn, HealthData, MenstrualEvent } from '../src/db/types';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { cycleFacts, sayDifference, sharedSymptoms } from '../src/engine/compare';
import { addDays } from '../src/lib/dates';

const period = (startDate: string, days: number | null, more: Partial<MenstrualEvent> = {}): MenstrualEvent => ({ id: startDate, startDate, endDate: days ? addDays(startDate, days - 1) : null, source: 'user', ...more });
const ci = (date: string, rating?: number, headache = false): CheckIn => ({ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers: { mood: { selected: ['calm'], details: rating ? { rating } : {} }, ...(headache ? { headache: { selected: ['mild'], details: {} } } : {}) } });
const data: HealthData = {
  settings: { ...DEFAULT_SETTINGS },
  periods: [period('2026-09-28', 5, { flow: { '2026-09-28': 'light', '2026-09-29': 'heavy' } }), period('2026-10-27', 4), period('2026-11-24', null)],
  checkIns: [ci('2026-09-28', 4, true), ci('2026-10-05', 7), ci('2026-10-26'), ci('2026-10-27', 8, true), ci('2026-11-23', 6, true)],
};

describe('two cycles', () => {
  const [now, b, a] = cycleFacts(data, '2026-12-01');
  it('counts each cycle from its own days only', () => {
    expect(a).toMatchObject({ length: 29, bleed: 5, heaviest: 'heavy', mood: 5.5, rated: 2, recorded: 3 });
    expect(b).toMatchObject({ length: 28, bleed: 4, heaviest: null, mood: 7, rated: 2, recorded: 2 });
    expect(now).toMatchObject({ length: null, bleed: null, mood: null, recorded: 0 });
    expect(sharedSymptoms(a, b)).toMatchObject([{ label: 'headache', a: 1, b: 2 }]);
  });
  it('describes, never judges', () => {
    expect(sayDifference(a, b)).toBe('The later cycle was 1 day shorter. Its period was 1 day shorter. A few days either way is common.');
    expect(sayDifference(b, now)).toBe('The later cycle is still going.');
    expect(sayDifference(a, { ...b, length: 45, bleed: 5 })).not.toMatch(/common/);
  });
  it('leaves out a gap where a period is probably missing', () => {
    expect(cycleFacts({ ...data, periods: [period('2026-05-01', 5), ...data.periods] }, '2026-12-01')).toHaveLength(3);
  });
});
