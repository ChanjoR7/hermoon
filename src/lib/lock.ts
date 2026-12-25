/** A 4-digit PIN for this phone only. It stops someone picking up the phone and looking; it isn't encryption, and never leaves here. */
const KEY = 'hermoon-lock', TRIES = 5, WAIT = 30_000;
interface Lock { salt: string; hash: string; wrong: number; until: number }
const read = (): Lock | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Lock | null; } catch { return null; } };
const write = (l: Lock) => localStorage.setItem(KEY, JSON.stringify(l));
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hashOf(pin: string, salt: string) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 200_000 }, k, 256)));
}
export const isLocked = () => !!read();
export async function setPin(pin: string) { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); write({ salt, hash: await hashOf(pin, salt), wrong: 0, until: 0 }); }
export const clearPin = () => { try { localStorage.removeItem(KEY); } catch { /* nothing was kept there */ } };
/** Seconds left before another try, after too many wrong ones. */
export const waitLeft = (now = Date.now()) => Math.max(0, Math.ceil(((read()?.until ?? 0) - now) / 1000));
export async function tryPin(pin: string, now = Date.now()): Promise<boolean> {
  const l = read(); if (!l) return true; if (l.until > now) return false;
  if ((await hashOf(pin, l.salt)) === l.hash) { write({ ...l, wrong: 0, until: 0 }); return true; }
  const wrong = l.wrong + 1; write({ ...l, wrong: wrong >= TRIES ? 0 : wrong, until: wrong >= TRIES ? now + WAIT : 0 });
  return false;
}
