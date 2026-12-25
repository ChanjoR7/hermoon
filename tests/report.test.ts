import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import type { CheckIn, HealthData } from '../src/db/types';
import { buildReport, calendarFile, duringReminders, nextWeekday, periodReminders, type ReportChoice } from '../src/engine/summary';
import { addDays } from '../src/lib/dates';

const on = '2026-12-10'; // a Thursday
const c = (date: string, answers: CheckIn['answers']): CheckIn => ({ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers });
const data: HealthData = {
  periods: ['2026-03-01', '2026-10-27', '2026-11-24'].map((startDate) => ({ id: startDate, startDate, endDate: addDays(startDate, 4), source: 'user' as const, flow: { [startDate]: 'heavy' as const }, days: { [startDate]: { pain: 'severe' as const } } })),
  checkIns: [c('2026-12-02', { mood: { selected: ['sad'], details: { rating: 3, notes: 'মন ভালো নেই' } }, headache: { selected: ['severe'], details: {} } })],
  settings: { ...DEFAULT_SETTINGS, name: 'Zephyrine' },
};
const all: ReportChoice = { from: null, name: false, periods: true, flow: true, symptoms: true, mood: true, notes: false };
const say = (x: Partial<ReportChoice> = {}, d = data) => JSON.stringify(buildReport(d, on, { ...all, ...x }));

describe('the report', () => {
  it('has only what was ticked', () => {
    expect(say()).toMatch(/Heavy.*Severe/); expect(say()).toContain('Headache'); expect(say()).toContain('average 3 out of 10');
    expect(say()).not.toContain('মন'); expect(say({ notes: true })).toContain('মন ভালো নেই'); expect(say()).not.toContain('Zephyrine');
    expect(buildReport(data, on, { ...all, periods: false, flow: false, mood: false }).filter((b) => 'h' in b)).toEqual([{ h: 'Symptoms' }]);
  });
  it('keeps to the time span', () => { expect(say()).toContain('1 March 2026'); expect(say({ from: '2026-09-01' })).not.toContain('March'); });
  it('marks estimates, and leaves a missed period out of the average', () => { expect(say()).toContain('Estimate, not a record'); expect(say()).toContain('average 28 days (1 cycle)'); expect(say()).toContain('left out of the average'); });
  it('works with nothing', () => { const t = say({ notes: true }, { checkIns: [], periods: [], settings: { ...DEFAULT_SETTINGS } }); expect(t).toContain('No periods recorded'); expect(t).not.toMatch(/undefined|NaN|null|Infinity/); });
});

describe('reminders', () => {
  it('say only Hermoon unless words were typed', () => {
    const f = calendarFile([...periodReminders(data, on, 2, '09:00'), ...duringReminders(data, on, '20:00')]);
    expect(f.match(/SUMMARY:Hermoon\r\n/g)).toHaveLength(6); expect(f).not.toMatch(/period|flow|cycle/i); expect(f).toContain('RRULE:FREQ=DAILY;COUNT=5');
    expect(f).toContain('DTSTART:20261220T090000');
  });
  it('repeat as asked and start on a day that fits', () => {
    expect(calendarFile([{ id: 'x', from: '2026-12-12', time: '08:30', often: 'weekdays' }])).toMatch(/DTSTART:20261214T083000[\s\S]*BYDAY=MO,TU,WE,TH,FR/);
    expect(nextWeekday(on, 4)).toBe(on); expect(nextWeekday(on, 0)).toBe('2026-12-13');
  });
  it('keep typed words safe and lines short', () => {
    const f = calendarFile([{ id: 'x', from: on, time: '08:30', often: 'weekly', title: `Tea, honey; rest ${'মন'.repeat(20)}` }]);
    expect(f).toContain('SUMMARY:Tea\\, honey\\; rest'); for (const l of f.split('\r\n')) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(calendarFile([{ id: 'x', from: on, time: '08:30', title: 'a\nBEGIN:VALARM' }])).not.toMatch(/\nBEGIN:VALARM\r\nBEGIN/);
  });
  it('cover the rest of a period going on now', () => { const d = { ...data, periods: [...data.periods, { id: 'n', startDate: addDays(on, -1), endDate: null, source: 'user' as const }] }; expect(duringReminders(d, on, '20:00')[0]).toMatchObject({ id: 'during-now', from: on, times: 4 }); });
  it('need a period to count from', () => expect(periodReminders({ ...data, periods: [] }, on, 2, '09:00')).toEqual([]));
});
