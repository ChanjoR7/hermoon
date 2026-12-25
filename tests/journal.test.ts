import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { allTables, db, deleteEverything, loadHealthData, saveComfort, saveJournal } from '../src/db/db';
import { createBackup, parseBackup, restoreBackup, type Backup } from '../src/db/backup';
import { merge } from '../src/lib/account';

const e = (id: string, text: string) => ({ id, date: '2026-12-20', time: '21:00', text });
const kept = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) } });
beforeEach(async () => { for (const t of allTables()) await t.clear(); });

describe('journal and what helps', () => {
  it('saves, edits, and drops an entry that was emptied', async () => {
    await saveJournal(e('a', 'Today was long.')); await saveJournal(e('a', 'Today was long. But fine.'));
    expect(await db.journal.toArray()).toMatchObject([{ id: 'a', text: 'Today was long. But fine.' }]);
    await saveJournal(e('a', '  ')); expect(await db.journal.count()).toBe(0);
  });
  it('is never handed to anything that reads records', async () => {
    await saveJournal(e('a', 'a secret')); expect(JSON.stringify(await loadHealthData())).not.toContain('secret');
  });
  it('tidies a comfort and a phone number', async () => {
    await saveComfort({ kind: 'person', text: '  Best   friend ', phone: '07700 900 123' });
    expect(await db.comforts.toArray()).toMatchObject([{ text: 'Best friend', phone: '07700900123' }]);
    await expect(saveComfort({ kind: 'do', text: ' ' })).rejects.toThrow('Write something');
  });
  it('goes into a backup and comes back, and is deleted with everything else', async () => {
    kept.set('hermoon-journal-draft', 'words'); await saveJournal(e('a', 'keep me')); await saveComfort({ kind: 'music', text: 'Rain sounds' });
    const b = parseBackup(JSON.stringify(await createBackup())); await deleteEverything(); expect(await db.journal.count()).toBe(0); expect(kept.size).toBe(0);
    await restoreBackup(b); expect((await db.journal.get('a'))!.text).toBe('keep me'); expect(await db.comforts.count()).toBe(1);
  });
  it('opens an older backup that has no journal', async () => {
    const { journal: _, comforts: __, ...old } = await createBackup(); await restoreBackup(parseBackup(JSON.stringify(old))); expect(await db.journal.count()).toBe(0);
  });
  it('joins two devices, and an older copy never deletes a journal', async () => {
    const j = (id: string, text: string, updatedAt = 1) => ({ ...e(id, text), createdAt: 1, updatedAt }), blank = await createBackup();
    const both = (h: Backup['journal'], t: Backup['journal'], b: Backup['journal'] | null) => merge({ ...blank, journal: h }, { ...blank, journal: t }, b ? { ...blank, journal: b } : null).journal!.map((x) => x.text).sort();
    expect(both([j('a', 'mine')], [j('b', 'theirs')], [])).toEqual(['mine', 'theirs']);
    expect(both([j('a', 'old')], [], [j('a', 'old')])).toEqual([]); // deleted on the other device
    expect(both([j('a', 'old')], undefined, [j('a', 'old')])).toEqual(['old']);
    expect(both([j('a', 'new', 5)], [j('a', 'older edit', 3)], [j('a', 'old')])).toEqual(['new']);
  });
});
