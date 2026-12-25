/**
 * Records that call for medical attention. These rules are deliberately cautious and never name a diagnosis.
 *
 * Sources (NHS, read December 2026):
 *   nhs.uk/conditions/ectopic-pregnancy/symptoms/
 *   nhs.uk/conditions/heavy-periods/
 *   nhs.uk/conditions/periods/
 *   nhs.uk/symptoms/missed-or-late-periods/
 *   nhs.uk/symptoms/irregular-periods/
 *   nhs.uk/symptoms/vaginal-bleeding-between-periods-or-after-sex/
 *   nhs.uk/symptoms/pelvic-pain/, /headaches/, /stomach-ache/, /fainting/
 * What still needs a clinician to look at it is in medical/claims.json.
 */
import type { CheckIn, Flow, HealthData, PeriodDay } from '../db/types';
import { addDays, diffDays, fmtDay, plural, type ISODate } from '../lib/dates';
import { currentPeriod, summariseCycles } from './cycle';
import { recordedDays } from './digest';
import { periodOn, plausible, predict } from './predict';

export type Level = 'emergency' | 'urgent' | 'advice';
export interface Alert { id: string; level: Level; title: string; text: string }
const RANK: Record<Level, number> = { emergency: 0, urgent: 1, advice: 2 };
const LOOK_BACK_DAYS = 1;
export const HEAVY = ['Very heavy or very painful bleeding', 'Call 111 for advice today. If you are soaking pads quickly and feel faint, dizzy or unwell, call 999 or go to A&E.'] as const;

export const needsAdvice = (flow?: Flow, d?: PeriodDay) => flow === 'very-heavy' || d?.clots === 'large' || d?.pain === 'severe';

export function checkSafety(data: HealthData, on: ISODate): Alert[] {
  const out = new Map<string, Alert>();
  const add = (id: string, level: Level, title: string, text: string) => {
    const e = out.get(id);
    if (!e || RANK[level] < RANK[e.level]) out.set(id, { id, level, title, text });
  };
  const recent = data.checkIns.filter((c) => c.date <= on && c.date >= addDays(on, -LOOK_BACK_DAYS));
  recent.forEach((c) => checkOne(c, add));

  for (const p of data.periods) for (const d of [on, addDays(on, -LOOK_BACK_DAYS)]) if (needsAdvice(p.flow?.[d], p.days?.[d])) add('heavy', 'urgent', HEAVY[0], `Recorded on ${fmtDay(d)}. ${HEAVY[1]}`);

  // NHS: a period usually lasts 2 to 7 days, and longer than 7 is a sign of heavy periods.
  const now = currentPeriod(data.periods, on), long = now ? diffDays(now.startDate, now.endDate ?? on) + 1 : 0;
  if (long > 7) add('long', 'advice', `Day ${long} of your period`, 'Most periods last 2 to 7 days. If this keeps happening, or it affects your life, see a GP. If your period has already ended, add the last day.');

  const p = predict(data, on);
  if (p && p.late >= 7) add('late', 'advice', `Your period is ${plural(p.late, 'day')} late`, 'Periods can be late for many reasons, such as stress, illness or a change in weight. If you could be pregnant, take a test. See a GP if you miss 3 in a row, or you have other symptoms.');

  const gaps = summariseCycles(data.periods, on).intervals.map((i) => i.days).filter(plausible).slice(-3);
  if (gaps.length === 3 && gaps.filter((d) => d < 21 || d > 35).length >= 2) add('irregular', 'advice', 'Your cycles are outside the usual range', `Your last three were ${gaps.join(', ')} days. Between 21 and 35 is usual. It’s often nothing serious, but a GP can check.`);

  const lengths = data.periods.filter((x) => x.endDate && x.endDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(-3).map((x) => diffDays(x.startDate, x.endDate!) + 1);
  if (!out.has('long') && lengths.filter((d) => d > 7).length >= 2) add('long', 'advice', 'Your periods keep lasting more than 7 days', `Your last ones were ${lengths.join(', ')} days. Between 2 and 7 is usual. Worth mentioning to a GP.`);

  // Bleeding outside a recorded period, and not right beside one. Only counts once periods are being recorded.
  const near = (d: ISODate) => [-2, -1, 0, 1, 2].some((n) => periodOn(data.periods, addDays(d, n), on));
  const blood = (c: CheckIn) => !!c.answers.bleeding?.selected.some((k) => k === 'spotting' || k === 'non-period');
  const between = [...new Set(data.checkIns.filter((c) => c.date <= on && c.date > addDays(on, -90) && blood(c) && !near(c.date)).map((c) => c.date))].sort();
  if (data.periods.length && between.length >= 2 && between.at(-1)! > addDays(on, -30)) add('between', 'advice', 'Bleeding between periods', `Noted on ${plural(between.length, 'day')} in the last 3 months. It’s not usually serious, but the NHS says always have it checked. See a GP or a sexual health clinic.`);
  // NHS: a missed period, unusual bleeding and tummy pain together need checking quickly.
  const tummy = recent.some((c) => c.answers.abdomen?.selected.some((k) => ['period-like', 'lower', 'left', 'right', 'general'].includes(k)));
  if (p && p.late >= 5 && tummy && recent.some(blood)) add('missed', 'urgent', 'Late period with bleeding and tummy pain', 'Call 111 or ask for an urgent GP appointment today, and take a pregnancy test if you could be pregnant. If the pain is severe, or you feel faint, call 999.');

  // Low mood: today's own words, then a pattern over recorded days.
  const lowDay = (d: ISODate) => data.checkIns.some((c) => c.date === d && (c.answers.mood?.selected.includes('low') || (typeof c.answers.mood?.details.rating === 'number' && c.answers.mood.details.rating <= 3)));
  const veryLow = recent.some((c) => typeof c.answers.mood?.details.rating === 'number' && c.answers.mood.details.rating <= 2);
  const last14 = recordedDays(data.checkIns).filter((d) => d <= on && d > addDays(on, -14));
  if (veryLow || last14.filter(lowDay).length >= 5) add('mood', 'advice', 'You don’t have to carry this alone', 'You’ve recorded feeling very low. A GP can help, and Samaritans are free to call day or night on 116 123. If you feel at risk of harming yourself, call 999 or go to A&E. For urgent mental health help, call 111.');

  return [...out.values()].sort((a, b) => RANK[a.level] - RANK[b.level]);
}

function checkOne(c: CheckIn, add: (id: string, level: Level, title: string, text: string) => void) {
  const sel = (cat: string) => c.answers[cat]?.selected ?? [];
  const det = (cat: string, k: string) => c.answers[cat]?.details[k];
  const has = (cat: string, ...ks: string[]) => ks.some((k) => sel(cat).includes(k));
  const when = `Recorded on ${fmtDay(c.date)} at ${c.time}.`;

  const pain = has('abdomen', 'period-like', 'lower', 'left', 'right', 'general');
  const severePain = pain && det('abdomen', 'severity') === 'severe';
  const oneSided = has('abdomen', 'left') !== has('abdomen', 'right');
  const faint = has('other', 'faint', 'collapsed') || (has('other', 'dizzy') && det('other', 'severity') === 'severe');
  const temp = det('fever', 'celsius');
  const hot = typeof temp === 'number' && temp >= 38;
  const bleeding = has('bleeding', 'period', 'non-period', 'spotting');

  if (has('other', 'collapsed') || (has('other', 'dizzy') && det('other', 'severity') === 'severe')) add('faint', 'emergency', 'Fainting or severe dizziness needs urgent assessment', `${when} Call 999 or go to A&E, especially if you also have abdominal pain, shoulder pain or bleeding.`);
  else if (has('other', 'faint')) add('faint', 'urgent', 'Feeling faint', `${when} Call 111 for advice today. If you faint, feel very dizzy or have abdominal pain, call 999 or go to A&E.`);

  // NHS pelvic pain: 999 or A&E if it's severe, getting worse, or comes with dizziness, faintness, shoulder-tip pain or heavy bleeding.
  const pelvic = has('abdomen', 'lower', 'left', 'right'), heavy = bleeding && det('bleeding', 'amount') === 'very-heavy';
  if (severePain || (pain && (faint || has('other', 'dizzy'))) || (pelvic && (det('abdomen', 'trend') === 'worse' || heavy))) add('pain', 'emergency', 'This kind of tummy pain needs urgent assessment', `${when} Call 999 or go to A&E now, even if you think you know the cause.`);
  else if (oneSided) add('pain', 'urgent', 'One-sided abdominal pain should be checked promptly', `${when} Call 111 today. If it becomes severe or sudden, or you feel faint or dizzy, call 999 or go to A&E.`);
  else if (pain && det('abdomen', 'trend') === 'worse') add('pain', 'urgent', 'Abdominal pain that is getting worse', `${when} Call 111 for advice today. If it becomes severe, call 999 or go to A&E.`);

  if (has('abdomen', 'shoulder')) add('shoulder', pain || faint || bleeding ? 'emergency' : 'urgent', 'Shoulder-tip pain should be assessed',
    pain || faint || bleeding ? `${when} Together with your other symptoms, this needs assessment now. Call 999 or go to A&E.` : `${when} An unusual pain where your shoulder ends and your arm begins needs same-day advice. Call 111.`);

  if (bleeding && (det('bleeding', 'amount') === 'very-heavy' || det('bleeding', 'clots') === 'large' || det('bleeding', 'pain') === 'severe')) add('heavy', 'urgent', HEAVY[0], `${when} ${HEAVY[1]}`);

  const noticed = (k: string) => { const v = det('discharge', k); return !!v && v !== 'no'; };
  const d = has('discharge', 'different', 'unusual');
  if (d && (det('discharge', 'smell') === 'strong' || noticed('itching') || noticed('burning') || noticed('pain'))) {
    if (hot || (pain && noticed('pain'))) add('discharge', 'urgent', 'Changed discharge with pain or fever', `${when} Call 111 or contact a sexual health clinic today.`);
    else add('discharge', 'advice', 'Worth having your discharge checked', `${when} These changes together have several possible causes. A sexual health clinic, GP or pharmacist can assess them.`);
  }

  if (has('headache', 'mild', 'moderate', 'severe')) {
    const w = det('headache', 'with');
    if (det('headache', 'kind') === 'sudden' || (Array.isArray(w) && (w.includes('stiff-neck') || (w.includes('vision') && has('headache', 'severe'))))) add('headache', 'emergency', 'This kind of headache needs urgent assessment', `${when} A sudden, extreme headache, or one with a stiff neck or loss of vision, needs 999 or A&E.`);
    else if (has('headache', 'severe')) add('headache', 'advice', 'Severe headache', `${when} Ask a pharmacist or call 111 if it doesn’t ease, keeps returning or gets worse.`);
  }

  if (hot) add('fever', pain || temp >= 39.5 ? 'urgent' : 'advice', `High temperature (${temp}°C)`, pain || temp >= 39.5 ? `${when} Call 111 today.` : `${when} Rest and drink fluids. Call 111 if it lasts, rises, or you develop abdominal pain.`);
  if (has('urination', 'burning', 'pain')) {
    const spread = hot || has('fever', 'feverish', 'chills') || has('abdomen', 'back') || has('skin', 'back');
    add('urine', spread ? 'urgent' : 'advice', 'Pain or burning when urinating', spread ? `${when} With back pain, chills or fever, call 111 today.` : `${when} A pharmacist or GP can assess this.`);
  }
}
