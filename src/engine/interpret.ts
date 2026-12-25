/**
 * The six-part daily overview. Every sentence comes from a rule below, and is tagged with
 * how it is known. See README.md for the rules this file must keep.
 */
import type { HealthData } from '../db/types';
import { CATEGORY, phraseOf } from '../data/categories';
import { diffDays, fmtDay, listText, plural, type ISODate } from '../lib/dates';
import { describeDay, flowByDay } from './cycle';
import { compareDays, digestDay, recordedDays, type DayDigest, type Symptom } from './digest';
import { estimatePhase, type PhaseEstimate } from './phase';
import { predict } from './predict';
import { checkSafety, type Alert } from './safety';

export type Kind = 'recorded' | 'estimate' | 'possible' | 'unknown';
export interface Statement { kind: Kind; text: string }
export type SectionId = 'recorded' | 'changes' | 'phase' | 'hormones' | 'monitor' | 'attention';
export interface Section { id: SectionId; title: string; /** One short line. The rest opens on request. */ short: string; items: Statement[] }
export interface Overview {
  date: ISODate;
  digest: DayDigest;
  phase: PhaseEstimate;
  alerts: Alert[];
  sections: Section[];
  /** Period blood was recorded recently, but no period start has been confirmed. */
  suggestPeriodConfirm: ISODate | null;
}
export type Interpreter = (data: HealthData, on: ISODate) => Overview;

const s = (kind: Kind, text: string): Statement => ({ kind, text });
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const SEV = ['', 'mild', 'moderate', 'severe'];
const name = (x: Symptom) => (x.severity && x.category !== 'headache' ? `${x.label} (${SEV[x.severity]})` : x.label);

const HORMONES: Record<string, string> = {
  Menstrual: 'Oestrogen and progesterone fall, and the womb lining comes away as a period. Cramps are the womb tightening.',
  Follicular: 'In a typical cycle, rising oestrogen helps an egg develop, and the womb lining thickens again.',
  Ovulatory: 'In a typical cycle, an egg is released around now. This is a calendar estimate and doesn’t show that it has happened.',
  Luteal: 'In the second half of a typical cycle, progesterone prepares the womb for a possible pregnancy.',
  Premenstrual: 'Oestrogen and progesterone usually fall before a period. That may be part of why some people get PMS, but it isn’t fully understood.',
};

const SHORT_HORMONES: Record<string, string> = {
  Menstrual: 'Usually falling as a period starts', Follicular: 'Oestrogen may be rising', Ovulatory: 'An egg may be released about now',
  Luteal: 'Progesterone may be higher', Premenstrual: 'Hormones may be falling',
};

export const interpret: Interpreter = (data, on) => {
  const digest = digestDay(data.checkIns, on);
  const phase = estimatePhase(data, on);
  const alerts = checkSafety(data, on);
  const p = predict(data, on);
  const has = digest.checkIns.length > 0;
  const recent = recordedDays(data.checkIns).filter((d) => d <= on && diffDays(d, on) <= 2);
  const bloodDay = recent.filter((d) => digestDay(data.checkIns, d).symptoms.some((x) => x.id === 'bleeding:period')).at(-1) ?? null;
  const covered = bloodDay && data.periods.some((p) => p.startDate <= bloodDay && diffDays(p.startDate, bloodDay) < 10);
  const suggestPeriodConfirm = bloodDay && !covered ? bloodDay : null;

  // 1. Recorded today
  const recorded: Statement[] = [];
  const period = data.periods.filter((p) => p.startDate <= on).at(-1), periodToday = period && describeDay(flowByDay(period, data.checkIns, on)[on], period.days?.[on]);
  if (periodToday) recorded.push(s('recorded', `Period day ${diffDays(period.startDate, on) + 1}: ${periodToday.toLowerCase()}.`));
  if (!has && !periodToday) recorded.push(s('unknown', 'Nothing has been recorded for this day yet.'));
  if (has) {
    const moods = digest.moods.map((m) => phraseOf('mood', m));
    recorded.push(s('recorded', `Mood: ${listText(moods)}${digest.moodRating != null ? `, rated ${digest.moodRating} out of 10` : ''}.`));
    if (digest.symptoms.length) recorded.push(s('recorded', `${cap(listText(digest.symptoms.map(name)))}.`));
    if (digest.clear.length) recorded.push(s('recorded', `Marked as clear or normal: ${listText(digest.clear.map((c) => CATEGORY[c].title.toLowerCase()))}.`));
    const blank = Object.keys(CATEGORY).length - 2 - digest.answered.length;
    if (blank > 0) recorded.push(s('unknown', blank === 11 ? 'Only mood was recorded, so nothing is known about physical symptoms.' : `${blank} other ${blank === 1 ? 'category was' : 'categories were'} left blank, so nothing is assumed about ${blank === 1 ? 'it' : 'them'}.`));
  }

  // 2. Changes
  const changes: Statement[] = [];
  const prevDate = recordedDays(data.checkIns).filter((d) => d < on).at(-1);
  if (!has) changes.push(s('unknown', 'There’s nothing to compare until this day has a check-in.'));
  else if (!prevDate) changes.push(s('unknown', 'This is your first recorded day. Comparisons start from the next one.'));
  else {
    const c = compareDays(digest, digestDay(data.checkIns, prevDate));
    const since = `Compared with ${fmtDay(prevDate)}`;
    if (c.added.length) changes.push(s('recorded', `${since}, newly recorded: ${listText(c.added.map(name))}.`));
    if (c.stronger.length) changes.push(s('recorded', `Stronger than before: ${listText(c.stronger.map((x) => x.category === 'headache' ? 'headache' : x.label))}.`));
    if (c.milder.length) changes.push(s('recorded', `Milder than before: ${listText(c.milder.map((x) => x.category === 'headache' ? 'headache' : x.label))}.`));
    if (c.resolved.length) changes.push(s('recorded', `No longer present: ${listText(c.resolved.map((x) => x.label))}.`));
    if (c.unmentioned.length) changes.push(s('unknown', `Not mentioned this time, so it isn’t known if it has gone: ${listText(c.unmentioned.map((x) => x.label))}.`));
    if (c.ratingChange) changes.push(s('recorded', `Mood rating is ${Math.abs(c.ratingChange)} ${c.ratingChange > 0 ? 'higher' : 'lower'} than on ${fmtDay(prevDate)}.`));
    if (!changes.length) changes.push(s('recorded', `${since}, no differences were recorded.`));
  }

  // 3. Phase
  const phaseItems: Statement[] = [phase.phase
    ? s(phase.confidence === 'recorded' ? 'recorded' : 'estimate', phase.confidence === 'recorded' ? `Menstrual phase, day ${phase.cycleDay} of this cycle.` : `Possibly ${phase.phase.toLowerCase()}, on day ${phase.cycleDay} of this cycle.`)
    : s('unknown', 'No estimate for this day.')];
  phase.reasons.forEach((r) => phaseItems.push(s(!phase.phase || r.startsWith('It isn’t known') ? 'unknown' : r.startsWith('You') ? 'recorded' : 'estimate', r)));
  if (p && phase.confidence !== 'recorded') phaseItems.push(s('estimate', p.late ? `It was expected around ${fmtDay(p.next)}.` : `Your next period is expected around ${fmtDay(p.next)}, give or take ${plural(p.give, 'day')}.`));

  // 4. Hormones
  const hormones: Statement[] = [];
  if (phase.phase) hormones.push(s('possible', HORMONES[phase.phase]));
  else hormones.push(s('unknown', 'Without a reliable phase estimate, your current hormone pattern can’t be described.'));
  hormones.push(s('unknown', 'Hormone levels haven’t been measured, so this is general information rather than a reading of your body.'));

  // 5. Monitor
  const monitor: Statement[] = [];
  if (suggestPeriodConfirm) monitor.push(s('unknown', `You recorded period blood on ${fmtDay(suggestPeriodConfirm)}. If this is your period, add its first day.`));
  if (phase.phase === 'Menstrual') monitor.push(s('possible', 'Note how heavy it is each day. Soaking through pads, large clots or bad pain are worth telling a GP about.'));
  if (phase.phase === 'Premenstrual') monitor.push(s('possible', 'Some people notice cramps, sore breasts or mood changes now. Noting them shows whether it’s a pattern.'));
  if (p?.late) monitor.push(s('possible', 'Add the first day when your period starts.'));
  if (!monitor.length) monitor.push(s('unknown', 'Nothing specific. Carry on with check-ins if they’re helpful.'));

  // 6. Attention
  const attention: Statement[] = alerts.length
    ? alerts.map((a) => s('recorded', `${a.title}. ${a.text}`))
    : [has || periodToday ? s('recorded', 'Nothing you recorded matches this app’s warning signs. If something feels wrong, get advice anyway.') : s('unknown', 'There are no recent records to check. If something feels wrong, call 111.')];

  const short: Record<SectionId, string> = {
    recorded: !has ? periodToday ?? 'Nothing yet today' : cap([...digest.moods.map((m) => phraseOf('mood', m)), ...digest.symptoms.map((x) => x.label)].slice(0, 5).join(', ')),
    changes: !has || !prevDate ? 'Needs two days of check-ins' : changes[0].text.replace(/^Compared with [^,]+, newly recorded: /, 'New: ').replace(/^Compared with [^,]+, no differences.*/, 'Nothing').replace(/\.$/, ''),
    phase: !phase.phase ? p?.late ? `Period ${plural(p.late, 'day')} late` : 'No estimate yet' : phase.confidence === 'recorded' ? 'Menstrual' : `Possibly ${phase.phase.toLowerCase()}`,
    hormones: phase.phase ? SHORT_HORMONES[phase.phase] : 'Can’t be described right now',
    monitor: suggestPeriodConfirm ? 'Has your period started?' : phase.phase === 'Menstrual' ? 'How heavy it is each day' : phase.phase === 'Premenstrual' ? 'Cramps, sore breasts, mood' : p?.late ? 'Your period starting' : 'Nothing specific',
    attention: alerts.length ? alerts[0].title : has || periodToday ? 'No warning signs recorded' : 'Nothing recorded to check',
  };
  const section = (id: SectionId, title: string, items: Statement[]): Section => ({ id, title, short: short[id], items });
  return {
    date: on, digest, phase, alerts, suggestPeriodConfirm,
    sections: [
      section('recorded', 'Today', recorded), section('changes', 'Changed', changes), section('phase', 'Phase', phaseItems), section('hormones', 'Hormones', hormones),
      section('monitor', 'Watch for', monitor), section('attention', 'Warning signs', attention),
    ],
  };
};
