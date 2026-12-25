/**
 * The short summary of someone's own records that the AI is given before it answers. This is the only way records reach it.
 *
 *   records on this device -> clean -> pick what the question needs -> summary, or none -> server/lutea.ts puts it beside the core prompt
 *
 * The records are read from the app's own database on the device (IndexedDB, the copy that syncs with the account). They can't be read from
 * MongoDB on the server: there they are locked with a key only the person's devices have.
 *
 * The four headings keep apart what they told us, what was worked out, what is a guess, and what isn't known. Never included: their name, the
 * journal, notes, anything typed by hand, or sex.
 */
import type { HealthData, MenstrualEvent } from '../db/types';
import { optionOf, phraseOf } from '../data/categories';
import { addDays, diffDays, listText, plural, type ISODate } from '../lib/dates';
import { currentPeriod, describeDay, flowByDay, summariseCycles } from './cycle';
import { digestDay, recordedDays, type DayDigest } from './digest';
import { forecast } from './forecast';
import { findPatterns } from './patterns';
import { estimatePhase, PHASE_NAME } from './phase';
import { predict, usualLengths } from './predict';
import { tidy } from './redflags.ts';
import { cyclesWith, rising, week, type Span } from './trends';

/** What the answer is checked against afterwards (server/validate.ts). */
export interface Facts { cycleDay: number | null; dates: ISODate[]; symptoms: string[]; moods: string[]; periods: number; checkIns: number }
export interface Context { has: 'data' | 'some' | 'none'; /** Null when there is nothing worth saying. */ summary: string | null; facts: Facts }

const RECENT = 14, MEMORY = 90, MIN_RATINGS = 3;
type Topic = 'week' | 'dates' | 'symptoms' | 'moods' | 'flow' | 'future';
const ASKS: Record<Topic, RegExp> = {
  dates: /\b(cycles?|periods?|late|early|due|ovulat\w*|fertile|regular|irregular|days?|pregnan\w*|next|last|when)\b/,
  symptoms: /\b(pain\w*|cramp\w*|ache\w*|head ?aches?|migraines?|bloat\w*|sick|nausea|tired\w*|sleep\w*|exhausted|fatigue\w*|acne|spots|breasts?|sore|symptoms?|discharge|hurts?|pms|energy|back|stomach|tummy)\b/,
  moods: /\b(mood\w*|feel\w*|sad|low|happy|anxi\w*|stress\w*|angry|irrita\w*|emotional|cry\w*|lonely|depress\w*|pms|pmdd)\b/,
  flow: /\b(flow|heav\w*|light|bleed\w*|clots?|spotting|pads?|tampons?|periods?|blood)\b/,
  week: /\b(week|weekly|lately|recent\w*|worse|better|chang\w*|summary|insights?|patterns?)\b/,
  future: /\b(next|tomorrow|week|will|predict\w*|forecast|expect|due|coming)\b/,
};
const topicsOf = (message: string): Set<Topic> => { const t = tidy(message), hit = (Object.keys(ASKS) as Topic[]).filter((k) => ASKS[k].test(t)); return new Set(hit.length ? hit : ['symptoms', 'moods']); };

/** Leaves out records that can't be right, and says which. A wrong date must not become a confident answer. */
function clean(data: HealthData, on: ISODate): { data: HealthData; doubts: string[] } {
  const doubts: string[] = [], ok: MenstrualEvent[] = [];
  for (const p of [...data.periods].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    const before = ok.at(-1);
    if (p.startDate > on) doubts.push(`a period dated in the future (${p.startDate})`);
    else if (p.endDate && p.endDate < p.startDate) doubts.push(`the period of ${p.startDate} ends before it starts`);
    else if (before && p.startDate <= (before.endDate ?? before.startDate)) doubts.push(`the periods of ${before.startDate} and ${p.startDate} overlap`);
    else ok.push(p);
  }
  return { data: { ...data, periods: ok, checkIns: data.checkIns.filter((c) => c.date <= on) }, doubts };
}

export function buildContext(raw: HealthData, on: ISODate, message: string): Context {
  // 1. Retrieve and clean.
  const { data, doubts } = clean(raw, on), days = recordedDays(data.checkIns), recent = days.filter((d) => diffDays(d, on) < MEMORY);
  const seen = new Map<ISODate, DayDigest>(), digest = (d: ISODate) => seen.get(d) ?? (seen.set(d, digestDay(data.checkIns, d)), seen.get(d)!);
  const last = summariseCycles(data.periods, on).last, livePeriod = last && diffDays(last.startDate, on) < MEMORY;
  const facts: Facts = { cycleDay: null, dates: [], symptoms: [], moods: [], periods: data.periods.length, checkIns: days.length };

  // 2. No meaningful data: say nothing about them at all, so nothing can be made up from an empty summary.
  if (!livePeriod && !recent.length && !doubts.length) return { has: 'none', summary: null, facts };

  // 3. Keep only what the question needs.
  const wants = topicsOf(message), told: string[] = [], worked: string[] = [], guess: string[] = [], missing: string[] = [], date = (d: ISODate) => { if (!facts.dates.includes(d)) facts.dates.push(d); return d; };
  const sureOf = (s: { key: string }) => s.key !== 'other' && s.key !== 'custom', named = (s: DayDigest['symptoms'][number]) => (s.category === 'headache' ? 'headache' : optionOf(s.category, s.key) ? phraseOf(s.category, s.key) : s.key), STRENGTH = ['', ' (mild)', ' (moderate)', ' (severe)'];

  if (last) {
    const now = currentPeriod(data.periods, on), c = summariseCycles(data.periods, on), phase = estimatePhase(data, on), p = predict(data, on), u = usualLengths(data, on);
    told.push(`Last period: started ${date(last.startDate)}, ${last.endDate ? `ended ${date(last.endDate)}` : now ? 'still going' : 'last day not recorded'}.`);
    if (diffDays(last.startDate, on) < MEMORY) { facts.cycleDay = diffDays(last.startDate, on) + 1; worked.push(`Today is cycle day ${facts.cycleDay}.`); }
    if (wants.has('dates')) {
      if (c.intervals.length >= 2) worked.push(`Cycles: about ${u.cycle} days, between ${c.shortest} and ${c.longest}, from ${plural(c.intervals.length, 'cycle')}.`); else missing.push('their usual cycle length (needs 3 recorded periods)');
    }
    if (wants.has('flow')) {
      const list = data.periods.slice(-2).map((x) => ({ x, flow: flowByDay(x, data.checkIns, on) })), noted = list.flatMap(({ x, flow }) => { const ds = [...new Set([...Object.keys(flow), ...Object.keys(x.days ?? {})])].sort(); return ds.length ? [`${x.startDate}: ${ds.map((d) => `day ${diffDays(x.startDate, d) + 1} ${describeDay(flow[d], x.days?.[d])?.toLowerCase()}`).join('; ')}`] : []; });
      if (noted.length) { list.forEach(({ x }) => date(x.startDate)); told.push(`Flow. ${noted.join('. ')}.`); } else missing.push('how heavy their periods are');
    }
    if (phase.phase && phase.confidence !== 'recorded') guess.push(`Probably ${PHASE_NAME[phase.phase].toLowerCase()} days.`);
    if (p && (wants.has('dates') || wants.has('future'))) {
      guess.push(p.late ? `Period was expected ${date(p.next)}, ${plural(p.late, 'day')} ago.` : `Next period around ${date(p.next)}, give or take ${plural(p.give, 'day')}.`);
      const f = data.settings.fertile ? p.fertile.find((x) => x.to >= on) : undefined; if (f && /\b(ovulat|fertil|pregnan)/.test(tidy(message))) guess.push(`Fertile days around ${date(f.from)} to ${date(f.to)}.`);
    }
  } else missing.push('any period dates, so their cycle day is not known');
  if (data.settings.paused) missing.push('predictions, which they have paused');

  if (recent.length) {
    // Everything noted in the last three months may be spoken of, but only what matters here is put in the summary.
    for (const d of recent) { const x = digest(d); x.symptoms.filter(sureOf).forEach((s) => { if (!facts.symptoms.includes(named(s))) facts.symptoms.push(named(s)); }); x.moods.forEach((m) => { if (m !== 'other' && !facts.moods.includes(m)) facts.moods.push(m); }); }
    const today = digest(on);
    if (today.checkIns.length) told.push(`Today: ${listText([...today.moods.filter((m) => m !== 'other').map((m) => phraseOf('mood', m)), ...today.symptoms.filter(sureOf).map((s) => named(s) + STRENGTH[s.severity ?? 0])]) || 'checked in'}.`); else missing.push('how they are today (no check-in yet)');
    if (wants.has('symptoms')) {
      const n = new Map<string, ISODate[]>(); recent.forEach((d) => digest(d).symptoms.filter(sureOf).forEach((s) => n.set(named(s), [...(n.get(named(s)) ?? []), d])));
      const t = tidy(message), top = [...n].sort((a, b) => Number(t.includes(tidy(b[0]).split(' ').at(-1)!)) - Number(t.includes(tidy(a[0]).split(' ').at(-1)!)) || b[1].length - a[1].length).slice(0, 4);
      if (top.length) told.push(`Symptoms, last 3 months, of ${plural(recent.length, 'check-in day')}: ${top.map(([s, ds]) => `${s} on ${ds.length} (last ${date(ds.at(-1)!)})`).join('; ')}.`); else missing.push('any symptoms in the last 3 months');
      const pattern = findPatterns(data, on).slice(0, 2); if (pattern.length) worked.push(`Pattern, not a cause: ${pattern.map((x) => { const c = cyclesWith(data, on, x); return `${x.label} noted more often ${x.when}, in ${c.hit} of the last ${plural(c.of, 'cycle')} with check-ins then`; }).join('; ')}.`);
      const up = rising(data, on).slice(0, 2); if (up.length) worked.push(`Recorded as stronger over the last 3 cycles: ${up.map((x) => `${x.label} (${x.from} to ${x.to})`).join('; ')}.`);
    }
    if (wants.has('moods')) {
      const near = days.filter((d) => diffDays(d, on) < RECENT), marks = near.flatMap((d) => digest(d).moodRating ?? []), names = [...new Set(near.flatMap((d) => digest(d).moods))].filter((m) => m !== 'other');
      if (names.length) told.push(`Moods, last ${RECENT} days: ${listText(names.map((m) => phraseOf('mood', m)))}.`);
      if (marks.length >= MIN_RATINGS) worked.push(`Average mood: ${Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 10) / 10} of 10 over ${plural(marks.length, 'day')}.`);
    }
    if (wants.has('week')) {
      const w = week(data, on), line = (x: Span) => [plural(x.days, 'check-in day'), ...x.symptoms.slice(0, 4).map((s) => `${s.label} on ${s.days}`), ...(x.mood !== null ? [`mood ${x.mood} of 10`] : []), ...(x.sleep !== null ? [`sleep ${x.sleep} hours`] : []), ...(x.energy !== null ? [`energy ${x.energy} of 10`] : [])].join(', ');
      if (w.now.days) worked.push(`Last 7 days: ${line(w.now)}.`); if (w.before.days) worked.push(`The 7 days before: ${line(w.before)}.`); if (!w.enough) missing.push('enough check-ins to sum up this week'); else if (!w.compare) missing.push('enough check-ins last week to compare');
    }
    if (wants.has('future')) { const f = forecast(data, on), ds = f.state === 'ready' ? f.week.filter((d) => d.likely.length).slice(0, 3) : []; if (ds.length) guess.push(`From their own past: ${ds.map((d) => `${date(d.date)} may bring ${listText(d.likely)}`).join('; ')}.`); }
  } else missing.push('any check-ins in the last 3 months');
  date(on); date(addDays(on, -1));

  // 4. Write it. A heading with nothing under it is left out.
  const part = (title: string, xs: string[]) => (xs.length ? [`${title}\n${xs.map((x) => `- ${x}`).join('\n')}`] : []);
  const summary = [`Today is ${on}.`, ...part('THEY RECORDED', told), ...part('WORKED OUT FROM THAT', worked), ...part('ESTIMATES, NOT FACTS', guess), ...part('NOT KNOWN', missing), ...part('RECORDS THAT DISAGREE (left out: ask them to check)', doubts)].join('\n');
  return { has: missing.length || doubts.length ? 'some' : 'data', summary, facts };
}
