import type { CheckIn } from '../db/types';
import { CATEGORIES, optionOf, phraseOf } from '../data/categories';
import type { ISODate } from '../lib/dates';

export interface Symptom { id: string; category: string; key: string; label: string; severity: number | null }
export interface DayDigest {
  date: ISODate;
  checkIns: CheckIn[];
  moods: string[];
  /** Average of that day's ratings, or null if none was given. */
  moodRating: number | null;
  symptoms: Symptom[];
  /** Categories explicitly recorded as absent or normal, with nothing noticed that day. */
  clear: string[];
  answered: string[];
}

const SEV: Record<string, number> = { mild: 1, moderate: 2, severe: 3 };

export function digestDay(all: CheckIn[], date: ISODate): DayDigest {
  const checkIns = all.filter((c) => c.date === date).sort((a, b) => a.time.localeCompare(b.time));
  const symptoms = new Map<string, Symptom>();
  const moods = new Set<string>(), clear = new Set<string>(), answered = new Set<string>();
  const ratings: number[] = [];
  for (const c of checkIns) for (const cat of CATEGORIES) {
    const a = c.answers[cat.id];
    if (!a) continue;
    if (cat.id === 'intimacy') continue; // not a symptom, and nobody else's business
    if (cat.id === 'mood') {
      a.selected.forEach((m) => moods.add(m));
      if (typeof a.details.rating === 'number') ratings.push(a.details.rating);
      continue;
    }
    if (a.selected.length) answered.add(cat.id);
    if (cat.id === 'other' && Array.isArray(a.details.tags)) for (const t of a.details.tags) { answered.add(cat.id); symptoms.set(`other:tag:${t.toLowerCase()}`, { id: `other:tag:${t.toLowerCase()}`, category: cat.id, key: 'custom', label: t, severity: null }); }
    for (const key of a.selected) {
      if (optionOf(cat.id, key)?.clear) { clear.add(cat.id); continue; }
      const id = cat.id === 'headache' ? 'headache' : `${cat.id}:${key}`; // strength is the severity, not a new symptom
      const custom = (key === 'other' || key === 'custom') && typeof a.details.other === 'string' && a.details.other;
      const severity = SEV[key] ?? SEV[String(a.details.severity ?? '')] ?? null;
      const prev = symptoms.get(id);
      if (!prev || (severity ?? 0) >= (prev.severity ?? 0)) symptoms.set(id, { id, category: cat.id, key, label: custom || phraseOf(cat.id, key), severity });
    }
  }
  const list = [...symptoms.values()];
  return {
    date, checkIns, moods: [...moods], symptoms: list, answered: [...answered],
    moodRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    clear: [...clear].filter((c) => !list.some((s) => s.category === c)),
  };
}

export const recordedDays = (all: CheckIn[]): ISODate[] => [...new Set(all.map((c) => c.date))].sort();

export interface DayChange {
  previous: DayDigest;
  added: Symptom[];
  /** Explicitly recorded as gone. */
  resolved: Symptom[];
  /** Noticed before, but that category wasn't answered this time. */
  unmentioned: Symptom[];
  stronger: Symptom[];
  milder: Symptom[];
  ratingChange: number | null;
}

export function compareDays(now: DayDigest, previous: DayDigest): DayChange {
  const before = new Map(previous.symptoms.map((s) => [s.id, s]));
  const here = new Set(now.symptoms.map((s) => s.id));
  const gone = previous.symptoms.filter((s) => !here.has(s.id));
  const moved = (dir: 1 | -1) => now.symptoms.filter((s) => {
    const b = before.get(s.id);
    return b?.severity != null && s.severity != null && Math.sign(s.severity - b.severity) === dir;
  });
  return {
    previous, added: now.symptoms.filter((s) => !before.has(s.id)),
    resolved: gone.filter((s) => now.clear.includes(s.category)),
    unmentioned: gone.filter((s) => !now.clear.includes(s.category)),
    stronger: moved(1), milder: moved(-1),
    ratingChange: now.moodRating != null && previous.moodRating != null ? Math.round((now.moodRating - previous.moodRating) * 10) / 10 : null,
  };
}
