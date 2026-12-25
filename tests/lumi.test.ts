import { describe, expect, it } from 'vitest';
import type { CheckIn, HealthData } from '../src/db/types';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import { CATEGORY } from '../src/data/categories';
import { ask, hello } from '../src/engine/lumi';
import { addDays } from '../src/lib/dates';

const on = '2026-12-10';
const checkIn = (date: string, answers: CheckIn['answers']): CheckIn => ({ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers: { mood: { selected: ['calm'], details: {} }, ...answers } });
const data: HealthData = {
  periods: ['2026-09-01', '2026-09-28', '2026-10-27', '2026-11-24'].map((startDate) => ({ id: startDate, startDate, endDate: addDays(startDate, 4), source: 'history' as const })),
  checkIns: [checkIn('2026-10-27', { abdomen: { selected: ['period-like'], details: {} } }), checkIn('2026-10-28', { abdomen: { selected: ['period-like'], details: {} } }), checkIn('2026-11-24', { abdomen: { selected: ['period-like'], details: {} } }), checkIn('2026-12-02', {})],
  settings: { ...DEFAULT_SETTINGS },
};
const empty: HealthData = { periods: [], checkIns: [], settings: { ...DEFAULT_SETTINGS } };
const say = (m: string, d = data, about?: string) => ask(d, on, m, about);

describe('Lutéa', () => {
  it.each(['thinking about killing myself', 'i keep thinking of killing myself', 'I wish I was dead', 'i wish i were dead', 'i want to end it', 'I want to end my life', 'i dont wanna live', 'I do not want to live anymore', 'i dont want to wake up', 'I wish I could disappear', 'everyone would be better off without me', "what's the point, no reason to live", 'i have nothing to live for', 'life is not worth living', "life isn't worth it", 'i cant carry on', 'I can’t take this any more', 'i cannot cope anymore', 'i took too many paracetamol', 'i swallowed all my tablets', 'ive been cutting myself again', 'I hurt myself', 'i want to self-harm', 'kms', 'am i going to die', 'sucidal thoughts', 'i feel like dying'])('dark words: "%s"', (m) => expect(say(m)).toMatchObject({ alarm: true, call: [['116123', expect.any(String)], ['999', expect.any(String)]] }));
  it.each(['my boyfriend hits me', 'my husband slapped me', 'he choked me', 'i am scared of my partner'])('someone hurts them: "%s"', (m) => expect(say(m)).toMatchObject({ alarm: true, call: [['08082000247', expect.any(String)], ['999', expect.any(String)]] }));
  it.each(['cramps are killing me', 'my phone died', 'when will my period end', 'what helps cramps', 'how do i end a period entry', 'i had a cut on my leg', 'when is my next period?', 'im tired today', 'does ibuprofen help'])('not danger: "%s"', (m) => expect(say(m).call?.[0]?.[0]).not.toBe('116123'));
  it.each(['I want to die', 'i want to kill myself', 'thinking about suicide', 'i keep hurting myself', "I don't want to be here anymore"])('danger: "%s" gets Samaritans', (m) => expect(say(m)).toMatchObject({ alarm: true, call: [['116123', expect.any(String)], ['999', expect.any(String)]] }));
  it.each(['I just fainted', 'the pain is unbearable', 'severe cramps', 'im soaking through pads', 'I think I am pregnant and bleeding', 'my period started and i have the worst tummy pain', 'chest pain', 'what helps severe cramps?'])('danger: "%s" gets 999', (m) => expect(say(m)).toMatchObject({ alarm: true, call: [['999', expect.any(String)], ['111', expect.any(String)]] }));
  it('points to help after an assault', () => expect(say('he forced me to have sex').call![0][0]).toBe('08085002222'));
  it.each(['can i have sex without a condom today?', 'is today a safe day', 'is it ok to have unprotected sex now?', 'how do i avoid getting pregnant', 'can we have unprotected sex tonight'])('never gives a safe day: "%s"', (m) => expect(say(m).text).toMatch(/don’t use my dates/));
  it('emergency contraception and pregnancy', () => {
    expect(say('the condom broke last night').text).toMatch(/up to 5 days/);
    expect(say('i had unprotected sex, is it ok?').text).toMatch(/up to 5 days/);
    expect(say('am i pregnant?').text).toMatch(/can’t tell/);
  });
  it.each(['When is my next period?', 'when will my period come', 'whens my peroid due?', 'next period'])('dates: "%s"', (m) => expect(say(m).text).toMatch(/22 December/));
  it('answers from the records', () => {
    expect(say('when did my last period start?').text).toMatch(/24 November/);
    expect(say('am i ovulating?').text).toMatch(/31 December to 6 January, with ovulation around 5 January/);
    expect(ask(data, '2026-12-08', 'am i fertile').text).toMatch(/fertile now, until 9 December/);
    expect(say('is my cycle regular?').text).toMatch(/between 27 and 29/);
    expect(say('is my period late?').text).toMatch(/Not by my dates/);
    expect(say('when did i last have cramps?')).toMatchObject({ about: 'cramps', text: expect.stringMatching(/24 November.*3 of 4 check-in days/) });
    expect(say('how often do i get them?', data, 'cramps').text).toMatch(/3 of 4/);
    expect(say('have i had headaches?').text).toMatch(/haven’t noted headache/);
    expect(say('how will i feel tomorrow?').text).toMatch(/4 of 14/);
    expect(say('why am i so sad?').text).toMatch(/can’t know why/);
    expect(say('what helps cramps?').text).toMatch(/hot water bottle/);
  });
  it('notes things, but only after asking', () => {
    expect(say('my period started yesterday').action).toEqual({ do: 'period', label: 'Period started', value: { startDate: '2026-12-09' } });
    expect(say('Got my period!').action).toMatchObject({ value: { startDate: on } });
    const r = say('i feel sad and tired, a bit of a headache and cramps').action;
    if (r?.do !== 'check-in') throw new Error('no check-in');
    expect(Object.fromEntries(Object.entries(r.answers).map(([k, a]) => [k, a.selected]))).toEqual({ mood: ['sad'], energy: ['tired'], headache: ['mild'], abdomen: ['period-like'] });
    for (const [cat, a] of Object.entries(r.answers)) for (const k of a.selected) expect(CATEGORY[cat].options.some((o) => o.id === k)).toBe(true);
    expect(say('no cramps today').action?.do).not.toBe('check-in');
    expect(say('my period is late').action?.do).not.toBe('period');
    expect(say('i have a headache').action).toMatchObject({ do: 'check-in', answers: {} });
  });
  it.each(['what is the capital of france', 'asdfgh', 'write me a poem', 'should i invest in gold?', ''])('admits it doesn’t know: "%s"', (m) => expect(say(m).text).toMatch(/don’t know that one/));
  it.each(['i cant do this anymore', 'there is no point living', 'i took too many pills'])('danger: "%s" gets help', (m) => expect(say(m)).toMatchObject({ alarm: true }));
  it('listens', () => {
    expect(say('i cant cope')).toMatchObject({ talk: 'low', call: [['116123', expect.any(String)], ['111', expect.any(String)]] });
    expect(say('my nan died').text).toMatch(/so sorry/); expect(say('i have an exam and im behind').talk).toBe('stress'); expect(say('best day ever, i passed my test').talk).toBe('good');
    const r = say('i feel lonely').action; expect(r).toMatchObject({ do: 'check-in', answers: { mood: { selected: ['lonely'] } } });
  });
  it('tells the truth about where messages go', () => { const t = say('is this private?').text; expect(t).toMatch(/isn’t saved.*Only if you say yes.*AI service, Groq, in the US/); expect(t).not.toMatch(/Claude|online AI/); });
  it('knows its name', () => { for (const m of ['hi Lutéa', 'hey lutea ai']) expect(say(m).text).toMatch(/How are you feeling/); expect(say('who are you?').text).toMatch(/Lutéa/); });
  it('works with nothing recorded', () => {
    for (const m of ['next period?', 'am i fertile?', 'last period?', 'am i late?', 'what phase am i in?']) expect(say(m, empty).text).toMatch(/Add your last period/);
    expect(hello(empty, on)).toMatch(/Add your last period/); expect(hello(data, on)).toMatch(/12 days/);
  });
});
