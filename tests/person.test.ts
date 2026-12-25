import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { buildContext } from '../src/engine/context';
import { doctorSummary } from '../src/engine/summary';
import { ageOf, bornFor, shortName, tidyName } from '../src/lib/person';
import { today } from '../src/lib/dates';

describe('name and age', () => {
  it('keeps the birth year and gives the age back', () => { expect(ageOf(bornFor('24'))).toBe(24); expect(ageOf(null)).toBeNull(); });
  it('refuses odd ages', () => { for (const a of ['', '0', '7', '81', '200', 'abc', '2.5']) expect(bornFor(a)).toBeNull(); });
  it('tidies names', () => { expect(tidyName('  Anne   Marie ')).toBe('Anne Marie'); expect(tidyName('x'.repeat(50))).toHaveLength(24); expect(shortName('Anne-Marie Louise')).toBe('Anne-Marie'); });
  it('never gives the name or birth year to the online helper or the doctor summary', () => {
    const data = { checkIns: [], periods: [{ id: 'a', startDate: '2026-12-02', endDate: null, source: 'user' as const }], settings: { ...DEFAULT_SETTINGS, name: 'Zephyrine', born: 1987 } };
    for (const text of [JSON.stringify(buildContext(data, today(), 'when is my period?')), doctorSummary(data, today())]) { expect(text).not.toContain('Zephyrine'); expect(text).not.toContain('1987'); }
  });
});
