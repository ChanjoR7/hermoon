import { describe, expect, it } from 'vitest';
import type { CheckIn, HealthData, MenstrualEvent } from '../src/db/types';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { forecast } from '../src/engine/forecast';
import { usualLengths } from '../src/engine/predict';
import { addDays, diffDays } from '../src/lib/dates';

/** Made-up person: five cycles, a check-in on most days. `ill` decides what each day holds. */
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const STARTS = ['2026-07-01', '2026-07-29', '2026-08-27', '2026-09-23', '2026-10-21', '2026-11-19'];
const period = (startDate: string, more = {}): MenstrualEvent => ({ id: startDate, startDate, endDate: addDays(startDate, 4), source: 'history', ...more });
function person(on: string, ill: (until: number, since: number, r: () => number) => { cramps?: boolean; rating?: number }, seed = 7, from = STARTS[0]): HealthData {
  const r = random(seed), checkIns: CheckIn[] = [], all = [...STARTS, '2026-12-17'];
  for (let d = from; d <= on; d = addDays(d, 1)) {
    if (r() < 0.2) continue;
    const next = all.find((s) => s > d)!, last = all.findLast((s) => s <= d)!, x = ill(diffDays(d, next), diffDays(last, d), r);
    checkIns.push({ id: d, date: d, time: '10:00', createdAt: 0, updatedAt: 0, answers: { mood: { selected: ['calm'], details: x.rating ? { rating: x.rating } : {} }, ...(x.cramps ? { abdomen: { selected: ['period-like'], details: {} } } : {}) } });
  }
  return { checkIns, periods: STARTS.filter((s) => s <= on).map((s) => period(s)), settings: { ...DEFAULT_SETTINGS } };
}
const cyclic = (until: number, since: number, r: () => number) => { const near = until <= 2 || since <= 1; return { cramps: r() < (near ? 0.92 : 0.03), rating: Math.round((near ? 4 : 7.5) + r() * 1.5) }; };

describe('forecast', () => {
  it('finds a real pattern, and shows how often it was right', () => {
    const f = forecast(person('2026-12-12', cyclic), '2026-12-12');
    if (f.state !== 'ready') throw new Error('not ready');
    expect(f.scores.map((s) => s.label)).toEqual(['cramps']);
    expect(f.scores[0].right).toBeGreaterThan(f.scores[0].wrong + f.scores[0].missed);
    expect(f.week[0]).toMatchObject({ likely: [], period: false });
    expect(f.week.find((d) => d.date === '2026-12-16')).toMatchObject({ likely: ['cramps'], mood: 'lower' });
  });
  it('says nothing when there is no pattern', () => {
    let claims = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const f = forecast(person('2026-12-12', (_, __, r) => ({ cramps: r() < 0.35, rating: 1 + Math.floor(r() * 10) }), seed), '2026-12-12');
      if (f.state === 'ready') claims += f.scores.length + +f.mood;
    }
    expect(claims).toBeLessThanOrEqual(1);
  });
  it('a symptom that is there every day is not news', () => {
    const f = forecast(person('2026-12-12', (_, __, r) => ({ cramps: r() < 0.95 })), '2026-12-12');
    expect(f).toMatchObject({ state: 'ready', scores: [] });
  });
  it('keeps learning until there is enough, and never looks at days still to come', () => {
    expect(forecast(person('2026-07-10', cyclic), '2026-07-10').state).toBe('learning');
    expect(forecast({ ...person('2026-12-12', cyclic), periods: [] }, '2026-12-12')).toEqual({ state: 'learning', days: 0, cycles: 0 });
    const later = person('2026-12-12', cyclic);
    const known = { ...later, checkIns: later.checkIns.filter((c) => c.date <= '2026-11-01'), periods: later.periods.filter((p) => p.startDate <= '2026-11-01') };
    expect(forecast(later, '2026-11-01')).toEqual(forecast(known, '2026-11-01'));
  });
  it('is quick, even after a year of daily check-ins', () => {
    const d = person('2026-12-12', cyclic), year = { ...d, checkIns: Array.from({ length: 380 }, (_, i): CheckIn => ({ ...d.checkIns[i % d.checkIns.length], id: String(i), date: addDays('2026-12-12', -i) })), periods: Array.from({ length: 14 }, (_, i) => period(addDays('2026-11-19', -28 * i))) };
    const t = performance.now(); forecast(year, '2026-12-12'); const ms = performance.now() - t;
    console.log(`a year: ${Math.round(ms)} ms`); expect(ms).toBeLessThan(1500);
  });
  it('an odd cycle can be left out of the averages', () => {
    const periods = [period('2026-08-01'), period('2026-08-29'), period('2026-09-26', { skip: true }), period('2026-11-10')], d = { checkIns: [], periods, settings: { ...DEFAULT_SETTINGS } };
    expect(usualLengths(d, '2026-11-12').cycle).toBe(28);
    expect(usualLengths({ ...d, periods: periods.map((p) => ({ ...p, skip: undefined })) }, '2026-11-12').cycle).toBe(34);
  });
});
