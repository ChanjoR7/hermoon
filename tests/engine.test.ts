import { describe, expect, it } from 'vitest';
import type { CheckIn, HealthData, MenstrualEvent } from '../src/db/types';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { CATEGORY, cleanAnswers, toggleOption, validateAnswers } from '../src/data/categories';
import { interpret } from '../src/engine/interpret';
import { currentPeriod, flowByDay, forgottenPeriod, summariseCycles } from '../src/engine/cycle';
import { estimatePhase } from '../src/engine/phase';
import { markDay, outlook, pastGuesses, predict, sayGuess, usualLengths } from '../src/engine/predict';
import { cycleMap, findPatterns, insights } from '../src/engine/patterns';
import { doctorSummary, reminderFile } from '../src/engine/summary';
import { addDays } from '../src/lib/dates';
import { checkSafety } from '../src/engine/safety';

const ci = (date: string, answers: CheckIn['answers'] = {}, time = '10:00'): CheckIn => ({ id: date + time, date, time, createdAt: 0, updatedAt: 0, answers: { mood: { selected: ['calm'], details: {} }, ...answers } });
const a = (selected: string[], details = {}) => ({ selected, details });
/** Made-up history: cycles of 27, 29 and 28 days. */
const HISTORY: MenstrualEvent[] = ['2026-09-01', '2026-09-28', '2026-10-27', '2026-11-24'].map((startDate) => ({ id: startDate, startDate, endDate: addDays(startDate, 4), source: 'history' }));
const base = (patch: Partial<HealthData> = {}): HealthData => ({ checkIns: [], periods: structuredClone(HISTORY), settings: { ...DEFAULT_SETTINGS }, ...patch });
const withPeriods = (...ps: [string, string | null][]) => base({ periods: [...HISTORY, ...ps.map(([startDate, endDate]) => ({ id: startDate, startDate, endDate, source: 'user' as const }))] });
const text = (d: HealthData, on: string) => interpret(d, on).sections.flatMap((x) => [x.short, ...x.items.map((i) => i.text)]).join('\n');

describe('cycles and predictions', () => {
  it('works out lengths and what comes next', () => {
    const c = summariseCycles(HISTORY, '2026-12-01');
    expect(c.intervals.map((i) => i.days)).toEqual([27, 29, 28]);
    expect(predict(base(), '2026-12-01')).toMatchObject({ cycle: 28, bleed: 5, learned: 3, give: 1, next: '2026-12-22', late: 0, ovulation: '2026-12-08' });
    expect(predict(base(), '2026-12-01')!.periods.slice(0, 2)).toEqual([{ from: '2026-12-22', to: '2026-12-26' }, { from: '2027-01-19', to: '2027-01-23' }]);
    expect(predict(base(), '2026-12-01')!.fertile[0]).toEqual({ from: '2026-12-03', to: '2026-12-09', peak: '2026-12-08' });
  });
  it('uses the person’s own numbers, then learns from two cycles', () => {
    const settings = { ...DEFAULT_SETTINGS, cycleLength: 32, periodLength: 6 }, start = (...d: string[]) => d.map((startDate) => ({ id: startDate, startDate, endDate: null, source: 'user' as const }));
    expect(usualLengths(base({ settings, periods: start('2026-11-24') }), '2026-12-01')).toMatchObject({ cycle: 32, bleed: 6, learned: 0 });
    expect(usualLengths(base({ settings, periods: start('2026-10-27', '2026-11-24') }), '2026-12-01').cycle).toBe(32);
    expect(usualLengths(base({ settings, periods: HISTORY }), '2026-12-01').cycle).toBe(28);
    expect(usualLengths(base({ periods: start('2026-11-24') }), '2026-12-01')).toMatchObject({ cycle: 28, bleed: 5 });
  });
  it('a period nobody recorded doesn’t stretch the average', () => {
    const periods = HISTORY.filter((_, i) => i !== 1).concat({ id: 'x', startDate: '2026-06-01', endDate: null, source: 'history' }).sort((a, b) => a.startDate.localeCompare(b.startDate));
    expect(usualLengths(base({ periods }), '2026-12-01').learned).toBe(2); // the 92-day gap is left out
  });
  it('counts late days, then gives up when it has been too long', () => {
    const p = predict(base(), '2026-12-25')!;
    expect(p.late).toBe(3);
    expect(p.periods[0].from).toBe('2026-12-25');
    expect(predict(base(), '2026-12-22')!.late).toBe(0);
    expect(predict(base(), '2027-06-01')).toBeNull();
    expect(predict(base({ periods: [] }), '2026-12-01')).toBeNull();
  });
  it('marks days, with recorded days ahead of estimates', () => {
    const d = base(), on = '2026-12-01', p = predict(d, on), m = (x: string) => markDay(d, p, x, on);
    expect([m('2026-11-24'), m('2026-11-28'), m('2026-11-29'), m('2026-12-05'), m('2026-12-08'), m('2026-12-20'), m('2026-12-21'), m('2026-12-22'), m('2026-12-26'), m('2026-12-27'), m('2026-12-28')]).toEqual(['period', 'period', null, 'fertile', 'ovulation', null, 'maybe', 'expected', 'expected', 'maybe', null]);
    expect(p!.window).toEqual({ from: '2026-12-21', to: '2026-12-23' });
    const off = base({ settings: { ...DEFAULT_SETTINGS, fertile: false } });
    expect(markDay(off, predict(off, on), '2026-12-08', on)).toBeNull();
    const open = base({ periods: [{ id: 'p', startDate: '2026-11-20', endDate: null, source: 'history' }] });
    expect(markDay(open, predict(open, on), '2026-11-21', on)).toBe('expected');
  });
});

describe('phase', () => {
  const at = (on: string, d = base()) => estimatePhase(d, on);
  it('follows the calendar and says it is an estimate', () => {
    expect(['2026-11-25', '2026-12-01', '2026-12-08', '2026-12-13', '2026-12-19'].map((d) => at(d).phase)).toEqual(['Menstrual', 'Follicular', 'Ovulatory', 'Luteal', 'Premenstrual']);
    expect(at('2026-11-25').confidence).toBe('recorded');
    expect(at('2026-12-08')).toMatchObject({ confidence: 'low', cycleDay: 15 });
    expect(at('2026-12-08').reasons.join()).toMatch(/estimate/);
  });
  it('makes no guess when late, or when fertile days are off', () => {
    expect(at('2026-12-25').phase).toBeNull();
    expect(at('2026-12-08', base({ settings: { ...DEFAULT_SETTINGS, fertile: false } })).phase).toBeNull();
  });
});

describe('patterns, summary and reminders', () => {
  it('finds when a symptom comes, only once there is enough', () => {
    const ache = (d: string) => ci(d, { headache: a(['mild']) });
    expect(findPatterns(base({ checkIns: [ache('2026-10-25'), ache('2026-11-22')] }), '2026-12-01')).toEqual([]);
    const aches = ['2026-10-25', '2026-11-22', '2026-11-23', '2026-11-05'].map(ache), fine = (...ds: string[]) => ds.map((d) => ci(d));
    expect(findPatterns(base({ checkIns: aches }), '2026-12-01')).toEqual([]); // nothing to compare with
    const compared = base({ checkIns: [...aches, ...fine('2026-10-24', '2026-10-05', '2026-10-08', '2026-10-12', '2026-11-08', '2026-11-10')] });
    expect(findPatterns(compared, '2026-12-01')).toMatchObject([{ label: 'headache', when: 'in the week before your period', days: 3, of: 4, part: 'before', here: 4, restNoted: 1, rest: 6 }]);
    expect(insights(compared, '2026-12-01')[0]).toMatchObject({ text: 'You’ve noted headache more often in the week before your period.', proof: '3 of 4 days then, 1 of 6 at other times.' });
  });
  it('something noted every day, or in only one cycle, is not a pattern', () => {
    const ache = (d: string) => ci(d, { headache: a(['mild']) }), every = Array.from({ length: 80 }, (_, i) => ache(addDays('2026-09-01', i)));
    expect(findPatterns(base({ checkIns: every }), '2026-12-01')).toEqual([]);
    const once = Array.from({ length: 80 }, (_, i) => addDays('2026-09-01', i)).map((d) => (d >= '2026-10-21' && d < '2026-10-27' ? ache(d) : ci(d)));
    expect(findPatterns(base({ checkIns: once }), '2026-12-01')).toEqual([]);
  });
  it('rarely invents a pattern from chance', () => {
    let claims = 0;
    for (let s = 1; s <= 60; s++) { let r = s; const next = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 2 ** 32; }; for (let i = 0; i < 5; i++) next();
      claims += findPatterns(base({ checkIns: Array.from({ length: 85 }, (_, i) => ci(addDays('2026-09-01', i), next() < 0.3 ? { headache: a(['mild']) } : {})) }), '2026-12-01').length; }
    expect(claims).toBeLessThanOrEqual(6);
  });
  it('the map keeps "not recorded" apart from "never"', () => {
    const d = base({ checkIns: [ci('2026-10-27', { headache: a(['mild']) }), ci('2026-10-28', { headache: a(['mild']) }), ci('2026-11-03')] });
    expect(cycleMap(d, '2026-12-01').find((r) => r.label === 'Headache')!.cells.map((c) => [c.part, c.noted, c.of])).toEqual([['during', 2, 2], ['after', 0, 1], ['middle', 0, 0], ['before', 0, 0]]);
  });
  it('period lengths, and what helped only when memory is on', () => {
    const care = { helped: { warm: { yes: 3, no: 1 } } } as unknown as HealthData['settings']['care'], on = '2026-12-01', at = (memory: boolean) => insights(base({ settings: { ...DEFAULT_SETTINGS, care, memory } }), on);
    expect(at(true).find((x) => x.id === 'length')!.text).toBe('Your last three periods each lasted 5 days.');
    expect(at(true).find((x) => x.id === 'helped')).toMatchObject({ text: 'Warmth has helped you most often.', proof: 'You said so 3 of 4 times.' });
    expect(at(false).some((x) => x.id === 'helped')).toBe(false);
  });
  it('replays past guesses from only what was known, and words how sure it is', () => {
    expect(pastGuesses(base(), '2026-12-01')).toEqual([{ start: '2026-11-24', expected: '2026-11-24', off: 0 }]);
    const more = withPeriods(['2026-12-25', null]);
    expect(pastGuesses(more, '2026-12-26').map((g) => g.off)).toEqual([0, 3]);
    expect([-1, 0, 2].map(sayGuess)).toEqual(['1 day early', 'on the day', '2 days late']);
    expect(outlook(base(), '2026-12-01')).toMatchObject({ trust: 'steady', reason: 'Your last 3 cycles were 27 to 29 days.' });
    expect(outlook(base({ periods: HISTORY.slice(1) }), '2026-12-01').trust).toBe('learning');
    expect(outlook(base({ periods: HISTORY.slice(3) }), '2026-12-01')).toMatchObject({ trust: 'more', guesses: [] });
    expect(outlook(withPeriods(['2027-01-05', null]), '2027-01-06').trust).toBe('varies');
    for (const d of [base(), more]) expect(JSON.stringify(outlook(d, '2026-12-26'))).not.toMatch(/%/);
  });
  it('writes a plain summary', () => {
    const s = doctorSummary(base({ checkIns: [ci('2026-11-22', { headache: a(['mild']) })] }), '2026-12-01');
    expect(s).toMatch(/average 28 days, from 27 to 29/); expect(s).toMatch(/24 November 2026: lasted 5 days/); expect(s).toMatch(/headache: 1 day/);
    expect(doctorSummary(base({ periods: [] }), '2026-12-01')).toMatch(/None recorded/);
    expect(s).not.toMatch(/undefined|NaN|null/);
  });
  it('makes calendar entries that give nothing away', () => {
    const f = reminderFile(['2026-12-31'], (d) => addDays(d, 1), new Date('2026-12-01T10:00:00Z'));
    expect(f).toMatch(/DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/); expect(f).toMatch(/DTSTAMP:20261201T100000Z/); expect(f).not.toMatch(/period/i);
  });
});

describe('safety', () => {
  const level = (answers: CheckIn['answers'], id: string) => checkSafety(base({ checkIns: [ci('2026-12-26', answers)] }), '2026-12-26').find((x) => x.id === id)?.level;
  it('notices bleeding between periods, periods that keep running long, and the urgent mix', () => {
    const ids = (d: HealthData, on: string) => checkSafety(d, on).map((x) => `${x.id}:${x.level}`), spot = { bleeding: a(['spotting']) };
    expect(ids(base({ checkIns: [ci('2026-12-05', spot)] }), '2026-12-08')).toEqual([]);
    expect(ids(base({ checkIns: [ci('2026-12-05', spot), ci('2026-12-08', spot)] }), '2026-12-08')).toEqual(['between:advice']);
    expect(ids(base({ checkIns: [ci('2026-11-29', spot), ci('2026-11-30', spot)] }), '2026-12-08')).toEqual([]); // the tail of a period
    expect(ids(base({ periods: HISTORY.map((p) => ({ ...p, endDate: addDays(p.startDate, 8) })) }), '2026-12-08')).toEqual(['long:advice']);
    expect(ids(base({ checkIns: [ci('2026-12-28', { ...spot, abdomen: a(['lower']) })] }), '2026-12-28')).toContain('missed:urgent');
  });
  it('grades abdominal pain', () => {
    expect(level({ abdomen: a(['period-like'], { severity: 'mild' }) }, 'pain')).toBeUndefined();
    expect(level({ abdomen: a(['left'], { severity: 'mild' }) }, 'pain')).toBe('urgent');
    expect(level({ abdomen: a(['lower'], { severity: 'severe' }) }, 'pain')).toBe('emergency');
    expect(level({ abdomen: a(['right']), other: a(['faint']) }, 'pain')).toBe('emergency');
    expect(level({ abdomen: a(['shoulder']), bleeding: a(['spotting']) }, 'shoulder')).toBe('emergency');
  });
  it('warns about very heavy flow noted on a period, only while it is recent', () => {
    const d = base({ periods: [{ id: 'p', startDate: '2026-12-27', endDate: null, source: 'user', flow: { '2026-12-28': 'very-heavy' } }] });
    expect(checkSafety(d, '2026-12-28').map((x) => x.id)).toContain('heavy');
    expect(checkSafety(d, '2026-12-31').map((x) => x.id)).not.toContain('heavy');
  });
  it('warns about severe pain or large clots, and a period past a week', () => {
    const p = (days: MenstrualEvent['days'], startDate = '2026-12-27') => base({ periods: [{ id: 'p', startDate, endDate: null, source: 'user', days }] });
    const ids = (d: HealthData, on: string) => checkSafety(d, on).map((x) => x.id);
    expect(ids(p({ '2026-12-28': { pain: 'severe' } }), '2026-12-28')).toContain('heavy');
    expect(ids(p({ '2026-12-28': { clots: 'large' } }), '2026-12-28')).toContain('heavy');
    expect(ids(p({ '2026-12-28': { pain: 'mild', clots: 'small' } }), '2026-12-28')).not.toContain('heavy');
    expect(ids(p({}), '2027-01-02')).not.toContain('long');
    expect(ids(p({}), '2027-01-03')).toContain('long');
  });
  it('asks about a period that was never ended, but not old history', () => {
    const p = { id: 'p', startDate: '2026-12-27', endDate: null, source: 'user' as const };
    expect(forgottenPeriod([p], '2027-01-05')).toBeNull();
    expect(forgottenPeriod([p], '2027-01-10')?.id).toBe('p');
    expect(forgottenPeriod(HISTORY, '2027-01-10')).toBeNull();
  });
  it('merges flow from the period and from check-ins', () => {
    const p = { id: 'p', startDate: '2026-12-27', endDate: null, source: 'user' as const, flow: { '2026-12-28': 'light' as const } };
    const blood = (d: string, amount: string, type = 'period') => ci(d, { bleeding: a([type], { amount }) });
    expect(flowByDay(p, [blood('2026-12-27', 'heavy'), blood('2026-12-28', 'heavy'), blood('2026-12-29', 'light', 'spotting')], '2026-12-29')).toEqual({ '2026-12-27': 'heavy', '2026-12-28': 'light' });
    expect(currentPeriod([p], '2026-12-29')?.id).toBe('p');
    expect(currentPeriod([p], '2027-01-20')).toBeNull();
    expect(currentPeriod([{ ...p, source: 'history' }], '2026-12-29')).toBeNull();
  });
  it('covers collapse, discharge and fever', () => {
    expect(level({ other: a(['collapsed']) }, 'faint')).toBe('emergency');
    expect(level({ other: a(['dizzy'], { severity: 'mild' }) }, 'faint')).toBeUndefined();
    expect(level({ discharge: a(['unusual'], { smell: 'strong' }) }, 'discharge')).toBe('advice');
    expect(level({ discharge: a(['different'], { itching: 'no' }) }, 'discharge')).toBeUndefined();
    expect(level({ fever: a(['measured'], { celsius: 38.4 }) }, 'fever')).toBe('advice');
  });
  it('mentions a late period after a week, and cycles outside 21 to 35 days', () => {
    const ids = (d: HealthData, on: string) => checkSafety(d, on).map((x) => x.id);
    expect(ids(base(), '2026-12-28')).not.toContain('late');
    expect(ids(base(), '2026-12-29')).toContain('late');
    expect(ids(base(), '2026-12-01')).not.toContain('irregular');
    const far = ['2026-08-01', '2026-09-10', '2026-10-20', '2026-11-20'].map((startDate) => ({ id: startDate, startDate, endDate: null, source: 'history' as const }));
    expect(ids(base({ periods: far }), '2026-12-01')).toContain('irregular');
  });
});

describe('overview', () => {
  it('never treats blank categories as symptom-free', () => {
    const d = base({ checkIns: [ci('2026-12-24', { digestion: a(['nausea']) }), ci('2026-12-25')] });
    expect(text(d, '2026-12-25')).toMatch(/isn’t known if it has gone: nausea/);
    d.checkIns[1].answers.digestion = a(['none']);
    expect(text(d, '2026-12-25')).toMatch(/No longer present: nausea/);
  });
  it('asks for confirmation when period blood is recorded', () => {
    const c = [ci('2026-12-27', { bleeding: a(['period']) })];
    expect(interpret(base({ checkIns: c }), '2026-12-27').suggestPeriodConfirm).toBe('2026-12-27');
    expect(interpret({ ...withPeriods(['2026-12-27', null]), checkIns: c }, '2026-12-27').suggestPeriodConfirm).toBeNull();
  });
  it('makes no forbidden claims for any single option on any day', () => {
    const bad = /you are pregnant|not pregnant|probability|% chance|(?<!whether )it worked|has worked|you have an infection|thrush|vaginosis|confirmed ovulation/i;
    for (const cat of Object.values(CATEGORY)) for (const o of cat.options) for (const on of ['2026-12-23', '2026-12-28', '2027-01-08', '2027-01-20'])
      expect(text(base({ checkIns: [ci(on, { [cat.id]: a([o.id]) })] }), on)).not.toMatch(bad);
    expect(text(base(), '2026-12-23')).not.toMatch(/undefined|NaN|\[object/);
  });
  it('works with no data at all', () => {
    const d = base({ periods: [] });
    expect(interpret(d, '2026-12-23').phase.phase).toBeNull();
    expect(text(d, '2026-12-23')).not.toMatch(/undefined|NaN/);
  });
});

describe('check-in form rules', () => {
  it('None clears the rest, and the reverse', () => {
    expect(toggleOption(CATEGORY.abdomen, ['lower', 'back'], 'none')).toEqual(['none']);
    expect(toggleOption(CATEGORY.abdomen, ['none'], 'lower')).toEqual(['lower']);
    expect(toggleOption(CATEGORY.energy, ['normal', 'insomnia'], 'tired')).toEqual(['insomnia', 'tired']);
    expect(toggleOption(CATEGORY.headache, ['mild'], 'severe')).toEqual(['severe']);
  });
  it('only mood is required', () => {
    expect(validateAnswers({})).toHaveProperty('mood');
    expect(validateAnswers({ mood: a(['normal']) })).toEqual({});
    expect(validateAnswers({ mood: a([], { rating: 5 }) })).toHaveProperty('mood');
  });
  it('drops answers to questions that are no longer showing', () => expect(cleanAnswers({ bleeding: a(['none'], { colour: 'brown' }) }).bleeding.details).toEqual({}));
});
