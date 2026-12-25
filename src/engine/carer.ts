/**
 * Lutéa, the womb, as a carer. She reads today's check-in, suggests something small, asks later whether it helped,
 * says what's likely next, and keeps today's reminders. Everything is worked out on this phone from the person's own records.
 *
 * She only ever suggests everyday comforts from the NHS (nhs.uk, read December 2026): period-pain, headaches, feeling-sick-nausea,
 * bloating, breast-pain, insomnia, tiredness-and-fatigue, low mood, and "Breathing exercises for stress".
 * Things the person saved themselves (`data.comforts`) come first when they fit. She never reads the journal.
 * No medicines, no diagnosis. Anything that may need a doctor belongs to the safety rules, and she stays quiet beside those.
 */
import type { CategoryAnswer, Comfort, HealthData, Settings } from '../db/types';
import { addDays, diffDays, listText, plural, type ISODate } from '../lib/dates';
import { currentPeriod, flowByDay } from './cycle';
import { digestDay, recordedDays, type DayDigest } from './digest';
import { forecast } from './forecast';
import type { Sign } from '../data/redflags.ts';
import { sayWeek } from './trends';
import { ask as answer, type Action, type Reply } from './lumi';
import { estimatePhase } from './phase';
import { predict } from './predict';
import { hardStretch, HOW, knows, letter, logTest, pairFor, readyNow, TRIES, troubleName, troubles, turnOf, verdict, when, WHO, type Who } from './powers';
import { heard, voice, type Topic } from './voice';

export type Care = 'warm' | 'bath' | 'walk' | 'rest' | 'water' | 'breathe' | 'person' | 'early' | 'small' | 'air' | 'screen' | 'soft' | 'love' | 'pack';
/** `label` is the button and the reminder, `name` fits in "… has helped you", `ask` is asked later. */
export const CARE: Record<Care, { label: string; name: string; ask: string }> = {
  warm: { label: 'Something warm on my tummy', name: 'Warmth', ask: 'Did the warmth help?' },
  bath: { label: 'A warm bath or shower', name: 'A warm bath', ask: 'Did the bath help?' },
  walk: { label: 'A gentle walk', name: 'Walking', ask: 'Did the walk help?' },
  rest: { label: 'Lie down for a bit', name: 'Resting', ask: 'Did the rest help?' },
  water: { label: 'Drink some water', name: 'Water', ask: 'Did the water help?' },
  breathe: { label: 'Breathe with me', name: 'Breathing', ask: 'Did breathing help?' },
  person: { label: 'Talk to someone I trust', name: 'Talking', ask: 'Did talking help?' },
  early: { label: 'An early night', name: 'An early night', ask: 'Did the early night help?' },
  small: { label: 'Small, simple meals', name: 'Eating small', ask: 'Did small meals help?' },
  air: { label: 'Some fresh air', name: 'Fresh air', ask: 'Did the fresh air help?' },
  screen: { label: 'No screens before bed', name: 'No screens', ask: 'Did less screen time help?' },
  soft: { label: 'A soft, comfy bra', name: 'A soft bra', ask: 'Did the soft bra help?' },
  love: { label: 'One thing I love', name: 'Doing what you love', ask: 'Did that feel good?' },
  pack: { label: 'Pack what I need', name: 'Packing', ask: '' },
};

// ---------- this person's own comforts ----------
/** One of hers, or one the person saved, as `my:` and its id. */
export type CareId = Care | `my:${string}`;
export interface Idea { label: string; name: string; ask: string; phone?: string }
const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
export const myId = (c: Comfort) => `my:${c.id}` as const;
/** What an id stands for. Null when it was one of the person's own and has been deleted. */
export function ideaOf(data: HealthData, id: string): Idea | null {
  if (Object.hasOwn(CARE, id)) return CARE[id as Care];
  const c = id.startsWith('my:') ? data.comforts?.find((x) => x.id === id.slice(3)) : undefined; if (!c || c.kind === 'words') return null;
  const t = cut(c.text, 26);
  if (c.kind === 'person') return { label: `${c.phone ? 'Call' : 'Talk to'} ${t}`, name: `Talking to ${t}`, ask: `Did talking to ${t} help?`, phone: c.phone };
  return { label: c.kind === 'music' ? `Listen: ${t}` : t, name: `“${t}”`, ask: `Did “${t}” help?` };
}

// ---------- what today asks for ----------
export interface Need { id: string; topic: Topic; look: string; care: Care[]; mine: Comfort['kind'][]; low?: boolean; mode: Mode; /** For something that has no wording of its own. */ say?: string }
/** How she talks about it. */
type Mode = 'low' | 'lonely' | 'stress' | 'sore' | 'tired' | 'good' | 'okay';
const SORE = ['abdomen:period-like', 'abdomen:general', 'abdomen:lower', 'abdomen:left', 'abdomen:right', 'abdomen:back', 'skin:back'];
const SAD = ['low', 'sad', 'lonely'], TENSE = ['stressed', 'anxious'], WORN = ['energy:tired', 'energy:fatigued', 'energy:weak', 'energy:insomnia'];
/** What she answers to, most pressing first. */
export const NEEDS: (Need & { from?: string[]; moods?: string[] })[] = [
  { id: 'cramps', topic: 'cramps', from: SORE, look: 'sensitive', care: ['warm', 'bath', 'walk'], mine: ['do', 'music', 'food'], mode: 'sore' },
  { id: 'lonely', topic: 'lonely', moods: ['lonely'], look: 'calm', care: ['person', 'air', 'breathe'], mine: ['person', 'music', 'do'], low: true, mode: 'lonely' },
  { id: 'low', topic: 'low', moods: ['low', 'sad'], look: 'calm', care: ['person', 'breathe', 'walk'], mine: ['person', 'music', 'do'], low: true, mode: 'low' },
  { id: 'stress', topic: 'stress', moods: TENSE, look: 'calm', care: ['breathe', 'walk', 'person'], mine: ['music', 'do', 'person'], low: true, mode: 'stress' },
  { id: 'headache', topic: 'headache', from: ['headache'], look: 'sensitive', care: ['water', 'rest', 'screen'], mine: [], mode: 'sore' },
  { id: 'nausea', topic: 'nausea', from: ['digestion:nausea'], look: 'sensitive', care: ['air', 'water', 'small'], mine: [], mode: 'sore' },
  { id: 'sleep', topic: 'sleep', from: ['energy:insomnia'], look: 'sleepy', care: ['screen', 'breathe', 'bath'], mine: ['music'], mode: 'tired' },
  { id: 'tired', topic: 'tired', from: ['energy:tired', 'energy:fatigued', 'energy:weak'], moods: ['exhausted'], look: 'sleepy', care: ['early', 'rest', 'walk'], mine: ['music', 'food'], mode: 'tired' },
  { id: 'bloating', topic: 'bloating', from: ['digestion:bloating'], look: 'sensitive', care: ['walk', 'small', 'warm'], mine: ['do'], mode: 'sore' },
  { id: 'breast', topic: 'breast', from: ['breast:tender', 'breast:swelling', 'breast:sensitive'], look: 'sensitive', care: ['soft', 'bath', 'rest'], mine: ['do'], mode: 'sore' },
  { id: 'edge', topic: 'edge', moods: ['irritable', 'frustrated', 'emotional', 'sensitive'], look: 'calm', care: ['breathe', 'walk', 'love'], mine: ['music', 'do', 'food'], mode: 'stress' },
];
const GOOD: Need = { id: 'good', topic: 'good', look: 'happy', care: ['love', 'walk', 'water'], mine: ['music', 'do'], mode: 'good' };
const OKAY: Need = { id: 'okay', topic: 'okay', look: 'happy', care: ['water', 'walk', 'love'], mine: ['do', 'music'], mode: 'okay' };

const isLow = (d: DayDigest) => d.moods.some((m) => SAD.includes(m)) || (d.moodRating ?? 10) <= 3;
/** A day with a low, lonely, stressed or anxious feeling, or a rating of 3 or less. */
export const isHard = (d: DayDigest) => isLow(d) || d.moods.some((m) => TENSE.includes(m));

/** What today's check-in asks for, reading mood, body and rating together. Null until there is one. */
export function needOf(data: HealthData, on: ISODate): Need | null {
  const d = digestDay(data.checkIns, on); if (!d.checkIns.length) return null;
  const body = (ids: string[]) => ids.some((f) => d.symptoms.some((s) => s.id === f)), feels = (ms: string[]) => ms.some((m) => d.moods.includes(m)), low = isLow(d);
  if (body(SORE) && low) return { id: 'sorelow', topic: 'sorelow', look: 'calm', care: ['warm', 'person', 'breathe'], mine: ['person', 'do', 'music', 'food'], low: true, mode: 'low' };
  if (body(SORE) && (d.moodRating ?? 0) >= 7 && feels(['happy', 'calm', 'energetic'])) return { ...NEEDS[0], topic: 'bright' };
  if (feels(TENSE) && !low && (body(WORN) || feels(['exhausted']))) return { id: 'worn', topic: 'worn', look: 'calm', care: ['breathe', 'early', 'person'], mine: ['music', 'do', 'person'], low: true, mode: 'stress' };
  const hit = NEEDS.find((n) => (n.from && body(n.from)) || (n.moods && feels(n.moods)));
  // A very low rating counts, whatever else was picked.
  if (low && !hit?.low) return NEEDS.find((n) => n.id === 'low')!;
  if (hit) return hit;
  if (d.symptoms.length) return { ...OKAY, id: 'noted', say: `I’ve noted ${d.symptoms[0].label}. If it worries you, a pharmacist or 111 can help.`, look: 'calm', care: ['rest', 'water'], mode: 'sore' };
  return feels(['energetic']) ? { ...GOOD, topic: 'energetic' } : feels(['happy', 'calm']) ? GOOD : OKAY;
}
/** Three or more hard days among the last five recorded, all within ten days, the latest one included. */
export function hardRun(data: HealthData, on: ISODate): boolean {
  const last = recordedDays(data.checkIns).filter((d) => d <= on && diffDays(d, on) < 10).slice(-5).map((d) => isHard(digestDay(data.checkIns, d)));
  return !!last.at(-1) && last.filter(Boolean).length >= 3;
}

/** A careful word about the cycle. Only when a period is recorded, or two real cycles say one may be near, and never as the reason. */
function cycleWord(data: HealthData, on: ISODate, need: Need): string | null {
  if (!['sore', 'low', 'stress', 'tired'].includes(need.mode)) return null;
  const p = estimatePhase(data, on), guess = predict(data, on), now = currentPeriod(data.periods, on);
  if (p.confidence === 'recorded' && now) return need.mode === 'sore' || need.mode === 'tired' ? `It’s day ${diffDays(now.startDate, on) + 1} of your period, too.` : null;
  if (p.phase === 'Premenstrual' && (guess?.learned ?? 0) >= 2) return 'Going by your dates, your period may be close. Some people feel like this then.';
  return null;
}

// ---------- what she remembers ----------
export type CareNotes = NonNullable<Settings['care']>;
const ASK_AFTER = 30 * 60_000;
const notes = (s: Settings): CareNotes => s.care ?? { helped: {} };
/** Whether she may remember what helped. Null until she has asked. Someone she already remembered things for has said yes. */
export const mayRemember = (s: Settings): boolean | null => s.memory ?? (Object.keys(notes(s).helped).length ? true : null);
const past = (s: Settings, id: string) => (mayRemember(s) ? notes(s).helped[id] : undefined);
const score = (s: Settings, id: string) => { const h = past(s, id); return h ? (h.yes - h.no) / (h.yes + h.no + 1) : 0; };
/** Things that helped before come first, and things that didn't come last. */
export const sortCare = <T extends CareId>(s: Settings, ids: T[]) => ids.map((id, i) => ({ id, i })).sort((a, b) => score(s, b.id) - score(s, a.id) || a.i - b.i).map((x) => x.id);
export const proven = <T extends CareId>(s: Settings, ids: T[]) => ids.find((id) => { const h = past(s, id); return h && h.yes >= 2 && h.yes > h.no; });
/** The thing she should ask about now, if enough time has gone by. Forgotten after a day, or once it's deleted. */
export function dueAsk(data: HealthData, on: ISODate, now: number): CareId | null {
  const w = notes(data.settings).waiting; return w && ideaOf(data, w.id)?.ask && now - w.at >= ASK_AFTER && diffDays(w.date, on) <= 1 ? (w.id as CareId) : null;
}
const planOf = (s: Settings, on: ISODate) => { const p = notes(s).plan; return p?.date === on ? p : { date: on, items: [], done: [] }; };
export function choose(s: Settings, on: ISODate, id: CareId, now: number): CareNotes {
  const p = planOf(s, on), asks = id.startsWith('my:') || !!CARE[id as Care].ask;
  return { ...notes(s), plan: { ...p, items: [...new Set([...p.items, id])], done: p.done.filter((x) => x !== id) }, ...(asks && { waiting: { id, date: on, at: now } }) };
}
/** Closes the question. Whether it helped is only kept when the person has agreed to that. */
export function answered(s: Settings, on: ISODate, id: CareId, yes: boolean): CareNotes {
  const { waiting: _, ...c } = notes(s), h = c.helped[id] ?? { yes: 0, no: 0 }, p = planOf(s, on);
  return { ...c, ...(c.test && { test: logTest(c.test, on, id, yes) }), ...(mayRemember(s) && { helped: { ...c.helped, [id]: { yes: h.yes + +yes, no: h.no + +!yes } } }), plan: { ...p, done: p.items.includes(id) ? [...new Set([...p.done, id])] : p.done } };
}
export function tick(s: Settings, on: ISODate, id: string): CareNotes {
  const p = planOf(s, on);
  return { ...notes(s), plan: { ...p, done: p.done.includes(id) ? p.done.filter((x) => x !== id) : [...p.done, id] } };
}
export const spoke = (s: Settings, ids: string[]): CareNotes => ({ ...notes(s), said: heard(notes(s).said ?? [], ids) });
/** Everything they've said did or didn't help, best first, once it has been asked about twice. */
export function helpedRows(data: HealthData) {
  return Object.entries(notes(data.settings).helped).flatMap(([id, h]) => { const i = ideaOf(data, id), of = h.yes + h.no; return i && of >= 2 ? [{ id, name: cap(i.name), yes: h.yes, of }] : []; }).sort((a, b) => b.yes / b.of - a.yes / a.of || b.of - a.of).slice(0, 6);
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const forgetHelped = (s: Settings): CareNotes => { const { waiting: _, test: __, ...c } = notes(s); return { ...c, helped: {} }; };

// ---------- what's coming ----------
export interface Ahead { short: string; say: string; pack: boolean }
/** Her next guess: the period first, then what the forecast expects tomorrow. Only what the forecast has earned the right to say. */
export function ahead(data: HealthData, on: ISODate): Ahead | null {
  const p = predict(data, on), now = currentPeriod(data.periods, on), left = p && !p.late ? diffDays(on, p.next) : null, f = forecast(data, on);
  const t = f.state === 'ready' ? f.week.find((d) => d.date === addDays(on, 1)) : undefined, likely = t?.likely.slice(0, 2).join(' and ');
  if (!(now && !now.endDate) && left !== null && left <= 3) return { pack: true, short: left <= 0 ? 'It could be today. Got what you need?' : 'Period soon. Got what you need?', say: `Your period could start ${left <= 0 ? 'today' : left === 1 ? 'tomorrow' : `in about ${left} days`}.${likely ? ` Tomorrow may bring ${likely}.` : ''}` };
  if (likely) return { pack: false, short: `Tomorrow may bring ${t!.likely[0]}.`, say: `Tomorrow may bring ${likely}. It’s only a guess from your past cycles, but let’s be ready.` };
  if (p?.late) return { pack: false, short: 'I’m running a bit late.', say: `I’m ${plural(p.late, 'day')} later than I expected. That happens for lots of reasons.` };
  if (left !== null) return { pack: false, short: `Next period in about ${plural(left, 'day')}.`, say: `Nothing stands out for tomorrow. Your next period should be in about ${plural(left, 'day')}.` };
  return null;
}

// ---------- today's reminders ----------
export interface Reminder { id: string; text: string; done: boolean; go?: 'check-in' | 'period' }
export function reminders(data: HealthData, on: ISODate, hour: number): Reminder[] {
  const p = planOf(data.settings, on), now = currentPeriod(data.periods, on), need = needOf(data, on), a = ahead(data, on), out: Reminder[] = [];
  const add = (id: string) => { const x = ideaOf(data, id); if (x && !out.some((r) => r.id === id)) out.push({ id, text: x.label, done: p.done.includes(id) }); };
  out.push({ id: 'check-in', text: 'Check in', done: !!need, go: 'check-in' });
  if (now && !now.endDate) out.push({ id: 'flow', text: 'Add today’s flow', done: !!flowByDay(now, data.checkIns, on)[on], go: 'period' });
  if (a?.pack) add('pack');
  p.items.forEach(add);
  const r = readyNow(data.settings, on); if (r && r.from <= on) r.items.forEach(add);
  if (hour >= 18 && (need?.id === 'tired' || need?.id === 'sleep')) add('early');
  add('water');
  return out.slice(0, 6);
}

// ---------- the conversation ----------
export type Step = { to: string } | { care: CareId } | { helped: CareId; yes: boolean } | { remember: CareId; yes: boolean } | { feel: Record<string, CategoryAnswer> } | { daily: number } | { write: string } | { act: Action } | { calm: 'ground' } | { prepare: { from: ISODate; to: ISODate; items: string[] } } | { test: { need: string; a: string; b: string } | null } | { mark: ISODate } | { ai: 'on' | 'off'; ask: string } | { open: 'forecast' | 'period' | 'close' | 'comfort' };
/** `href` rings someone as well. */
export interface Pick { label: string; step: Step; href?: string }
/** `call` shows Samaritans and 111. `calls` replaces them with the numbers that fit. `used` are the lines to remember. */
export interface Beat { /** A warning that must not be talked away. */ danger?: boolean; look: string; say: string[]; picks: Pick[]; call?: boolean; calls?: Call[]; used: string[]; about?: string; /** A message to change and send. Never saved. */ letter?: string; /** She had no answer of her own, so the AI may try, if there is one. */ unknown?: boolean; /** She has an answer, but it's a general question the AI could explain better. */ teach?: boolean; /** About how they feel, or why. */ chat?: boolean; /** Already shown word by word. */ still?: boolean }
export type Call = readonly [href: string, label: string, note?: string];
export const SAMARITANS: Call = ['tel:116123', 'Samaritans', '116 123'], NHS111: Call = ['tel:111', 'NHS 111'], MIND111: Call = ['tel:111', 'NHS 111', 'mental health'], SHOUT: Call = ['sms:85258?&body=SHOUT', 'Text SHOUT', 'to 85258'], EMERGENCY: Call = ['tel:999', 'Call 999', 'in danger'];
/** The same number always looks the same, wherever it came from. */
export const KNOWN: Record<string, Call> = { 116123: SAMARITANS, 111: NHS111, 999: EMERGENCY };

const only = (cat: string, key: string): Record<string, CategoryAnswer> => ({ [cat]: { selected: [key], details: {} } });
const NEXT: Pick = { label: 'What’s coming?', step: { to: 'ahead' } }, DAILY: Pick = { label: 'Remind me every day', step: { to: 'daily' } }, BYE: Pick = { label: 'Thank you', step: { open: 'close' } };
const POWERS: Pick = { label: 'What else can you do?', step: { to: 'powers' } };
const NOT_COPING: Pick = { label: 'I’m not coping', step: { to: 'help' } }, GROUND: Pick = { label: '5-4-3-2-1 with me', step: { calm: 'ground' } };
const FACTS = ['I’m about the size of your fist.', 'I’m mostly muscle, you know.', 'I’m shaped like an upside-down pear.', 'Most periods are only 1 to 5 tablespoons of blood.'];

/** She asks one thing. Each answer has its own reply, and then she offers something. */
const TALK: Record<Mode, { ask: string[]; answers: [label: string, reply: string, extra?: 'worse' | 'save' | 'close'][] }> = {
  low: { ask: ['What’s the heaviest part?'], answers: [['Something happened', 'I’m sorry. You didn’t need that. It can help to tell someone you trust.'], ['Everything at once', 'Then let’s not look at all of it. Only the next hour.'], ['I don’t know why', 'You don’t need a reason. Low days sometimes come without one.']] },
  lonely: { ask: ['Would you like company, or a bit of quiet with me?'], answers: [['Company', 'One small message is enough. “Thinking of you” counts.'], ['Quiet', 'Then we’ll be quiet together. No hurry.'], ['Nobody’s around', 'Then I’m glad you said it here. Samaritans will talk with anyone, about anything.']] },
  stress: { ask: ['What’s taking up the most room?'], answers: [['Work or study', 'Write down the one thing that matters most. The rest can wait its turn.'], ['Someone', 'People can be the hardest part. You don’t have to answer them today.'], ['All of it', 'Then we start with one breath, not with all of it.']] },
  sore: { ask: ['How is it now?'], answers: [['Getting easier', 'Good. Keep going gently.'], ['About the same', 'Then let’s try to take the edge off.'], ['Getting worse', 'If it’s getting worse, please call 111 today. If it’s severe or sudden, or you feel faint, call 999.', 'worse']] },
  tired: { ask: ['Is it your body that’s tired, or your head?'], answers: [['My body', 'Then let it be still for a while. Nothing to earn first.'], ['My head', 'Then fewer screens and fewer choices, just for tonight.'], ['Both', 'Both is a lot. Do the smallest version of today.']] },
  good: { ask: ['What made it good?'], answers: [['Someone', 'People like that are worth keeping close.', 'save'], ['Something I did', 'Then it’s worth doing again.', 'save'], ['Nothing special', 'Those good days are lovely too.', 'close']] },
  okay: { ask: ['Anything you’d like a bit more of today?'], answers: [['Rest', 'Take ten minutes that belong to nobody else.'], ['Company', 'Someone might be hoping you’ll write first.'], ['It’s fine as it is', 'Then I’ll leave it just like that.', 'close']] },
};

/** One turn of hers. `id` is where the conversation is; "hello" picks the best place to begin. */
export function beat(id: string, data: HealthData, on: ISODate, now: number, name: string): Beat {
  const s = data.settings, said = notes(s).said ?? [], hour = new Date(now).getHours(), need = needOf(data, on), at = id.indexOf(':'), kind = at < 0 ? id : id.slice(0, at), arg = at < 0 ? '' : id.slice(at + 1), used: string[] = [];
  const v = (t: Topic) => { const x = voice(t, said, on); used.push(x.id); return x.text; };
  const make = (look: string, say: string[], picks: Pick[], more: Partial<Beat> = {}): Beat => ({ look, say, picks, used, ...more });
  const mode: Mode = need?.mode ?? 'okay', low = need?.low || hardRun(data, on);
  /** Up to `n` ideas: the person's own that fit, mixed with hers, best first. A saved person takes the place of "someone I trust". */
  const ideas = (n = 3, skip = '', from: { care: Care[]; mine: Comfort['kind'][] } = need ?? OKAY): CareId[] => {
    const mine = from.mine.flatMap((k) => (data.comforts ?? []).filter((c) => c.kind === k)), turn = mine.length ? Math.abs(diffDays('2026-01-01', on)) % mine.length : 0;
    const own = (mine[0]?.kind === 'person' ? mine : [...mine.slice(turn), ...mine.slice(0, turn)]).map(myId), hers = from.care.filter((c) => c !== 'person' || !mine.some((c) => c.kind === 'person'));
    const best = sortCare<CareId>(s, own).slice(0, 2);
    return sortCare<CareId>(s, [...best, ...hers].filter((x) => x !== skip)).slice(0, n);
  };
  const offer = (ids: CareId[]): Pick[] => ids.map((c) => { const x = ideaOf(data, c)!; return { label: x.label, step: { care: c }, ...(x.phone && { href: `tel:${x.phone}` }) }; });
  const words = (data.comforts ?? []).filter((c) => c.kind === 'words');
  const WORDS: Pick[] = words.length && low ? [{ label: 'My own words', step: { to: 'words' } }] : [];

  if (kind === 'hello') {
    const due = dueAsk(data, on, now);
    if (due) return make('normal', [v('again'), ideaOf(data, due)!.ask], [{ label: 'Yes', step: { helped: due, yes: true } }, { label: 'Not really', step: { helped: due, yes: false } }, { label: 'Didn’t try it', step: { to: `skipped:${due}` } }], { call: need?.low });
    const mark = `run@${on}`;
    if (hardRun(data, on) && !said.includes(mark) && (!need || need.low)) { const line = v('run'); used.push(mark); return make('calm', [line], [{ label: 'Yes, let’s talk', step: { to: `talk:${need ? mode : 'low'}` } }, { label: 'Not now', step: { to: 'later' } }, NOT_COPING], { call: true }); }
    if (!need) return make('happy', [`${hour >= 5 && hour < 12 ? 'Good morning' : hour >= 18 || hour < 5 ? 'Good evening' : 'Hi'}${name && `, ${name}`}.`, ...(data.checkIns.length ? [] : ['I’m Lutéa, your cycle companion.']), v('greet')], [{ label: 'Good', step: { feel: only('mood', 'happy') } }, { label: 'Okay', step: { feel: only('mood', 'normal') } }, { label: 'Low', step: { feel: only('mood', 'low') } }, { label: 'In pain', step: { feel: only('abdomen', 'period-like') } }, NEXT]);
    const test = notes(s).test, turn = test && test.need === need.id ? turnOf(test) : null, trial = turn && ideaOf(data, turn);
    if (trial) return make(need.look, [need.say ?? v(need.topic), `For our test, it’s time for this one: ${trial.name.charAt(0).toLowerCase()}${trial.name.slice(1)}.`], [...offer([turn as CareId]), { label: 'Not today', step: { to: `skipped:${turn}` } }, { label: 'Talk about it', step: { to: `talk:${mode}` } }], { call: need.low });
    const list = ideas(WORDS.length ? 2 : 3), known = proven(s, list), cycle = used.length || said.includes(`cycle@${on}`) ? null : cycleWord(data, on, need);
    if (cycle) used.push(`cycle@${on}`);
    const first = need.say ?? v(need.topic), asks = first.endsWith('?');
    const second = known ? `${ideaOf(data, known)!.name} has helped you ${notes(s).helped[known]!.yes} times. Again?` : cycle ?? (asks ? null : v(need.mode === 'good' ? 'enjoy' : 'offer'));
    return make(need.look, [first, ...(second ? [second] : [])], [...offer(list), need.mode === 'good' ? { label: 'Tell you why', step: { to: 'talk:good' } } : { label: 'Talk about it', step: { to: `talk:${mode}` } }, ...(WORDS.length ? WORDS : [NEXT])], { call: need.low });
  }
  if (kind === 'talk' && Object.hasOwn(TALK, arg)) { const t = TALK[arg as Mode], hard = ['low', 'lonely', 'stress'].includes(arg); return make(hard ? 'calm' : 'normal', t.ask, [...t.answers.map(([label], i): Pick => ({ label, step: { to: `heard:${arg}.${i}` } })), ...(hard ? [NOT_COPING] : [])], { call: hard }); }
  if (kind === 'heard') {
    const [m, i] = arg.split('.'), t = TALK[m as Mode]?.answers[Number(i)];
    if (t) {
      const [, reply, extra] = t, hard = ['low', 'lonely', 'stress'].includes(m), same = need?.mode === m ? need : NEEDS.find((n) => n.mode === m) ?? OKAY;
      if (extra === 'worse') return make('sensitive', [reply], [{ label: 'It’s not that bad', step: { to: 'heard:sore.1' } }, BYE], { calls: [NHS111, EMERGENCY] });
      if (extra === 'save') return make('happy', [reply, 'Want to save it to your list, for a harder day?'], [{ label: 'Open my list', step: { open: 'comfort' } }, NEXT, BYE]);
      if (extra === 'close') return make('happy', [reply], [NEXT, BYE]);
      return make('calm', [v('heard'), reply], [...offer(ideas(m === 'stress' || m === 'low' ? 2 : 3, '', same)), ...(m === 'stress' || m === 'low' ? [GROUND] : []), BYE], { call: hard });
    }
  }
  if (kind === 'powers') return make('happy', ['What shall I do for you?'], [{ label: 'Get me ready', step: { to: 'ready' } }, { label: 'Say it for me', step: { to: 'say' } }, { label: 'Find what works', step: { to: 'test' } }, { label: 'My week', step: { to: 'week' } }, { label: 'My patterns', step: { to: 'know' } }, { label: 'What helps me', step: { open: 'comfort' } }], { call: low });
  if (kind === 'ready') {
    const had = readyNow(s, on), x = hardStretch(data, on), names = (ids: string[]) => cap(listText(ids.flatMap((i) => { const n = ideaOf(data, i)?.name; return n ? [n.charAt(0).toLowerCase() + n.slice(1)] : []; })));
    if (had) return make('happy', [`We’re ready for ${when(had.from, had.to)}.`, `${names(had.items)}.`], [{ label: 'Remind me then', step: { mark: had.from } }, POWERS, BYE]);
    if (x) return make('calm', [`${when(x.from, x.to)} may be harder. You often note ${x.labels.join(' and ')} then.`, 'Shall I put these on your list for those days?', `${names(x.items)}.`], [{ label: 'Yes, get ready', step: { prepare: { from: x.from, to: x.to, items: x.items } } }, { label: 'Not now', step: { to: 'bye' } }]);
    return make('normal', ['I can’t see a hard stretch coming.', 'About two cycles of check-ins, and I can start to look ahead.'], [{ label: 'Say it for me', step: { to: 'say' } }, POWERS, BYE]);
  }
  if (kind === 'prepared') { const r = readyNow(s, on); return make('happy', ['Done. It will be on your list, and I’ll be here.'], [...(r && r.from > on ? [{ label: 'Remind me then', step: { mark: r.from } }] : []), POWERS, BYE]); }
  if (kind === 'marked') return make('wink', ['Your reminder file is ready. Open it and add it to your calendar to finish.'], [POWERS, BYE]);
  if (kind === 'say') {
    const [who, how] = arg.split('.') as [Who | '', string?];
    if (!who || !Object.hasOwn(WHO, who)) return make('calm', ['I’ll find the words. Who is it for?'], (Object.keys(WHO) as Who[]).map((w) => ({ label: WHO[w], step: { to: `say:${w}` } })), { call: low });
    if (!how) return make('calm', [who === 'work' ? 'What do you need?' : 'How much shall I tell them?'], HOW[who === 'work' ? 'work' : 'near'].map((label, i) => ({ label, step: { to: `say:${who}.${i ? 'more' : 'less'}` } })), { call: low });
    return make('calm', ['Here. Change anything you like.'], [{ label: 'For someone else', step: { to: 'say' } }, BYE], { letter: letter(data, on, who, how === 'more'), call: low });
  }
  if (kind === 'told') return make('happy', ['There. You didn’t have to find the words alone.'], [...(need ? offer(ideas(1)) : []), POWERS, BYE], { call: low });
  if (kind === 'test') {
    const t = notes(s).test, start = (id: string) => ({ label: troubleName(id), step: { to: `test:${id}` } });
    if (t && !arg) return make(turnOf(t) ? 'normal' : 'wow', verdict(data, t), [...(turnOf(t) ? [] : [{ label: 'Test something else', step: { to: 'test:new' } }]), { label: turnOf(t) ? 'Stop the test' : 'Clear it', step: { test: null } }, BYE]);
    const pair = arg && arg !== 'new' ? pairFor(s, arg) : null;
    if (pair) { const [a, b] = pair.map((i) => ideaOf(data, i)!.name); return make('happy', [`${a}, or ${b.charAt(0).toLowerCase()}${b.slice(1)}?`, `When it happens, I’ll offer one, then the other. After ${TRIES} tries each, I’ll tell you which helped more.`], [{ label: 'Start the test', step: { test: { need: arg, a: pair[0], b: pair[1] } } }, { label: 'Not now', step: { to: 'bye' } }]); }
    const list = troubles(data);
    return list.length ? make('normal', ['Let’s find out what really works for you. For what?'], list.map(start)) : make('normal', ['Once you’ve noted something a few times, like cramps or bad sleep, we can test what helps.'], [{ label: 'Check in', step: { act: { do: 'open', label: 'Check in', to: '/check-in' } } }, POWERS]);
  }
  if (kind === 'testing') return make('happy', ['The test is on.', 'Check in when it happens, and I’ll say which one to try.'], [POWERS, BYE]);
  if (kind === 'stopped') return make('normal', ['All right, I’ve cleared it.'], [POWERS, BYE]);
  if (kind === 'know') { const k = knows(data, on); return k.length ? make('happy', k, [NEXT, POWERS, BYE]) : make('normal', ['Not much yet. Every check-in teaches me a little.'], [{ label: 'Check in', step: { act: { do: 'open', label: 'Check in', to: '/check-in' } } }, POWERS]); }
  if (kind === 'week') { const w = sayWeek(data, on); return w.length ? make('happy', w, [{ label: 'My patterns', step: { to: 'know' } }, NEXT, BYE]) : make('normal', ['I need 3 check-ins in a week to sum it up.'], [{ label: 'Check in', step: { act: { do: 'open', label: 'Check in', to: '/check-in' } } }, POWERS]); }
  if (kind === 'later') return make('calm', ['That’s all right. You don’t have to.', 'I’ll be here if you change your mind.'], [...offer(ideas(2, '', need ?? NEEDS[2])), BYE], { call: true });
  if (kind === 'help') return make('calm', ['Thank you for telling me.', 'You deserve a real person right now. These are free, day and night.'], [GROUND, { label: 'Breathe with me', step: { care: 'breathe' } }], { calls: [SAMARITANS, SHOUT, MIND111, EMERGENCY] });
  if (kind === 'words' && words.length) { const turn = words[(said.filter((x) => x.startsWith('words.')).length + Math.abs(diffDays('2026-01-01', on))) % words.length]; used.push(`words.${turn.id}`); return make('calm', [`“${turn.text}”`, 'You saved that for a day like this.'], [...offer(ideas(2)), BYE], { call: low }); }
  if (kind === 'care') { const x = ideaOf(data, arg); if (x) return arg === 'pack' ? make('happy', [v('chosen')], [DAILY, BYE]) : make('happy', [v('chosen'), 'I’ll ask you later if it helped.'], [low ? { label: 'Talk about it', step: { to: `talk:${mode}` } } : NEXT, ...(low ? [] : [DAILY]), BYE], { call: low }); }
  if (kind === 'breathed') return make('calm', ['Well done.', 'Do you feel a bit better?'], [{ label: 'Yes', step: { helped: 'breathe', yes: true } }, { label: 'Not really', step: { helped: 'breathe', yes: false } }, { label: 'Once more', step: { care: 'breathe' } }], { call: low });
  if (kind === 'grounded') return make('calm', ['You’re here, and this minute is all there is to do.'], [{ label: 'Once more', step: { calm: 'ground' } }, ...offer(ideas(2)), BYE], { call: low });
  // Asked once, the first time something helped. Until there's a yes, nothing is kept.
  if (kind === 'ask' && ideaOf(data, arg)) return make('happy', [v('glad'), 'Shall I remember that for next time?'], [{ label: 'Yes, remember', step: { remember: arg as CareId, yes: true } }, { label: 'No, don’t', step: { remember: arg as CareId, yes: false } }]);
  if (kind === 'kept') return make('happy', ['I’ll remember.', 'You can clear it in “What helps me”.'], [NEXT, BYE]);
  if (kind === 'unkept') return make('calm', ['Then I won’t. I’ll only keep today’s list.'], [NEXT, BYE]);
  if (kind === 'yes') return make('happy', [v('glad'), ...(mayRemember(s) ? ['I’ll remember that for next time.'] : [])], [NEXT, ...(low ? [] : [DAILY]), BYE], { call: low });
  if (kind === 'no' || kind === 'skipped') return make('calm', [kind === 'no' ? v('nohelp') : 'No problem at all.', 'Want to try something else?'], [...offer(ideas(3, arg)), BYE], { call: low });
  if (kind === 'ahead') { const a = ahead(data, on); return a ? make('normal', [a.say], [...(a.pack ? [{ label: CARE.pack.label, step: { care: 'pack' } as Step }] : []), { label: 'See my week', step: { open: 'forecast' } }, DAILY]) : make('normal', ['I need your last period first. Then I can tell you.'], [{ label: 'Add my period', step: { open: 'period' } }]); }
  if (kind === 'daily') return make('wink', ['I’ll go in your phone’s calendar, so I can remind you even when I’m closed.', 'When suits you?'], [9, 13, 20].map((h) => ({ label: h === 9 ? 'Morning, 9:00' : h === 13 ? 'Lunch, 13:00' : 'Evening, 20:00', step: { daily: h } })));
  if (kind === 'set') return make('happy', ['Your reminder file is ready. Open it and add it to your calendar to finish.', ...(low ? [] : [`Fun fact: ${FACTS[Math.abs(diffDays('2026-01-01', on)) % FACTS.length]}`])], [NEXT, BYE]);
  return make('happy', [v('bye')], [BYE]);
}

/** Asked once, before the AI reads anything. */
export const mayAsk = (question: string): Beat => ({ look: 'normal', used: [], say: ['Let me think about that?', 'I use an AI service, Groq. It gets your chat and a few cycle notes, never your name.'], picks: [{ label: 'Okay', step: { ai: 'on', ask: question } }, { label: 'No, thanks', step: { ai: 'off', ask: question } }] });
export const resting = (): Beat => ({ look: 'calm', used: [], say: ['My AI is temporarily unavailable. Please try again later.', 'I can still help with your cycle. For health questions, a pharmacist or 111 can help.'], picks: [BYE] });
/** Things to talk through rather than look up. Asked of the AI only when the person has already said yes to it. */
const WHY = /\bwhy\b/i;
/** General questions about how bodies work. The AI explains these better, if it's there. Her own answer stays ready in case it isn't. */
const TEACH = /^(what (is|are|does|do|causes|happens|changes|symptoms|makes)|how (do|does|can|is|are)|why (do|does|is|are|can|might)|can|could|does|do|is|are)\b/i, OWN = /\b(i|my|me|mine|im|i'm|i’m|ive|you|your|we|our)\b/i;

/** What was said can still be added to a check-in, but only by them: nothing is saved by talking. */
export const aiSaid = (text: string, own?: Beat): Beat => ({ look: own?.look ?? 'normal', used: [], still: true, say: [text], picks: [...(own?.picks.filter((p) => 'act' in p.step && p.step.act.do === 'check-in') ?? []), BYE], call: own?.call });

/** A danger warning, from the rules on the phone or on the server. Nothing the AI says can take its place. */
export const warn = (text: string, calls: Call[], calm = false): Beat => ({ look: 'calm', used: [], say: [text], picks: [BYE], danger: !calm, calls });
/** After a warning, a doubt ("do I really need to?") gets the warning again. It never goes to the AI. */
export const stands = (b: Beat): Beat => ({ ...b, say: ['Yes, please. What I said still matters.', ...b.say.filter((x) => !x.startsWith('Yes, please.'))] });

/** Her answer to something written. It's worked out here and forgotten straight after: never saved, never sent. */
export function reply(text: string, data: HealthData, on: ISODate, about?: string, earlier: Sign[] = []): Beat {
  const r: Reply = answer(data, on, text, about, earlier), picks: Pick[] = [], t = text.toLowerCase();
  // Asking her to do something. Anything that sounds like danger has already been answered above, and wins.
  if (!r.alarm && !r.call) {
    const who = /\b(partner|boyfriend|girlfriend|husband|wife)\b/.test(t) ? 'partner' : /\b(mum|mom|dad|sister|brother|family|parents?)\b/.test(t) ? 'family' : /\b(boss|manager|work|school|teacher|uni|college)\b/.test(t) ? 'work' : /\bfriends?\b/.test(t) ? 'friend' : '';
    const go = /\b(write|text|message|tell|explain)\b/.test(t) && who && !/\?$/.test(t.trim()) ? `say:${who}` : /\b(what (else )?can you do|your powers)\b/.test(t) ? 'powers' : /\bwhat do you know about me\b/.test(t) ? 'know' : /\b(get ready|prepare me|help me prepare)\b/.test(t) ? 'ready' : /\b(what (really )?works( best)? for me|test (it|something|what))\b/.test(t) ? 'test' : /\b(how (was|has) (my|this) week|(my )?week(ly)? (summary|recap|review)|sum(mari[sz]e)? (up )?my week|what did i (log|note|record)\b.*\bweek)\b/.test(t) ? 'week' : /\bremind me\b.*\b(every day|daily|check in)\b/.test(t) ? 'daily' : '';
    if (go && (!r.talk || go.startsWith('say'))) { const b = beat(go, data, on, Date.now(), ''); return { ...b, call: b.call || ['low', 'stress', 'lonely'].includes(r.talk ?? '') }; }
  }
  if (r.action) picks.push({ label: r.action.label, step: { act: r.action } });
  if (r.talk) picks.push({ label: 'Talk about it', step: { to: `talk:${r.talk}` } });
  if (r.talk === 'low' || r.talk === 'stress' || r.alarm) picks.push(...(r.alarm ? [] : [{ label: 'Breathe with me', step: { care: 'breathe' } as Step }]));
  r.ask?.forEach((q) => picks.push({ label: q, step: { write: q } }));
  if (!picks.length || r.alarm) picks.push(BYE);
  const hard = r.talk === 'low' || r.talk === 'stress' || r.talk === 'lonely';
  return { look: r.alarm || hard ? 'calm' : r.talk === 'good' ? 'happy' : 'normal', say: [r.text], picks, used: [], about: r.about, call: hard, unknown: r.unknown, teach: !r.unknown && !r.alarm && !r.call && !r.talk && TEACH.test(text.trim()) && !OWN.test(text), chat: !r.alarm && !r.call && (!!r.talk || WHY.test(text) || r.action?.do === 'check-in'), danger: r.alarm, ...(r.call && { calls: [...r.call.map(([n, l]): Call => KNOWN[n] ?? [`tel:${n}`, l]), ...(r.call[0][0] === '116123' ? [SHOUT] : [])] }) };
}
