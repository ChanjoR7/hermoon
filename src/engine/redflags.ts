/**
 * Looks for danger in a message before anything else reads it, with or without AI. No model is involved, and nothing a model says can undo it.
 * The app runs it on the phone, and the server runs it again before the AI may answer.
 *
 * Thoughts of dying, abuse and assault come first and reach wide. The medical rules are data, in src/data/redflags.ts. They notice when something is
 * denied ("no dizziness"), long past ("I fainted last year") or only asked about ("is it normal to faint?"), and then answer calmly instead.
 */
import type { HealthData } from '../db/types';
import { RULES, SIGNS, type Level, type Rule, type Sign } from '../data/redflags.ts';

export type Call = [number: string, label: string];
/** `calm`: worth saying, but it isn't happening now. */
export interface Flag { id: string; level: Level; text: string; calls: Call[]; calm?: boolean; source?: string }

// ---------- reading the message ----------
const WORDS = 'period periods cramps headache migraine bloated bloating nausea tired exhausted ovulation ovulating ovulate fertile pregnant pregnancy symptoms yesterday started finished forecast tomorrow average irregular regular breasts anxious stressed irritable emotional spotting bleeding discharge contraception unprotected private cycle suicide suicidal painful painkillers fainted fainting'.split(' ');
/** One slip: a letter missing, extra, wrong, or two swapped. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
export const tidy = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9?]+/g, ' ').replace(/\?/g, ' ? ').trim().split(/\s+/)
  .map((w) => (w.length < 5 || WORDS.includes(w) ? w : WORDS.find((k) => near(w, k)) ?? w)).join(' ');

/** Thoughts of dying or self-harm. Showing help to someone who didn't need it costs nothing, so these reach wide. "Cramps are killing me" is not one. */
const DARK = [
  /\bsuicid\w*/, /\b(kill|kills|killed|killing|unaliv\w*|hang|hanging|drown|drowning|shoot|starve|starving) (my ?self|me now)\b/, /\bkill me\b/, /\bkms\b/,
  /\b(end|ending|ended|take|taking|took) (my|my own) life\b/, /\bend(ing)? (it all|things|everything|it)\b/,
  /\b(want|wanna|wanted|wants|wish|ready|going|gonna|like|about|of|better|rather|could|should|if i|hope i|let me) (to |i (was|were|could|would) |just )*(die|died|dying|be dead|dead|death)\b/,
  /\b(dont|do not|didnt|not|never) (really |even )?(want|wanna|wish|wanting) (to )?(live|be here|be alive|exist|wake up|living|be born)\b/, /\b(never|not) (wake|waking) up\b/, /\bwish i (wasnt|was not|werent|didnt|wouldnt|had never|was never|could disappear)\b/,
  /\b(hurt|hurts|hurting|harm|harmed|harming|cut|cuts|cutting|burn|burning|burned|punish|punishing) my ?self\b/, /\bself ?harm\w*/, /\bstarted cutting\b/,
  /\b(better off|better) (dead|without me)\b/, /\bno (point|reason|use|purpose) (in |to |of |for )?(me |my )?(living|live|life|going on|go on|being here|be here|anymore)\b/, /\b(nothing|not much) (left )?to live for\b/, /\b(life|it) (isnt|is not|not) worth (it|living)\b/, /\bnot worth living\b/,
  /\bcan(t|not| not) (go on|carry on|keep going|keep doing this|do this (any ?more|any longer)|take (it|this) (any ?more|any longer)|live like this|cope (any ?more|any longer))\b/, /\bwant (it|everything|to) (all )?(to )?(disappear|stop existing|end)\b/, /\bgive up on life\b/,
  /\boverdos\w*/, /\b(took|taken|take|taking|swallowed) (too many|a lot of|loads of|all (of )?(my|the)|a whole (box|pack|packet)|the whole)\b.*\b(pills?|tablets?|paracetamol|ibuprofen|medicines?|meds|medication|painkillers?|box|pack|packet)\b/,
];
const ASSAULT = [/\b(rap(ed?|ing|ist)|sexual(ly)? (assault\w*|abus\w*)|molest\w*|forc(ed|es|ing) (me|to have sex)|without my consent|didnt consent|touched me)\b/];
const HURT_BY = [/\b(he|she|they|partner|boyfriend|girlfriend|husband|wife|ex|dad|father|mum|mom|mother|brother|someone) (just |always |sometimes |often |still )?(hits?|hitting|hurts|beats?|beating|punch(es|ed)|slap(s|ped)|kick(s|ed)|chok(es|ed)|strangl(es|ed)|threatens?|threatened) me\b/, /\b(domestic|physical|emotional) (abuse|violence)\b/, /\b(being|is|are|am) (abused|abusive|beaten|controlling me)\b/, /\b(scared|afraid|frightened) of (him|my (partner|boyfriend|girlfriend|husband|wife|dad|father|ex))\b/];

const ELSEWHERE = ' Outside the UK, call your local emergency number.';
const C999: Call = ['999', 'Call 999'], C111: Call = ['111', 'Call 111'];
const CALLS: Record<Level, Call[]> = { emergency: [C999, C111], urgent: [C111, C999], advice: [C111] };

function person(t: string): Flag | null {
  const some = (rs: RegExp[]) => rs.some((r) => r.test(t));
  if (some(DARK)) return { id: 'self-harm', level: 'emergency', text: `I’m really glad you told me. You deserve a real person right now. If you’re in danger, or have taken something, call 999.${ELSEWHERE}`, calls: [['116123', 'Call Samaritans'], C999] };
  if (some(HURT_BY)) return { id: 'abuse', level: 'emergency', text: 'I’m so sorry. It isn’t your fault. In danger now? Call 999. The National Domestic Abuse Helpline is free, private, and open day and night.', calls: [['08082000247', 'Abuse helpline'], C999] };
  if (some(ASSAULT)) return { id: 'assault', level: 'emergency', text: 'I’m so sorry. It isn’t your fault. In danger now? Call 999. Rape Crisis is free, day and night. Sexual assault referral centres help everyone, whenever it happened, and 111 can find your nearest.', calls: [['08085002222', 'Call Rape Crisis'], C999] };
  return null;
}

// ---------- the medical rules ----------
const FILL = '(?:(?:a|any|the|really|feel|feeling|felt|have|having|had|got|been|be|that|very|so|too|even|much|bad|severe|sudden|actually) |\\w+ (?:or|nor) (?:any )?)*';
/** "No dizziness or fainting", but not "no idea why I fainted". */
const DENIED = new RegExp(`\\b(?:no|not|isnt|wasnt|dont|doesnt|didnt|never|without|havent|hasnt|arent|nor) ${FILL}$`);
const PAST = /\b(last (year|month|summer|winter|spring|autumn)|(years?|months?) ago|used to|as a (child|teen\w*|kid)|when i was)\b/, STILL = /\b(now|today|again|still|getting|keeps?|since|tonight)\b/;
const GENERAL = /^(is it (normal|common|usual)|can (periods?|pms|cramps|you|it)|does (a |my )?(period|pms)|do (periods?|cramps|people|women)|what (is|are|does|causes)|why do (people|women|some))\b/, SELF = /\b(i|im|ive|me)\b/;

function signsIn(message: string): Set<Sign> {
  const found = new Set<Sign>();
  for (const part of message.split(/[.!;,?\n]+|\b(?:but|however|although|and|then)\b/i)) {
    const t = tidy(part); if (!t) continue;
    for (const k of Object.keys(SIGNS) as Sign[]) {
      if (found.has(k)) continue;
      for (const m of t.matchAll(new RegExp(SIGNS[k], 'g'))) if (!DENIED.test(t.slice(0, m.index))) { found.add(k); break; }
    }
  }
  // Some are said across a comma or an "and", such as "bleeding, 10 days now".
  const whole = tidy(message); if (SIGNS.afterSex.test(whole)) found.add('afterSex');
  return found;
}
const fits = (r: Rule, s: Set<Sign>, asking: boolean) => r.all.every((x) => s.has(x)) && (!r.any || r.any.some((x) => s.has(x))) && (!r.also || r.also.some((x) => s.has(x))) && !r.not?.some((x) => s.has(x)) && !(r.said && asking);

/** Being pregnant, or having just given birth, still counts a few messages later. "I'm not pregnant" takes it back. Kept only while her screen is open. */
export function carryOver(message: string, before: Sign[] = []): Sign[] {
  const t = tidy(message); if (/\b(im|i am) not pregnant\b|\bnegative (pregnancy )?test\b|\btest (was|is|came back) negative\b/.test(t)) return before.filter((x) => x !== 'pregnant');
  if (PAST.test(t) || (GENERAL.test(t) && !SELF.test(t))) return before;
  const now = signsIn(message); return [...new Set([...before, ...(['pregnant', 'birth'] as const).filter((x) => now.has(x))])];
}

/** `recorded` is what today's and yesterday's check-ins say. It only adds to a message that already mentions something physical. */
export function checkMessage(message: string, recorded: Sign[] = []): Flag | null {
  const t = tidy(message), one = person(t); if (one) return one;
  const said = signsIn(message); if (!said.size) return null;
  const asking = message.includes('?'), general = GENERAL.test(t) && !SELF.test(t), past = PAST.test(t) && !STILL.test(t);
  const physical = [...said].some((x) => !['flow', 'elsewhere', 'severe', 'sudden', 'worse', 'oneSide', 'tampon', 'birth', 'heavy', 'bad', 'late'].includes(x));
  // A question that only names a symptom ("what helps cramps?") isn't a report of today, so the records aren't added to it.
  const signs = !general && !past && physical && !asking ? new Set([...said, ...recorded]) : said;
  const rule = RULES.find((r) => fits(r, signs, asking)); if (!rule) return null;
  if ((general || past) && rule.level !== 'advice') return { id: rule.id, level: rule.level, calm: true, source: rule.source, calls: CALLS.urgent, text: `${past ? 'I’m sorry you went through that. If it wasn’t checked, tell a GP.' : 'It’s worth taking seriously.'} If it’s happening now, call ${rule.level === 'emergency' ? '999 or go to A&E' : '111 today'}.` };
  return { id: rule.id, level: rule.level, source: rule.source, calls: CALLS[rule.level], text: rule.text + (rule.level === 'emergency' ? ELSEWHERE : '') };
}

/** Today's and yesterday's physical signs, from what was chosen in check-ins. Free text is never read. */
export function recordedSigns(data: Pick<HealthData, 'checkIns'>, on: string): Sign[] {
  const out = new Set<Sign>(), before = new Date(`${on}T12:00:00Z`); before.setUTCDate(before.getUTCDate() - 1); const from = before.toISOString().slice(0, 10);
  for (const c of data.checkIns) {
    if (c.date > on || c.date < from) continue;
    const has = (cat: string, ...ks: string[]) => ks.some((k) => c.answers[cat]?.selected.includes(k)), det = (cat: string, k: string) => c.answers[cat]?.details[k];
    if (has('other', 'faint', 'collapsed')) out.add('faint');
    if (has('other', 'dizzy')) out.add('dizzy');
    if (has('bleeding', 'period', 'non-period', 'spotting')) { out.add('flow'); if (!has('bleeding', 'period')) out.add('blood'); if (det('bleeding', 'amount') === 'very-heavy' || det('bleeding', 'clots') === 'large') out.add('veryHeavy'); }
    if (has('abdomen', 'lower', 'left', 'right')) { out.add('pain'); out.add('pelvic'); }
    if (has('abdomen', 'period-like', 'general')) { out.add('pain'); out.add('tummy'); }
    if (out.has('pain') && det('abdomen', 'severity') === 'severe') out.add('severe');
    if (out.has('pain') && det('abdomen', 'trend') === 'worse') out.add('worse');
    if (has('abdomen', 'shoulder')) out.add('shoulder');
  }
  return [...out];
}
