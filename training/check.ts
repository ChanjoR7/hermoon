/**
 * Checks fine-tuning examples before anyone trains on them: `npm run lutea:check`. It reads training/examples.jsonl and writes
 *   training/ready/<kind>.jsonl   examples that passed everything
 *   training/review.jsonl         the rest, whole, each with its reasons. Nothing is ever dropped.
 *
 * One example a line: { id, kind, claims: [ids from medical/claims.json], facts?, signs?, messages: [system, user, assistant, ...] }
 * It never starts training.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkMessage } from '../src/engine/redflags.ts';
import type { Sign } from '../src/data/redflags.ts';
import { corePrompt } from '../server/prompt.ts';
import { check, type Facts } from '../server/validate.ts';

export const KINDS = ['general', 'data-aware', 'missing-data', 'safety', 'tasks'] as const;
export interface Example { id: string; kind: (typeof KINDS)[number]; claims: string[]; facts?: Facts; signs?: Sign[]; messages: { role: string; content: string }[] }
const NONE: Facts = { cycleDay: null, dates: [], symptoms: [], moods: [], periods: 0, checkIns: 0 };

/** Why an example can't be used yet. Empty means it passed. */
export function faults(x: Example, core: string, claims: Map<string, string>): string[] {
  const out: string[] = []; if (!x?.id || !Array.isArray(x.messages)) return ['not in the expected shape'];
  if (!KINDS.includes(x.kind)) out.push('unknown kind');
  const [first, ...rest] = x.messages;
  if (first?.role !== 'system' || first.content !== core) out.push('the system message is not the exact core prompt');
  if (rest.length < 2 || rest.length % 2 || rest.some((m, i) => m.role !== (i % 2 ? 'assistant' : 'user') || !m.content?.trim())) out.push('turns must go user, assistant, user, assistant');
  if (x.kind === 'data-aware' && !x.facts) out.push('data-aware, but has no facts');
  if (x.kind === 'missing-data' && x.facts) out.push('missing-data, but has facts');
  if (!Array.isArray(x.claims)) out.push('claims are missing'); else for (const c of x.claims) if (claims.get(c) !== 'VERIFIED') out.push(`claim ${c} is ${claims.get(c) ?? 'not in medical/claims.json'}`);
  if (['general', 'safety'].includes(x.kind) && !x.claims?.length) out.push('gives health information without naming a claim');
  rest.forEach((m, i) => {
    if (m.role !== 'assistant') return;
    for (const line of (m.content ?? '').split(/(?<=[.!?])\s+/)) { const p = check(line, x.facts ?? NONE); if (p) out.push(`${p}: “${line.slice(0, 80)}”`); }
    const flag = checkMessage(rest[i - 1]?.content ?? '', x.signs);
    if (flag && !flag.calm && flag.level !== 'advice' && !/\b(999|111|116 ?123|emergency|a&e|helpline|crisis)\b/i.test(m.content)) out.push(`danger (${flag.id}) without sending them to real help`);
  });
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = (f: string) => fileURLToPath(new URL(f, import.meta.url)), core = corePrompt();
  if (!core) { console.error('Paste the original Lutéa system prompt into server/core-prompt.txt first. Every example must match it exactly.'); process.exit(1); }
  if (!existsSync(at('./examples.jsonl'))) { console.error('There is no training/examples.jsonl yet, so there is nothing to check.'); process.exit(1); }
  const claims = new Map((JSON.parse(readFileSync(at('../medical/claims.json'), 'utf8')).claims as { id: string; status: string }[]).map((c) => [c.id, c.status]));
  const good = new Map<string, string[]>(), review: string[] = [], ids = new Set<string>(), asked = new Map<string, string>();
  readFileSync(at('./examples.jsonl'), 'utf8').split('\n').forEach((line, i) => {
    if (!line.trim()) return; let x: Example; try { x = JSON.parse(line); } catch { review.push(JSON.stringify({ line: i + 1, reasons: ['not valid JSON'], raw: line })); return; }
    const reasons = faults(x, core, claims); if (ids.has(x.id)) reasons.push('this id is used twice'); ids.add(x.id);
    const q = JSON.stringify([x.messages?.slice(1, -1), x.facts, x.signs]), twin = asked.get(q); if (twin) reasons.push(`same question as ${twin}, so the two may disagree`); else asked.set(q, x.id);
    if (reasons.length) review.push(JSON.stringify({ line: i + 1, reasons, example: x })); else good.set(x.kind, [...(good.get(x.kind) ?? []), JSON.stringify({ messages: x.messages })]);
  });
  mkdirSync(at('./ready'), { recursive: true }); for (const k of KINDS) writeFileSync(at(`./ready/${k}.jsonl`), (good.get(k) ?? []).map((l) => l + '\n').join(''));
  writeFileSync(at('./review.jsonl'), review.map((l) => l + '\n').join(''));
  console.log(KINDS.map((k) => `${k}: ${good.get(k)?.length ?? 0} ready`).join('\n') + `\nto review: ${review.length}`); if (review.length) process.exitCode = 2;
}
