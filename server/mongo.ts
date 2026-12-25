/** Opens the online database, MongoDB Atlas. Its link is a secret: it lives in `.env.local` on the server and never reaches the browser. */
import { MongoClient, type Db } from 'mongodb';

export interface Mongo { db: Db; close: () => Promise<void> }
export async function openMongo(uri: string, name = 'hermoon'): Promise<Mongo> {
  let client: MongoClient | undefined;
  try {
    client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000, appName: 'hermoon', maxPoolSize: 10 });
    await client.connect(); await client.db(name).command({ ping: 1 });
    const c = client; return { db: c.db(name), close: () => c.close() };
  } catch (e) { await client?.close().catch(() => {}); throw new Error(explain(e as Error & { code?: unknown })); }
}

/** Says what to do about it, and never repeats the link, which holds the password. */
export function explain(e: Error & { code?: unknown }): string {
  const s = `${e.name} ${String(e.code ?? '')} ${e.message}`;
  if (/bad auth|auth(entication)? failed/i.test(s)) return 'MongoDB says the database username or password is wrong. In Atlas: Security > Database Access.';
  if (/querySrv|ENOTFOUND|EAI_AGAIN|EREFUSED|ETIMEOUT/i.test(s)) return 'MongoDB’s address can’t be found. Check your internet, and that the whole link was copied.';
  if (/ServerSelection|SSL|TLS|ECONNREFUSED|ECONNRESET|timed out/i.test(s)) return 'MongoDB didn’t answer. Usually this internet connection isn’t allowed yet. In Atlas: Security > Network Access > Add IP Address > Add Current IP Address.';
  return 'That MongoDB link doesn’t work. Copy it again in Atlas: Connect > Drivers.';
}
