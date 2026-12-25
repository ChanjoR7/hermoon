/**
 * Lutéa's AI: Groq, on its free plan, and nothing else. There is no second provider and no paid tier to fall back to.
 * The key stays here on the server. Docs: console.groq.com/docs/api-reference and /docs/rate-limits
 */
export const URL_CHAT = 'https://api.groq.com/openai/v1/chat/completions', URL_MODELS = 'https://api.groq.com/openai/v1/models', MODEL = 'openai/gpt-oss-120b';
const num = (k: string, d: number) => { const v = Number(process.env[k]); return process.env[k] && Number.isFinite(v) ? v : d; };
export const settings = () => ({
  temperature: num('LUTEA_TEMPERATURE', 0.3), /** Includes the model's own thinking, which is never shown. */ most: num('LUTEA_MAX_TOKENS', 900),
  first: num('LUTEA_FIRST_TOKEN_MS', 20_000), idle: num('LUTEA_IDLE_MS', 10_000), total: num('LUTEA_TOTAL_MS', 45_000),
});
/** full: the free quota is used up for now. */
export type Why = 'no-key' | 'bad-key' | 'no-model' | 'full' | 'slow' | 'offline' | 'failed';
export class GroqError extends Error { why: Why; constructor(why: Why) { super(why); this.why = why; } }

let restUntil = 0;
/** Null when it can be asked. Costs nothing: it doesn't call Groq. */
export const trouble = (): Why | null => (!process.env.GROQ_API_KEY ? 'no-key' : Date.now() < restUntil ? 'full' : null);
const refused = (r: Response): Why => {
  if (r.status === 429) { const s = Number(r.headers.get('retry-after')); restUntil = Date.now() + Math.min(Number.isFinite(s) && s > 0 ? s : 60, 86_400) * 1000; return 'full'; }
  return r.status === 401 || r.status === 403 ? 'bad-key' : r.status === 404 ? 'no-model' : 'failed';
};

export interface Stats { model: string; firstMs: number; totalMs: number; promptTokens?: number; tokens?: number; leftToday?: number }
interface Chunk { model?: string; error?: unknown; choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; usage?: Usage | null; x_groq?: { usage?: Usage; error?: unknown } }
interface Usage { prompt_tokens?: number; completion_tokens?: number }
/** Yields pieces of text as they come, and returns the timings. */
export async function* generate(messages: object[], signal: AbortSignal): AsyncGenerator<string, Stats> {
  const bad = trouble(); if (bad) throw new GroqError(bad);
  const s = settings(), began = performance.now(), stop = new AbortController(), off = () => stop.abort(); signal.addEventListener('abort', off);
  let late = false; const over = () => { late = true; stop.abort(); }; let timer = setTimeout(over, s.first); const all = setTimeout(over, s.total);
  try {
    const r = await fetch(URL_CHAT, { method: 'POST', redirect: 'manual', signal: stop.signal, headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: JSON.stringify({ model: MODEL, messages, stream: true, stream_options: { include_usage: true }, temperature: s.temperature, max_completion_tokens: s.most, reasoning_effort: 'low', include_reasoning: false, service_tier: 'on_demand' }) });
    if (!r.ok || !r.body) throw new GroqError(refused(r));
    const left = Number(r.headers.get('x-ratelimit-remaining-requests') ?? NaN), out: Stats = { model: '', firstMs: 0, totalMs: 0, ...(Number.isFinite(left) && { leftToday: left }) };
    const reader = r.body.getReader(), read = new TextDecoder(); let rest = '', finished = '';
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      clearTimeout(timer); timer = setTimeout(over, s.idle);
      const lines = (rest + read.decode(value, { stream: true })).split('\n'); rest = lines.pop()!;
      for (const l of lines) {
        const d = l.trim(); if (!d.startsWith('data:')) continue; const body = d.slice(5).trim(); if (body === '[DONE]') continue;
        const x = JSON.parse(body) as Chunk; if (x.error || x.x_groq?.error) throw new GroqError('failed');
        out.model ||= x.model ?? ''; const u = x.usage ?? x.x_groq?.usage; if (u) { out.promptTokens = u.prompt_tokens; out.tokens = u.completion_tokens; }
        const c = x.choices?.[0]; finished ||= c?.finish_reason ?? ''; if (c?.delta?.content) { out.firstMs ||= Math.round(performance.now() - began); yield c.delta.content; }
      }
    }
    if (!finished || !out.firstMs) throw new GroqError('failed'); // cut off, or it only thought and never answered
    out.totalMs = Math.round(performance.now() - began); return out;
  } catch (e) {
    if (e instanceof GroqError) throw e;
    if (signal.aborted) throw e;
    throw new GroqError(late ? 'slow' : e instanceof TypeError ? 'offline' : 'failed');
  } finally { clearTimeout(timer); clearTimeout(all); signal.removeEventListener('abort', off); stop.abort(); }
}
