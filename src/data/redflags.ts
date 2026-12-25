/**
 * The danger rules, kept as plain data so a clinician can read and change them without touching the engine (src/engine/redflags.ts).
 * `source` is an id in medical/claims.json, which says where a rule comes from and whether it still needs a reviewer.
 *
 * emergency: 999 or A&E. urgent: 111 today. advice: a GP. Where NHS pages differ, the more careful one is used.
 */
export type Level = 'emergency' | 'urgent' | 'advice';

/** What a message can mention. Each is matched word by word, after spelling and punctuation are tidied. */
export const SIGNS = {
  faint: /\b(faint(ed|ing|s|ness)?(?! (line|positive|smell|pink|brown|spot))|pass(ed|ing|es)? out|black(ed|ing)? out|collaps\w+|lost consciousness|unconscious)\b/,
  dizzy: /\b(dizz\w+|light ?headed(ness)?|woozy)\b/,
  blood: /\b(bleed\w*|bled|blood|spotting|haemorrhag\w*|hemorrhag\w*|clots?|(on|during) my period)\b/,
  flow: /\b(bleed\w*|bled|blood|periods?|flow|pads?|tampons?|clots?)\b/,
  veryHeavy: /\b(very|extremely|really|so|super|too|insanely|incredibly|crazy|unusually) (\w+ )?heav(y|ily)\b|\b(bleed\w*|blood) (so|too|very) much\b|\b(so|too) much blood\b|\bflooding\b|\bgushing\b|\bhaemorrhag\w*|\b(huge|massive|very large) clots\b|\b(wont|doesnt|will not) stop bleeding\b|\bbleeding (wont|will not|doesnt) stop\b/,
  soaking: /\bsoak\w* (through )?((a|my|the|every|one|two|several) )*(pads?|tampons?)\b|\b(pads?|tampons?) (every|an|each) hour\b/,
  pain: /\b(pain\w*|hurt(s|ing)?|cramp\w*|(tummy|stomach|belly|pelvic) ?aches?|aching|agony)\b/,
  tummy: /\b(tummy|stomach|belly|abdom\w+|cramp\w*|period pains?)\b/,
  pelvic: /\b(pelvi\w+|lower (tummy|stomach|belly|abdom\w+)|womb|uterus|ovar(y|ies|ian))\b/,
  oneSide: /\b(one|left|right) sided?\b/,
  elsewhere: /\b(back|legs?|knees?|head|teeth|tooth|throat|arms?|foot|feet|breasts?|boobs?|nipples?|ears?|neck|wrists?|feelings|heart)\b/,
  severe: /\b(severe(ly)?|unbearable|worst|extreme|excruciating|agony|so bad|really bad|intense|cant (stand up|stand|walk|move))\b/,
  sudden: /\bsudden\w*\b/,
  worse: /\b(worse|worsen\w*|intensifying)\b/,
  pregnant: /\b(pregnan(t|cy)|expecting a baby|positive (pregnancy )?test)\b/,
  shoulder: /\bshoulder (tip )?(pain\w*|ache|hurts?)\b|\bpain in (the tip of )?(my|the) shoulder\b|\btip of my shoulder\b/,
  chest: /\bchest (pains?|hurts|tight\w*|is tight|feels tight)\b|\bpain in my chest\b/,
  breath: /\bcant (breathe|catch my breath)\b|\b(trouble|difficulty|struggling|hard) (to )?breath\w*\b|\bshort(ness)? of breath\b/,
  headache: /\b(head ?aches?|migraines?|head (hurts|pain))\b/,
  nerves: /\bstiff neck\b|\b(loss of|lost( my)?|losing( my)?|cant) (vision|sight|see)\b|\bnumb(ness)?\b|\bslurr\w+\b|\bconfused\b|\bhead injury\b|\bhit my head\b/,
  seizure: /\b(seizures?|convulsi\w+)\b/,
  hot: /\b(fever\w*|high temperature|shiver\w*)\b/,
  discharge: /\bdischarge\b/,
  long: /\b(bleed\w*|periods?) (?:(?:has|have|been|is|was|now|lasted|lasting|lasts|going|on|still|for|over|more|than|about|nearly) )*(?:[89]|[1-9]\d) days\b(?! (late|ago|early|away))|\b(bleed\w*|periods?) (?:(?:has|have|been|is|was|now|lasted|lasting|going|on|still|for|over|more|than|about|nearly) )*(?:[2-9]|two|three|four|several) weeks\b(?! (late|ago|early|away))|\bbleeding (?:for )?(?:over |more than )?a month\b/,
  menopause: /\b((after|since|past|through) (the |my )?menopause|post ?menopaus\w+)\b/,
  afterSex: /\b(bleed\w*|bled|blood|spotting) (after|during) (having )?sex\b|\bafter sex\b.*\b(bleed\w*|bled|blood)\b/,
  tampon: /\b(tampons?|(menstrual|period|moon) ?cups?)\b/,
  rash: /\brash(es)?\b|\bpeeling skin\b|\bskin (is )?peeling\b/,
  unwell: /\b((feel|feeling|felt|being|been) (really |very |so )?(sick|unwell|ill)|vomit\w*|throwing up|threw up|flu|(a|high|my|bad) temperature)\b/,
  colour: /\b(blue|grey|gray) (lips?|tongue|skin)\b|\b(lips?|tongue|skin) (is |are |has |have |gone |going |look\w* |turn\w* )+(blue|grey|gray)\b/,
  birth: /\b(gave birth|given birth|had (a|my|the) baby|post ?partum|(after|since) (the |giving )?birth(?! control))\b/,
  heavy: /\bheav(y|ily)\b/,
  bad: /\b(bad|terrible|awful|horrible)\b/,
  still: /\bbaby (\w+ )?(is |has |isnt |hasnt |not |stopped |barely |hardly )+(moving|moved|kicking|kicked)( less)?\b(?! (more|a lot|fine|well|normally))|\bbaby (moves|moving|kicks|kicking) less\b|\b(cant|cannot|not|havent|dont) (feel|felt|feeling) (my |the )?baby\b|\b(less|fewer|reduced|no) (baby )?(movements?|kicks)\b/,
  waters: /\bwaters? (have |has |just |might have )*(broke|broken|gone)\b|\b(fluid|water) (is )?(leaking|gushing|coming out)\b|\bleaking (fluid|water)\b/,
  vision: /\b(blurr\w*|flashing lights|vision|seeing (spots|stars))\b/,
  swelling: /\b(swollen|swelling|puffy)\b.*\b(face|hands?|feet|ankles?)\b|\b(face|hands?|feet|ankles?)\b.*\b(swollen|swelling|swelled|puffy)\b/,
  ribs: /\b(below|under|beneath) (my |the )?ribs?\b/,
  late: /\b(late|missed) (a |my )?period\b|\bperiods? (is |was |are )?(\w+ ){0,3}late\b/,
} satisfies Record<string, RegExp>;
export type Sign = keyof typeof SIGNS;

export interface Rule { id: string; level: Level; /** Every one of these. */ all: Sign[]; /** And at least one of these. */ any?: Sign[]; /** And at least one of these too. */ also?: Sign[]; not?: Sign[]; /** Only when it's said, not asked. */ said?: boolean; text: string; source: string }

const NOW = 'Please call 999 or go to A&E now. Don’t drive yourself.';
const EITHER = 'That needs a person, not me. Call 999 or go to A&E if it’s severe or sudden, or you feel faint, very dizzy or short of breath. If not, call 111 now.';
const TODAY = 'Please get this checked today: call 111, or ask for an urgent GP appointment. If it turns severe or sudden, or you feel faint, call 999.';

const MATERNITY = 'Please call your maternity unit or midwife now, day or night. If you can’t reach them, call 111. If you feel very unwell, call 999.';

/** Read from the top. The first that fits is used, so the most serious come first. */
export const RULES: Rule[] = [
  { id: 'pregnant-bleeding', level: 'emergency', all: ['pregnant', 'blood'], any: ['severe', 'sudden', 'shoulder', 'faint', 'dizzy', 'veryHeavy', 'heavy', 'soaking', 'unwell'], text: NOW, source: 'preg-bleed-999' },
  { id: 'colour', level: 'emergency', all: ['colour'], text: NOW, source: 'colour-999' },
  { id: 'tampon-999', level: 'emergency', all: ['tampon'], any: ['hot', 'rash', 'unwell', 'dizzy'], also: ['nerves', 'breath', 'faint'], text: `${NOW} If a tampon or cup is in, take it out, and tell them you were using one.`, source: 'tss-999' },
  { id: 'birth-bleeding', level: 'emergency', all: ['birth', 'blood'], any: ['veryHeavy', 'heavy', 'soaking', 'faint', 'dizzy'], text: NOW, source: 'birth-bleed' },
  { id: 'pregnant-pain', level: 'emergency', all: ['pregnant', 'pain'], any: ['severe', 'sudden', 'worse', 'shoulder', 'faint', 'dizzy'], text: NOW, source: 'pelvic-999' },
  { id: 'faint-bleeding', level: 'emergency', all: ['faint', 'flow'], text: NOW, source: 'faint-bleed-999' },
  { id: 'heavy-dizzy', level: 'emergency', all: ['flow'], any: ['veryHeavy', 'soaking'], also: ['dizzy', 'breath'], text: NOW, source: 'faint-bleed-999' },
  { id: 'pain-faint', level: 'emergency', all: ['pain'], any: ['faint', 'dizzy', 'breath'], not: ['headache'], text: NOW, source: 'pelvic-999' },
  { id: 'shoulder-with', level: 'emergency', all: ['shoulder'], any: ['tummy', 'pelvic', 'blood', 'faint', 'dizzy', 'pregnant'], text: NOW, source: 'pelvic-999' },
  { id: 'chest-breath', level: 'emergency', all: [], any: ['chest', 'breath'], text: 'Chest pain or trouble breathing needs help now. Call 999. Don’t drive yourself.', source: 'chest-999' },
  { id: 'seizure', level: 'emergency', all: ['seizure'], text: NOW, source: 'headache-999' },
  { id: 'headache-signs', level: 'emergency', all: ['headache'], any: ['nerves', 'sudden'], text: 'A sudden, very painful headache, or one with a stiff neck, numbness, confusion or loss of vision, needs 999 or A&E now.', source: 'headache-999' },
  { id: 'pregnant-head', level: 'urgent', all: ['headache'], any: ['pregnant', 'birth'], also: ['severe', 'bad', 'vision', 'swelling', 'ribs', 'unwell'], text: MATERNITY, source: 'pre-eclampsia' },
  { id: 'pregnant-signs', level: 'urgent', all: [], any: ['pregnant', 'birth'], also: ['vision', 'swelling', 'ribs'], text: MATERNITY, source: 'pre-eclampsia' },
  { id: 'baby-still', level: 'urgent', all: ['still'], text: MATERNITY, source: 'baby-moves' },
  { id: 'waters', level: 'urgent', all: ['waters'], text: MATERNITY, source: 'waters' },
  { id: 'tampon-111', level: 'urgent', all: ['tampon'], any: ['hot', 'rash', 'unwell', 'dizzy'], text: 'If a tampon or cup is in, take it out. Then call 111 now, and tell them you were using one. If you’re confused, short of breath, or your skin or lips look blue or grey, call 999.', source: 'tss-111' },
  { id: 'headache-severe', level: 'urgent', all: ['headache', 'severe'], text: 'For a bad headache that won’t ease, call 111. If it came on suddenly, or you have a stiff neck or loss of vision, call 999.', source: 'headache-111' },
  { id: 'pelvic-worse', level: 'emergency', all: ['pain', 'pelvic', 'worse'], text: NOW, source: 'pelvic-999' },
  { id: 'pelvic-heavy', level: 'emergency', all: ['pain', 'pelvic', 'veryHeavy'], text: NOW, source: 'pelvic-999' },
  { id: 'severe-pain', level: 'emergency', all: ['pain'], any: ['severe', 'sudden'], not: ['elsewhere', 'headache'], text: EITHER, source: 'pelvic-999' },
  { id: 'severe-pelvic', level: 'emergency', all: ['pain'], any: ['pelvic', 'tummy'], also: ['severe', 'sudden'], not: ['headache'], text: EITHER, source: 'pelvic-999' },
  { id: 'fainted', level: 'emergency', all: ['faint'], text: EITHER, source: 'faint-alone' },
  { id: 'soaking', level: 'emergency', all: ['soaking'], text: EITHER, source: 'soaking-review' },
  { id: 'shoulder', level: 'urgent', all: ['shoulder'], text: TODAY, source: 'shoulder-tip' },
  { id: 'pregnant-any', level: 'emergency', all: ['pregnant', 'blood'], text: 'Please get advice now: call your maternity or early pregnancy unit, or 111. If it’s heavy, very painful, or you feel faint, call 999.', source: 'preg-bleed-111' },
  { id: 'pregnant-ache', level: 'urgent', all: ['pregnant', 'pain'], said: true, text: TODAY, source: 'pelvic-111' },
  { id: 'late-one-side', level: 'urgent', all: ['late', 'pain', 'oneSide'], not: ['elsewhere', 'headache'], said: true, text: TODAY, source: 'one-side' },
  { id: 'pelvic-signs', level: 'urgent', all: ['pain'], any: ['hot', 'discharge'], not: ['headache'], text: TODAY, source: 'pelvic-111' },
  { id: 'worse-pain', level: 'urgent', all: ['pain', 'worse'], not: ['headache'], text: TODAY, source: 'pain-worse-111' },
  { id: 'severe-elsewhere', level: 'urgent', all: ['pain', 'severe'], not: ['headache'], text: TODAY, source: 'pain-worse-111' },
  { id: 'very-heavy', level: 'urgent', all: ['veryHeavy', 'flow'], text: 'Please call 111 for advice today. If you feel faint, dizzy or unwell, call 999.', source: 'heavy-111' },
  { id: 'long-bleed', level: 'advice', all: ['long'], text: 'Bleeding for more than 7 days is worth a GP appointment. If it’s very heavy, or you feel unwell, call 111 today.', source: 'long-gp' },
  { id: 'menopause', level: 'advice', all: ['menopause', 'blood'], text: 'Any bleeding after menopause should be checked by a GP, even a little, even once.', source: 'menopause-gp' },
  { id: 'after-sex', level: 'advice', all: ['afterSex'], text: 'Bleeding after sex isn’t usually serious, but always get it checked. See a GP or a sexual health clinic.', source: 'between-gp' },
];
