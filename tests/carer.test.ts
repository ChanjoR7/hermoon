import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { ahead, answered, beat, CARE, choose, dueAsk, hardRun, mayRemember, needOf, reminders, reply, sortCare, spoke, tick, type Care } from '../src/engine/carer';
import { allLines, allShort, voice } from '../src/engine/voice';
import { feelsLow } from '../src/engine/chatter';
import { reminderFile } from '../src/engine/summary';
import { backupSchema } from '../src/db/backup';
import type { CheckIn, Comfort, HealthData, MenstrualEvent, Settings } from '../src/db/types';
import { addDays } from '../src/lib/dates';

const on = '2026-12-24', noon = new Date('2026-12-24T12:00:00').getTime();
const day = (answers: Record<string, string[]>, rating?: number) => ({ id: on, date: on, time: '10:00', answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, { selected: v, details: k === 'mood' && rating ? { rating } : {} }])), createdAt: 0, updatedAt: 0 }) as CheckIn;
const make = (checkIns: CheckIn[] = [], care?: Settings['care'], start?: number): HealthData => ({ checkIns, periods: start === undefined ? [] : [{ id: 'p', startDate: addDays(on, -start), endDate: addDays(on, -start + 4), source: 'user' } as MenstrualEvent], settings: { ...DEFAULT_SETTINGS, setup: true, ...(care && { care }) } });
const all = (d: HealthData, id = 'hello') => { const b = beat(id, d, on, noon, 'Maya'); return [...b.say, ...b.picks.map((p) => p.label)].join(' | '); };

describe('the womb as a carer', () => {
  it('asks how someone feels until there is a check-in', () => { expect(needOf(make(), on)).toBeNull(); expect(all(make())).toMatch(/\? \| Good \| Okay \| Low \| In pain/); });
  it('answers to today’s own entry', () => {
    expect(needOf(make([day({ mood: ['happy'], abdomen: ['period-like'] })]), on)!.id).toBe('cramps');
    expect(needOf(make([day({ mood: ['stressed'] })]), on)!.id).toBe('stress');
    expect(needOf(make([day({ mood: ['normal'] }, 2)]), on)!.id).toBe('low');
    expect(needOf(make([day({ mood: ['calm'] })]), on)!.id).toBe('good');
    expect(needOf(make([day({ mood: ['normal'], fever: ['feverish'] })]), on)!.say).toMatch(/feverish.*111/);
  });
  it('offers real help on a low day, and no fun facts', () => { const d = make([day({ mood: ['low'] })]); expect(beat('hello', d, on, noon, '').call).toBe(true); expect(all(d, 'set:20')).not.toContain('Fun fact'); });
  it('never suggests medicine', () => expect(JSON.stringify(CARE)).not.toMatch(/tablet|ibuprofen|paracetamol|pill/i));
  it('asks later whether it helped, then forgets the question', () => {
    const d = make([day({ mood: ['normal'], abdomen: ['period-like'] })]), s = { ...d.settings, memory: true, care: choose(d.settings, on, 'warm', noon) }, w = { ...d, settings: s };
    expect(dueAsk(w, on, noon + 60_000)).toBeNull(); expect(dueAsk(w, on, noon + 31 * 60_000)).toBe('warm');
    expect(dueAsk(w, addDays(on, 2), noon + 2 * 864e5)).toBeNull();
    const after = { ...s, care: answered(s, on, 'warm', true) };
    expect(after.care.waiting).toBeUndefined(); expect(after.care.helped.warm).toEqual({ yes: 1, no: 0 }); expect(after.care.plan!.done).toContain('warm');
  });
  it('learns what works and says so only from real answers', () => {
    const helped = { walk: { yes: 3, no: 0 }, warm: { yes: 0, no: 2 } }, d = make([day({ mood: ['normal'], abdomen: ['period-like'] })], { helped });
    expect(sortCare(d.settings, ['warm', 'bath', 'walk'])).toEqual(['walk', 'bath', 'warm']);
    expect(all(d)).toContain('Walking has helped you 3 times'); expect(all(make([day({ mood: ['normal'], abdomen: ['period-like'] })]))).not.toContain('has helped');
  });
  it('keeps a list for today only', () => {
    const d = make([], { helped: {}, plan: { date: addDays(on, -1), items: ['bath'], done: [] } });
    expect(reminders(d, on, 12).map((r) => r.id)).toEqual(['check-in', 'water']);
    const e = { ...d, settings: { ...d.settings, care: tick(d.settings, on, 'water') } }; expect(reminders(e, on, 12).find((r) => r.id === 'water')!.done).toBe(true);
  });
  it('warns before a period and claims nothing without records', () => { expect(ahead(make([], undefined, 26), on)).toMatchObject({ pack: true }); expect(ahead(make(), on)).toBeNull(); expect(all(make(), 'ahead')).toContain('last period first'); });
  it('every step leads somewhere', () => { for (const id of ['hello', 'breathed', 'yes', 'ahead', 'daily', 'set:9', 'what', ...(Object.keys(CARE) as Care[]).flatMap((c) => [`care:${c}`, `no:${c}`])]) { const b = beat(id, make([], undefined, 12), on, noon, ''); expect(b.say.length).toBeGreaterThan(0); expect(b.picks.length).toBeGreaterThan(0); } });
  it('makes a daily calendar reminder that gives nothing away', () => { const f = reminderFile([addDays(on, 9)], (d) => addDays(d, 1), new Date(), { from: on, hour: 9 }); expect(f).toContain('DTSTART:20261224T090000'); expect(f).toContain('RRULE:FREQ=DAILY'); expect(f).not.toMatch(/period|womb/i); expect(f.match(/BEGIN:VEVENT/g)).toHaveLength(2); });
  it('is kept in backups', () => { const care = choose({ ...DEFAULT_SETTINGS }, on, 'warm', noon); const r = backupSchema.parse({ app: 'hermoon', version: 1, exportedAt: new Date().toISOString(), checkIns: [], periods: [], events: [], settings: { ...DEFAULT_SETTINGS, care } }); expect(r.settings!.care).toEqual(care); });
});

const past = (n: number, answers: Record<string, string[]>, rating?: number) => ({ ...day(answers, rating), id: `d${n}`, date: addDays(on, -n) });
const comfort = (id: string, kind: Comfort['kind'], text: string, phone?: string): Comfort => ({ id, kind, text, ...(phone && { phone }), createdAt: 0, updatedAt: 0 });

describe('how she speaks', () => {
  it('never says the same thing twice in a row, and goes round them all', () => { let s = { ...DEFAULT_SETTINGS } as Settings, last = ''; const seen = new Set<string>(); for (let i = 0; i < 12; i++) { const x = voice('low', s.care?.said ?? [], on); expect(x.id).not.toBe(last); last = x.id; seen.add(x.id); s = { ...s, care: spoke(s, [x.id]) }; } expect(seen.size).toBe(4); });
  it('remembers at most 40 lines', () => { let s = { ...DEFAULT_SETTINGS } as Settings; for (let i = 0; i < 60; i++) s = { ...s, care: spoke(s, [`x.${i}`]) }; expect(s.care!.said).toHaveLength(40); });
  it('has no emojis, cheerleading, diagnosis or hormones', () => expect(allLines().join('\n')).not.toMatch(/\p{Extended_Pictographic}|hormone|PMS|disorder|depress|cheer up|!/iu));
  it('keeps the leaf lines short', () => allShort().forEach((l) => expect(l.length).toBeLessThan(52)));
  it('reads combinations', () => {
    const topic = (a: Record<string, string[]>, r?: number) => needOf(make([day(a, r)]), on)!.topic;
    expect(topic({ mood: ['low'], abdomen: ['period-like'] })).toBe('sorelow'); expect(topic({ mood: ['happy'], abdomen: ['period-like'] }, 8)).toBe('bright');
    expect(topic({ mood: ['stressed'], energy: ['tired'] })).toBe('worn'); expect(topic({ mood: ['lonely'] })).toBe('lonely'); expect(topic({ mood: ['exhausted'] })).toBe('tired'); expect(topic({ mood: ['energetic'] })).toBe('energetic');
  });
  it('knows a lonely day is a hard one', () => { expect(feelsLow(make([day({ mood: ['lonely'] })]), on)).toBe(true); expect(beat('hello', make([day({ mood: ['lonely'] })]), on, noon, '').call).toBe(true); });
  it('notices a run of hard days, once a day', () => {
    const d = make([day({ mood: ['low'] }), past(1, { mood: ['sad'] }), past(3, { mood: ['stressed'] }), past(4, { mood: ['calm'] })]);
    expect(hardRun(d, on)).toBe(true); const b = beat('hello', d, on, noon, ''); expect(b.picks[0].label).toBe('Yes, let’s talk'); expect(b.call).toBe(true);
    expect(beat('hello', { ...d, settings: { ...d.settings, care: spoke(d.settings, b.used) } }, on, noon, '').picks[0].label).not.toBe('Yes, let’s talk');
    expect(hardRun(make([day({ mood: ['low'] }), past(1, { mood: ['sad'] })]), on)).toBe(false); expect(hardRun(make([day({ mood: ['calm'] }), past(1, { mood: ['sad'] }), past(2, { mood: ['low'] }), past(3, { mood: ['low'] })]), on)).toBe(false);
    expect(hardRun(make([past(20, { mood: ['low'] }), past(21, { mood: ['low'] }), past(22, { mood: ['low'] })]), on)).toBe(false);
  });
  it('mentions the cycle only with enough to go on, and never as the reason', () => {
    const low = day({ mood: ['low'] }), one = make([low], undefined, 26), many = { ...one, periods: [82, 54, 26].map((n) => ({ id: `p${n}`, startDate: addDays(on, -n), endDate: addDays(on, -n + 4), source: 'user' }) as MenstrualEvent) };
    expect(all(one)).not.toMatch(/period may/); expect(all(many)).toMatch(/may be close. Some people/); expect(all(make([low]))).not.toMatch(/your period/);
  });
  it('has a talk for each kind of day, and help on the hard ones', () => {
    for (const [m, hard] of [['low', 1], ['lonely', 1], ['stress', 1], ['sore', 0], ['tired', 0], ['good', 0], ['okay', 0]] as const) { const t = beat(`talk:${m}`, make(), on, noon, ''); expect(t.picks.length).toBeGreaterThan(2); expect(!!t.call).toBe(!!hard); for (const p of t.picks) if ('to' in p.step) { const h = beat(p.step.to, make(), on, noon, ''); expect(h.picks.length).toBeGreaterThan(0); expect(h.say.join()).not.toContain('undefined'); if (hard) expect(h.call || h.calls).toBeTruthy(); } }
    expect(beat('heard:sore.2', make(), on, noon, '').calls!.map((c) => c[0])).toEqual(['tel:111', 'tel:999']);
    expect(beat('help', make(), on, noon, '').calls!.map((c) => c[0])).toEqual(['tel:116123', 'sms:85258?&body=SHOUT', 'tel:111', 'tel:999']);
  });
});

describe('what she remembers', () => {
  const d = make([day({ mood: ['low'] })]);
  it('asks first, and a no keeps nothing', () => {
    expect(mayRemember(d.settings)).toBeNull(); expect(answered(d.settings, on, 'walk', true).helped).toEqual({});
    expect(beat('ask:walk', d, on, noon, '').say.join(' ')).toContain('Shall I remember that');
    expect(answered({ ...d.settings, memory: false }, on, 'walk', true).helped).toEqual({}); expect(answered({ ...d.settings, memory: true }, on, 'walk', true).helped).toEqual({ walk: { yes: 1, no: 0 } });
  });
  it('someone she already remembers things for has said yes', () => expect(mayRemember({ ...d.settings, care: { helped: { walk: { yes: 1, no: 0 } } } })).toBe(true));
  it('offers the person’s own things, and calls their person', () => {
    const e = { ...d, comforts: [comfort('a', 'person', 'Sam', '07700900123'), comfort('b', 'music', 'Clair de Lune'), comfort('c', 'words', 'This will pass')] }, b = beat('hello', e, on, noon, '');
    expect(b.picks[0]).toMatchObject({ label: 'Call Sam', href: 'tel:07700900123', step: { care: 'my:a' } }); expect(b.picks.map((p) => p.label)).toContain('My own words'); expect(b.picks.map((p) => p.label)).not.toContain(CARE.person.label);
    const later = { ...e, settings: { ...e.settings, care: choose(e.settings, on, 'my:a', noon) } }; expect(all({ ...later }, 'hello')).not.toContain('Did talking'); expect(beat('hello', later, on, noon + 31 * 60_000, '').say[1]).toBe('Did talking to Sam help?');
    expect(dueAsk({ ...later, comforts: [] }, on, noon + 31 * 60_000)).toBeNull(); expect(reminders(later, on, 12).map((r) => r.text)).toContain('Call Sam');
  });
  it('answers something written: danger first, honest when lost', () => {
    const a = reply('i want to die', d, on); expect(a.calls!.map((c) => c[0])).toEqual(['tel:116123', 'tel:999', 'sms:85258?&body=SHOUT']);
    const b = reply('what is the capital of france', d, on); expect(b.say[0]).toMatch(/don’t know/); expect(b.picks.length).toBeGreaterThan(1); expect(reply('i feel so lonely', d, on)).toMatchObject({ call: true });
  });
});
