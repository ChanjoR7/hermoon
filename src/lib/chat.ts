/** The app's side of Lutéa's AI (server/chat.ts). It is only used once the person says yes. */
import type { Sign } from '../data/redflags.ts';
import type { Context } from '../engine/context';

export type Problem = 'off' | 'no-prompt' | 'no-key' | 'bad-key' | 'no-model' | 'full' | 'slow' | 'offline' | 'failed';
export type ChatEvent = { t: 'text'; v: string } | { t: 'replace'; v: string } | { t: 'flag'; text: string; calls: [string, string][]; calm: boolean } | { t: 'done' } | { t: 'error'; why: Problem };
export interface Turn { role: 'user' | 'assistant'; content: string }

const KEY = 'lutea-ai-groq'; // named after who gets the question, so a yes never carries over to anyone else
/** 'on', 'off', or null when it hasn't been asked. Kept on this device and not in backups, so a new device asks again. */
export const aiChoice = (): 'on' | 'off' | null => { try { const v = localStorage.getItem(KEY); return v === 'on' || v === 'off' ? v : null; } catch { return null; } };
export const setAiChoice = (v: 'on' | 'off' | null) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* it will ask again */ } };

/** yes: it can be asked. resting: it's there, but the free quota is used up or it can't be reached. no: this Hermoon has no AI, so it's never mentioned. */
export async function helper(): Promise<'yes' | 'resting' | 'no'> {
  try { const r = await fetch('/api/chat', { cache: 'no-store', signal: AbortSignal.timeout(4000) }); if (!r.ok || !r.headers.get('content-type')?.includes('json')) return 'no'; const x = await r.json(); return x.lutea === true ? 'yes' : x.why === 'full' ? 'resting' : 'no'; } catch { return 'no'; }
}

export async function talkTo(messages: Turn[], c: Context, signs: Sign[], contextMs: number, on: (e: ChatEvent) => void, signal: AbortSignal): Promise<void> {
  let ended = false; const tell = (e: ChatEvent) => { if (ended || signal.aborted) return; if (e.t === 'done' || e.t === 'error' || e.t === 'flag') ended = true; on(e); };
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages, summary: c.summary, facts: c.facts, signs, contextMs }), signal });
    if (!r.ok || !r.body) return tell({ t: 'error', why: 'failed' });
    const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      const lines = (rest + value).split('\n'); rest = lines.pop()!;
      for (const l of lines) if (l) tell(JSON.parse(l) as ChatEvent);
    }
    tell({ t: 'error', why: 'failed' }); // it stopped without saying it was done
  } catch { tell({ t: 'error', why: 'offline' }); }
}
