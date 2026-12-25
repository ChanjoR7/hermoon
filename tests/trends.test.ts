import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import type { CheckIn, HealthData } from '../src/db/types';
import { beat, reply } from '../src/engine/carer';
import { buildContext } from '../src/engine/context';
import { rising, sayWeek, week } from '../src/engine/trends';
import { addDays } from '../src/lib/dates';

const on = '2026-12-10', c = (date: string, answers: CheckIn['answers']): CheckIn => ({ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers });
const make = (starts: string[], checkIns: CheckIn[]): HealthData => ({ periods: starts.map((s) => ({ id: s, startDate: s, endDate: addDays(s, 4), source: 'user' as const })), checkIns, settings: { ...DEFAULT_SETTINGS } });
const mood = (rating: number) => ({ mood: { selected: ['calm'], details: { rating } } }), tired = { energy: { selected: ['tired'], details: { hours: 6 } } }, cramp = (severity: string) => ({ ...mood(5), abdomen: { selected: ['period-like'], details: { severity } } });
const starts = ['2026-10-01', '2026-10-29', '2026-11-26'], fortnight = [...[0, 1, 2, 3].map((i) => c(addDays(on, -i), { ...mood(4), ...tired })), ...[7, 8, 9].map((i) => c(addDays(on, -i), mood(7)))];

describe('the week', () => {
  it('sums up what was recorded, beside the week before', () => { const s = sayWeek(make([], fortnight), on).join(' '); expect(s).toContain('4 days'); expect(s).toContain('tiredness on 4 days'); expect(s).toContain('about 4 out of 10, down from 7'); expect(s).toContain('6 hours'); });
  it('says nothing from too little', () => { const d = make([], [c(on, mood(4)), c(addDays(on, -1), mood(4))]); expect(sayWeek(d, on)).toEqual([]); expect(week(d, on).enough).toBe(false); expect(beat('week', d, on, 0, '').say[0]).toMatch(/need 3 check-ins/); });
  it('doesn’t compare with an empty week', () => expect(sayWeek(make([], fortnight.slice(0, 4)), on).join(' ')).not.toMatch(/week before/));
  it('can be asked for', () => { for (const q of ['how was my week?', 'summarise my week', 'What did I log this week?']) expect(reply(q, make([], fortnight), on).say.join(' '), q).toContain('checked in on 4 days'); });
});
describe('over three cycles', () => {
  const at = (sev: string[]) => make(starts, starts.map((s, i) => c(s, cramp(sev[i]))));
  it('notices something recorded as stronger each time', () => expect(rising(at(['mild', 'moderate', 'severe']), on)).toEqual([{ label: 'period-like cramps', from: 'mild', to: 'severe' }]));
  it.each([[['severe', 'moderate', 'mild']], [['moderate', 'moderate', 'moderate']], [['mild', 'severe', 'moderate']]])('not for %s', (s) => expect(rising(at(s), on)).toEqual([]));
  it('not from two cycles, or with one unrecorded', () => { expect(rising(make(starts.slice(1), [c(starts[1], cramp('mild')), c(starts[2], cramp('severe'))]), on)).toEqual([]); expect(rising(make(starts, [c(starts[0], cramp('mild')), c(starts[2], cramp('severe'))]), on)).toEqual([]); });
  it('reaches the AI as a count, not a cause', () => { const s = buildContext(at(['mild', 'moderate', 'severe']), on, 'are my cramps getting worse lately?').summary!; expect(s).toContain('Recorded as stronger over the last 3 cycles: period-like cramps (mild to severe)'); });
});
describe('who answers', () => {
  const d = make(starts, fortnight);
  it.each(['What is PMDD?', 'Why do period cramps happen?', 'What happens during ovulation?', 'Why can discharge change?', 'What changes after stopping hormonal contraception?', 'What is the luteal phase?'])('the AI may teach: %s', (q) => { const b = reply(q, d, on); expect(b.unknown || b.teach, b.say.join(' ')).toBe(true); });
  it.each(['When is my next period?', 'What day of my cycle am I on?', 'thanks', 'what helps cramps?'])('she knows this herself: %s', (q) => { const b = reply(q, d, on); expect(b.unknown || b.teach || b.chat).toBeFalsy(); });
  it.each(['I feel so sad today', 'why am i so bloated', 'ive been feeling tired lately'])('worth talking through, if they said yes to the AI: %s', (q) => expect(reply(q, d, on).chat).toBe(true));
  it.each(['i want to die', 'fainted and bleeding', 'my boyfriend hits me'])('never the AI: %s', (q) => { const b = reply(q, d, on); expect(b.unknown || b.teach || b.chat).toBeFalsy(); expect(b.calls?.length).toBeGreaterThan(0); });
});
