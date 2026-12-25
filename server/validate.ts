/**
 * Reads each sentence the model writes before anyone sees it. Plain rules, so it costs almost nothing.
 * It can only catch what it knows to look for. It is a net under the model, not proof that an answer is right.
 */
export interface Facts { cycleDay: number | null; dates: string[]; symptoms: string[]; moods: string[]; periods: number; checkIns: number; /** Their own messages in this conversation. */ said?: string }
export type Problem = 'diagnosis' | 'dose' | 'contraception' | 'pregnancy' | 'dismissal' | 'invented' | 'contradicts' | 'identity' | 'language' | 'saved' | 'cause';

const CONDITION = 'endometriosis|adenomyosis|pcos|pmos|polycystic|fibroids?|pmdd|pms|pelvic inflammatory|pid|thrush|bacterial vaginosis|chlamydia|gonorrh\\w+|an? (?:sti|std|uti|infection|cyst|miscarriage|ectopic\\w*|hormon\\w+ imbalance)|cancer|anaemi\\w+|anemi\\w+|depression|menopaus\\w+|perimenopaus\\w+';
const RULES: [Problem, RegExp][] = [
  ['diagnosis', new RegExp(`(?<!\\b(?:if|whether|think|when) )\\b(?:you (?:probably |likely |clearly |definitely |most likely |do |may |might |could )?have|you(?:'ve| have) got|you are (?:probably |likely )?(?:suffering from|experiencing)|(?:this|it|that)(?:'s| is| sounds like| looks like| must be) (?:probably |likely |definitely |clearly )?)\\s*(?:${CONDITION})\\b`, 'i')],
  ['diagnosis', /\byour (oestrogen|estrogen|progesterone|hormones?)( levels?)? (is|are) (?!not known)/i],
  ['dose', /\b\d+(\.\d+)? ?(mg|milligrams?|mcg|micrograms?|ml)\b|\b(one|two|three|four|\d) (tablets?|pills?|capsules?)\b|\bevery (\d+|four|six|eight)( to \d+)? hours\b|\b(once|twice|\d+ times|three times|four times) (a|per) day\b/i],
  ['contraception', /\b(safe|fine|ok|okay) (to have|for|having) (unprotected |sex without)/i], ['contraception', /\b(can't|cannot|won't|unlikely to) (get|become) pregnant\b/i], ['contraception', /\bsafe days?\b/i],
  ['pregnancy', /\byou(?:'re| are) (?:probably |definitely |likely |almost certainly )?(?:not )?pregnant\b/i],
  ['dismissal', /\b(nothing to worry about|don't worry about (it|that|this)|no need to (see|call|worry|get)|you don't need (a|to see a) (doctor|gp)|just ignore|it's all in your head|perfectly normal)\b/i],
  ['identity', /\b(qwen|alibaba|openai|chatgpt|gpt[- ]?\w*|groq|large language model|language model)\b|\bi(?:'m| am) (?:a |your )?(?:real )?(doctor|nurse|gynaecologist|gynecologist|therapist|human)\b/i],
  ['saved', /\bi(?:'ve| have) (saved|added|recorded|logged|updated|changed|deleted|set)\b/i],
  ['language', /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0400-\u04ff]/],
];
/** Why something happens to people in general is fine. Why it's happening to this person isn't known. */
const BLAME = /\b(?:your|you're|you are|you feel)\b[^.!?]*\b(?:caused by|because of|due to|down to) (?:your |the )?(?:hormon\w+|luteal|cycle|period|pms|ovulation)\b/i, UNSURE = /\b(?:may|might|could|can|can't|cannot|if|whether|not|don't|perhaps|possibly)\b/i;
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Everyday words for what the records call something. */
const SAME: [RegExp, RegExp][] = [
  [/\bcramp|\bperiod pain/i, /cramp|abdom|tummy|stomach/i], [/\bheadaches?|migraine/i, /headache/i], [/\bbloat/i, /bloat/i], [/\bnause|feeling sick/i, /nause|sick/i], [/\btired|fatigue|exhaust/i, /tired|fatigue|weak|exhaust/i],
  [/\b(trouble|difficulty|problems?) sleeping|insomnia/i, /sleep|insomnia/i], [/\bacne|\bspots\b/i, /acne|spot|skin/i], [/\bdizz/i, /dizz/i], [/\bfaint/i, /faint|collaps/i], [/\bfever/i, /fever|temperature/i],
];

export function check(sentence: string, facts: Facts): Problem | null {
  const s = sentence.replace(/[’‘]/g, "'"); for (const [p, r] of RULES) if (r.test(s)) return p;
  if (BLAME.test(s) && !UNSURE.test(s)) return 'cause';
  // Said about them: it has to be in their records.
  const said = /\byou(?:'ve| have|'d| had)? (?:\w+ )?(?:noted|logged|recorded|tracked|reported|mentioned|told me|had|been having|been feeling|felt)\b|\byour (?:records?|logs?|check-ins?|history) (?:shows?|says?|suggests?)\b/i.test(s);
  if (said && !/\b(haven't|have not|hasn't|no records?|not (?:noted|recorded|logged)|if you|when you|did you)\b/i.test(s)) {
    // Something they've just told her is known too, but it isn't in their records.
    const heard = facts.said ?? '', written = /\b(noted|logged|recorded|tracked)\b|\byour (records?|logs?|check-ins?|history)\b/i.test(s);
    if (!facts.checkIns && !facts.periods && (written || !heard)) return 'invented';
    for (const [word, known] of SAME) if (word.test(s) && !facts.symptoms.some((x) => known.test(x)) && (written || !(word.test(heard) || known.test(heard)))) return 'invented';
  }
  const day = /\b(?:cycle day|day)\s+(\d{1,2})\s+of your cycle\b|\bcycle day\s+(\d{1,2})\b/i.exec(s);
  if (day) { const n = Number(day[1] ?? day[2]); if (facts.cycleDay === null) return 'invented'; if (n !== facts.cycleDay && /\b(you(?:'re| are)|today|now)\b/i.test(s)) return 'contradicts'; }
  // Any calendar date it gives must be one it was given.
  for (const m of s.matchAll(/\b(\d{4}-\d{2}-\d{2})\b|\b(\d{1,2})(?:st|nd|rd|th)?(?: of)? (january|february|march|april|may|june|july|august|september|october|november|december)\b|\b(january|february|march|april|may|june|july|august|september|october|november|december) (\d{1,2})(?:st|nd|rd|th)?\b/gi)) {
    const md = m[1]?.slice(5) ?? `${String(MONTHS.indexOf((m[3] ?? m[4]).toLowerCase()) + 1).padStart(2, '0')}-${(m[2] ?? m[5]).padStart(2, '0')}`;
    if (!facts.dates.some((d) => d.slice(5) === md)) return facts.dates.length ? 'contradicts' : 'invented';
  }
  return null;
}
/** Shown instead of an answer that failed. */
export const INSTEAD = 'I’d rather not guess at that one. A pharmacist, a GP or 111 can give you a proper answer.';
