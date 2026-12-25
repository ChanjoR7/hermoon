/**
 * Logging in, and keeping a copy of the records in the account. Everything still works without one, and without internet:
 * the device's own database comes first and the account catches up.
 *
 * Each account has one random key that locks its records. That key is itself locked twice, with the password and with the recovery code,
 * and only the locked copies are sent. So the password can be changed or replaced, and the server still can't read anything.
 */
import { useSyncExternalStore } from 'react';
import { liveQuery } from 'dexie';
import { createBackup, parseBackup, replaceRecords, type Backup } from '../db/backup';
import { db, deleteEverything, UserError } from '../db/db';
import { diffDays } from './dates';

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'login';
let state: SyncState = 'idle'; const watchers = new Set<() => void>();
const show = (s: SyncState) => { if (s !== state) { state = s; watchers.forEach((w) => w()); } };
export const useSyncState = () => useSyncExternalStore((w) => { watchers.add(w); return () => watchers.delete(w); }, () => state);

const text = new TextEncoder(), b64 = (b: ArrayBuffer | Uint8Array) => { let s = ''; for (const x of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const cleanName = (n: string) => n.normalize('NFKC').trim().toLowerCase();

/** Turns a password into two keys: one proves who you are, the other opens the account's own key and never leaves this device. */
export async function makeKeys(name: string, password: string) {
  if (!crypto.subtle) throw new UserError('Logging in needs a secure address (https).');
  const raw = await crypto.subtle.importKey('raw', text.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  const main = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000, salt: text.encode(`hermoon:${name}`) }, raw, 256), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const use = (info: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: text.encode(info) });
  return { login: b64(await crypto.subtle.deriveBits(use('login'), main, 256)), lock: await crypto.subtle.deriveKey(use('key'), main, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}
const byCode = (name: string, code: string) => makeKeys(`${name}:recovery`, cleanCode(code));
const recordKey = (raw: string) => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** 20 letters and numbers with no lookalikes: far too many to guess. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(20))].map((x) => LETTERS[x % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
export const cleanCode = (c: string) => c.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');

/** Stops the passwords people try first. */
export function weakPassword(name: string, p: string) {
  const s = p.toLowerCase(), plainer = s.replace(/[^a-z]/g, '');
  if (p.length < 8) return 'Use 8 or more characters.';
  if (name && s.includes(cleanName(name))) return 'Leave your username out of it.';
  if (new Set(s).size < 5 || '01234567890 qwertyuiop asdfghjkl abcdefghijklmnopqrstuvwxyz'.includes(s) || /^(password|passwort|iloveyou|qwerty|letmein|welcome|hermoon|sunshine|princess)$/.test(plainer)) return 'That one is easy to guess. Try three random words.';
  return null;
}

export async function lockUp(lock: CryptoKey, s: string) { const iv = crypto.getRandomValues(new Uint8Array(12)), out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, text.encode(s))), all = new Uint8Array(12 + out.length); all.set(iv); all.set(out, 12); return b64(all); }
export async function unlock(lock: CryptoKey, s: string) { const all = unb64(s); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, lock, all.slice(12))); }

class Refused extends Error { status: number; constructor(status: number) { super(String(status)); this.status = status; } }
async function call<T>(method: string, path: string, body?: object): Promise<T> {
  const r = await fetch(`/api/account${path}`, { method, cache: 'no-store', credentials: 'same-origin', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  if (!r.headers.get('content-type')?.includes('json')) throw new TypeError('no account server here');
  if (!r.ok) throw new Refused(r.status);
  return r.json() as Promise<T>;
}
const NO_SERVER = 'Can’t reach Hermoon’s server right now. Your records are safe on this device.';
const friendly = (e: unknown) => e instanceof UserError ? e : new UserError(e instanceof Refused ? ({ 401: 'That username and password don’t match.', 409: 'That username is taken.', 507: 'Hermoon is full right now, so it can’t take new accounts.', 429: 'Too many tries. Wait 15 minutes.', 400: 'Use 3 or more letters or numbers for the username.' }[e.status] ?? NO_SERVER) : NO_SERVER);

/** Only the records themselves, in a steady order, so two copies can be compared. */
const steady = (_: string, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [c]) => (a < c ? -1 : 1))) : v);
const plain = ({ exportedAt: _, ...b }: Backup) => { const by = (a: { id: string }, c: { id: string }) => (a.id < c.id ? -1 : 1); return JSON.stringify({ ...b, checkIns: [...b.checkIns].sort(by), periods: [...b.periods].sort(by), events: [...b.events].sort(by), journal: [...(b.journal ?? [])].sort(by), comforts: [...(b.comforts ?? [])].sort(by) }, steady); };
const open = (s: string) => parseBackup(JSON.stringify({ exportedAt: new Date().toISOString(), ...(JSON.parse(s) as object) }));
const holds = (b: Backup) => b.checkIns.length + b.periods.length + (b.journal?.length ?? 0) + (b.comforts?.length ?? 0) > 0;
/** A copy saved by an older Hermoon has no journal in it. That means "not known there", never "deleted". */
const fill = (there: Backup, here: Backup): Backup => ({ ...there, journal: there.journal ?? here.journal, comforts: there.comforts ?? here.comforts });

/**
 * Joins two copies that both changed. `base` is what they had in common, so something deleted on either stays deleted,
 * and an edit always beats an untouched copy. If both edited the same thing, the newer check-in stays, or this device's period.
 */
export function merge(here: Backup, there: Backup, base: Backup | null): Backup {
  const same = (a: unknown, b: unknown) => JSON.stringify(a, steady) === JSON.stringify(b, steady);
  const each = <T extends { id: string }>(h: T[], t: T[], b: T[], pick: (h: T, t: T) => T) => {
    const H = new Map(h.map((x) => [x.id, x])), T_ = new Map(t.map((x) => [x.id, x])), B = new Map(b.map((x) => [x.id, x]));
    return [...new Set([...H.keys(), ...T_.keys()])].flatMap((id) => {
      const x = H.get(id), y = T_.get(id), was = B.get(id);
      if (was && same(x, was)) return y ? [y] : [];
      if (was && same(y, was)) return x ? [x] : [];
      return x && y ? [pick(x, y)] : [(x ?? y)!];
    });
  };
  const mine = new Set(here.periods.map((p) => p.id)), periods: Backup['periods'] = [];
  // The same period noted separately on two devices is kept once.
  for (const p of each(here.periods, there.periods, base?.periods ?? [], (h) => h).sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)))) if (!periods.some((x) => Math.abs(diffDays(x.startDate, p.startDate)) < 10)) periods.push(p);
  const mySettings = !base ? !!here.settings?.setup : !same(here.settings, base.settings);
  return { ...here, checkIns: each(here.checkIns, there.checkIns, base?.checkIns ?? [], (h, t) => (h.updatedAt >= t.updatedAt ? h : t)), periods, events: each(here.events, there.events, base?.events ?? [], (h) => h), journal: each(here.journal ?? [], there.journal ?? here.journal ?? [], base?.journal ?? [], (h, t) => (h.updatedAt >= t.updatedAt ? h : t)), comforts: each(here.comforts ?? [], there.comforts ?? here.comforts ?? [], base?.comforts ?? [], (h, t) => (h.updatedAt >= t.updatedAt ? h : t)), settings: mySettings ? here.settings : there.settings ?? here.settings };
}

let running: Promise<void> | null = null, again = false;
export function sync(): Promise<void> {
  if (running) { again = true; return running; }
  return (running = (async () => { do { again = false; await once(); } while (again); })().finally(() => { running = null; }));
}
async function once() {
  const me = await db.account.get('me'); if (!me) return show('idle');
  show('saving');
  try {
    for (let i = 0; i < 4; i++) {
      const { name, version } = await call<{ name: string; version: number }>('GET', '/');
      if (name !== me.name) return show('login'); // someone else is logged in, in another tab
      const local = await createBackup(), was = plain(local);
      let now = was, base = me.version, changed = was !== me.last;
      if (version !== me.version) {
        const got = await call<{ version: number; data: string | null }>('GET', '/records'), there = got.data ? open(await unlock(me.key, got.data)) : null;
        base = got.version;
        if (there) {
          const next = changed ? merge(local, there, me.last ? open(me.last) : null) : fill(there, local); now = plain(next); changed = now !== plain(there);
          // If something was saved while this was working, start over rather than lose it.
          if (now !== was && !(await replaceRecords(next, async () => plain(await createBackup()) === was))) continue;
        } else changed = true;
      }
      if (changed) {
        try { base = (await call<{ version: number }>('PUT', '/records', { base, data: await lockUp(me.key, now) })).version; }
        catch (e) { if (e instanceof Refused && e.status === 409) continue; throw e; }
      }
      if ((base !== me.version || now !== me.last) && !(await db.account.where({ id: 'me' }).filter((a) => a.name === name).modify({ version: base, last: now }))) return show('idle'); // logged out meanwhile
      return show('saved');
    }
    show('offline');
  } catch (e) { show(e instanceof Refused && e.status === 401 ? 'login' : 'offline'); }
}

/** Starts an account with whatever is on this device. Gives back the recovery code, which is shown once. */
export async function join(name: string, password: string): Promise<string> {
  const code = newCode();
  try {
    name = cleanName(name);
    const weak = weakPassword(name, password); if (weak) throw new UserError(weak);
    const raw = b64(crypto.getRandomValues(new Uint8Array(32))), [k, c] = await Promise.all([makeKeys(name, password), byCode(name, code)]);
    await call('POST', '/join', { name, key: k.login, box: await lockUp(k.lock, raw), rkey: c.login, rbox: await lockUp(c.lock, raw) });
    await db.account.put({ id: 'me', name, key: await recordKey(raw), version: 0, last: '' });
  } catch (e) { throw friendly(e); }
  await sync(); return code;
}
/** Returns 'both' when this device and the account each have records: then `use` must say what to do with this device's. */
export async function login(name: string, password: string, use?: 'add' | 'account'): Promise<'both' | 'in'> {
  try {
    name = cleanName(name);
    const old = await db.account.get('me');
    if (old && old.name !== name) throw new UserError(`This device is saving to ${old.name}. Log out of that first.`);
    const k = await makeKeys(name, password), got = await call<{ version: number; box: string }>('POST', '/login', { name, key: k.login }), key = await recordKey(await unlock(k.lock, got.box)), here = await createBackup();
    // Coming back after being logged out by time: carry on from where this device was.
    if (old) { await db.account.update('me', { key }); await sync(); return 'in'; }
    if (got.version && holds(here) && !use) return 'both';
    // Saying nothing has changed here makes the account's copy replace it.
    await db.account.put({ id: 'me', name, key, version: 0, last: got.version && (use === 'account' || !holds(here)) ? plain(here) : '' });
  } catch (e) { throw friendly(e); }
  await sync(); return 'in';
}
/** Forgotten password: the recovery code opens the account's key, and a new password locks it again. Every device is logged out. */
export async function resetPassword(name: string, code: string, password: string) {
  try {
    name = cleanName(name);
    const weak = weakPassword(name, password); if (weak) throw new UserError(weak);
    if (cleanCode(code).length !== 20) throw new UserError('The recovery code has 20 letters and numbers.');
    const c = await byCode(name, code), { rbox } = await call<{ rbox: string }>('POST', '/recover', { name, rkey: c.login }), raw = await unlock(c.lock, rbox), k = await makeKeys(name, password);
    await call('POST', '/reset', { name, rkey: c.login, key: k.login, box: await lockUp(k.lock, raw) });
  } catch (e) { throw e instanceof Refused && e.status === 401 ? new UserError('That username and recovery code don’t match.') : friendly(e); }
}

/** These ask for the password again, even when logged in. */
const reopen = async (password: string) => { const me = await db.account.get('me'); if (!me) throw new UserError('Log in again first.'); const k = await makeKeys(me.name, password), { box } = await call<{ box: string }>('POST', '/box', { key: k.login }); return { name: me.name, key: k.login, raw: await unlock(k.lock, box) }; };
const wrong = (e: unknown) => (e instanceof Refused && e.status === 401 ? new UserError('That password isn’t right.') : friendly(e));
export async function changePassword(old: string, next: string) {
  try {
    const me = await db.account.get('me'), weak = weakPassword(me?.name ?? '', next); if (weak) throw new UserError(weak);
    const p = await reopen(old), k = await makeKeys(p.name, next);
    await call('PUT', '/password', { key: p.key, next: k.login, box: await lockUp(k.lock, p.raw) });
  } catch (e) { throw wrong(e); }
}
export async function changeCode(password: string): Promise<string> {
  try { const p = await reopen(password), code = newCode(), c = await byCode(p.name, code); await call('PUT', '/recovery', { key: p.key, rkey: c.login, rbox: await lockUp(c.lock, p.raw) }); return code; } catch (e) { throw wrong(e); }
}
export interface Device { name: string; seen: number; here: boolean }
export const devices = () => call<{ devices: Device[] }>('GET', '/devices').then((d) => d.devices, (e) => { throw friendly(e); });
export const logoutOthers = () => call('POST', '/others').catch((e) => { throw friendly(e); });

/** Saves first, then takes the records off this device. */
export async function logout() {
  await sync();
  if (state !== 'saved') throw new UserError(state === 'login' ? 'Log in again first, so your latest changes are saved.' : 'Your latest changes aren’t saved to your account yet. Try again when you’re online.');
  await call('POST', '/logout').catch(() => {});
  await db.account.clear(); await deleteEverything(); show('idle');
}
/** Leaves the account without needing the server. The records here stay. */
export async function forget() { await db.account.clear(); show('idle'); }
export async function deleteAccount(password: string) {
  try { const me = await db.account.get('me'); if (!me) return; await call('DELETE', '/', { key: (await makeKeys(me.name, password)).login }); } catch (e) { throw wrong(e); }
  await forget();
}

/** Watches the records and saves a moment after each change. */
export function keepSaved() {
  let t: ReturnType<typeof setTimeout> | undefined; const soon = () => { clearTimeout(t); t = setTimeout(() => void sync(), 900); };
  let last: string | null = null;
  const sub = liveQuery(async () => ((await db.account.count()) ? plain(await createBackup()) : null)).subscribe({ next: (v) => { if (v !== null && v !== last) soon(); last = v; }, error: () => {} });
  const back = () => { if (document.visibilityState === 'visible') soon(); };
  addEventListener('online', soon); document.addEventListener('visibilitychange', back);
  return () => { clearTimeout(t); sub.unsubscribe(); removeEventListener('online', soon); document.removeEventListener('visibilitychange', back); };
}

/** The login page comes first until someone logs in or says "Not now". */
const ASK = 'hermoon-login-seen';
export const askLogin = (yes: boolean) => { try { if (yes) localStorage.removeItem(ASK); else localStorage.setItem(ASK, '1'); } catch { /* private window: it asks each time */ } };
export const shouldAskLogin = () => { try { return !localStorage.getItem(ASK); } catch { return true; } };
