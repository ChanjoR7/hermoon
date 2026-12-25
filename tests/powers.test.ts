import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { backupSchema } from '../src/db/backup';
import type { CheckIn, HealthData, Settings } from '../src/db/types';
import { answered, beat, reminders, reply } from '../src/engine/carer';
import { chatter } from '../src/engine/chatter';
import { hardStretch, letter, logTest, turnOf, verdict, type Test } from '../src/engine/powers';
import { addDays, diffDays } from '../src/lib/dates';

const starts = ['2026-02-06', '2026-03-06', '2026-04-03', '2026-05-01', '2026-05-29'], on = '2026-06-16', noon = new Date('2026-06-16T12:00:00').getTime();
const entry = (date: string, a: Record<string, string[]>, extra = {}): CheckIn => ({ id: `c${date}`, date, time: '10:00', answers: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, { selected: v, details: k === 'other' ? extra : {} }])), createdAt: 1, updatedAt: 1 });
const history = Array.from({ length: 65 }, (_, i) => addDays('2026-02-06', i * 2)).filter((d) => d < on).map((d) => { const next = starts.find((s) => s > d), left = next ? diffDays(d, next) : 99; return entry(d, left <= 7 ? { mood: ['normal'], digestion: ['bloating'], energy: ['tired'] } : { mood: ['calm'] }); });
const make = (checkIns: CheckIn[] = history, s: Partial<Settings> = {}): HealthData => ({ checkIns, events: [], comforts: [], periods: starts.map((d, i) => ({ id: `p${i}`, startDate: d, endDate: addDays(d, 4), source: 'user' as const })), settings: { ...DEFAULT_SETTINGS, ...s } }) as HealthData;

describe('getting ready', () => {
  it('sees the hard week coming from the person’s own pattern, and says so', () => {
    const x = hardStretch(make(), on)!; expect([x.from, x.to]).toEqual(['2026-06-19', '2026-06-25']); expect(x.labels).toEqual(expect.arrayContaining(['bloating', 'tiredness']));
    expect(chatter(make(), on, 12, '', noon).some((l) => l.talk === 'ready')).toBe(true);
  });
  it('claims nothing without a pattern, with few cycles, or while paused', () => {
    expect(hardStretch(make([]), on)).toBeNull(); expect(hardStretch(make(history, { paused: true }), on)).toBeNull();
    expect(beat('ready', make([]), on, noon, '').say[0]).toMatch(/can’t see/);
  });
  it('puts the things on the list on those days only', () => {
    const d = make(history, { care: { helped: {}, ready: { from: '2026-06-19', to: '2026-06-25', items: ['walk'] } } }), has = (day: string) => reminders(d, day, 12).some((r) => r.id === 'walk');
    expect([has(on), has('2026-06-20'), has('2026-06-26')]).toEqual([false, true, false]);
  });
});
describe('saying it for them', () => {
  const d = make([entry(on, { mood: ['low'], abdomen: ['period-like'], other: ['custom'], intimacy: ['sex'] }, { other: 'secret thing' })]);
  it('tells why only when asked, and never tells work', () => {
    expect(letter(d, on, 'partner', false)).not.toMatch(/cramps|\blow\b|period/i); expect(letter(d, on, 'partner', true)).toMatch(/cramps.*low/);
    for (const m of [true, false]) expect(letter(d, on, 'work', m)).not.toMatch(/cramps|\blow\b|period/i);
  });
  it('never sends typed words or sex', () => { for (const w of ['partner', 'friend', 'family', 'work'] as const) expect(letter(d, on, w, true)).not.toMatch(/secret|sex/i); });
  it('understands being asked', () => { expect(reply('tell my boss im not well', make(), on).say[0]).toBe('What do you need?'); expect(reply('write to my boyfriend for me', make(), on).say[0]).toMatch(/How much/); });
  it('danger always wins over writing a message', () => { const r = reply('tell my partner i want to kill myself', make(), on); expect(r.calls?.length).toBeGreaterThan(0); expect(reply('my boyfriend hits me, text my mum', make(), on).calls?.length).toBeGreaterThan(0); });
});
describe('testing what works', () => {
  const t0: Test = { need: 'bloating', a: 'walk', b: 'small', log: [] };
  const run = (a: boolean[], b: boolean[]) => { let t = t0; a.forEach((y, i) => { t = logTest(t, addDays(on, i), 'walk', y); }); b.forEach((y, i) => { t = logTest(t, addDays(on, i), 'small', y); }); return t; };
  it('takes turns and counts one answer a day', () => { let t = logTest(t0, on, 'walk', true); expect(turnOf(t)).toBe('small'); t = logTest(t, on, 'walk', false); expect(t.log).toHaveLength(1); expect(logTest(t, on, 'bath', true)).toBe(t); });
  it('names a winner only when it’s clear', () => {
    expect(verdict(make(), run([true, true, true], [true, false, false]))[0]).toBe('Walking won.'); expect(verdict(make(), run([true, true, true], [true, true, false]))[0]).toBe('Too close to call.');
    expect(verdict(make(), run([false, false, false], [true, false, false]))[0]).toBe('Neither helped much.'); expect(verdict(make(), run([true], []))).toContain('Each one needs 3 tries.');
  });
  it('offers whose turn it is, and records the answer', () => {
    const d = make([...history, entry(on, { mood: ['normal'], digestion: ['bloating'] })], { care: { helped: {}, test: t0 } }), b = beat('hello', d, on, noon, '');
    expect(b.say.join()).toContain('For our test'); expect(b.picks[0].step).toEqual({ care: 'walk' }); expect(answered(d.settings, on, 'walk', true).test!.log).toHaveLength(1);
  });
});
it('a backup keeps the plan and the test', () => {
  const s = { ...DEFAULT_SETTINGS, care: { helped: {}, ready: { from: on, to: on, items: ['walk'] }, test: { need: 'bloating', a: 'walk', b: 'small', log: [{ date: on, id: 'walk', yes: true }] } } };
  const r = backupSchema.parse({ app: 'hermoon', version: 1, exportedAt: new Date().toISOString(), checkIns: [], periods: [], events: [], settings: s }); expect(r.settings!.care).toEqual(s.care);
});
