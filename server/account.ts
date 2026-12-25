/**
 * Accounts and saved records, in MongoDB. Three collections: `people`, `sessions` and `tries`.
 * Records arrive already locked, in the browser. The key to them is itself locked twice: once with the password, once with the
 * recovery code. Neither ever comes here, so nobody who can read this database can read anyone's records.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { Binary, ObjectId, type Db } from 'mongodb';
import { z } from 'zod';
import { json, ours, readJson } from './http.ts';

const DAY = 864e5, STAY = 90 * DAY, WINDOW = 15 * 60_000, MAX_RECORDS = 1_500_000, FULL = 150_000_000;
const slow = promisify(scrypt) as (p: string, salt: Buffer, len: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const b64 = z.string().regex(/^[A-Za-z0-9+/]+=*$/), Key = b64.length(44), Box = b64.length(96);
const Name = z.string().trim().toLowerCase().regex(/^[\p{L}\p{N}._@+-]{3,60}$/u);
const Shape = {
  join: z.object({ name: Name, key: Key, box: Box, rkey: Key, rbox: Box }), login: z.object({ name: Name, key: Key }),
  recover: z.object({ name: Name, rkey: Key }), reset: z.object({ name: Name, rkey: Key, key: Key, box: Box }),
  key: z.object({ key: Key }), password: z.object({ key: Key, next: Key, box: Box }), recovery: z.object({ key: Key, rkey: Key, rbox: Box }),
  save: z.object({ base: z.number().int().min(0), data: b64.max(MAX_RECORDS) }),
};
interface Secret { salt: Binary; hash: Binary }
interface Person { _id: ObjectId; name: string; pass: Secret; code: Secret; box: string; rbox: string; version: number; data: string | null; created: Date; saved: Date | null }
interface Session { _id: string; person: ObjectId; device: string; seen: Date; ends: Date }

const secret = async (key: string): Promise<Secret> => { const salt = randomBytes(16); return { salt: new Binary(salt), hash: new Binary(await slow(key, salt, 32)) }; };
/** An unknown name takes as long as a wrong password. */
const matches = async (key: string, s: Secret | undefined) => { const got = await slow(key, Buffer.from(s?.salt.buffer ?? randomBytes(16)), 32); return !!s && timingSafeEqual(got, Buffer.from(s.hash.buffer)); };
/** Just enough to recognise it, such as "iPhone, Safari". */
export function deviceName(ua = '') {
  const on = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const by = /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return by ? `${on}, ${by}` : on;
}

export async function accounts(db: Db) {
  const people = db.collection<Person>('people'), sessions = db.collection<Session>('sessions'), tries = db.collection<{ _id: string; n: number; ends: Date }>('tries');
  // Old sessions and old tries are deleted by MongoDB itself.
  await Promise.all([people.createIndex({ name: 1 }, { unique: true }), sessions.createIndex({ person: 1 }), sessions.createIndex({ ends: 1 }, { expireAfterSeconds: 0 }), tries.createIndex({ ends: 1 }, { expireAfterSeconds: 0 })]);

  /** Counts a try and says if there have been too many. Kept in the database, so restarting doesn't reset it. */
  const tooMany = async (id: string, max: number) => {
    const now = new Date(), fresh = { $gt: ['$ends', now] };
    const t = await tries.findOneAndUpdate({ _id: id }, [{ $set: { n: { $cond: [fresh, { $add: ['$n', 1] }, 1] }, ends: { $cond: [fresh, '$ends', new Date(+now + WINDOW)] } } }], { upsert: true, returnDocument: 'after' });
    return t!.n > max;
  };
  const secure = process.env.HERMOON_HOST ? '; Secure' : '';
  const cookie = (v: string, age: number) => ({ 'set-cookie': `hermoon=${v}; HttpOnly; SameSite=Strict; Path=/api/account; Max-Age=${age}${secure}` });
  const enter = async (person: ObjectId, req: IncomingMessage) => { const t = randomBytes(32).toString('base64url'), now = new Date(); await sessions.insertOne({ _id: sha(t), person, device: deviceName(req.headers['user-agent']), seen: now, ends: new Date(+now + STAY) }); return cookie(t, STAY / 1000); };

  async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
    if (!ours(req)) return json(res, 403, { error: 'not-allowed' });
    const what = `${req.method} ${path}`, token = /(?:^|;\s*)hermoon=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1], bad = () => json(res, 400, { error: 'bad-request' });
    const body = async <T>(shape: z.ZodType<T>, max = 2000) => { const b = shape.safeParse(await readJson(req, max).catch(() => null)); return b.success ? b.data : null; };
    /** Finds the person if the secret is right. Otherwise it has answered already. */
    const prove = async (name: string, key: string, by: 'pass' | 'code') => {
      if (await tooMany(`ip ${req.socket.remoteAddress}`, 100) || await tooMany(`name ${name}`, 10)) { json(res, 429, { error: 'wait' }); return null; }
      const p = await people.findOne({ name }, { projection: { data: 0 } });
      if (!(await matches(key, p?.[by])) || !p) { json(res, 401, { error: 'wrong' }); return null; }
      await tries.deleteOne({ _id: `name ${name}` });
      return p;
    };

    if (what === 'POST /join') {
      const b = await body(Shape.join); if (!b) return bad();
      if (await tooMany(`join ${req.socket.remoteAddress}`, 10)) return json(res, 429, { error: 'wait' });
      // Anyone can sign up, so new accounts stop well before the free database is full, and the people already here can go on saving.
      if ((await db.stats()).dataSize > FULL) return json(res, 507, { error: 'full' });
      const _id = new ObjectId(), [pass, code] = await Promise.all([secret(b.key), secret(b.rkey)]);
      try { await people.insertOne({ _id, name: b.name, pass, code, box: b.box, rbox: b.rbox, version: 0, data: null, created: new Date(), saved: null }); }
      catch (e) { if ((e as { code?: number }).code === 11000) return json(res, 409, { error: 'taken' }); throw e; }
      return json(res, 201, { name: b.name, version: 0 }, await enter(_id, req));
    }
    if (what === 'POST /login') {
      const b = await body(Shape.login); if (!b) return bad();
      const p = await prove(b.name, b.key, 'pass'); if (!p) return;
      if (token) await sessions.deleteOne({ _id: sha(token) });
      return json(res, 200, { name: p.name, version: p.version, box: p.box }, await enter(p._id, req));
    }
    if (what === 'POST /recover') { const b = await body(Shape.recover); if (!b) return bad(); const p = await prove(b.name, b.rkey, 'code'); return p ? json(res, 200, { rbox: p.rbox }) : undefined; }
    if (what === 'POST /reset') {
      const b = await body(Shape.reset); if (!b) return bad();
      const p = await prove(b.name, b.rkey, 'code'); if (!p) return;
      await people.updateOne({ _id: p._id }, { $set: { pass: await secret(b.key), box: b.box } });
      await sessions.deleteMany({ person: p._id });
      return json(res, 200, {});
    }
    if (what === 'POST /logout') { if (token) await sessions.deleteOne({ _id: sha(token) }); return json(res, 200, {}, cookie('', 0)); }

    const now = new Date(), here = token ? await sessions.findOne({ _id: sha(token), ends: { $gt: now } }) : null;
    const me = here && await people.findOne({ _id: here.person }, { projection: { name: 1, version: 1 } });
    if (!here || !me) return json(res, 401, { error: 'login' });
    if (what === 'GET /') {
      // Someone who keeps using the app is never logged out by time.
      const late = +now - +here.seen > DAY; if (late) await sessions.updateOne({ _id: here._id }, { $set: { seen: now, ends: new Date(+now + STAY) } });
      return json(res, 200, { name: me.name, version: me.version }, late ? cookie(token!, STAY / 1000) : {});
    }
    if (what === 'GET /records') { const p = await people.findOne({ _id: me._id }, { projection: { _id: 0, version: 1, data: 1 } }); return p ? json(res, 200, p) : json(res, 401, { error: 'login' }); }
    if (what === 'PUT /records') {
      const b = await body(Shape.save, MAX_RECORDS + 200); if (!b) return bad();
      // Saves only if nobody saved in between, so two devices never overwrite each other.
      const r = await people.updateOne({ _id: me._id, version: b.base }, { $set: { data: b.data, saved: now }, $inc: { version: 1 } });
      return r.matchedCount ? json(res, 200, { version: b.base + 1 }) : json(res, 409, { error: 'changed' });
    }
    if (what === 'GET /devices') { const all = await sessions.find({ person: me._id, ends: { $gt: now } }).sort({ seen: -1 }).limit(20).toArray(); return json(res, 200, { devices: all.map((s) => ({ name: s.device, seen: +s.seen, here: s._id === here._id })) }); }
    if (what === 'POST /others') { await sessions.deleteMany({ person: me._id, _id: { $ne: here._id } }); return json(res, 200, {}); }
    // From here on, being logged in isn't enough: the password is asked for again.
    if (what === 'POST /box') { const b = await body(Shape.key); if (!b) return bad(); const p = await prove(me.name, b.key, 'pass'); return p ? json(res, 200, { box: p.box }) : undefined; }
    if (what === 'PUT /password') {
      const b = await body(Shape.password); if (!b) return bad();
      if (!(await prove(me.name, b.key, 'pass'))) return;
      await people.updateOne({ _id: me._id }, { $set: { pass: await secret(b.next), box: b.box } });
      await sessions.deleteMany({ person: me._id, _id: { $ne: here._id } });
      return json(res, 200, {});
    }
    if (what === 'PUT /recovery') { const b = await body(Shape.recovery); if (!b) return bad(); if (!(await prove(me.name, b.key, 'pass'))) return; await people.updateOne({ _id: me._id }, { $set: { code: await secret(b.rkey), rbox: b.rbox } }); return json(res, 200, {}); }
    if (what === 'DELETE /') { const b = await body(Shape.key); if (!b) return bad(); if (!(await prove(me.name, b.key, 'pass'))) return; await people.deleteOne({ _id: me._id }); await sessions.deleteMany({ person: me._id }); return json(res, 200, {}, cookie('', 0)); }
    return json(res, 404, { error: 'not-found' });
  }
  /** `path` is what follows /api/account. */
  return { handle: (req: IncomingMessage, res: ServerResponse, path: string) => handle(req, res, path.split('?')[0] || '/').catch((e: Error) => { console.error(`[Hermoon] account: ${e.name}`); if (!res.headersSent) json(res, 503, { error: 'failed' }); else res.end(); }) };
}
