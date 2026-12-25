/** Reads the core prompt on this computer. Online, server/worker.ts has the same file built in. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { exact } from './lutea.ts';

const FILE = fileURLToPath(new URL('./core-prompt.txt', import.meta.url));
export function corePrompt(): string | null { try { return exact(readFileSync(process.env.LUTEA_PROMPT_FILE || FILE, 'utf8')); } catch { return null; } }
