import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { cleanAnswers } from '../src/data/categories';
import type { CheckIn, HealthData } from '../src/db/types';
import { helpedRows } from '../src/engine/carer';
import { digestDay } from '../src/engine/digest';
import { planDay, shareText } from '../src/engine/plan';
import { predict } from '../src/engine/predict';
import { buildContext } from '../src/engine/context';
import { buildReport } from '../src/engine/summary';

const on = '2026-06-10', starts = ['2026-03-06', '2026-04-03', '2026-05-01', '2026-05-29'];
const make = (more: Partial<HealthData> = {}, s = {}): HealthData => ({ checkIns: [], events: [], comforts: [], periods: starts.map((d, i) => ({ id: `p${i}`, startDate: d, endDate: `${d.slice(0, 8)}${String(Number(d.slice(8)) + 2).padStart(2, '0')}`, source: 'user' as const })), settings: { ...DEFAULT_SETTINGS, ...s }, ...more }) as HealthData;
const check = (answers: CheckIn['answers']): CheckIn => ({ id: 'c', date: on, time: '09:00', answers: cleanAnswers(answers), createdAt: 1, updatedAt: 1 });

describe('planning a day', () => {
  it('is likely in the expected days, possible beside them, unlikely between', () => {
    const d = make(), at = (x: string) => planDay(d, on, x)?.chance;
    expect(at('2026-06-26')).toBe('likely'); expect(at('2026-06-25')).toBe('possible'); expect(at('2026-06-15')).toBe('unlikely');
  });
  it('never says likely more than three cycles ahead', () => { const p = predict(make(), on, 16)!; const x = planDay(make(), on, p.periods[5].from)!; expect(x.chance).toBe('possible'); expect(x.far).toBe(true); });
  it('says nothing about the past or while paused', () => { expect(planDay(make(), on, on)).toBeNull(); expect(planDay(make({}, { paused: true }), on, '2026-06-26')).toBeNull(); });
});
it('pausing stops predictions', () => { expect(predict(make({}, { paused: true }), on)).toBeNull(); expect(predict(make(), on)).not.toBeNull(); });
it('shares three dates and nothing else', () => { const t = shareText(predict(make({}, { name: 'Maya' }), on)!); expect(t.split('\n')).toHaveLength(4); expect(t).not.toMatch(/Maya|fertile|ovul/i); });
describe('private things stay private', () => {
  const d = make({ checkIns: [check({ mood: { selected: ['calm'], details: {} }, intimacy: { selected: ['sex'], details: { drive: 'high' } }, other: { selected: [], details: { tags: ['Jaw ache'] } } })] });
  it('sex is never a symptom, in the report or told to the helper', () => {
    expect(digestDay(d.checkIns, on).symptoms.map((s) => s.label)).toEqual(['Jaw ache']);
    expect(JSON.stringify(buildReport(d, on, { from: null, name: true, periods: true, flow: true, symptoms: true, mood: true, notes: true, helps: true }))).not.toMatch(/sex|drive/i);
    expect(JSON.stringify(buildContext(d, on, 'how are my period, pain and mood?'))).not.toMatch(/had sex|drive|Jaw ache/i);
  });
});
it('scores what helped only after two answers', () => { const d = make({}, { care: { helped: { warm: { yes: 3, no: 1 }, bath: { yes: 1, no: 0 } } } }); expect(helpedRows(d).map((r) => [r.yes, r.of])).toEqual([[3, 4]]); });
describe('PIN', () => {
  beforeEach(() => { const m = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }); });
  it('opens with the right number, waits after five wrong ones, and is not stored as typed', async () => {
    const { setPin, tryPin, waitLeft } = await import('../src/lib/lock');
    await setPin('4821'); expect(localStorage.getItem('hermoon-lock')).not.toContain('4821');
    expect(await tryPin('4821')).toBe(true);
    for (let i = 0; i < 5; i++) expect(await tryPin('0000', 1000)).toBe(false);
    expect(waitLeft(1000)).toBe(30); expect(await tryPin('4821', 2000)).toBe(false); expect(await tryPin('4821', 40_000)).toBe(true);
  });
});
