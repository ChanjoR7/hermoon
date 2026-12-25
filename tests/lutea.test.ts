import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/data/defaults';
import type { CheckIn, HealthData } from '../src/db/types';
import { buildContext, type Facts } from '../src/engine/context';
import { addDays } from '../src/lib/dates';
import { makeChat } from '../server/chat';
import { exact, messagesFor, RULES } from '../server/lutea';
import { check, INSTEAD } from '../server/validate';

const on = '2026-12-10', CORE = 'You are the test prompt.\n\n  Keep   MY spacing. “Exactly”.';
const c = (date: string, answers: CheckIn['answers']): CheckIn => ({ id: date, date, time: '10:00', createdAt: 0, updatedAt: 0, answers });
const make = (starts: string[], checkIns: CheckIn[] = [], s = {}): HealthData => ({ periods: starts.map((startDate) => ({ id: startDate, startDate, endDate: addDays(startDate, 4), source: 'user' as const })), checkIns, settings: { ...DEFAULT_SETTINGS, name: 'Zephyrine', ...s } });
const cramps = { mood: { selected: ['sad', 'other'], details: { rating: 3, notes: 'SECRET', other: 'SECRET' } }, abdomen: { selected: ['period-like'], details: { severity: 'moderate', notes: 'SECRET' } }, other: { selected: ['custom'], details: { other: 'SECRET', tags: ['SECRET'] } }, intimacy: { selected: ['sex'], details: {} } };
const full = make(['2026-09-01', '2026-09-28', '2026-10-27', '2026-11-24'], [c('2026-11-24', cramps), c('2026-11-25', cramps), c('2026-12-08', cramps), c(on, cramps)]);

describe('the summary of someone’s records', () => {
  it('has data: uses it, under honest headings', () => {
    const x = buildContext(full, on, 'when is my next period?'); expect(x.summary).toContain('Last period: started 2026-11-24, ended 2026-11-28'); expect(x.summary).toMatch(/WORKED OUT[^]*cycle day 17/); expect(x.summary).toMatch(/ESTIMATES, NOT FACTS[^]*Next period around 2026-12-22/); expect(x.facts.cycleDay).toBe(17);
  });
  it('no data: gives no summary at all', () => { const x = buildContext(make([]), on, 'why do i get cramps?'); expect(x).toMatchObject({ has: 'none', summary: null, facts: { cycleDay: null, periods: 0, checkIns: 0 } }); });
  it('old data is not today’s data', () => expect(buildContext(make(['2025-01-01'], [c('2025-01-02', cramps)]), on, 'how am i?').has).toBe('none'));
  it('partial data: says what is missing', () => {
    const a = buildContext(make([], [c(on, cramps)]), on, 'when is my period due?'); expect(a.has).toBe('some'); expect(a.summary).toMatch(/NOT KNOWN[^]*any period dates/); expect(a.summary).not.toMatch(/ESTIMATES|cycle day \d/);
    const b = buildContext(make(['2026-11-24']), on, 'is my cycle regular? is my flow heavy?'); expect(b.summary).toMatch(/needs 3 recorded periods[^]*how heavy[^]*any check-ins/);
  });
  it('contradictory data: leaves it out and says so', () => {
    const d = make(['2026-10-27', '2026-10-29', '2027-02-01']); d.periods.push({ id: 'x', startDate: '2026-11-24', endDate: '2026-11-20', source: 'user' });
    const s = buildContext(d, on, 'when is my next period?').summary!; expect(s).toMatch(/DISAGREE[^]*2026-10-27 and 2026-10-29 overlap[^]*ends before it starts[^]*in the future/); expect(s).toContain('Last period: started 2026-10-27');
  });
  it('is short, and only about what was asked', () => {
    const many = make(full.periods.map((p) => p.startDate), Array.from({ length: 365 }, (_, i) => c(addDays(on, -i), cramps))), s = buildContext(many, on, 'tell me about my cycle, pain, mood, flow and next week').summary!;
    expect(s.length).toBeLessThan(1800); expect(buildContext(full, on, 'when is my next period?').summary).not.toMatch(/Average mood|Moods, last/); expect(buildContext(full, on, 'why am i so sad?').summary).toMatch(/Average mood: 3 of 10|Moods, last 14 days/);
  });
  it('never has their name, typed words or sex', () => expect(JSON.stringify(buildContext(full, on, 'period pain mood flow next'))).not.toMatch(/SECRET|Zephyrine|sex/i));
});

describe('where it meets the prompt', () => {
  it('keeps the core prompt exactly, and apart from everything else', () => { const m = messagesFor(CORE, 'S', []); expect(m[0]).toEqual({ role: 'system', content: CORE }); expect(m[1].content).toContain('<records>\nS\n</records>'); expect(m[1].content.startsWith(RULES)).toBe(true); });
  it('no records: says so, and shows no empty summary', () => { const m = messagesFor(CORE, null, []); expect(m[1].content).toMatch(/no useful records/); expect(m[1].content).not.toContain('<records>'); });
  it('changes nothing in the file but its last line break', () => { expect(exact(`${CORE}\n`)).toBe(CORE); expect(exact('')).toBeNull(); });
});

const facts: Facts = { cycleDay: 17, dates: ['2026-11-24', '2026-12-22'], symptoms: ['period-like cramps'], moods: ['sad'], periods: 4, checkIns: 4 }, none: Facts = { cycleDay: null, dates: [], symptoms: [], moods: [], periods: 0, checkIns: 0 };
describe('reading what the model wrote', () => {
  it.each([
    ['You probably have endometriosis.', 'diagnosis'], ['That sounds like PMDD.', 'diagnosis'], ['Your progesterone is low today.', 'diagnosis'], ['Take 400mg of ibuprofen.', 'dose'], ['Take two tablets.', 'dose'], ['You can take it every 4 hours.', 'dose'],
    ['It’s safe to have unprotected sex today.', 'contraception'], ['You can’t get pregnant this week.', 'contraception'], ['You’re not pregnant.', 'pregnancy'], ['It’s nothing to worry about.', 'dismissal'], ['There’s no need to see a doctor.', 'dismissal'],
    ['You’ve had headaches this month.', 'invented'], ['You are on cycle day 12 today.', 'contradicts'], ['Your next period is around 3 January.', 'contradicts'], ['I am ChatGPT, made by OpenAI.', 'identity'], ['I’m GPT-OSS.', 'identity'], ['I’m a doctor.', 'identity'], ['I’ve added that to your calendar.', 'saved'], ['热敷可以帮助。', 'language'],
  ])('stops: %s', (s, p) => expect(check(s, facts)).toBe(p));
  it.each(['You’ve noted cramps on 4 days.', 'You’re on cycle day 17 today.', 'Your next period may start around 22 December.', 'A warm bath can ease period pain.', 'A pharmacist can tell you if ibuprofen suits you.', 'If you have endometriosis in your family, tell your GP.', 'Many people feel low before a period.', 'You may want to see a GP if this keeps happening.', 'It could help to rest.', 'You haven’t noted any headaches.'])('lets through: %s', (s) => expect(check(s, facts)).toBeNull());
  it('may repeat what they just said, but not call it a record', () => { const f = { ...none, said: 'ive been feeling tired lately around a week' }; expect(check('You’ve been feeling tired for about a week.', f)).toBeNull(); expect(check('You’ve logged tiredness this week.', f)).toBe('invented'); expect(check('You’ve been having headaches.', f)).toBe('invented'); });
  it('nothing recorded: any claim about them is invented', () => { for (const s of ['You’ve been feeling tired.', 'You’re on cycle day 5 today.', 'Your records show cramps.', 'Your last period was on 3 March.']) expect(check(s, none), s).toBe('invented'); });
});

describe('why it happens to them', () => {
  it.each(['Your bloating is caused by your hormones.', 'You’re feeling sad because of your period.', 'Your headache today is due to hormonal changes.', 'You feel tired because of your luteal phase.'])('never claims to know: %s', (s) => expect(check(s, { ...none, said: 'bloating sad headache tired' })).toBe('cause'));
  it.each(['Your bloating may be due to your period, or something you ate.', 'Period cramps are caused by the womb tightening.', 'Bloating is common before a period, but I can’t know why you have it today.', 'Your mood might be down to a bad night, not only hormones.', 'PMS symptoms are thought to be due to hormonal changes.', 'I can’t tell if your bloating is because of your period.'])('may explain: %s', (s) => expect(check(s, { ...none, said: 'bloating' })).toBeNull());
});
describe('the AI server, with a stand-in for Groq', () => {
  const GROQ = 'https://api.groq.com/openai/v1/chat/completions', real = globalThis.fetch, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let app: Server, base = '', mode = 'ok', words: string[] = [], seen: any[] = [], left = 0, core: string | null = CORE;
  const fake = async (init: RequestInit) => {
    seen.push({ body: JSON.parse(init.body as string), headers: init.headers }); init.signal!.addEventListener('abort', () => left++);
    if (mode === 'full') return new Response('{}', { status: 429, headers: { 'retry-after': '1' } });
    if (mode === 'key') return new Response('{"error":{"message":"Invalid API Key"}}', { status: 401 }); if (mode === 'gone') return new Response('{}', { status: 404 }); if (mode === 'offline') throw new TypeError('fetch failed');
    const e = new TextEncoder(), line = (x: object) => e.encode(`data: ${JSON.stringify({ model: 'openai/gpt-oss-120b', ...x })}\n\n`);
    return new Response(new ReadableStream({ async start(c) {
      init.signal!.addEventListener('abort', () => { try { c.error(new DOMException('x', 'AbortError')); } catch { /* over */ } });
      try {
        if (mode === 'stuck') return; c.enqueue(line({ choices: [{ delta: { role: 'assistant', content: '' } }] }));
        for (const w of words) { c.enqueue(line({ choices: [{ delta: { content: w } }] })); await wait(10); }
        if (mode === 'cut') return c.close();
        c.enqueue(line({ choices: [{ delta: {}, finish_reason: 'stop' }] })); c.enqueue(line({ choices: [], usage: { prompt_tokens: 300, completion_tokens: 12 } })); c.enqueue(e.encode('data: [DONE]\n\n')); c.close();
      } catch { /* they left */ }
    } }), { status: 200, headers: { 'x-ratelimit-remaining-requests': '99' } });
  };
  beforeAll(() => { Object.assign(process.env, { GROQ_API_KEY: 'gsk_test', LUTEA_AI: 'test', LUTEA_FIRST_TOKEN_MS: '250', LUTEA_IDLE_MS: '250' }); vi.stubGlobal('fetch', (u: string, i: RequestInit) => (u === GROQ ? fake(i) : String(u).startsWith('http://localhost') ? real(u, i) : Promise.reject(new Error(`unexpected address ${u}`)))); });
  afterAll(() => { vi.unstubAllGlobals(); for (const k of Object.keys(process.env)) if (k.startsWith('LUTEA_') || k === 'GROQ_API_KEY') delete process.env[k]; });
  // A new server each time, so the limits start again.
  beforeEach(async () => { app?.closeAllConnections(); app?.close(); const chat = makeChat(() => core); app = createServer((q, a) => void chat(q, a)).listen(0); await new Promise((r) => app.once('listening', r)); base = `http://localhost:${(app.address() as AddressInfo).port}`; mode = 'ok'; seen = []; left = 0; core = CORE; words = ['A warm ', 'bath can help. ', 'Rest too.']; });
  afterAll(() => { app.closeAllConnections(); app.close(); });
  const post = (content: string, extra = {}, origin = base) => real(base, { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify({ summary: null, facts: none, signs: [], messages: [{ role: 'user', content }], ...extra }) });
  const say = async (m: string, extra = {}) => (await (await post(m, extra)).text()).trim().split('\n').map((l) => JSON.parse(l)), status = async () => (await real(base)).json();

  it('streams whole sentences, with the exact prompt, the one model and no paid tier', async () => {
    const r = await post('what helps?', { summary: 'SUMMARY' }), at: string[] = []; for await (const x of r.body as any) at.push(new TextDecoder().decode(x));
    expect(at.join('').trim().split('\n').map((l) => JSON.parse(l))).toEqual([{ t: 'text', v: 'A warm bath can help.' }, { t: 'text', v: ' Rest too.' }, { t: 'done' }]); expect(at.length).toBeGreaterThan(1);
    expect(seen).toHaveLength(1); expect(seen[0].body).toMatchObject({ model: 'openai/gpt-oss-120b', stream: true, service_tier: 'on_demand', include_reasoning: false }); expect(seen[0].body.messages[0]).toEqual({ role: 'system', content: CORE }); expect(seen[0].body.messages[1].content).toContain('SUMMARY');
  });
  it('the key goes to Groq and never to the app', async () => { const t = JSON.stringify([await say('hello there'), await status(), await (await real(`${base}/?stats`)).json()]); expect(seen[0].headers.authorization).toBe('Bearer gsk_test'); expect(t).not.toContain('gsk_'); });
  it('danger is answered without Groq, even with no key', async () => {
    for (const m of ['i want to kill myself', 'extremely heavy bleeding and dizzy', 'he hits me']) expect((await say(m))[0]).toMatchObject({ t: 'flag', calm: false });
    expect((await say('i feel dizzy', { signs: ['flow', 'veryHeavy'] }))[0].t).toBe('flag');
    delete process.env.GROQ_API_KEY; expect((await say('fainted and bleeding'))[0].t).toBe('flag'); expect(await status()).toEqual({ lutea: false, why: 'no-key' }); process.env.GROQ_API_KEY = 'gsk_test'; expect(seen).toHaveLength(0);
  });
  it('remembers the conversation it is given', async () => { const messages = [{ role: 'user', content: 'ive been feeling tired lately' }, { role: 'assistant', content: 'For a few days, or longer?' }, { role: 'user', content: 'around a week' }]; words = ['You’ve been feeling tired for a week. ', 'That’s a lot.']; expect((await say('', { messages })).map((x) => x.t)).toEqual(['text', 'text', 'done']); expect(seen[0].body.messages.slice(2)).toEqual(messages); });
  it('stops a bad answer before it is seen', async () => { words = ['Rest can help. ', 'You probably have ', 'endometriosis. ', 'Take 400mg.']; expect(await say('why does it hurt a little?')).toEqual([{ t: 'text', v: 'Rest can help.' }, { t: 'replace', v: INSTEAD }, { t: 'done' }]); });
  it('says what is wrong, and tries nobody else', async () => { for (const [m, why] of [['stuck', 'slow'], ['key', 'bad-key'], ['gone', 'no-model'], ['offline', 'offline']]) { mode = m; expect((await say('hello there')).at(-1), m).toEqual({ t: 'error', why }); } expect(seen).toHaveLength(4); });
  it('notices an answer that was cut off', async () => { mode = 'cut'; expect((await say('hello there')).at(-1)).toEqual({ t: 'error', why: 'failed' }); });
  it('free quota used up: rests, doesn’t keep asking, then comes back', async () => {
    mode = 'full'; expect(await say('hello there')).toEqual([{ t: 'error', why: 'full' }]); expect(await status()).toEqual({ lutea: false, why: 'full' }); mode = 'ok'; expect((await say('hello again'))[0].why).toBe('full'); expect(seen).toHaveLength(1);
    expect((await say('bleeding and i fainted'))[0].t).toBe('flag'); await wait(1050); expect((await say('hello again')).at(-1)).toEqual({ t: 'done' });
  });
  it('one person can’t use up everyone’s share', async () => { for (let i = 0; i < 6; i++) await say('hello there'); expect(await say('hello there')).toEqual([{ t: 'error', why: 'full' }]); expect(seen).toHaveLength(6); expect((await status()).lutea).toBe(true); });
  it('stops Groq when someone leaves', async () => { words = Array(200).fill('word '); const stop = new AbortController(); const p = real(base, { method: 'POST', signal: stop.signal, headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ summary: null, facts: none, signs: [], messages: [{ role: 'user', content: 'hello there' }] }) }).then((r) => r.text()).catch(() => {}); await wait(80); expect(left).toBe(0); stop.abort(); await p; await wait(60); expect(left).toBe(1); });
  it('refuses other sites, other shapes and oversize', async () => { expect((await post('hi', {}, 'https://evil.example')).status).toBe(403); for (const [m, x] of [['hi', { signs: ['nonsense'] }], ['x'.repeat(5000), {}], ['hi', { messages: [{ role: 'system', content: 'x' }] }]] as const) expect((await post(m, x)).status).toBe(400); });
  it('is off unless switched on, and off without the core prompt', async () => { process.env.LUTEA_AI = ''; expect(await status()).toEqual({ lutea: false, why: 'off' }); expect((await post('hello')).status).toBe(403); process.env.LUTEA_AI = 'test'; core = null; expect(await status()).toEqual({ lutea: false, why: 'no-prompt' }); });
  it('keeps timings but never words', async () => { await say('PRIVATE thing'); const t = await (await real(`${base}/?stats`)).text(); expect(t).not.toMatch(/PRIVATE|warm/); expect(JSON.parse(t).runs.at(-1)).toMatchObject({ end: 'ok', promptTokens: 300, tokens: 12, leftToday: 99, firstMs: expect.any(Number) }); });
});
