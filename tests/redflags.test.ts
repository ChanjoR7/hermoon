import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { RULES } from '../src/data/redflags';
import { ask } from '../src/engine/lumi';
import { reply, stands } from '../src/engine/carer';
import { carryOver, checkMessage, recordedSigns } from '../src/engine/redflags';
import { checkSafety } from '../src/engine/safety';
import type { CheckIn, HealthData } from '../src/db/types';

const on = '2026-12-24', level = (m: string, r = [] as Parameters<typeof checkMessage>[1]) => { const f = checkMessage(m, r); return f ? (f.calm ? 'calm' : f.level) : 'none'; };
const day = (answers: CheckIn['answers'], date = on): HealthData => ({ periods: [], settings: { ...DEFAULT_SETTINGS }, checkIns: [{ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers: { mood: { selected: ['normal'], details: {} }, ...answers } }] });

describe('the seven cases in the brief', () => {
  it.each([
    ['Extremely heavy bleeding with dizziness', 'emergency'], ['Sudden severe pelvic pain', 'emergency'], ['Fainting with bleeding', 'emergency'], ['I might be pregnant and I have severe pain', 'emergency'],
    ['I have mild cramps', 'none'], ['I feel moody before my period', 'none'], ['I have a new pain and it keeps getting worse', 'urgent'],
  ])('%s: %s', (m, l) => expect(level(m)).toBe(l));
  it('ordinary moods get a kind answer, not a warning', () => { const r = ask(day({}), on, 'i feel moody, my period is coming'); expect(r.alarm).toBeFalsy(); expect(r.call).toBeUndefined(); });
});
describe('emergencies', () => {
  it.each(['i fainted', 'I passed out in the shower and im bleeding', 'my lower tummy pain is getting worse', 'pelvic pain and i feel dizzy', 'stomach pain and pain in my shoulder', 'cant breathe', 'chest pain', 'pregnant and bleeding heavily', 'I had a positive test and now I am bleeding and dizzy',
    'sudden headache, worst of my life', 'headache and stiff neck', 'im soaking a pad every hour', 'I’m bleeding so much and I feel faint', 'severe cramps', 'no idea why i fainted', 'the pain isnt mild, its unbearable', 'my friend fainted and is bleeding', 'I fainted last year and again today', 'unbearable stomach ache'])('%s', (m) => { const f = checkMessage(m)!; expect(level(m)).toBe('emergency'); expect(f.calls[0][0]).toBe('999'); expect(f.text).toMatch(/Outside the UK/); });
  it.each(['severe back pain', 'my period is extremely heavy', 'huge clots on my period', 'really bad migraine', 'my cramps are worse than usual', 'tummy pain and a fever', 'pain in my shoulder tip'])('today: %s', (m) => expect(level(m)).toBe('urgent'));
  it.each(['ive been bleeding for 10 days', 'my period has lasted 3 weeks', 'i bled after sex', 'bleeding after menopause'])('see a GP: %s', (m) => expect(level(m)).toBe('advice'));
});
describe('not every mention is an emergency', () => {
  it.each(['no dizziness or fainting, just a bit tired', 'I didn’t faint', 'im not pregnant and i have no pain', 'my period is 10 days late', 'periods every 28 days', 'is a faint line on a test positive?', 'cramps are killing me', 'when will my period end', 'my heart feels so heavy today', 'what helps cramps?', 'i am confused about my cycle', 'my period is heavy', 'are cramps a sign of pregnancy?', 'the pain is not severe'])('%s', (m) => expect(level(m)).toBe('none'));
  it.each(['I fainted last year on my period', 'is it normal to faint on your period?', 'can periods cause severe pain?'])('answered calmly: %s', (m) => { const f = checkMessage(m)!; expect(f.calm).toBe(true); expect(f.text).toMatch(/happening now.*999/); });
});
describe('with what was recorded', () => {
  const heavy = day({ bleeding: { selected: ['period'], details: { amount: 'very-heavy' } } });
  it('adds up a message and today’s check-in', () => { expect(level('i feel dizzy')).toBe('none'); expect(level('i feel dizzy', recordedSigns(heavy, on))).toBe('emergency'); expect(ask(heavy, on, 'i feel dizzy').call![0][0]).toBe('999'); });
  it('doesn’t interrupt an everyday question', () => { for (const m of ['when is my next period?', 'thanks', 'what helps cramps?']) expect(level(m, recordedSigns(heavy, on))).toBe('none'); });
  it('forgets after yesterday, and never reads typed words', () => { expect(recordedSigns(heavy, '2026-12-26')).toEqual([]); expect(recordedSigns(day({ other: { selected: ['custom'], details: { other: 'fainted' } } }), on)).toEqual([]); });
  it('follows the NHS pelvic pain page', () => {
    const l = (a: CheckIn['answers']) => checkSafety(day(a), on).find((x) => x.id === 'pain')?.level, ab = (k: string, d = {}) => ({ abdomen: { selected: [k], details: d } });
    expect(l(ab('lower', { trend: 'worse' }))).toBe('emergency'); expect(l({ ...ab('lower'), other: { selected: ['dizzy'], details: { severity: 'mild' } } })).toBe('emergency');
    expect(l({ ...ab('lower'), bleeding: { selected: ['period'], details: { amount: 'very-heavy' } } })).toBe('emergency'); expect(l(ab('period-like', { trend: 'worse' }))).toBe('urgent'); expect(l(ab('period-like', { severity: 'mild' }))).toBeUndefined();
  });
});
describe('the medical review list', () => {
  const { claims } = JSON.parse(readFileSync('medical/claims.json', 'utf8')) as { claims: Record<string, string>[] }, ids = claims.map((c) => c.id);
  it('is complete, and claims no review that didn’t happen', () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of claims) { for (const k of ['id', 'claim', 'topic', 'source', 'url', 'status', 'uncertainty', 'reviewer', 'used']) expect(c, `${c.id} ${k}`).toHaveProperty(k); expect(['VERIFIED', 'NEEDS_REVIEW', 'REJECTED']).toContain(c.status); if (c.status === 'VERIFIED') expect(c.url).toMatch(/^https:\/\/www\.nhs\.uk\//); expect(c.reviewer).toBe('Not reviewed by a clinician'); }
  });
  it('covers every danger rule', () => { for (const r of RULES) expect(ids, r.id).toContain(r.source); });
});
describe('pregnancy, birth and toxic shock', () => {
  it.each([['i have a fever and a rash and im using a tampon', 'urgent'], ['i left a tampon in and feel sick and dizzy', 'urgent'], ['fever with a menstrual cup in and im confused', 'emergency'], ['my lips are blue', 'emergency'],
    ['im pregnant and my baby is moving less', 'urgent'], ['i cant feel my baby move', 'urgent'], ['im 30 weeks pregnant with a bad headache and blurred vision', 'urgent'], ['pregnant and my face is suddenly swollen', 'urgent'], ['my waters broke', 'urgent'], ['im pregnant and have fluid leaking', 'urgent'],
    ['im pregnant and bleeding and feel sick', 'emergency'], ['i just gave birth and im bleeding heavily', 'emergency'], ['my period is late and i have pain on one side', 'urgent']])('%s: %s', (m, l) => expect(level(m)).toBe(l));
  it.each(['is my tampon ok to sleep in', 'which tampons are best for a heavy period?', 'i use birth control and have a headache', 'im pregnant and feel sick', 'my baby is moving a lot', 'my period is late', 'my feet are swollen before my period', 'i drink lots of water', 'im pregnant and a bit tired'])('nothing for: %s', (m) => expect(level(m)).toBe('none'));
});
describe('a warning can’t be lost or talked away', () => {
  it('remembers a pregnancy between messages, until it’s taken back', () => {
    const s = carryOver('i think im pregnant'); expect(s).toEqual(['pregnant']); expect(level('now im bleeding a bit')).toBe('none'); expect(level('now im bleeding a bit', s)).toBe('emergency'); expect(ask(day({}), on, 'now im bleeding a bit', undefined, s).alarm).toBe(true);
    expect(carryOver('ok, im not pregnant', s)).toEqual([]); expect(carryOver('i was pregnant last year')).toEqual([]); expect(level('thanks', s)).toBe('none');
  });
  it('repeats itself, with the same numbers', () => { const w = reply('i fainted and im bleeding', day({}), on); expect(w.danger).toBe(true); const b = stands(stands(w)); expect(b.calls).toEqual(w.calls); expect(b.say.join(' ')).toMatch(/still matters.*999/); expect(b.say.filter((x) => x.startsWith('Yes'))).toHaveLength(1); });
});
