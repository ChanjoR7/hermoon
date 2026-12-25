import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { chatter } from '../src/engine/chatter';
import type { CheckIn, HealthData, MenstrualEvent } from '../src/db/types';
import { addDays } from '../src/lib/dates';

const on = '2026-12-24';
const mood = (date: string, m: string) => ({ id: date, date, time: '10:00', answers: { mood: { selected: [m], details: {} } }, createdAt: '', updatedAt: '' }) as unknown as CheckIn;
const make = (checkIns: CheckIn[] = [], start?: number, end?: number): HealthData => ({ checkIns, periods: start === undefined ? [] : [{ id: 'p', startDate: addDays(on, -start), endDate: end === undefined ? null : addDays(on, -end), source: 'user' } as MenstrualEvent], settings: { ...DEFAULT_SETTINGS, setup: true } });
const said = (d: HealthData, h = 14) => chatter(d, on, h, 'Maya').map((l) => l.text).join(' | ');

describe('what the womb says', () => {
  it('asks for a check-in first, only until there is one', () => {
    expect(chatter(make(), on, 14, 'Maya')[0]).toMatchObject({ text: 'Hi Maya, I’m Lutéa, your cycle companion.', hi: true });
    expect(chatter(make(), on, 14, 'Maya')[1]).toMatchObject({ text: 'How are you feeling today?', go: 'talk' });
    expect(said(make([mood(on, 'happy')]))).not.toContain('How are you feeling');
  });
  it('counts only days that were really recorded', () => {
    expect(said(make([0, 1, 2].map((n) => mood(addDays(on, -n), 'happy'))))).toContain('3 days in a row');
    expect(said(make([0, 2, 3].map((n) => mood(addDays(on, -n), 'happy'))))).not.toContain('in a row');
  });
  it('makes no jokes on a low day', () => { const t = said(make([mood(on, 'low')], 12, 8)); expect(t).toContain('I’m here'); expect(t).not.toMatch(/fist|pear|muscle|hanging|tablespoons/); });
  it('follows the cycle', () => { expect(said(make([], 1))).toContain('How’s your flow today?'); expect(said(make([], 26, 22))).toContain('Period soon'); expect(said(make([], 12, 8))).not.toMatch(/soon|flow|late/); });
  it('keeps every line short', () => { for (let h = 0; h < 24; h++) for (let s = 0; s < 40; s++) for (const l of chatter(make([], s), addDays(on, 0), h, 'Maya')) expect(l.text.length).toBeLessThan(52); });
});
