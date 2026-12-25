/** Runs before the app. The first time, it asks for the link to the online database, tries it, and keeps it in `.env.local`. `npm run database` asks again. */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { openMongo } from './mongo.ts';

const FILE = '.env.local', again = process.argv.includes('--change');
try { process.loadEnvFile(FILE); } catch { /* no file yet */ }

/** Reads one line without showing it. */
function ask(question: string): Promise<string> {
  process.stdout.write(question);
  return new Promise((done) => {
    const { stdin } = process; let line = '';
    const on = (chunk: string) => {
      for (const c of chunk.replace(/\x1b\[20[01]~/g, '')) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write(line ? ' (hidden)\n' : '\n'); return done(line.trim()); }
        if (c === '\x03') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\x7f') line = line.slice(0, -1); else if (c >= ' ') line += c;
      }
    };
    stdin.setRawMode(true); stdin.setEncoding('utf8'); stdin.resume(); stdin.on('data', on);
  });
}
/** Atlas's link, in its new or its older style. Anything that isn't encrypted is refused, except on this computer, for testing. */
const isLink = (s: string) => !/[\s']/.test(s) && (/^mongodb\+srv:\/\/./.test(s) || (/^mongodb:\/\/./.test(s) && (/[?&](ssl|tls)=true/.test(s) || /^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1)[:/]/.test(s))));
/** Changes only the one line, so anything else in the file stays. */
export function keep(uri: string) {
  const rest = existsSync(FILE) ? readFileSync(FILE, 'utf8').split('\n').filter((l) => l.trim() && !/^\s*MONGODB_URI\s*=/.test(l)) : [];
  writeFileSync(FILE, [...rest, `MONGODB_URI='${uri}'`, ''].join('\n'), { mode: 0o600 }); chmodSync(FILE, 0o600);
}

// The link can be there already with only its password missing, as Atlas shows it: then only the password is asked for.
const GAP = /<[^>]*password>/i, ready = GAP.test(process.env.MONGODB_URI ?? '') ? process.env.MONGODB_URI! : '';
if (again || ready || !process.env.MONGODB_URI) {
  if (!process.stdin.isTTY) console.log('No online database yet, so accounts are off. Run `npm run database` in a terminal to add one.');
  else {
    if (!ready) console.log(`
Hermoon needs your online database. It's free, and you only do this once.

  1. Sign up at https://www.mongodb.com/cloud/atlas/register
  2. Create a cluster and pick Free.
  3. Create a database user, and add your current IP address.
  4. Press Connect > Drivers and copy the link that starts with mongodb+srv://
`);
    for (;;) {
      let uri = ready || await ask('Paste the link and press Enter (or just Enter to skip): ');
      if (!uri) { console.log('Skipped. Hermoon opens, but nobody can sign up or log in.\n'); break; }
      uri = uri.replace(/^['"]|['"]$/g, '');
      if (!isLink(uri)) { console.log('That isn’t the link. It starts with mongodb+srv://\n'); continue; }
      if (GAP.test(uri)) { const p = await ask('Paste the password of the database user and press Enter: '); if (!p) { if (ready) { console.log('Skipped. Hermoon opens, but nobody can sign up or log in.\n'); break; } continue; } uri = uri.replace(GAP, () => encodeURIComponent(p).replace(/'/g, '%27')); }
      process.stdout.write('Trying it… ');
      try { await (await openMongo(uri)).close(); keep(uri); console.log('connected. Saved on this computer in .env.local, which is never published.\n'); break; }
      catch (e) { console.log(`\n${(e as Error).message}\n`); }
    }
  }
}
