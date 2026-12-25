/**
 * What tends to come when, in one person's own records. A part of the cycle is always compared with their other recorded days,
 * and nothing is said without enough days on both sides. It describes when, never why, and never names a condition.
 */
import type { HealthData } from '../db/types';
import { addDays, diffDays, plural, type ISODate } from '../lib/dates';
import { CARE } from './carer';
import { currentPeriod, summariseCycles } from './cycle';
import { digestDay, recordedDays, type DayDigest } from './digest';
import { periodOn, plausible, predict } from './predict';

export type Part = 'during' | 'after' | 'middle' | 'before';
export const PARTS: Part[] = ['during', 'after', 'middle', 'before'];
export const PART_NAME: Record<Part, string> = { during: 'Period', after: 'Week after', middle: 'Middle', before: 'Week before' };
const WHEN: Record<Part, string> = { during: 'during your period', after: 'in the week after your period', middle: 'in the middle of your cycle', before: 'in the week before your period' };
/** `days` of `of`: how many of all the days it was noted fall here. `noted` of `here` and `restNoted` of `rest`: how often it was noted, here and on every other recorded day. */
export interface Pattern { id: string; label: string; when: string; days: number; of: number; part: Part; here: number; restNoted: number; rest: number }

const MIN_DAYS = 4, MIN_NOTED = 3, MIN_GAP = 0.25, MIN_TIMES = 1.6, MOOD_GAP = 1.5;
const MOODS: { id: string; label: string; of: string[] }[] = [
  { id: 'mood:good', label: 'a good mood', of: ['happy', 'calm', 'energetic'] }, { id: 'mood:low', label: 'a low mood', of: ['sad', 'low', 'lonely'] }, { id: 'mood:tense', label: 'feeling tense', of: ['anxious', 'stressed', 'irritable', 'frustrated'] },
];

export interface Placed { d: DayDigest; part: Part; cycle: ISODate }
/** Every recorded day whose place in the cycle is known. The latest days of an open cycle aren't: nobody knows yet when it ends. */
export function placed(data: HealthData, on: ISODate): Placed[] {
  const periods = data.periods.filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate));
  return recordedDays(data.checkIns).filter((d) => d <= on).flatMap((d): Placed[] => {
    const i = periods.findLastIndex((p) => p.startDate <= d); if (i < 0) return [];
    const p = periods[i], next = periods[i + 1]?.startDate, put = (part: Part) => [{ d: digestDay(data.checkIns, d), part, cycle: p.startDate }];
    if (p.skip || (next && !plausible(diffDays(p.startDate, next)))) return [];
    if (periodOn(data.periods, d, on)) return put('during');
    if (next && diffDays(d, next) <= 7) return put('before');
    if (!next && diffDays(p.startDate, d) > 14) return [];
    return put(diffDays(p.endDate ?? addDays(p.startDate, 4), d) <= 7 ? 'after' : 'middle');
  });
}

interface Thing { id: string; label: string; hit: (d: DayDigest) => boolean }
function things(rows: Placed[]): Thing[] {
  const seen = new Map<string, string>();
  for (const { d } of rows) for (const s of d.symptoms) if (s.category !== 'bleeding') seen.set(s.id, s.category === 'headache' ? 'headache' : s.label);
  return [...[...seen].map(([id, label]): Thing => ({ id, label, hit: (d) => d.symptoms.some((s) => s.id === id) })), ...MOODS.map((m): Thing => ({ id: m.id, label: m.label, hit: (d) => d.moods.some((x) => m.of.includes(x)) }))];
}

function clearest(rows: Placed[], t: Thing): Pattern | null {
  const all = rows.filter((r) => t.hit(r.d)).length;
  const found = PARTS.flatMap((part) => {
    const here = rows.filter((r) => r.part === part), rest = rows.length - here.length, hits = here.filter((r) => t.hit(r.d)), days = hits.length, restNoted = all - days;
    if (days < MIN_NOTED || here.length < MIN_DAYS || rest < MIN_DAYS || new Set(hits.map((r) => r.cycle)).size < 2) return [];
    const rate = days / here.length, usual = restNoted / rest;
    return rate - usual >= MIN_GAP && rate >= usual * MIN_TIMES ? [{ gap: rate - usual, p: { id: t.id, label: t.label, when: WHEN[part], days, of: all, part, here: here.length, restNoted, rest } }] : [];
  });
  return found.sort((a, b) => b.gap - a.gap)[0]?.p ?? null;
}

/** Symptoms that are noted clearly more often in one part of the cycle. */
export function findPatterns(data: HealthData, on: ISODate): Pattern[] {
  const rows = placed(data, on);
  return things(rows).filter((t) => !t.id.startsWith('mood:')).flatMap((t) => clearest(rows, t) ?? []).sort((a, b) => b.days / b.here - a.days / a.here || b.days - a.days);
}

/** Roughly where today falls, so a pattern can be marked as being about now. */
export function partNow(data: HealthData, on: ISODate): Part | null {
  const p = currentPeriod(data.periods, on), next = predict(data, on), last = summariseCycles(data.periods, on).last;
  if (p) return 'during';
  if (!next || !last || next.late) return null;
  return diffDays(on, next.next) <= 7 ? 'before' : diffDays(last.endDate ?? addDays(last.startDate, 4), on) <= 7 ? 'after' : 'middle';
}

export interface Insight { id: string; text: string; /** The counts behind it. */ proof: string; now?: boolean }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length, tenth = (n: number) => String(Math.round(n * 10) / 10);
const WORDS = ['', '', 'two', 'three'];

/** Plain sentences about this person's own past, each with the numbers it rests on. */
export function insights(data: HealthData, on: ISODate): Insight[] {
  const rows = placed(data, on), now = partNow(data, on), out: Insight[] = [];
  const say = (p: Pattern) => out.push({ id: p.id, text: `You’ve noted ${p.label} more often ${p.when}.`, proof: `${p.days} of ${plural(p.here, 'day')} then, ${p.restNoted} of ${p.rest} at other times.`, now: p.part === now });
  findPatterns(data, on).slice(0, 5).forEach(say);

  const rated = rows.filter((r) => r.d.moodRating != null);
  const mood = PARTS.flatMap((part) => {
    const a = rated.filter((r) => r.part === part), b = rated.filter((r) => r.part !== part); if (a.length < MIN_DAYS || b.length < MIN_DAYS || new Set(a.map((r) => r.cycle)).size < 2) return [];
    return [{ part, here: mean(a.map((r) => r.d.moodRating!)), rest: mean(b.map((r) => r.d.moodRating!)), n: a.length, m: b.length }];
  }).sort((a, b) => Math.abs(b.here - b.rest) - Math.abs(a.here - a.rest))[0];
  if (mood && Math.abs(mood.here - mood.rest) >= MOOD_GAP) out.push({ id: 'mood', text: `You’ve rated your mood ${mood.here < mood.rest ? 'lower' : 'higher'} ${WHEN[mood.part]}.`, proof: `About ${tenth(mood.here)} out of 10 over ${plural(mood.n, 'day')}, ${tenth(mood.rest)} over ${mood.m} at other times.`, now: mood.part === now });
  else MOODS.flatMap((m) => clearest(rows, { ...m, hit: (d) => d.moods.some((x) => m.of.includes(x)) }) ?? []).slice(0, 1).forEach(say);

  const ended = data.periods.filter((p) => p.endDate && p.endDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(-3).map((p) => diffDays(p.startDate, p.endDate!) + 1), lo = Math.min(...ended), hi = Math.max(...ended);
  if (ended.length >= 2) out.push({ id: 'length', text: `Your last ${WORDS[ended.length]} periods ${lo === hi ? `each lasted ${plural(lo, 'day')}` : `lasted ${lo} to ${hi} days`}.`, proof: `Newest first: ${[...ended].reverse().join(', ')}.` });

  if (data.settings.memory !== false) {
    const name = (id: string) => (Object.hasOwn(CARE, id) ? CARE[id as keyof typeof CARE].name : data.comforts?.find((c) => c.id === id.replace(/^my:/, ''))?.text);
    const best = Object.entries(data.settings.care?.helped ?? {}).filter(([id, h]) => h.yes >= 2 && h.yes > h.no && name(id)).sort(([, a], [, b]) => b.yes - b.no - (a.yes - a.no))[0];
    if (best) out.push({ id: 'helped', text: `${cap(name(best[0])!)} has helped you most often.`, proof: `You said so ${best[1].yes} of ${best[1].yes + best[1].no} times.` });
  }
  return out.sort((a, b) => Number(!!b.now) - Number(!!a.now));
}

export interface MapRow { id: string; label: string; cells: { part: Part; noted: number; of: number }[] }
/** How often each thing was noted in each part of the cycle: the most noted symptoms, then moods. `of` is 0 where nothing was recorded. */
export function cycleMap(data: HealthData, on: ISODate, top = 5): MapRow[] {
  const rows = placed(data, on), count = (t: Thing) => rows.filter((r) => t.hit(r.d)).length;
  const all = things(rows).map((t) => ({ t, n: count(t) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n), is = (x: { t: Thing }) => x.t.id.startsWith('mood:');
  return [...all.filter((x) => !is(x)).slice(0, top), ...all.filter(is)].map(({ t }) => ({ id: t.id, label: cap(t.label.replace(/^(a|feeling) /, '')), cells: PARTS.map((part) => { const here = rows.filter((r) => r.part === part); return { part, noted: here.filter((r) => t.hit(r.d)).length, of: here.length }; }) }));
}
