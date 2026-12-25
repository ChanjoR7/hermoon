import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, HermoonDB, deleteCheckIn, deleteEverything, loadHealthData, saveCheckIn, savePeriod, updateSettings } from '../src/db/db';
import { createBackup, parseBackup, restoreBackup } from '../src/db/backup';
import { addDays, today } from '../src/lib/dates';

const mood = { mood: { selected: ['normal'], details: {} } };
beforeEach(async () => { await db.delete(); await db.open(); });

describe('database', () => {
  it('starts empty, for anyone', async () => {
    const d = await loadHealthData();
    expect(d.periods).toEqual([]); expect(d.checkIns).toEqual([]); expect(d.settings).toMatchObject({ setup: false, fertile: true });
  });
  it('keeps the person’s own cycle numbers in backups, and reads backups from before them', async () => {
    await updateSettings({ cycleLength: 31, fertile: false, setup: true });
    const b = JSON.parse(JSON.stringify(await createBackup()));
    await deleteEverything(); await restoreBackup(parseBackup(JSON.stringify(b)));
    expect((await loadHealthData()).settings).toMatchObject({ cycleLength: 31, fertile: false, setup: true });
    b.settings = { id: 'app', priorPeriodEstimate: '2026-12-26', priorOvulationEstimate: null, lastBackupAt: null };
    b.events = [{ id: 'e', type: 'emergency-contraception', date: '2026-12-01', time: null, label: 'Old', doseMg: null, doseVerified: false, vomited: 'unknown' }];
    await restoreBackup(parseBackup(JSON.stringify(b)));
    expect((await loadHealthData()).settings).toMatchObject({ cycleLength: null, fertile: true });
    expect(await db.events.count()).toBe(1); // no longer shown, never thrown away
  });
  it('saves several a day, edits without duplicating, and deletes observations too', async () => {
    const date = today();
    const one = await saveCheckIn({ date, time: '09:00', answers: { ...mood, digestion: { selected: ['nausea', 'bloating'], details: {} } } });
    await saveCheckIn({ date, time: '20:00', answers: mood });
    expect(await db.checkIns.count()).toBe(2);
    expect(await db.observations.count()).toBe(4);
    await saveCheckIn({ id: one.id, date, time: '09:30', answers: mood });
    expect(await db.checkIns.count()).toBe(2);
    expect(await db.observations.count()).toBe(2);
    await deleteCheckIn(one.id);
    expect(await db.observations.count()).toBe(1);
  });
  it('refuses a check-in without a mood or in the future', async () => {
    await expect(saveCheckIn({ date: today(), time: '09:00', answers: {} })).rejects.toThrow(/mood/);
    await expect(saveCheckIn({ date: addDays(today(), 1), time: '09:00', answers: mood })).rejects.toThrow(/future/);
  });
  it('guards period dates', async () => {
    const d = addDays(today(), -22);
    await savePeriod({ startDate: d, endDate: null });
    await expect(savePeriod({ startDate: d, endDate: null })).rejects.toThrow(/already/);
    await expect(savePeriod({ startDate: addDays(d, 4), endDate: null })).rejects.toThrow(/same period/);
    await expect(savePeriod({ startDate: addDays(today(), 3), endDate: null })).rejects.toThrow(/happened/);
  });
  it('keeps flow with its period, inside its dates, and in backups', async () => {
    await deleteEverything();
    const d = (n: number) => addDays(today(), n);
    await savePeriod({ startDate: d(-3), endDate: null, flow: { [d(-3)]: 'light', [d(0)]: 'heavy' } });
    const [p] = await db.periods.toArray();
    await savePeriod({ id: p.id, startDate: d(-3), endDate: d(-1) });
    expect((await db.periods.toArray())[0].flow).toEqual({ [d(-3)]: 'light' });
    const text = JSON.stringify(await createBackup());
    await restoreBackup(parseBackup(text));
    expect((await db.periods.toArray())[0].flow).toEqual({ [d(-3)]: 'light' });
    expect(() => parseBackup(text.replace('"light"', '"zzz"'))).toThrow(/nothing was changed/);
  });
  it('keeps pain, colour and clots for each day, and drops empty ones', async () => {
    await deleteEverything();
    const t = today();
    await savePeriod({ startDate: t, endDate: null, days: { [t]: { pain: 'mild', clots: 'small' }, [addDays(t, -1)]: { pain: 'severe' } } });
    const text = JSON.stringify(await createBackup());
    await restoreBackup(parseBackup(text));
    expect((await db.periods.toArray())[0].days).toEqual({ [t]: { pain: 'mild', clots: 'small' } });
    const [p] = await db.periods.toArray();
    await savePeriod({ ...p, days: { [t]: {} } });
    expect((await db.periods.toArray())[0]).not.toHaveProperty('days');
  });
  it('removes only the original incident from an existing journal', async () => {
    const old = new Dexie('upgrade');
    old.version(2).stores({ checkIns: 'id, date, [date+time]', observations: 'id, checkInId, date, category, key', periods: 'id, startDate', events: 'id, date, type', settings: 'id', drafts: 'id' });
    await old.table('events').bulkAdd([{ id: 'incident-1', date: '2026-12-23' }, { id: 'ec-1', date: '2026-12-23' }, { id: 'mine', date: '2026-12-22' }]);
    await old.table('checkIns').add({ id: 'c', date: '2026-12-23', time: '09:00' });
    old.close();
    const now = new HermoonDB('upgrade');
    expect((await now.events.toArray()).map((e) => e.id).sort()).toEqual(['ec-1', 'mine']);
    expect(await now.checkIns.count()).toBe(1);
    now.close();
  });
  it('still imports backups made before reminders were removed', async () => {
    const old = JSON.parse(JSON.stringify(await createBackup()));
    old.reminders = [{ id: 'r', type: 'pregnancy-test', incidentId: 'incident-1', dueDate: '2027-01-13', doneAt: null }];
    old.settings = { id: 'app', priorPeriodEstimate: null, priorOvulationEstimate: null, lastBackupAt: null, reminderLeadDays: 3 };
    await restoreBackup(parseBackup(JSON.stringify(old)));
    expect((await loadHealthData()).settings).not.toHaveProperty('reminderLeadDays');
  });
  it('still reads backups from when the app was called Fleur', async () => {
    const b = { ...(await createBackup()), app: 'fleur' };
    expect(parseBackup(JSON.stringify(b)).app).toBe('fleur');
    expect((await createBackup()).app).toBe('hermoon');
  });
  it('round-trips a backup and rejects bad files without touching data', async () => {
    await saveCheckIn({ date: today(), time: '09:00', answers: mood });
    const text = JSON.stringify(await createBackup());
    await deleteEverything();
    await restoreBackup(parseBackup(text));
    expect(await db.checkIns.count()).toBe(1);
    expect(await db.observations.count()).toBe(1);
    expect(JSON.parse(JSON.stringify((await createBackup()).periods))).toEqual(JSON.parse(text).periods);
    expect(() => parseBackup('nope')).toThrow(/JSON/);
    expect(() => parseBackup('{"app":"other"}')).toThrow(/nothing was changed/);
    expect(() => parseBackup(text.replace('"normal"', '"zzz"'))).toThrow(/unknown option/);
  });
});
