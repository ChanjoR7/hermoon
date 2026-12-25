/** Serves the built app, accounts, and Lutéa's AI (server/chat.ts). `npm start` builds and runs it. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { accounts } from './account.ts';
import { makeChat } from './chat.ts';
import { json } from './http.ts';
import { openMongo, type Mongo } from './mongo.ts';
import { corePrompt } from './prompt.ts';

try { process.loadEnvFile('.env.local'); } catch { /* no file */ }
const root = fileURLToPath(new URL('..', import.meta.url)), dist = join(root, process.env.HERMOON_DIST ?? 'dist'), port = Number(process.env.PORT ?? 5180);

// The app opens even if the online database can't be reached: records are on the device, and saving to the account catches up.
let mongo: Mongo | null = null, account: Awaited<ReturnType<typeof accounts>> | null = null, stopping = false;
async function connect(uri: string) {
  for (let said = ''; !stopping;) {
    try { mongo = await openMongo(uri, process.env.HERMOON_DB); account = await accounts(mongo.db); console.log('Online database: connected.'); return; }
    catch (e) { await mongo?.close().catch(() => {}); mongo = null; const m = (e as Error).message; if (m !== said) console.error(`Online database: ${m} Still trying…`); said = m; await new Promise((r) => setTimeout(r, 10_000)); }
  }
}
if (process.env.MONGODB_URI && !/<[^>]*password>/i.test(process.env.MONGODB_URI)) void connect(process.env.MONGODB_URI); else console.log('Online database: none yet, so accounts are off. Add one with: npm run database');
const chat = makeChat(corePrompt);
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

const server = createServer((req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY');
  let path: string; try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return json(res, 400, { error: 'bad-request' }); }
  if (path === '/api/account' || path.startsWith('/api/account/')) return void (account ? account.handle(req, res, path.slice('/api/account'.length)) : json(res, 503, { error: 'no-database' }));
  if (path === '/api/chat') return void chat(req, res);
  if (path.startsWith('/api/')) return json(res, 404, { error: 'not-found' });
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'bad-request' });
  let file = join(dist, normalize(path));
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
  if (req.method === 'HEAD') return void res.end();
  createReadStream(file).on('error', () => res.end()).pipe(res);
});
server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Hermoon is already open at http://localhost:${port}. Close that one first (Ctrl+C in its window), then run this again.` : e.message); void stop(1); });
async function stop(code = 0) { if (stopping) return; stopping = true; server.close(); server.closeAllConnections(); await mongo?.close().catch(() => {}); process.exit(code); }
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => void stop());
server.listen(port, process.env.HERMOON_HOST ? undefined : 'localhost', () => console.log(`Hermoon is at http://localhost:${port}`));
