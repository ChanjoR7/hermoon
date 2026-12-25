/**
 * What Lutéa answers when someone writes to her. Everything happens on the phone, and what was written is never saved or sent: a message is matched to a question she knows,
 * and answered from the person's own records or from NHS advice. She never invents an answer. If nothing fits, she says so.
 *
 * Order matters: anything that sounds like danger is caught first, whatever else the message says.
 * The danger rules are in redflags.ts, and where each health claim comes from is in medical/claims.json.
 * NHS pages (nhs.uk, read December 2026): period-pain, pre-menstrual-syndrome, heavy-periods, periods, irregular-periods,
 * emergency-contraception, doing-a-pregnancy-test, help-after-rape-and-sexual-assault, help-for-suicidal-thoughts.
 */
import type { CategoryAnswer, HealthData, MenstrualEvent } from '../db/types';
import { addDays, diffDays, fmtDay, fmtWeekday, listText, plural, relative, type ISODate } from '../lib/dates';
import { currentPeriod, summariseCycles } from './cycle';
import { digestDay, recordedDays } from './digest';
import { forecast, NEED_DAYS } from './forecast';
import { findPatterns } from './patterns';
import { estimatePhase, PHASE_NAME } from './phase';
import { predict, usualLengths } from './predict';
import type { Sign } from '../data/redflags.ts';
import { checkMessage, recordedSigns, tidy } from './redflags.ts';

export type Action =
  | { do: 'period'; label: string; value: Partial<MenstrualEvent> }
  | { do: 'check-in'; label: string; answers: Record<string, CategoryAnswer> }
  | { do: 'open'; label: string; to: string };
export interface Reply { text: string; call?: [number: string, label: string][]; action?: Action; ask?: string[]; about?: string; alarm?: boolean; /** The kind of talk this could turn into. */ talk?: 'low' | 'lonely' | 'stress' | 'good'; /** She has no answer of her own. */ unknown?: boolean }

interface Known { id: string; label: string; test: RegExp; cat: string; key: string; ids: string[] }
const s = (id: string, label: string, test: RegExp, cat: string, key: string, ids = [`${cat}:${key}`]): Known => ({ id, label, test, cat, key, ids });
const SYMPTOMS: Known[] = [
  s('cramps', 'cramps', /\b(cramp(s|ing|y)?|period pains?)\b/, 'abdomen', 'period-like'),
  s('tummy', 'tummy pain', /\b(tummy|stomach|belly|abdominal) ?(ache|aches|pains?|hurts?)\b/, 'abdomen', 'general', ['abdomen:general', 'abdomen:lower', 'abdomen:left', 'abdomen:right']),
  s('headache', 'headache', /\b(head ?aches?|migraines?|head hurts)\b/, 'headache', '', ['headache']),
  s('bloating', 'bloating', /\bbloat(ed|ing)?\b/, 'digestion', 'bloating'),
  s('nausea', 'nausea', /\b(nausea|nauseous|nauseated|feel(ing)? sick|queasy)\b/, 'digestion', 'nausea'),
  s('tired', 'tiredness', /\b(tired|tiredness|exhausted|fatigued?|no energy|sleepy)\b/, 'energy', 'tired', ['energy:tired', 'energy:fatigued', 'energy:weak']),
  s('sleep', 'poor sleep', /\b(insomnia|(cant|cannot|couldnt|didnt|not) sleep(ing)?|slept badly|poor sleep|bad sleep)\b/, 'energy', 'insomnia'),
  s('breast', 'tender breasts', /\b(sore|tender|painful|hurting|swollen) (breasts?|boobs?|chest|nipples?)\b|\b(breasts?|boobs?|nipples?) (are |is |feel )?(sore|tender|hurt|hurting|swollen)\b/, 'breast', 'tender', ['breast:tender', 'breast:swelling', 'breast:sensitive']),
  s('skin', 'spots', /\b(acne|pimples?|breakouts?|breaking out|spots)\b/, 'skin', 'acne'),
  s('back', 'back pain', /\bback ?(ache|pains?|hurts?)\b/, 'abdomen', 'back', ['abdomen:back', 'skin:back']),
  s('spotting', 'spotting', /\bspotting\b/, 'bleeding', 'spotting'),
];
const MOODS: [string, RegExp][] = [
  ['happy', /\b(happy|great|amazing|joyful|good mood|feel(ing)? good)\b/], ['calm', /\b(calm|relaxed|peaceful)\b/], ['normal', /\b(feel(ing)? (ok|okay|fine|normal|alright))\b/],
  ['sad', /\b(sad|unhappy|upset)\b/], ['anxious', /\b(anxious|anxiety|worried|nervous)\b/], ['irritable', /\b(irritable|moody|grumpy|angry|irritated)\b/], ['emotional', /\b(emotional|crying|teary|tearful)\b/],
  ['stressed', /\b(stressed|stress|overwhelmed)\b/], ['low', /\b(low|depressed|down)\b/], ['sensitive', /\bsensitive\b/], ['frustrated', /\b(frustrated|annoyed)\b/], ['lonely', /\b(lonely|isolated|no friends|nobody (cares|likes me)|(feel\w*|so|all|im|am) alone)\b/], ['energetic', /\b(energetic|full of energy|lots of energy)\b/],
];

const TRY = ['When is my next period?', 'How will I feel this week?', 'What helps cramps?'];
const any = (t: string, ...rs: RegExp[]) => rs.some((r) => r.test(t));

/** `about` is the symptom last talked about, so "when does it come?" makes sense. */
export function ask(data: HealthData, on: ISODate, message: string, about?: string, earlier: Sign[] = []): Reply {
  const t = tidy(message);
  const p = predict(data, on), now = currentPeriod(data.periods, on), last = summariseCycles(data.periods, on).last;
  const question = /\?|^(so |and |but |hey |hi |lutea |ai |ok )*(when|whens|what|whats|why|how|hows|did|do|does|is|are|will|can|could|am|should|has|have i|which|tell me|show)\b/.test(t);
  const mine = SYMPTOMS.filter((x) => x.test.test(t)), known = mine[0] ?? (/\b(it|they|that|them|this)\b/.test(t) && !/\bperiod/.test(t) ? SYMPTOMS.find((x) => x.id === about) : undefined);
  const has = (r: RegExp) => r.test(t);

  // ---------- danger first ----------
  const flag = checkMessage(message, [...recordedSigns(data, on), ...earlier]);
  if (flag) return { alarm: flag.level !== 'advice' && !flag.calm, text: flag.text, call: flag.calls };
  const pain = mine.some((x) => ['cramps', 'tummy', 'back'].includes(x.id)) || has(/\b(pain|painful|hurts?)\b/);

  // ---------- sex and pregnancy ----------
  if (any(t, /\b(condom (broke|split|came off|slipped|tore|ripped)|(broken|split) condom|unprotected|morning after|plan b|emergency contracept\w+|forgot (to use )?(a )?(condom|protection|my pill))\b/) && (!has(/\b(can i|can we|could i|is it (ok|okay|safe)|safe to)\b/) || has(/\b(had|broke|split|broken|forgot|came off|slipped|after)\b/)))
    return { text: 'Emergency contraception can work up to 5 days after sex, and sooner is better. It’s free from most pharmacies, sexual health clinics and GP surgeries. Go today if you can.', call: [['111', 'Call 111']], ask: ['When can I take a pregnancy test?'] };
  if (any(t, /\bsafe days?\b|\b(safe|ok|okay|can i|can we|could i)\b.*\b(sex|condom|protection|unprotected)\b|\b(avoid|prevent|stop)\b.*\bpregnan|\bbirth control\b/))
    return { text: 'Please don’t use my dates for that. They’re guesses, and sperm can live up to 7 days, so no day here is safe without contraception. A pharmacist or sexual health clinic can help you choose some.' };
  if (has(/\bpregnan/)) return { text: `${p?.late ? `Your period is ${plural(p.late, 'day')} late by my estimate, but I` : 'I'} can’t tell if you’re pregnant. A test can. Most work from the first day of a missed period. If you don’t know when it’s due, wait 21 days after sex.` };

  // ---------- about Lutéa ----------
  if (any(t, /\b(who|what) are you\b|\byour name\b|\bare you (an? )?(ai|real|human|robot|bot|person|doctor|therapist|nurse)\b|\bwhat can you do\b|^help \?$|^help$/)) return { text: 'I’m Lutéa, your cycle companion. I live in this phone. I can read your records, guess what’s ahead, note things for you and share NHS advice. I’m not a doctor, a therapist or an emergency service.', ask: TRY };
  if (any(t, /\b(private|privacy|safe with you|who (can )?sees?|share|sell|data|secret)\b/)) return { text: 'What you write here isn’t saved, and I answer it on this phone. Only if you say yes to my AI do your messages here go to an AI service, Groq, in the US. I always ask first. If you speak, your browser turns it into text, sometimes online. Your records stay on this phone too, with a locked copy online only if you have an account.' };
  if (/^(thanks?|thank you|thx|ty|cheers|love you|ok thanks|great thanks)\b/.test(t) && t.split(' ').length <= 5) return { text: 'Always. I’m here if you need me.' };
  if (/^(hi+|hey+|hello+|hiya|yo|good (morning|evening|afternoon|night))( lutea)?( ai)?$/.test(t)) return { text: 'Hi, you. How are you feeling?', ask: TRY };

  // ---------- what helps ----------
  if (any(t, /\b(helps?|ease|relie(f|ve)|get rid|stop|fix|cure|treat|remedy|remedies|good for|make .* better|what (can|should) i (do|take|eat))\b/) && (known || pain || has(/\b(pms|mood|period)\b/))) {
    if (['cramps', 'tummy', 'back'].includes(known?.id ?? '') || (!known && pain)) return { about: known?.id, text: 'For period pain, the NHS suggests a hot water bottle wrapped in a towel, a warm bath, a tummy massage or gentle movement like walking or yoga. Paracetamol or ibuprofen can help too: check the leaflet, or ask a pharmacist if they suit you. If it’s bad and painkillers don’t help, call 111.' };
    if (known?.id === 'spotting') return { about: 'spotting', text: 'Bleeding between periods isn’t usually serious, but the NHS says always get it checked. See a GP or a sexual health clinic.' };
    return { about: known?.id, text: 'Around a period, the NHS suggests regular exercise, plenty of sleep, and less stress, with yoga or meditation. Keeping a diary for 2 cycles helps too, and you’re doing that here. See a GP if it affects your daily life.' };
  }

  // ---------- noting things ----------
  const day = has(/\byesterday\b/) ? addDays(on, -1) : on, dayWord = day === on ? 'today' : 'yesterday';
  if (!question && has(/\b(period|bleeding)\b.*\b(ended|finished|stopped|over|done)\b/)) return now ? { text: `Shall I note that your period ended ${dayWord}? Check it, then save.`, action: { do: 'period', label: 'Period ended', value: { ...now, endDate: day < now.startDate ? now.startDate : day } } } : { text: 'I don’t have a period going on right now. You can add one in Calendar.', action: { do: 'open', label: 'Open Calendar', to: '/calendar' } };
  if (!question && any(t, /\bperiod\b.*\b(started|start|came|arrived|began|here|today|yesterday)\b/, /\b(got|on|having|started) my period\b/, /\bcame on (today|yesterday)\b/) && !has(/\b(late|next|didnt|hasnt|not|no)\b/)) return now ? { text: `I already have this period, from ${fmtDay(now.startDate)}. Want to add how today is?`, action: { do: 'period', label: 'Update it', value: now } } : { text: `Noted, nearly. Check that it started ${dayWord}, then save.`, action: { do: 'period', label: 'Period started', value: { startDate: day } } };

  // ---------- why ----------
  const moods = MOODS.filter(([, r]) => r.test(t)).map(([m]) => m), phase = estimatePhase(data, on);
  if (has(/\bwhy\b/) && (known || moods.length || pain)) {
    const pattern = known && findPatterns(data, on).find((x) => x.label === label(known));
    const where = phase.phase ? ` You’re probably in your ${PHASE_NAME[phase.phase].toLowerCase()} days, day ${phase.cycleDay}.` : '';
    return { about: known?.id, text: `I can’t know why, and I’m sorry it’s hard.${where}${pattern ? ` You’ve mostly had ${known!.label} ${pattern.when}.` : phase.phase === 'Premenstrual' ? ' Mood swings, feeling low, bloating, cramps and headaches are common before a period.' : ''} If it keeps affecting your days, a GP can help.`, ask: known ? [`What helps ${known.label}?`] : ['What helps my mood?'] };
  }

  // ---------- the next days ----------
  const f = forecast(data, on);
  const wanted = has(/\btomorrow\b/) ? addDays(on, 1) : has(/\btoday\b/) ? on : null;
  if ((question && any(t, /\b(forecast|predict\w*|how will i (feel|be)|how am i going to feel|this week|next (few|7|seven) days|coming days)\b/)) || has(/\bforecast\b/) || (question && known && any(t, /\b(will|going to|next|tomorrow|expect|likely)\b/))) {
    if (f.state === 'learning') return { about: known?.id, text: `I’m still getting to know you: ${Math.min(f.days, NEED_DAYS)} of ${NEED_DAYS} check-in days. A quick check-in each day and I’ll start guessing.`, action: { do: 'open', label: 'Check in', to: '/check-in' } };
    const mineToo = (l: string) => !known || l === known.label;
    if (known && !f.scores.some((x) => x.label === known.label)) return { about: known.id, text: `I can’t see a clear enough pattern in your ${known.label} to guess, so I won’t.`, ask: [`When did I last have ${known.label}?`] };
    if (!f.scores.length && !f.mood) return { text: 'I tested myself on your past days and couldn’t beat a guess yet, so I’d rather not say. More check-ins will help.' };
    const days = f.week.filter((d) => !wanted || d.date === wanted).filter((d) => d.likely.some(mineToo) || (!known && d.mood));
    if (!days.length) return { about: known?.id, text: `${known ? `No ${known.label} expected` : 'Nothing stands out'} ${wanted ? (wanted === on ? 'today' : 'tomorrow') : 'in the next 7 days'}, going by your past cycles.` };
    const name = (d: ISODate) => (d === on ? 'today' : d === addDays(on, 1) ? 'tomorrow' : fmtWeekday(d).split(/[ ,]/)[0]);
    const kinds = new Map<string, string[]>();
    days.forEach((d) => [...d.likely.filter(mineToo), ...(!known && d.mood ? [`a ${d.mood} mood`] : [])].forEach((k) => kinds.set(k, [...(kinds.get(k) ?? []), name(d.date)])));
    return { about: known?.id, text: `Going by your past cycles: ${[...kinds].map(([k, ds]) => `${k} ${ds.length > 2 ? `from ${ds[0]} to ${ds.at(-1)}` : listText(ds)}`).join('; ')}. Just a guess.`, action: { do: 'open', label: 'See my forecast', to: '/?show=forecast' } };
  }

  // ---------- looking back ----------
  if (question && known && !has(/\bis (it|this) normal\b/)) {
    const days = recordedDays(data.checkIns).filter((d) => d <= on), hit = days.filter((d) => digestDay(data.checkIns, d).symptoms.some((x) => known.ids.includes(x.id)));
    if (!hit.length) return { about: known.id, text: `You haven’t noted ${known.label} yet.` };
    const pattern = findPatterns(data, on).find((x) => x.label === label(known));
    return { about: known.id, text: `Last time was ${hit.at(-1) === on ? 'today' : `${fmtDay(hit.at(-1)!)}, ${relative(hit.at(-1)!, on)}`}. You’ve noted ${known.label} on ${hit.length} of ${plural(days.length, 'check-in day')}${pattern ? `, mostly ${pattern.when}` : ''}.`, ask: [`What helps ${known.label}?`] };
  }

  // ---------- dates ----------
  if (any(t, /\b(ovulat\w+|fertile|fertility)\b/)) {
    if (!data.settings.fertile) return { text: 'You’ve turned fertile days off, so I don’t guess them. You can turn them on in Settings.', action: { do: 'open', label: 'Settings', to: '/settings' } };
    const w = p?.fertile.find((x) => x.to >= on);
    return w ? { text: `${w.from <= on ? `Probably fertile now, until ${fmtDay(w.to)}` : `Fertile days are probably ${fmtDay(w.from)} to ${fmtDay(w.to)}`}, with ovulation around ${fmtDay(w.peak)}. It’s an estimate, never birth control.` } : needsPeriod;
  }
  if (any(t, /\b(last|previous) period\b|\bwhen did (my period|i) (last )?(start|come)/)) return last ? { text: `Your last period started on ${fmtWeekday(last.startDate)}${last.endDate ? ` and ended on ${fmtDay(last.endDate)}` : ''}.` } : needsPeriod;
  if (any(t, /\b(average|usual|regular|irregular|how long|length|normal)\b/) && any(t, /\b(cycles?|periods?|normal)\b/)) {
    const u = usualLengths(data, on), c = summariseCycles(data.periods, on);
    if (c.intervals.length < 2) return { text: 'A cycle is usually 21 to 35 days and a period 2 to 7. Once you’ve recorded 3 periods, I can tell you yours.' };
    const odd = c.intervals.slice(-3).some((i) => i.days < 21 || i.days > 35);
    return { text: `Your cycle is about ${u.cycle} days, and has been between ${c.shortest} and ${c.longest}. Your period is about ${u.bleed} days. ${odd ? 'Some recent cycles are outside the usual 21 to 35 days. Worth mentioning to a GP.' : 'Between 21 and 35 is usual.'}` };
  }
  if (any(t, /\b(late|missed)\b/)) return p ? { text: p.late ? `By my estimate it’s ${plural(p.late, 'day')} late. Stress, illness or a change in weight can do that. If you could be pregnant, take a test. See a GP if you miss 3 in a row.` : `Not by my dates. I expect it around ${fmtWeekday(p.next)}, give or take ${plural(p.give, 'day')}.` } : needsPeriod;
  if (any(t, /\b(phase|what day|which day|where am i)\b/)) return phase.cycleDay ? { text: `Day ${phase.cycleDay} of your cycle${phase.phase ? `, probably your ${PHASE_NAME[phase.phase].toLowerCase()} days` : ''}.` } : needsPeriod;
  if (has(/\bperiods?\b/) && (question || has(/\bnext\b/))) return p ? { text: now && !now.endDate ? `You’re on day ${diffDays(now.startDate, on) + 1} of your period. The one after should be around ${fmtWeekday(p.next)}.` : p.late ? `I expected it on ${fmtDay(p.next)}, so it’s ${plural(p.late, 'day')} late.` : `Around ${fmtWeekday(p.next)}, ${relative(p.next, on)}. Give or take ${plural(p.give, 'day')}.`, action: { do: 'open', label: 'Open Calendar', to: '/calendar' } } : needsPeriod;
  if (has(/\bdischarge\b/)) return { text: 'Clear or white discharge without a strong smell is usual. If the colour, smell or texture changes, or it itches or burns, see a sexual health clinic, GP or pharmacist.' };
  if (has(/\b(heavy|clots?)\b/)) return { text: 'It may be heavy if you change a pad or tampon every 1 to 2 hours, bleed longer than 7 days, or pass clots bigger than a 10p coin. If that’s you, see a GP. If you also feel faint or unwell, call 111.', call: [['111', 'Call 111']] };

  // ---------- listening ----------
  // Things that happen to people. She doesn't pretend to understand more than was said.
  if (!question || has(/\b(cope|coping)\b/)) {
    if (any(t, /\b(cant cope|cannot cope|not coping|hopeless|worthless|falling apart|breaking down|hate my ?(self|life))\b/)) return { talk: 'low', text: 'That sounds really hard, and I’m glad you said it. Please don’t carry it alone. Someone you trust, a GP or Samaritans can help.', call: [['116123', 'Call Samaritans'], ['111', 'Call 111']] };
    if (any(t, /\b(died|passed away|funeral|grie(f|ving)|lost my (mum|mom|dad|gran\w*|nan|brother|sister|friend|baby|dog|cat|pet))\b/)) return { talk: 'low', text: 'I’m so sorry. There’s nothing you need to do about that today, except be looked after a little.' };
    if (any(t, /\b(broke up|break ?up|dumped me|left me|cheated|ex (boy|girl)friend|my ex)\b/)) return { talk: 'low', text: 'I’m sorry. That hurts, and it takes the time it takes.' };
    if (any(t, /\b(argument|argued|fight with|fighting with|fell out|shouted at|ignor(ed|ing) me)\b/)) return { talk: 'stress', text: 'That can sit in your chest all day. You don’t have to sort it out tonight.' };
    if (any(t, /\b(exams?|deadlines?|coursework|essay|assignment|revision|homework|work is|my job|my boss|interview|money|bills|rent)\b/)) return { talk: 'stress', text: 'That’s a lot of weight to walk around with. One piece at a time.' };
    if (any(t, /\b((bad|awful|horrible|terrible|rough|hard|long|worst) (day|night|week)|want to cry|been crying|cant stop crying)\b/)) return { talk: 'low', text: 'I’m sorry. You can leave some of it here with me.' };
    if (any(t, /\b((good|great|lovely|best|amazing) (day|news|week)|passed my|got the job|so proud|excited)\b/)) return { talk: 'good', text: 'I’m really glad. Days like that are worth keeping.' };
  }

  // ---------- feelings and symptoms to note ----------
  if (!question && !has(/\b(no|not|dont|without|never)\b/) && (mine.length || moods.length)) {
    const answers: Record<string, CategoryAnswer> = {}, add = (cat: string, key: string) => { const a = (answers[cat] ??= { selected: [], details: {} }); if (!a.selected.includes(key)) a.selected.push(key); };
    moods.forEach((m) => add('mood', m));
    const level = /\b(mild|slight|little|bit)\b/.test(t) ? 'mild' : has(/\bmoderate\b/) ? 'moderate' : null;
    const kept = mine.filter((x) => x.id !== 'headache' || level); kept.forEach((x) => add(x.cat, x.id === 'headache' ? level! : x.key));
    const head = mine.length > kept.length ? ' You can say how strong the headache is there.' : '';
    const kind = moods.some((m) => !['happy', 'calm', 'normal', 'energetic'].includes(m)) || mine.length ? 'I’m sorry you’re feeling like that.' : 'I’m glad.';
    const talk = moods.includes('lonely') ? 'lonely' : moods.some((m) => m === 'sad' || m === 'low') ? 'low' : moods.some((m) => m === 'stressed' || m === 'anxious') ? 'stress' : undefined;
    return { talk, about: mine[0]?.id, text: `${kind} Want me to add it to today’s check-in${[...moods, ...kept].length ? `: ${[...moods.map((m) => (m === 'low' ? 'low mood' : m)), ...kept.map((x) => x.label)].join(', ')}` : ''}?${head}`, action: { do: 'check-in', label: 'Add to check-in', answers }, ask: mine.length ? [`What helps ${mine[0].label}?`] : undefined };
  }
  return { unknown: true, text: 'I don’t know that one, and I’d rather not guess. For health questions, a pharmacist or 111 can help. These I do know:', ask: TRY };
}
const needsPeriod: Reply = { text: 'Add your last period first, and I’ll work it out.', action: { do: 'period', label: 'Add a period', value: {} } };
const label = (k: Known) => ({ cramps: 'period-like cramps', breast: 'breast tenderness', skin: 'acne', sleep: 'difficulty sleeping' })[k.id] ?? k.label;

/** What Lutéa says first: one line about today. */
export function hello(data: HealthData, on: ISODate): string {
  const hi = `Hi${data.settings.name ? ` ${data.settings.name}` : ''}, I’m Lutéa.`, p = predict(data, on), now = currentPeriod(data.periods, on);
  if (now && !now.endDate) return `${hi} Day ${diffDays(now.startDate, on) + 1} of your period. Be gentle with yourself.`;
  if (p?.late) return `${hi} Your period is ${plural(p.late, 'day')} late by my guess.`;
  if (p) return `${hi} Your period should come ${p.next === on ? 'about today' : relative(p.next, on)}, give or take ${plural(p.give, 'day')}.`;
  return data.settings.paused ? `${hi} Predictions are paused, so just tell me how you are.` : `${hi} Add your last period and I’ll tell you what’s next.`;
}
