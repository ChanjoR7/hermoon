import { z } from 'zod';
import { CATEGORY } from '../data/categories';
import { DEFAULT_SETTINGS } from '../data/defaults';
import { isISODate, today } from '../lib/dates';
import { allTables, db, REMOVED_EVENT, toObservations, UserError } from './db';

const date = z.string().refine(isISODate, 'is not a valid date');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'is not a valid time');
const id = z.string().min(1).max(100);
const answer = z.object({
  selected: z.array(z.string().max(60)).max(30),
  details: z.record(z.string().max(60), z.union([z.string().max(5000), z.number(), z.array(z.string().max(60)).max(30)])),
});
const checkIn = z.object({ id, date, time, answers: z.record(z.string(), answer), createdAt: z.number(), updatedAt: z.number() })
  .refine((c) => Object.keys(c.answers).every((k) => Object.hasOwn(CATEGORY, k)), 'has an unknown category')
  .refine((c) => Object.entries(c.answers).every(([k, a]) => a.selected.every((s) => CATEGORY[k]?.options.some((x) => x.id === s))), 'has an unknown option')
  .refine((c) => (c.answers.mood?.selected.length ?? 0) > 0, 'has no mood');

const unique = <T extends { id: string }>(xs: T[]) => new Set(xs.map((x) => x.id)).size === xs.length;
const table = <S extends z.ZodType<{ id: string }>>(s: S) => z.array(s).refine((xs) => unique(xs as { id: string }[]), 'contains duplicate ids');

export const backupSchema = z.object({
  app: z.enum(['lutea', 'hermoon', 'fleur']), version: z.literal(1), exportedAt: z.iso.datetime(),
  checkIns: table(checkIn),
  periods: table(z.object({ id, startDate: date, endDate: date.nullable(), source: z.enum(['history', 'user']), flow: z.record(date, z.enum(['very-light', 'light', 'moderate', 'heavy', 'very-heavy'])).optional(),
    days: z.record(date, z.object({ pain: z.enum(['none', 'mild', 'moderate', 'severe']).optional(), colour: z.enum(['bright-red', 'dark-red', 'brown', 'pink']).optional(), clots: z.enum(['none', 'small', 'medium', 'large']).optional() })).optional(), skip: z.boolean().optional() })
    .refine((p) => !p.endDate || p.endDate >= p.startDate, 'ends before it starts')),
  events: table(z.object({
    id, type: z.enum(['contraceptive-failure', 'emergency-contraception']), date, time: time.nullable(), label: z.string().max(200),
    doseMg: z.number().positive().max(10).nullable(), doseVerified: z.boolean(), vomited: z.enum(['unknown', 'no', 'yes', 'advised']),
  })),
  // Missing in a copy made before these existed, which is not the same as empty.
  journal: table(z.object({ id, date, time, text: z.string().min(1).max(20_000), createdAt: z.number(), updatedAt: z.number() })).optional(),
  comforts: table(z.object({ id, kind: z.enum(['do', 'music', 'food', 'person', 'words']), text: z.string().min(1).max(60), phone: z.string().regex(/^[\d+]{3,20}$/).optional(), createdAt: z.number(), updatedAt: z.number() })).optional(),
  settings: z.object({
    id: z.literal('app'), cycleLength: z.number().int().min(15).max(60).nullish(), periodLength: z.number().int().min(1).max(14).nullish(), fertile: z.boolean().optional(), setup: z.boolean().optional(), name: z.string().max(24).nullish(), born: z.number().int().min(1900).max(2100).nullish(),
    care: z.object({
      helped: z.record(z.string().max(60), z.object({ yes: z.number().int().min(0), no: z.number().int().min(0) })),
      plan: z.object({ date, items: z.array(z.string().max(60)).max(30), done: z.array(z.string().max(60)).max(30) }).optional(),
      waiting: z.object({ id: z.string().max(60), date, at: z.number() }).optional(),
      said: z.array(z.string().max(60)).max(60).optional(),
      ready: z.object({ from: date, to: date, items: z.array(z.string().max(60)).max(5) }).optional(),
      test: z.object({ need: z.string().max(30), a: z.string().max(60), b: z.string().max(60), log: z.array(z.object({ date, id: z.string().max(60), yes: z.boolean() })).max(40) }).optional(),
    }).optional(),
    memory: z.boolean().optional(), paused: z.boolean().optional(), tags: z.array(z.string().min(1).max(24)).max(5).optional(),
    lastBackupAt: date.nullable(),
  }).nullable(),
});
export type Backup = z.infer<typeof backupSchema>;

export async function createBackup(): Promise<Backup> {
  const [checkIns, periods, events, settings, journal, comforts] = await Promise.all([
    db.checkIns.toArray(), db.periods.toArray(), db.events.toArray(), db.settings.get('app'), db.journal.toArray(), db.comforts.toArray(),
  ]);
  return { app: 'hermoon', version: 1, exportedAt: new Date().toISOString(), checkIns, periods, events, journal, comforts, settings: settings ?? null };
}

export function parseBackup(text: string): Backup {
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new UserError('This file isn’t readable JSON. Choose a backup exported from Hermoon.'); }
  const r = backupSchema.safeParse(json);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new UserError(`This backup can’t be used, and nothing was changed. Problem at “${i.path.join(' › ') || 'file'}”: ${i.message}.`);
}

/** Replaces all records in one transaction: it either fully succeeds or changes nothing. */
export async function restoreBackup(b: Backup) {
  await db.transaction('rw', allTables(), async () => {
    for (const t of allTables()) await t.clear();
    await db.checkIns.bulkAdd(b.checkIns);
    await db.observations.bulkAdd(b.checkIns.flatMap(toObservations));
    await db.periods.bulkAdd(b.periods);
    await db.events.bulkAdd(b.events.filter((e) => e.id !== REMOVED_EVENT));
    await db.journal.bulkAdd(b.journal ?? []);
    await db.comforts.bulkAdd(b.comforts ?? []);
    if (b.settings) await db.settings.add({ ...DEFAULT_SETTINGS, ...b.settings, cycleLength: b.settings.cycleLength ?? null, periodLength: b.settings.periodLength ?? null });
  });
}

/** Swaps in the account's copy, keeping any unfinished check-in. Does nothing, and says so, if `still` finds the records have changed. */
export const replaceRecords = (b: Backup, still: () => Promise<boolean>) => db.transaction('rw', allTables(), async () => {
  if (!(await still())) return false;
  const drafts = await db.drafts.toArray(); await restoreBackup(b); await db.drafts.bulkPut(drafts);
  return true;
});

/** Phones get the share sheet where it's supported, so the file can go somewhere sensible. Everything else downloads it. */
export async function saveFile(name: string, text: string, type: string) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); }
    catch (e) { if ((e as Error).name === 'AbortError') throw new UserError('Not saved.'); }
  }
  download(name, text, type);
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const backupFileName = () => `hermoon-backup-${today()}.json`;
