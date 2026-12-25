import Dexie, { type EntityTable } from 'dexie';
import type { Account, CategoryAnswer, CheckIn, Comfort, Draft, HealthData, JournalEntry, MedicationEvent, MenstrualEvent, Observation, Settings } from './types';
import { CATEGORY, cleanAnswers, phraseOf, validateAnswers } from '../data/categories';
import type { ComfortKind } from './types';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { diffDays, fmtDay, isISODate, plural, today, type ISODate } from '../lib/dates';

export const REMOVED_EVENT = 'incident-1';

export class HermoonDB extends Dexie {
  checkIns!: EntityTable<CheckIn, 'id'>;
  observations!: EntityTable<Observation, 'id'>;
  periods!: EntityTable<MenstrualEvent, 'id'>;
  events!: EntityTable<MedicationEvent, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  drafts!: EntityTable<Draft, 'id'>;
  account!: EntityTable<Account, 'id'>;
  journal!: EntityTable<JournalEntry, 'id'>;
  comforts!: EntityTable<Comfort, 'id'>;

  /** The app used to be called Fleur. This name must never change: it is where everyone's records are stored. */
  constructor(name = 'fleur') {
    super(name);
    this.version(1).stores({
      checkIns: 'id, date, [date+time]',
      observations: 'id, checkInId, date, category, key',
      periods: 'id, startDate',
      events: 'id, date, type',
      reminders: 'id, incidentId, dueDate',
      settings: 'id',
      drafts: 'id',
    });
    // Version 1 also had a reminders table.
    this.version(2).stores({ reminders: null });
    // The original incident entry was removed at the user's request. Only that one row is deleted.
    this.version(3).stores({}).upgrade((tx) => tx.table('events').delete(REMOVED_EVENT));
    this.version(4).stores({ account: 'id' });
    this.version(5).stores({ journal: 'id, date', comforts: 'id' });
  }
}

export const db = new HermoonDB();
export const newId = () => crypto.randomUUID();
/** An error whose message is written for the person using the app. */
export class UserError extends Error {}

// ---------- reading ----------
export async function loadHealthData(): Promise<HealthData> {
  const [checkIns, periods, settings, comforts] = await Promise.all([
    db.checkIns.orderBy('[date+time]').toArray(), db.periods.orderBy('startDate').toArray(),
    db.settings.get('app'), db.comforts.toArray(),
  ]);
  return { checkIns, periods, settings: { ...DEFAULT_SETTINGS, ...settings }, comforts: comforts.sort((a, b) => a.createdAt - b.createdAt) };
}

// ---------- check-ins ----------
const SEVERITY: Record<string, number> = { mild: 1, moderate: 2, severe: 3 };

export function toObservations(c: CheckIn): Observation[] {
  return Object.entries(c.answers).flatMap(([cat, a]) => a.selected.map((key): Observation => {
    const opt = CATEGORY[cat]?.options.find((x) => x.id === key);
    const custom = (key === 'other' || key === 'custom') && typeof a.details.other === 'string' ? a.details.other : null;
    const sev = SEVERITY[key] ?? SEVERITY[String(a.details.severity ?? (cat === 'bleeding' ? a.details.pain : ''))] ?? null;
    return {
      id: `${c.id}:${cat}:${key}`, checkInId: c.id, date: c.date, category: cat, key,
      label: custom || phraseOf(cat, key), kind: cat === 'mood' ? 'mood' : opt?.clear ? 'clear' : 'symptom',
      severity: opt?.clear || cat === 'mood' ? null : sev,
    };
  }));
}

export async function saveCheckIn(input: { id?: string; date: ISODate; time: string; answers: Record<string, CategoryAnswer> }): Promise<CheckIn> {
  const answers = cleanAnswers(input.answers);
  const problem = Object.values(validateAnswers(answers))[0];
  if (problem) throw new UserError(problem);
  if (!isISODate(input.date)) throw new UserError('Choose a valid date.');
  if (input.date > today()) throw new UserError('A check-in can’t be dated in the future.');
  return db.transaction('rw', db.checkIns, db.observations, db.drafts, async () => {
    const old = input.id ? await db.checkIns.get(input.id) : undefined;
    const rec: CheckIn = { id: old?.id ?? newId(), date: input.date, time: input.time, answers, createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() };
    await db.checkIns.put(rec);
    await db.observations.where('checkInId').equals(rec.id).delete();
    await db.observations.bulkPut(toObservations(rec));
    await db.drafts.delete(input.id ?? 'new');
    return rec;
  });
}

export const deleteCheckIn = (id: string) => db.transaction('rw', db.checkIns, db.observations, db.drafts, async () => {
  await db.checkIns.delete(id);
  await db.observations.where('checkInId').equals(id).delete();
  await db.drafts.delete(id);
});

// ---------- periods ----------
export async function savePeriod(p: { id?: string; startDate: ISODate; endDate: ISODate | null; flow?: MenstrualEvent['flow']; days?: MenstrualEvent['days']; skip?: boolean; source?: MenstrualEvent['source'] }) {
  const { startDate, endDate } = p;
  if (!isISODate(startDate)) throw new UserError('Choose the day the period started.');
  if (startDate > today()) throw new UserError('A period start can only be confirmed once it has happened.');
  if (endDate && !isISODate(endDate)) throw new UserError('Choose a valid end date.');
  if (endDate && endDate < startDate) throw new UserError('The end date is before the start date.');
  if (endDate && endDate > today()) throw new UserError('Add the end date once the period has finished.');
  return db.transaction('rw', db.periods, async () => {
    const all = (await db.periods.toArray()).filter((x) => x.id !== p.id);
    for (const x of all) {
      const gap = Math.abs(diffDays(x.startDate, startDate));
      if (gap === 0) throw new UserError('That start date is already recorded.');
      const [first, second] = x.startDate < startDate ? [x, p] : [p, x];
      if (first.endDate && first.endDate >= second.startDate) throw new UserError(`This overlaps the period that started on ${fmtDay(x.startDate)}.`);
      if (gap < 10) throw new UserError(`This is only ${plural(gap, 'day')} from the period that started on ${fmtDay(x.startDate)}, so it is likely to be the same period or other bleeding. Record it in a daily check-in instead.`);
    }
    const old = p.id ? await db.periods.get(p.id) : undefined;
    // Moving the dates drops anything noted on days that are no longer part of the period.
    const within = <T extends object | string>(x: Record<ISODate, T> = {}) => Object.fromEntries(Object.entries(x).filter(([d, v]) => d >= startDate && d <= (endDate ?? today()) && (typeof v === 'string' || Object.keys(v).length)));
    const flow = within(p.flow ?? old?.flow), days = within(p.days ?? old?.days);
    await db.periods.put({ id: old?.id ?? newId(), startDate, endDate, source: old?.source ?? p.source ?? 'user', ...(Object.keys(flow).length ? { flow } : {}), ...(Object.keys(days).length ? { days } : {}), ...(p.skip ?? old?.skip ? { skip: true } : {}) });
  });
}
export const deletePeriod = (id: string) => db.periods.delete(id);

/** Adds answers to today's unfinished check-in. False if one for another day is still open, which is never thrown away. */
export async function addToDraft(on: ISODate, time: string, more: Record<string, CategoryAnswer>): Promise<boolean> {
  const old = await db.drafts.get('new').catch(() => undefined);
  if (old && old.date !== on && Object.keys(old.answers).length) return false;
  const answers: Record<string, CategoryAnswer> = { ...old?.answers };
  for (const [k, v] of Object.entries(more)) { const was = answers[k]; answers[k] = { details: was?.details ?? {}, selected: k === 'mood' && was ? [...new Set([...was.selected, ...v.selected])] : [...new Set([...(was?.selected ?? []).filter((x) => x !== 'none' && x !== 'normal'), ...v.selected])] }; }
  await db.drafts.put({ id: 'new', date: on, time: old?.time ?? time, answers }).catch(() => {});
  return true;
}

// ---------- journal ----------
export const JOURNAL_MAX = 20_000;
/** Saves one entry as it is being written. An entry with nothing in it is removed. */
export async function saveJournal(e: { id: string; date: ISODate; time: string; text: string }) {
  if (!isISODate(e.date) || e.date > today()) throw new UserError('Choose a day up to today.');
  return db.transaction('rw', db.journal, async () => {
    const old = await db.journal.get(e.id);
    if (!e.text.trim()) return db.journal.delete(e.id);
    if (old && old.text === e.text && old.date === e.date && old.time === e.time) return;
    await db.journal.put({ id: e.id, date: e.date, time: e.time, text: e.text.slice(0, JOURNAL_MAX), createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() });
  });
}
export const deleteJournal = (id: string) => db.journal.delete(id);

// ---------- what helps ----------
export const COMFORT_MAX = 60;
export async function saveComfort(c: { id?: string; kind: ComfortKind; text: string; phone?: string }) {
  const text = c.text.trim().replace(/\s+/g, ' ').slice(0, COMFORT_MAX), phone = c.kind === 'person' ? (c.phone ?? '').replace(/[^\d+]/g, '').slice(0, 20) : '';
  if (!text) throw new UserError(c.kind === 'person' ? 'Add their name.' : 'Write something first.');
  if (c.phone?.trim() && c.kind === 'person' && phone.length < 3) throw new UserError('That phone number looks too short.');
  return db.transaction('rw', db.comforts, async () => {
    if (!c.id && (await db.comforts.count()) >= 100) throw new UserError('That’s 100 already. Remove one first.');
    const old = c.id ? await db.comforts.get(c.id) : undefined, id = old?.id ?? newId();
    await db.comforts.put({ id, kind: c.kind, text, ...(phone && { phone }), createdAt: old?.createdAt ?? Date.now(), updatedAt: Date.now() });
    return id;
  });
}
export const deleteComfort = (id: string) => db.comforts.delete(id);

// ---------- settings ----------
export const updateSettings = (patch: Partial<Settings>) => db.transaction('rw', db.settings, async () => {
  await db.settings.put({ ...DEFAULT_SETTINGS, ...(await db.settings.get('app')), ...patch, id: 'app' });
});

export const allTables = () => [db.checkIns, db.observations, db.periods, db.events, db.settings, db.drafts, db.journal, db.comforts];
/** Journal words waiting for their save, see Journal.tsx. */
export const JOURNAL_DRAFT = 'hermoon-journal-draft';
export const deleteEverything = async () => {
  await db.transaction('rw', allTables(), async () => { for (const t of allTables()) await t.clear(); });
  try { localStorage.removeItem(JOURNAL_DRAFT); localStorage.removeItem('hermoon-lock'); } catch { /* nothing was kept there */ }
};
