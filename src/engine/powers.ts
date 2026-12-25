/**
 * What makes Lutéa more than a chat: she gets ready for the hard days she can see coming, writes a message when someone hasn't the energy,
 * and tests two comforts against each other. All of it is worked out on this phone, from the person's own records.
 */
import type { HealthData, Settings } from '../db/types';
import { addDays, diffDays, fmtDay, listText, plural, type ISODate } from '../lib/dates';
import { ideaOf, NEEDS, sortCare, type CareId } from './carer';
import { currentPeriod } from './cycle';
import { digestDay } from './digest';
import { findPatterns, insights } from './patterns';
import { rising } from './trends';
import { outlook, predict, sayGuess } from './predict';

// ---------- getting ready ----------
export interface Stretch { from: ISODate; to: ISODate; labels: string[]; items: CareId[] }
/** The next days this person has often found hard, from their own pattern. Needs two real cycles and a clear pattern. */
export function hardStretch(data: HealthData, on: ISODate): Stretch | null {
  const p = predict(data, on); if (!p || p.late || p.learned < 2) return null;
  const all = findPatterns(data, on);
  for (const [part, from, to] of [['before', addDays(p.next, -7), addDays(p.next, -1)], ['during', p.next, addDays(p.next, p.bleed - 1)]] as const) {
    const found = all.filter((x) => x.part === part).slice(0, 2); if (!found.length || to < on) continue;
    const care = found.flatMap((x) => NEEDS.find((n) => n.from?.includes(x.id))?.care ?? []).filter((c) => c !== 'person');
    if (care.length) return { from: from < on ? on : from, to, labels: found.map((x) => x.label), items: sortCare<CareId>(data.settings, [...new Set(care)]).slice(0, 3) };
  }
  return null;
}
/** What was got ready, while those days are still ahead or happening. */
export const readyNow = (s: Settings, on: ISODate) => (s.care?.ready && s.care.ready.to >= on ? s.care.ready : null);
export const when = (a: ISODate, b: ISODate) => (a === b ? fmtDay(a) : `${fmtDay(a)} to ${fmtDay(b)}`);

// ---------- saying it for them ----------
export const WHO = { partner: 'My partner', friend: 'A friend', family: 'Family', work: 'Work or school' } as const;
export type Who = keyof typeof WHO;
export const HOW: Record<'near' | 'work', [string, string]> = { near: ['Only that it’s a hard day', 'Tell them why'], work: ['I’ll be slower today', 'I need the day off'] };
/** A message to change and send. Work is never told a reason. Someone close is, but only when asked to. */
export function letter(data: HealthData, on: ISODate, who: Who, more: boolean): string {
  if (who === 'work') return more ? 'Hi, I’m not well enough to come in today, so I need the day to rest. I’ll let you know how I am tomorrow.' : 'Hi, I’m not feeling my best today, so I may be a little slower to reply. I’ll keep you posted.';
  const d = digestDay(data.checkIns, on), now = currentPeriod(data.periods, on);
  // Words they typed themselves are left out: they may be more private than they'd want to send.
  const body = d.symptoms.filter((s) => s.key !== 'custom' && s.key !== 'other').slice(0, 2).map((s) => (s.category === 'headache' ? 'a headache' : s.label.replace('period-like', 'period'))), low = d.moods.some((m) => ['low', 'sad', 'lonely', 'anxious', 'stressed'].includes(m));
  const why = more ? [now && !now.endDate ? `I’m on day ${diffDays(now.startDate, on) + 1} of my period.` : '', body.length ? `I’ve got ${listText(body)}.` : '', low ? 'I’m feeling quite low too.' : ''].filter(Boolean).join(' ') : '';
  const open = `Hey, today’s a hard day.${why && ` ${why}`}`;
  if (who === 'partner') return `${open} If I’m quiet, it isn’t about you. A hug later would really help.`;
  if (who === 'friend') return `${open} You don’t need to fix anything, I just wanted to tell someone. How are you?`;
  return `${open} I’m resting, so don’t worry. A call later would be nice.`;
}

// ---------- finding out what works ----------
export type Test = NonNullable<NonNullable<Settings['care']>['test']>;
export const TRIES = 3;
const NAMES: Record<string, string> = { cramps: 'Cramps and pain', stress: 'Stress', headache: 'Headaches', nausea: 'Nausea', sleep: 'Bad sleep', tired: 'Tiredness', bloating: 'Bloating', breast: 'Sore breasts', edge: 'Feeling on edge' };
export const troubleName = (id: string) => NAMES[id] ?? id;
/** What's worth testing: whatever they note most, commonest first. */
export function troubles(data: HealthData): string[] {
  const n = (id: string) => { const x = NEEDS.find((y) => y.id === id)!; return data.checkIns.filter((c) => x.from?.some((f) => { const [cat, key] = f.split(':'), a = c.answers[cat]; return a && (key ? a.selected.includes(key) : a.selected.some((s) => s !== 'none')); }) || x.moods?.some((m) => c.answers.mood?.selected.includes(m))).length; };
  return Object.keys(NAMES).map((id) => [id, n(id)] as const).filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id]) => id);
}
export function pairFor(s: Settings, need: string): [CareId, CareId] | null { const c = NEEDS.find((n) => n.id === need)?.care.filter((x) => x !== 'person'); return c && c.length > 1 ? (sortCare<CareId>(s, c).slice(0, 2) as [CareId, CareId]) : null; }
export const tally = (t: Test, id: string) => { const l = t.log.filter((x) => x.id === id); return { yes: l.filter((x) => x.yes).length, of: l.length }; };
/** Whose turn it is: whichever has been tried less, so neither gets only the easy days. Null once both have had enough. */
export function turnOf(t: Test): string | null { const a = tally(t, t.a).of, b = tally(t, t.b).of; return a >= TRIES && b >= TRIES ? null : a <= b ? t.a : t.b; }
/** One answer a day for each, so a second tap can't count twice. */
export const logTest = (t: Test, on: ISODate, id: string, yes: boolean): Test => (id !== t.a && id !== t.b) || t.log.some((x) => x.id === id && x.date === on) ? t : { ...t, log: [...t.log, { date: on, id, yes }].slice(-40) };
export function verdict(data: HealthData, t: Test): string[] {
  const row = (id: string) => ({ name: ideaOf(data, id)?.name ?? 'That', ...tally(t, id) }), a = row(t.a), b = row(t.b), score = (r: typeof a) => `${r.name}: helped ${r.yes} of ${plural(r.of, 'time')}.`;
  if (turnOf(t)) return [`${troubleName(t.need)}: ${small(a.name)} or ${small(b.name)}?`, score(a), score(b), `Each one needs ${TRIES} tries.`];
  const ra = a.yes / a.of, rb = b.yes / b.of, best = ra > rb ? a : b;
  if (Math.max(ra, rb) < 0.5) return ['Neither helped much.', score(a), score(b)];
  return Math.abs(ra - rb) >= 0.5 ? [`${best.name} won.`, score(a), score(b), 'A small test, but it’s all yours.'] : ['Too close to call.', score(a), score(b)];
}
const small = (n: string) => n.charAt(0).toLowerCase() + n.slice(1);

// ---------- what she knows ----------
export function knows(data: HealthData, on: ISODate): string[] {
  const facts = insights(data, on), body = facts.filter((x) => x.id !== 'helped').slice(0, 2), helped = facts.find((x) => x.id === 'helped'), g = predict(data, on) ? outlook(data, on).guesses.at(-1) : undefined;
  const up = rising(data, on)[0], more = up ? [`${up.label === 'your heaviest day' ? 'Your heaviest day' : `Your ${up.label}`}: noted as ${up.from}, then ${up.to}, over 3 cycles. Worth telling a GP if it bothers you.`] : [];
  return [...more, ...[...body, ...(helped ? [helped] : [])].map((x) => x.text)].concat(g ? [`My last date guess: ${g.off ? sayGuess(g.off) : 'spot on'}.`] : []).slice(0, 3);
}
