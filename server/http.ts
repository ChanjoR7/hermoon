import type { IncomingMessage, ServerResponse } from 'node:http';

/** Only this app's own pages may ask, and only on this computer unless HERMOON_HOST names the site. */
export function ours(req: IncomingMessage) {
  const host = req.headers.host ?? '', name = host.replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1', process.env.HERMOON_HOST].includes(name)) return false;
  try { return req.method === 'GET' || new URL(req.headers.origin ?? '').host === host; } catch { return false; }
}
export async function readJson(req: IncomingMessage, max: number): Promise<unknown> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('not json');
  const parts: Buffer[] = []; let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > max) throw new Error('too big'); parts.push(c as Buffer); }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export const json = (res: ServerResponse, status: number, body: object, headers: Record<string, string> = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
