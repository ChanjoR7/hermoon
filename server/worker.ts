/**
 * Hermoon's server on Cloudflare. The site is on Cloudflare Pages, which hands everything under /api to this.
 * One Durable Object keeps the connection to MongoDB open, since a plain Worker would have to log in to it again on every request.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { accounts } from './account.ts';
import { makeChat } from './chat.ts';
import core from './core-prompt.txt';
import { exact } from './lutea.ts';
import { openMongo } from './mongo.ts';

interface Env { MONGODB_URI?: string; GROQ_API_KEY?: string; LUTEA_AI?: string; ACCOUNTS: { idFromName(name: string): unknown; get(id: unknown): { fetch(r: Request): Promise<Response> } } }
const say = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  fetch(request: Request, env: Env): Promise<Response> | Response {
    const p = new URL(request.url).pathname;
    if (p === '/api/account' || p.startsWith('/api/account/')) return env.ACCOUNTS.get(env.ACCOUNTS.idFromName('main')).fetch(request);
    if (p === '/api/chat') return env.ACCOUNTS.get(env.ACCOUNTS.idFromName('chat')).fetch(request); // its own one, so a long answer never holds up accounts
    return say(404, { error: 'not-found' });
  },
};

const asNode = (request: Request, url: URL) => ({ method: request.method, url: url.pathname + url.search, headers: { ...Object.fromEntries(request.headers), host: url.host }, socket: { remoteAddress: request.headers.get('cf-connecting-ip') ?? 'unknown' }, async *[Symbol.asyncIterator]() { if (request.body) yield* request.body as unknown as AsyncIterable<Uint8Array>; } }) as unknown as IncomingMessage;
/** The same for an answer that arrives bit by bit. */
function stream(request: Request, url: URL, handle: ReturnType<typeof makeChat>): Promise<Response> {
  return new Promise((done) => {
    let out!: ReadableStreamDefaultController<Uint8Array>; const left: (() => void)[] = [], bytes = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({ start(c) { out = c; }, cancel() { res.writableEnded = true; left.forEach((f) => f()); } });
    const res = {
      headersSent: false, writableEnded: false, on(e: string, f: () => void) { if (e === 'close') left.push(f); },
      writeHead(status: number, headers: Record<string, string> = {}) { this.headersSent = true; done(new Response(body, { status, headers })); },
      write(s: string) { if (!this.writableEnded) out.enqueue(bytes.encode(s)); }, end(s?: string) { if (this.writableEnded) return; if (s) this.write(s); this.writableEnded = true; out.close(); },
    };
    void handle(asNode(request, url), res as unknown as ServerResponse);
  });
}

export class Accounts {
  private env: Env;
  private chat = makeChat(() => exact(core));
  private open: ReturnType<typeof accounts> | null = null;
  constructor(_: unknown, env: Env) { this.env = env; }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    process.env.HERMOON_HOST = url.hostname; // makes the cookie https-only, and other sites' requests refused
    if (url.pathname === '/api/chat') { process.env.GROQ_API_KEY = this.env.GROQ_API_KEY ?? ''; process.env.LUTEA_AI = this.env.LUTEA_AI ?? ''; return stream(request, url, this.chat); }
    if (!this.env.MONGODB_URI) return say(503, { error: 'no-database' });
    this.open ??= openMongo(this.env.MONGODB_URI).then((m) => accounts(m.db));
    let account: Awaited<ReturnType<typeof accounts>>;
    try { account = await this.open; } catch (e) { this.open = null; console.error(`Online database: ${(e as Error).message}`); return say(503, { error: 'no-database' }); }

    // account.ts is written for Node's server; this gives it the few parts of that it uses.
    return new Promise((done) => {
      let status = 200, headers: Record<string, string> = {};
      const res = { headersSent: false, writeHead(s: number, h: Record<string, string>) { status = s; headers = h; this.headersSent = true; }, end(body?: string) { done(new Response(body, { status, headers })); } };
      void account.handle(asNode(request, url), res as unknown as ServerResponse, url.pathname.slice('/api/account'.length));
    });
  }
}
