/**
 * The daily check-in, described as data. The form, the saved observations, the
 * summaries and the interpretation rules all read from this one definition.
 */
import type { CategoryAnswer } from '../db/types';

export interface Option {
  id: string;
  label: string;
  /** Lower-case wording for sentences. Defaults to the label in lower case. */
  phrase?: string;
  /** Recorded as "absent / normal" rather than as a symptom. */
  clear?: boolean;
  /** Options this one can't be combined with. '*' means every other option. */
  conflicts?: string[] | '*';
}
export interface Field {
  id: string;
  label: string;
  type: 'single' | 'multi' | 'text' | 'long' | 'number' | 'scale';
  options?: Option[];
  min?: number; max?: number; step?: number; unit?: string;
  /** Shown only when one of these options is selected. Omit to show whenever any non-clear option is selected. */
  when?: string[] | 'always';
  placeholder?: string;
}
export interface Category {
  id: string;
  title: string;
  hint: string;
  required?: boolean;
  single?: boolean;
  options: Option[];
  fields: Field[];
}

const o = (id: string, label: string, extra: Partial<Option> = {}): Option => ({ id, label, ...extra });
const none = (id: string, label: string, extra: Partial<Option> = {}) => o(id, label, { clear: true, conflicts: '*', ...extra });
const severity: Field = { id: 'severity', label: 'How strong is it?', type: 'single', options: [o('mild', 'Mild'), o('moderate', 'Moderate'), o('severe', 'Severe')] };
const amount = [o('very-light', 'Very light'), o('light', 'Light'), o('moderate', 'Moderate'), o('heavy', 'Heavy'), o('very-heavy', 'Very heavy')];
const notes: Field = { id: 'notes', label: 'Notes', type: 'long' };
const other = (when: string): Field => ({ id: 'other', label: 'What did you notice?', type: 'text', when: [when] });
const yesNo = (id: string, label: string): Field => ({ id, label, type: 'single', options: [o('no', 'No'), o('mild', 'A little'), o('strong', 'Yes, clearly')] });

export const CATEGORIES: Category[] = [
  {
    id: 'mood', title: 'Mood & emotions', hint: 'Choose as many as fit', required: true,
    options: [
      o('happy', 'Happy'), o('calm', 'Calm'), o('energetic', 'Energetic'), o('normal', 'Neutral'), o('emotional', 'Emotional'),
      o('sensitive', 'Sensitive'), o('sad', 'Sad'), o('low', 'Low mood'), o('lonely', 'Lonely'), o('exhausted', 'Exhausted'),
      o('anxious', 'Anxious'), o('stressed', 'Stressed'), o('irritable', 'Irritable'), o('frustrated', 'Frustrated'), o('other', 'Other', { phrase: 'another feeling' }),
    ],
    fields: [
      other('other'),
      { id: 'rating', label: 'Overall mood', type: 'scale', min: 1, max: 10, when: 'always' },
      { id: 'mind', label: "What's been on your mind today?", type: 'text', when: 'always' },
      { ...notes, when: 'always' },
    ],
  },
  {
    id: 'bleeding', title: 'Bleeding', hint: 'Period, spotting or anything else',
    options: [
      o('period', 'Period blood'), o('non-period', 'Non-period bleeding', { conflicts: ['period'] }), o('spotting', 'Spotting'), none('none', 'No bleeding'),
    ],
    fields: [
      { id: 'colour', label: 'Colour', type: 'single', options: [o('bright-red', 'Bright red'), o('dark-red', 'Dark red'), o('brown', 'Brown'), o('pink', 'Pink'), o('orange', 'Orange'), o('other', 'Other')] },
      { id: 'amount', label: 'Amount', type: 'single', options: amount },
      { id: 'flow', label: 'Flow', type: 'single', options: [o('wiping', 'Only when wiping'), o('occasional', 'Occasional'), o('continuous', 'Continuous')] },
      { id: 'clots', label: 'Clots', type: 'single', options: [o('none', 'None'), o('small', 'Small'), o('medium', 'Medium'), o('large', 'Large')] },
      { id: 'pain', label: 'Pain with bleeding', type: 'single', options: [o('none', 'None'), o('mild', 'Mild'), o('moderate', 'Moderate'), o('severe', 'Severe')] },
      { id: 'duration', label: 'Duration or start time', type: 'text', placeholder: 'e.g. since this morning' },
      notes,
    ],
  },
  {
    id: 'discharge', title: 'Vaginal discharge', hint: 'Colour, texture and comfort', single: true,
    options: [
      none('none', 'No discharge'), none('normal', 'Normal discharge'), o('different', 'Different from usual', { phrase: 'discharge different from usual' }), o('unusual', 'Unusual discharge'),
    ],
    fields: [
      { id: 'colour', label: 'Colour', type: 'single', options: [o('clear', 'Clear'), o('white', 'White'), o('cream', 'Cream'), o('yellow', 'Yellow'), o('green', 'Green'), o('grey', 'Grey'), o('pink-brown', 'Pink or brown'), o('other', 'Other')] },
      { id: 'texture', label: 'Texture', type: 'single', options: [o('watery', 'Watery'), o('creamy', 'Creamy'), o('sticky', 'Sticky'), o('stretchy', 'Stretchy'), o('thick', 'Thick'), o('clumpy', 'Clumpy'), o('other', 'Other')] },
      { id: 'amount', label: 'Amount', type: 'single', options: [o('light', 'Light'), o('moderate', 'Moderate'), o('heavy', 'Heavy')] },
      { id: 'smell', label: 'Smell', type: 'single', options: [o('usual', 'Usual'), o('different', 'Different'), o('strong', 'Strong or unpleasant')] },
      yesNo('itching', 'Itching'), yesNo('burning', 'Burning'), yesNo('irritation', 'Irritation'), yesNo('pain', 'Pain'), notes,
    ],
  },
  {
    id: 'headache', title: 'Headache', hint: 'Strength, place and timing', single: true,
    options: [none('none', 'No headache'), o('mild', 'Mild', { phrase: 'mild headache' }), o('moderate', 'Moderate', { phrase: 'moderate headache' }), o('severe', 'Severe', { phrase: 'severe headache' })],
    fields: [
      { id: 'location', label: 'Where?', type: 'multi', options: [o('forehead', 'Forehead'), o('temples', 'Temples'), o('one-side', 'One side'), o('back', 'Back of head'), o('all', 'All over')] },
      { id: 'kind', label: 'What does it feel like?', type: 'single', options: [o('dull', 'Dull'), o('throbbing', 'Throbbing'), o('tight', 'Tight band'), o('sharp', 'Sharp'), o('sudden', 'Sudden and extreme')] },
      { id: 'duration', label: 'How long has it lasted?', type: 'text', placeholder: 'e.g. 2 hours' },
      { id: 'frequency', label: 'How often?', type: 'single', options: [o('once', 'Once today'), o('on-off', 'On and off'), o('constant', 'Constant')] },
      { id: 'with', label: 'Alongside it', type: 'multi', options: [o('light', 'Light bothers me'), o('sound', 'Sound bothers me'), o('vision', 'Vision changes'), o('nausea', 'Nausea'), o('stiff-neck', 'Stiff neck')] },
      notes,
    ],
  },
  {
    id: 'abdomen', title: 'Abdominal pain & cramps', hint: 'Where it is and how it behaves',
    options: [
      none('none', 'No pain', { phrase: 'no abdominal pain' }), o('period-like', 'Period-like cramps'), o('lower', 'Lower abdominal pain'), o('left', 'Left-sided pain', { phrase: 'left-sided abdominal pain' }),
      o('right', 'Right-sided pain', { phrase: 'right-sided abdominal pain' }), o('general', 'General discomfort', { phrase: 'general abdominal discomfort' }), o('back', 'Back pain'), o('shoulder', 'Shoulder-tip pain'),
    ],
    fields: [
      severity,
      { id: 'pattern', label: 'Pattern', type: 'single', options: [o('constant', 'Constant'), o('intermittent', 'Comes and goes')] },
      { id: 'duration', label: 'How long has it lasted?', type: 'text', placeholder: 'e.g. since last night' },
      { id: 'trend', label: 'Is it changing?', type: 'single', options: [o('better', 'Getting better'), o('same', 'About the same'), o('worse', 'Getting worse')] },
      notes,
    ],
  },
  {
    id: 'breast', title: 'Breast changes', hint: 'Tenderness, swelling, sensitivity',
    options: [none('none', 'No changes', { phrase: 'no breast changes' }), o('tender', 'Tenderness', { phrase: 'breast tenderness' }), o('swelling', 'Swelling', { phrase: 'breast swelling' }), o('sensitive', 'Sensitivity', { phrase: 'breast sensitivity' }), o('pain', 'Pain', { phrase: 'breast pain' }), o('other', 'Other changes', { phrase: 'other breast changes' })],
    fields: [other('other'), severity, notes],
  },
  {
    id: 'digestion', title: 'Nausea & digestion', hint: 'Stomach, appetite and bowels',
    options: [none('none', 'No symptoms', { phrase: 'no digestive symptoms' }), o('nausea', 'Nausea'), o('vomiting', 'Vomiting'), o('bloating', 'Bloating'), o('constipation', 'Constipation'), o('diarrhoea', 'Diarrhoea'), o('appetite', 'Appetite changes'), o('cravings', 'Cravings'), o('other', 'Other', { phrase: 'other digestive changes' })],
    fields: [
      other('other'),
      { id: 'vomit-time', label: 'When were you sick?', type: 'text', when: ['vomiting'], placeholder: 'e.g. 21:30' },
      severity, notes,
    ],
  },
  {
    id: 'fever', title: 'Fever & temperature', hint: 'How warm you feel, or a reading',
    options: [none('normal', 'Feeling normal', { phrase: 'temperature feels normal', conflicts: ['feverish', 'chills', 'sweating'] }), o('feverish', 'Feeling feverish'), o('chills', 'Chills'), o('sweating', 'Sweating'), o('measured', 'Measured temperature', { phrase: 'a temperature reading' })],
    fields: [{ id: 'celsius', label: 'Temperature', type: 'number', min: 34, max: 43, step: 0.1, unit: '°C', when: ['measured'] }, notes],
  },
  {
    id: 'energy', title: 'Energy & sleep', hint: 'Rest, tiredness and hours slept',
    options: [
      none('normal', 'Normal energy', { conflicts: ['tired', 'fatigued', 'weak'] }), o('tired', 'Tired', { phrase: 'tiredness' }), o('fatigued', 'Fatigued', { phrase: 'fatigue' }), o('weak', 'Weak', { phrase: 'weakness' }),
      o('insomnia', 'Difficulty sleeping'), o('oversleeping', 'Sleeping more than usual', { conflicts: ['insomnia'] }),
    ],
    fields: [
      { id: 'rating', label: 'Energy', type: 'scale', min: 1, max: 10, when: 'always' },
      { id: 'hours', label: 'Hours slept', type: 'number', min: 0, max: 24, step: 0.5, unit: 'hours', when: 'always' },
      { id: 'moved', label: 'Moved today?', type: 'single', options: [o('little', 'A little'), o('lots', 'A lot')], when: 'always' },
      notes,
    ],
  },
  {
    // Private: kept out of patterns, the doctor's report and anything Lutéa says.
    id: 'intimacy', title: 'Sex & drive', hint: 'Only if you want to note it',
    options: [o('sex', 'Had sex')],
    fields: [{ id: 'drive', label: 'Sex drive', type: 'single', options: [o('low', 'Low'), o('usual', 'Usual'), o('high', 'High')], when: 'always' }],
  },
  {
    id: 'urination', title: 'Urination', hint: 'Frequency and comfort',
    options: [none('normal', 'Normal', { phrase: 'normal urination' }), o('more', 'More often than usual', { phrase: 'urinating more often' }), o('less', 'Less often than usual', { phrase: 'urinating less often', conflicts: ['more'] }), o('burning', 'Burning', { phrase: 'burning when urinating' }), o('pain', 'Pain', { phrase: 'pain when urinating' }), o('other', 'Other changes', { phrase: 'other urinary changes' })],
    fields: [other('other'), severity, notes],
  },
  {
    id: 'skin', title: 'Skin & body', hint: 'Skin, muscles and aches',
    options: [none('none', 'No changes', { phrase: 'no skin or body changes' }), o('acne', 'Acne'), o('oily', 'Oily skin'), o('dry', 'Dry skin', { conflicts: ['oily'] }), o('itching', 'Itching', { phrase: 'itchy skin' }), o('muscle', 'Muscle aches'), o('back', 'Back pain'), o('other', 'Other changes', { phrase: 'other body changes' })],
    fields: [other('other'), severity, notes],
  },
  {
    id: 'other', title: 'Other symptoms', hint: 'Dizziness, flushes or anything else',
    options: [none('none', 'Nothing else', { phrase: 'no other symptoms' }), o('dizzy', 'Dizziness'), o('faint', 'Faintness', { phrase: 'feeling faint' }), o('collapsed', 'Fainted or collapsed', { phrase: 'fainting or collapse' }), o('flushes', 'Hot flushes'), o('chills', 'Chills'), o('appetite', 'Appetite changes'), o('custom', 'Something else', { phrase: 'another symptom' })],
    fields: [{ id: 'tags', label: 'My own', type: 'multi', options: [], when: 'always' }, { id: 'other', label: 'What did you notice?', type: 'text', when: ['custom'] }, severity, notes],
  },
];

export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<string, Category>;
export const optionOf = (cat: string, id: string) => CATEGORY[cat]?.options.find((x) => x.id === id);
export const phraseOf = (cat: string, id: string) => {
  const x = optionOf(cat, id);
  return x ? x.phrase ?? x.label.toLowerCase() : id;
};

const clash = (a: Option, b: Option) => a.conflicts === '*' || b.conflicts === '*' || !!a.conflicts?.includes(b.id) || !!b.conflicts?.includes(a.id);

/** Toggle an option, removing anything it contradicts ("None" clears the rest, and the reverse). */
export function toggleOption(cat: Category, selected: string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((s) => s !== id);
  if (cat.single) return [id];
  const chosen = cat.options.find((x) => x.id === id)!;
  return [...selected.filter((s) => { const x = cat.options.find((y) => y.id === s); return x && !clash(chosen, x); }), id];
}

export function visibleFields(cat: Category, selected: string[]): Field[] {
  return cat.fields.filter((fl) => {
    if (fl.when === 'always') return true;
    if (fl.when) return fl.when.some((w) => selected.includes(w));
    return selected.some((s) => !cat.options.find((x) => x.id === s)?.clear);
  });
}

export const isEmptyValue = (v: unknown) => v == null || v === '' || (Array.isArray(v) && v.length === 0);

/** Drop untouched categories and details whose question is no longer visible. */
export function cleanAnswers(answers: Record<string, CategoryAnswer>): Record<string, CategoryAnswer> {
  const out: Record<string, CategoryAnswer> = {};
  for (const cat of CATEGORIES) {
    const a = answers[cat.id];
    if (!a) continue;
    const details: CategoryAnswer['details'] = {};
    for (const fl of visibleFields(cat, a.selected)) {
      const v = a.details[fl.id];
      if (!isEmptyValue(v)) details[fl.id] = typeof v === 'string' ? v.trim() : v;
    }
    if (a.selected.length || Object.values(details).some((v) => !isEmptyValue(v))) out[cat.id] = { selected: a.selected, details };
  }
  return out;
}

/** Returns a message per category that can't be saved as it is. */
export function validateAnswers(answers: Record<string, CategoryAnswer>): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!answers.mood?.selected.length) errors.mood = 'Choose at least one mood to save. Calm and Neutral both count.';
  for (const cat of CATEGORIES) {
    const a = answers[cat.id];
    if (!a) continue;
    for (const fl of visibleFields(cat, a.selected)) {
      const v = a.details[fl.id];
      if (fl.type === 'number' && typeof v === 'number' && (v < fl.min! || v > fl.max!)) errors[cat.id] = `${fl.label} should be between ${fl.min} and ${fl.max} ${fl.unit}.`;
    }
    if (cat.id === 'fever' && a.selected.includes('measured') && isEmptyValue(a.details.celsius)) errors.fever = 'Add the reading, or untick Measured temperature.';
  }
  return errors;
}

/** Readable "Colour: brown" pairs for a saved answer. */
export function describeDetails(cat: Category, a: CategoryAnswer): { label: string; value: string }[] {
  return cat.fields.filter((fl) => !isEmptyValue(a.details[fl.id])).map((fl) => {
    const v = a.details[fl.id];
    const name = (id: string) => fl.options?.find((x) => x.id === id)?.label ?? id;
    const value = Array.isArray(v) ? v.map(name).join(', ') : typeof v === 'number' ? (fl.type === 'scale' ? `${v} out of 10` : `${v} ${fl.unit ?? ''}`.trim()) : name(v);
    return { label: fl.label, value };
  });
}
