/** `npm run lutea:key`: asks for the free Groq key, tries it, and keeps it in .env.local, which is never published. The key is never shown. */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { MODEL, URL_MODELS } from './groq.ts';

const FILE = '.env.local';
if (!process.stdin.isTTY) { console.log('Run this in a terminal: npm run lutea:key'); process.exit(1); }
console.log('\n1. Sign in at https://console.groq.com (free, no card needed)\n2. API Keys > Create API Key\n3. Copy it\n');
process.stdout.write('Paste the key and press Enter (it stays hidden): ');
const io = createInterface({ input: process.stdin, output: new Writable({ write: (_, __, ok) => ok() }), terminal: true }), key = (await io.question('')).trim(); io.close(); console.log();
if (!/^gsk_[A-Za-z0-9]{20,}$/.test(key)) { console.log('That isn’t a Groq key. It starts with gsk_'); process.exit(1); }
const r = await fetch(URL_MODELS, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
if (!r?.ok) { console.log(r ? 'Groq refused that key.' : 'Groq can’t be reached right now.'); process.exit(1); }
if (!((await r.json()) as { data: { id: string }[] }).data.some((m) => m.id === MODEL)) { console.log(`The key works, but ${MODEL} isn’t offered to it.`); process.exit(1); }
const rest = existsSync(FILE) ? readFileSync(FILE, 'utf8').split('\n').filter((l) => l.trim() && !/^\s*(GROQ_API_KEY|LUTEA_AI)\s*=/.test(l)) : [];
writeFileSync(FILE, [...rest, `GROQ_API_KEY='${key}'`, 'LUTEA_AI=test', ''].join('\n'), { mode: 0o600 }); chmodSync(FILE, 0o600);
console.log(`It works, and ${MODEL} is there. Saved on this computer only. Next: npm run lutea:trial`);
