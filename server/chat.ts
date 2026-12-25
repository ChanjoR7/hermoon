/**
 * Lutéa's AI side, on the server. A message is checked for danger, answered by Groq, and read sentence by sentence before it is shown.
 * Nothing said here is stored or logged. Only timings and counts are kept, in memory.
 *
 * LUTEA_AI decides who has it. Not set: nobody. `test`: only this computer, for made-up records. `on`: everyone, and only after the privacy review.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { SIGNS, type Sign } from '../src/data/redflags.ts';
import { carryOver, checkMessage } from '../src/engine/redflags.ts';
import type { ChatEvent, Problem } from '../src/lib/chat.ts';
import { generate, GroqError, MODEL, trouble, type Stats } from './groq.ts';
import { json, ours, readJson } from './http.ts';
import { messagesFor } from './lutea.ts';
import { check, INSTEAD, type Problem as Fault } from './validate.ts';

const MAX_BODY = 40_000, KEEP = 100;
/** The free plan is shared by everyone, so one person can't use it all up. */
const PER_MINUTE = 6, PER_DAY = 20;
const short = z.string().max(60), date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.object({
  summary: z.string().max(6000).nullable(),
  facts: z.object({ cycleDay: z.number().int().nullable(), dates: z.array(date).max(60), symptoms: z.array(short).max(80), moods: z.array(short).max(40), periods: z.number().int(), checkIns: z.number().int() }),
  signs: z.array(z.enum(Object.keys(SIGNS) as [Sign, ...Sign[]])).max(40),
  contextMs: z.number().nonnegative().max(60_000).optional(),
  messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(2000) })).min(1).max(8),
}).refine((b) => b.messages[0]?.role === 'user' && b.messages.at(-1)?.role === 'user');

interface Run extends Partial<Stats> { end: 'ok' | 'flag' | 'stopped' | 'left' | Problem; fault?: Fault; contextMs?: number }

export function makeChat(corePrompt: () => string | null) {
const runs: Run[] = [], note = (r: Run) => { runs.push(r); if (runs.length > KEEP) runs.shift(); };
/** When each person asked, for the limits. In memory only, and forgotten after a day. */
const asked = new Map<string, number[]>();
const tooMany = (who: string) => {
  const now = Date.now(); for (const [k, ts] of asked) if (now - ts.at(-1)! > 864e5) asked.delete(k);
  const ts = (asked.get(who) ?? []).filter((t) => now - t < 864e5); if (ts.length >= PER_DAY || ts.filter((t) => now - t < 60_000).length >= PER_MINUTE) return true;
  asked.set(who, [...ts, now]); return false;
};
const local = (req: IncomingMessage) => ['localhost', '127.0.0.1'].includes((req.headers.host ?? '').replace(/:\d+$/, ''));
const open = (req: IncomingMessage) => ours(req) && (process.env.LUTEA_AI === 'on' || (process.env.LUTEA_AI === 'test' && local(req)));
const why = (): Problem | null => (corePrompt() ? trouble() : 'no-prompt');

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (!open(req)) return json(res, req.method === 'GET' ? 200 : 403, req.method === 'GET' ? { lutea: false, why: 'off' } : { error: 'not-allowed' });
  if (req.method === 'GET') { if (local(req) && /[?&]stats/.test(req.url ?? '')) return json(res, 200, { model: MODEL, runs }); const w = why(); return json(res, 200, { lutea: !w, ...(w && { why: w }) }); }
  if (req.method !== 'POST') return json(res, 405, { error: 'bad-request' });
  const body = Body.safeParse(await readJson(req, MAX_BODY).catch(() => null)); if (!body.success) return json(res, 400, { error: 'bad-request' });
  const { summary, facts, signs, messages, contextMs } = body.data;

  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  const send = (e: ChatEvent) => { if (!res.writableEnded) res.write(JSON.stringify(e) + '\n'); }, end = () => { res.end(); };

  // Danger is decided here, before anything is sent to Groq.
  // Earlier messages count too, so a warning can't be talked away a moment later.
  const said = messages.filter((m) => m.role === 'user').map((m) => m.content).reverse(), before = said.slice(1).reduceRight<Sign[]>((s, m) => carryOver(m, s), []);
  const flag = checkMessage(said[0], [...signs, ...before]) ?? said.slice(1).map((m) => checkMessage(m)).find((f) => f && !f.calm && f.level !== 'advice');
  if (flag) { note({ end: 'flag' }); send({ t: 'flag', text: flag.text, calls: flag.calls, calm: !!flag.calm }); return end(); }
  const w = why(); if (w) { note({ end: w }); send({ t: 'error', why: w }); return end(); }
  if (tooMany(req.socket.remoteAddress ?? '')) { note({ end: 'full' }); send({ t: 'error', why: 'full' }); return end(); }

  const stop = new AbortController(); res.on('close', () => stop.abort());
  let fault: Fault | null = null, held = '';
  /** Lets whole sentences through once they've been read. */
  const release = (last = false) => {
    for (;;) {
      const at = /[.!?…]["”’)]?(?=\s)|\n/.exec(held), cut = at ? at.index + at[0].length : last ? held.length : 0; if (!cut) return true;
      const line = held.slice(0, cut); held = held.slice(cut); if (!line.trim()) { if (!held) return true; continue; }
      fault = check(line, { ...facts, said: said.join(' ') }); if (fault) return false;
      send({ t: 'text', v: line.replace(/[*_#`]/g, '').replace(/\n+/g, ' ') });
    }
  };
  try {
    const words = generate(messagesFor(corePrompt()!, summary, messages), stop.signal); let stats: Stats | undefined;
    for (;;) { const x = await words.next(); if (x.done) { stats = x.value; break; } held += x.value; if (!release()) { await words.return(undefined as never); break; } }
    if (!fault) release(true);
    if (fault) { note({ end: 'stopped', fault, contextMs }); send({ t: 'replace', v: INSTEAD }); } else note({ end: 'ok', contextMs, ...stats });
    send({ t: 'done' });
  } catch (e) {
    if (stop.signal.aborted) return note({ end: 'left' });
    const bad: Problem = e instanceof GroqError ? e.why : 'failed'; note({ end: bad, contextMs }); console.error(`[Lutéa] ${bad}`); send({ t: 'error', why: bad });
  } finally { end(); }
}
return (req: IncomingMessage, res: ServerResponse) => handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
}
