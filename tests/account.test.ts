import 'fake-indexeddb/auto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe as suite, expect, it as test, vi } from 'vitest';
import { accounts, deviceName } from '../server/account';
import { explain, openMongo, type Mongo } from '../server/mongo';
import { createBackup } from '../src/db/backup';
import { db, deleteEverything, saveCheckIn, savePeriod } from '../src/db/db';
import { changeCode, changePassword, deleteAccount, devices, join, lockUp, login, logout, logoutOthers, makeKeys, merge, resetPassword, sync, unlock, weakPassword } from '../src/lib/account';
import { addDays, today } from '../src/lib/dates';

let server: Server, base = '', jar = '', sent: string[] = [], down = false, mongo: Mongo, account: Awaited<ReturnType<typeof accounts>>;
// Any empty MongoDB will do: TEST_MONGODB_URI=mongodb://127.0.0.1:27555 npm test. Never the real one: without the setting, these tests are skipped.
const uri = process.env.TEST_MONGODB_URI, name = `hermoon-test-${process.pid}`, real = globalThis.fetch;
const describe = suite.skipIf(!uri), it = test.skipIf(!uri);
const raw = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => real(`${base}/api/account${path}`, { method, headers: { origin: base, cookie: jar, 'content-type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
beforeAll(async () => {
  if (!uri) return;
  mongo = await openMongo(uri!, name); account = await accounts(mongo.db);
  server = createServer((q, a) => void account.handle(q, a, q.url!.slice('/api/account'.length)));
  await new Promise<void>((r) => server.listen(0, 'localhost', r)); base = `http://localhost:${(server.address() as AddressInfo).port}`;
  // Stands in for the browser: adds the page's origin and keeps the cookie.
  vi.stubGlobal('fetch', async (path: string, o: RequestInit = {}) => {
    if (down) throw new TypeError('offline');
    if (o.body) sent.push(String(o.body));
    const r = await real(base + path, { ...o, headers: { ...(o.headers as object), origin: base, cookie: jar } }), c = r.headers.get('set-cookie');
    if (c) jar = c.split(';')[0]; return r;
  });
}, 40_000);
afterAll(async () => { vi.unstubAllGlobals(); if (!uri) return; server.close(); await mongo.db.dropDatabase(); await mongo.close(); }, 20_000);
const fresh = async () => { await db.account.clear(); await deleteEverything(); jar = ''; };
beforeEach(async () => { if (!uri) return; await fresh(); sent = []; down = false; await mongo.db.collection('tries').deleteMany({}); });
const mood = (m = 'calm', date = today()) => saveCheckIn({ date, time: '09:00', answers: { mood: { selected: [m], details: { notes: 'my secret note' } } } });
const PASS = 'correct horse 1';

describe('records are locked before they leave', () => {
  it('opens with the right password only', async () => {
    const a = await makeKeys('ada', PASS), b = await makeKeys('ada', PASS), c = await makeKeys('ada', 'wrong one'), box = await lockUp(a.lock, 'hello');
    expect(b.login).toBe(a.login); expect(c.login).not.toBe(a.login);
    expect(await unlock(b.lock, box)).toBe('hello'); await expect(unlock(c.lock, box)).rejects.toThrow();
  });
  it('never sends the password or anything readable', async () => {
    await mood(); await join('Ada', PASS);
    expect(sent.length).toBe(2);
    const kept = JSON.stringify([await mongo.db.collection('people').find().toArray(), await mongo.db.collection('sessions').find().toArray()]);
    for (const s of [...sent, kept]) expect(s).not.toMatch(/correct horse|secret note|calm|checkIns/);
    expect(kept).not.toContain(jar.split('=')[1]);
  });
});

describe('an account', () => {
  it('brings everything back after logging out and in', async () => {
    await mood(); await savePeriod({ startDate: addDays(today(), -3), endDate: null }); await join('bea', PASS);
    await logout(); expect((await createBackup()).checkIns).toHaveLength(0);
    expect(await login('  BEA ', PASS)).toBe('in');
    const b = await createBackup(); expect(b.checkIns[0].answers.mood.details.notes).toBe('my secret note'); expect(b.periods).toHaveLength(1);
  });
  it('asks before mixing records, then adds or replaces', async () => {
    await mood('calm'); await join('cat', PASS); await logout(); await mood('sad');
    expect(await login('cat', PASS)).toBe('both'); expect(await db.account.count()).toBe(0);
    await login('cat', PASS, 'add'); expect((await createBackup()).checkIns).toHaveLength(2);
    await logout(); await mood('happy'); await login('cat', PASS, 'account');
    expect((await createBackup()).checkIns.map((c) => c.answers.mood.selected[0]).sort()).toEqual(['calm', 'sad']);
  });
  it('keeps both sides when two devices changed', async () => {
    const one = await mood('calm'); await join('dee', PASS);
    const keep = (await db.account.get('me'))!, here = await createBackup(), cookie = jar;
    await mood('sad'); await sync(); // the other device
    await db.account.put(keep); await db.checkIns.clear(); await db.checkIns.bulkAdd(here.checkIns); jar = cookie;
    await mood('happy'); await sync();
    expect((await createBackup()).checkIns).toHaveLength(3); expect(await db.checkIns.get(one.id)).toBeTruthy();
  });
  it('a deletion on one device reaches the account', async () => {
    const c = await mood(); await join('eve', PASS); await db.checkIns.delete(c.id); await sync(); await logout(); await login('eve', PASS);
    expect((await createBackup()).checkIns).toHaveLength(0);
  });
  it('does not save again when nothing changed', async () => { await mood(); await join('fay', PASS); sent = []; await sync(); await sync(); expect(sent).toHaveLength(0); });
  it('never clears this device while something is unsaved', async () => {
    await join('gus', PASS); await mood(); down = true;
    await expect(logout()).rejects.toThrow(/online/); expect((await createBackup()).checkIns).toHaveLength(1);
    down = false; await sync(); await logout(); await login('gus', PASS); expect((await createBackup()).checkIns).toHaveLength(1);
  });
  it('says so in plain words when it goes wrong', async () => {
    await join('hal', PASS); await fresh();
    await expect(login('hal', 'nope nope')).rejects.toThrow(/don’t match/); await expect(login('nobody', PASS)).rejects.toThrow(/don’t match/);
    await expect(join('hal', PASS)).rejects.toThrow(/taken/); down = true; await expect(login('hal', PASS)).rejects.toThrow(/reach/);
  });
});

describe('the server', () => {
  it('refuses other sites, strangers and stale saves', async () => {
    expect((await raw('GET', '/records')).status).toBe(401);
    expect((await raw('POST', '/login', {}, { origin: 'https://evil.example' })).status).toBe(403);
    await join('ivy', PASS);
    expect((await raw('PUT', '/records', { base: 0, data: 'AAAA' })).status).toBe(409);
    expect((await raw('PUT', '/records', { base: 1, data: '<script>' })).status).toBe(400);
  });
  it('ends the session on logout, and deletes the account when asked', async () => {
    await join('jo_', PASS); const old = jar; await logout(); jar = old; expect((await raw('GET', '/')).status).toBe(401);
    await login('jo_', PASS); await expect(deleteAccount('nope nope')).rejects.toThrow(/isn’t right/); await deleteAccount(PASS); expect((await raw('GET', '/')).status).toBe(401);
    expect(await mongo.db.collection('people').countDocuments({ name: 'jo_' })).toBe(0); await fresh(); await expect(login('jo_', PASS)).rejects.toThrow(/don’t match/);
  });
  it('slows down guessing', async () => {
    const key = 'A'.repeat(43) + '='; let last = 0;
    for (let i = 0; i < 11; i++) last = (await raw('POST', '/login', { name: 'kim', key })).status;
    expect(last).toBe(429);
  });
});

describe('passwords', () => {
  it('can be changed, and other devices are logged out', async () => {
    await mood(); await join('lea', PASS); const other = jar; jar = ''; await fresh(); await login('lea', PASS); const mine = jar;
    expect((await devices()).length).toBe(2);
    await expect(changePassword('nope nope', 'river stone 9')).rejects.toThrow(/isn’t right/);
    await changePassword(PASS, 'river stone 9');
    jar = other; expect((await raw('GET', '/')).status).toBe(401); jar = mine; expect((await raw('GET', '/')).status).toBe(200);
    await mood('sad'); await logout(); await expect(login('lea', PASS)).rejects.toThrow(/don’t match/);
    await login('lea', 'river stone 9'); expect((await createBackup()).checkIns).toHaveLength(2);
  });
  it('can be replaced with the recovery code, however it is typed', async () => {
    await mood(); const code = await join('mia', PASS); expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){4}[0-9A-HJKMNP-TV-Z]{4}$/); const old = jar; await fresh();
    await expect(resetPassword('mia', 'AAAA-AAAA-AAAA-AAAA-AAAA', 'river stone 9')).rejects.toThrow(/recovery code don’t match/);
    await resetPassword('Mia', ` ${code.toLowerCase().replaceAll('-', ' ')} `, 'river stone 9');
    jar = old; expect((await raw('GET', '/')).status).toBe(401); jar = '';
    await expect(login('mia', PASS)).rejects.toThrow(/don’t match/); await login('mia', 'river stone 9'); expect((await createBackup()).checkIns).toHaveLength(1);
  });
  it('a new recovery code replaces the old one', async () => {
    const one = await join('nia', PASS), two = await changeCode(PASS); expect(two).not.toBe(one);
    await expect(resetPassword('nia', one, 'river stone 9')).rejects.toThrow(/don’t match/); await resetPassword('nia', two, 'river stone 9');
  });
  it('turns down the easy ones', () => {
    for (const p of ['short', 'aaaaaaaaaa', '12345678', 'password1', 'Password!', 'qwertyuiop', 'xx mia xx']) expect(weakPassword('Mia', p), p).toBeTruthy();
    for (const p of [PASS, 'river stone 9', 'Tq8#vLm2']) expect(weakPassword('mia', p), p).toBeNull();
  });
});

it('shows devices and logs the others out', async () => {
  await join('oda', PASS); const one = jar; await fresh(); await login('oda', PASS);
  expect((await devices()).filter((d) => d.here)).toHaveLength(1); await logoutOthers(); expect(await devices()).toHaveLength(1);
  jar = one; expect((await raw('GET', '/')).status).toBe(401);
  expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1')).toBe('iPhone, Safari');
});
it('only one of two sign-ups gets the same name, and tricks are refused', async () => {
  const k = 'A'.repeat(43) + '=', b = 'A'.repeat(96), body = { name: 'pia', key: k, box: b, rkey: k, rbox: b };
  expect((await Promise.all([1, 2, 3].map(() => raw('POST', '/join', body)))).map((r) => r.status).sort()).toEqual([201, 409, 409]);
  for (const name of [{ $ne: null }, { $gt: '' }, ['pia'], '$where']) expect((await raw('POST', '/login', { name, key: k })).status).toBe(400);
});
it('carries on after losing the database for a while', async () => {
  await mood(); await join('quin', PASS); await mongo.close(); expect((await raw('GET', '/')).status).toBe(503);
  mongo = await openMongo(uri!, name); account = await accounts(mongo.db);
  await sync(); await logout(); await login('quin', PASS); expect((await createBackup()).checkIns).toHaveLength(1);
}, 40_000);

test('explains a database problem without repeating the link', () => {
  const say = (name: string, message: string) => explain(Object.assign(new Error(message), { name }));
  expect(say('MongoServerError', 'bad auth : authentication failed')).toMatch(/password is wrong/);
  expect(say('Error', 'querySrv ENOTFOUND _mongodb._tcp.x.mongodb.net')).toMatch(/internet/);
  expect(say('MongoServerSelectionError', 'tlsv1 alert internal error')).toMatch(/Network Access/);
  expect(say('MongoParseError', 'bad mongodb+srv://me:hunter2@x')).not.toMatch(/hunter2/);
});

suite('joining two copies', () => {
  const b = (checkIns: object[], periods: object[] = []) => ({ app: 'hermoon', version: 1, exportedAt: '', checkIns, periods, events: [], settings: null }) as never;
  const ids = (m: { checkIns: { id: string; updatedAt: number }[]; periods: object[] }) => [m.checkIns.map((c) => `${c.id}${c.updatedAt}`).sort().join(), m.periods];
  test('without a shared past, keeps everything once', () => {
    const m = merge(b([{ id: 'a', updatedAt: 2 }], [{ id: 'p', startDate: '2026-01-01' }]), b([{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 1 }], [{ id: 'q', startDate: '2026-01-02' }, { id: 'r', startDate: '2026-02-01' }]), null);
    expect(ids(m)[0]).toBe('a2,b1'); expect(m.periods.map((p) => p.id)).toEqual(['p', 'r']);
  });
  test('what was deleted on either device stays deleted, unless the other one edited it', () => {
    const was = b([{ id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 1 }, { id: 'c', updatedAt: 1 }]);
    expect(ids(merge(b([{ id: 'b', updatedAt: 1 }, { id: 'c', updatedAt: 1 }]), b([{ id: 'a', updatedAt: 1 }, { id: 'c', updatedAt: 5 }]), was))[0]).toBe('c5');
    expect(ids(merge(b([]), b([{ id: 'a', updatedAt: 9 }]), was))[0]).toBe('a9');
  });
  test('a period edited on the other device wins over an untouched one here', () => {
    const p = { id: 'p', startDate: '2026-01-01', endDate: null };
    expect(merge(b([{ id: 'x', updatedAt: 1 }], [p]), b([], [{ ...p, endDate: '2026-01-05' }]), b([], [p])).periods[0].endDate).toBe('2026-01-05');
  });
});
