/**
 * Every sound is made here, on the phone, from a few soft notes and some filtered noise. No files, nothing downloaded.
 * Browsers only allow sound after a first tap, so anything before that is simply silent.
 */
const KEY = 'hermoon-sound';
export const soundOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setSound = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage blocked: stays as it was */ } if (!on) void ctx?.suspend(); };

let ctx: AudioContext | null = null, out: GainNode, noise: AudioBuffer;
function wake(): AudioContext | null {
  if (!soundOn() || document.hidden || typeof AudioContext === 'undefined' || (!ctx && navigator.userActivation?.hasBeenActive === false)) return null;
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = 0.96 * last + 0.04 * (Math.random() * 2 - 1); d[i] = last * 6; } // softened, closer to air than to hiss
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}

/** One soft note, like a finger on a small wooden key. */
function note(c: AudioContext, hz: number, at = 0, vol = 0.12, long = 0.35) {
  const t = c.currentTime + at;
  ([[1, vol], [2.01, vol * 0.22]] as const).forEach(([times, v]) => {
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = hz * times;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + long);
    o.connect(g).connect(out); o.start(t); o.stop(t + long + 0.05);
  });
}
/** Moving air. Returns a way to fade it early. */
function air(c: AudioContext, secs: number, from: number, to: number, vol: number, peak: number) {
  const t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), end = c.createGain();
  s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 0.7;
  f.frequency.setValueAtTime(from, t); f.frequency.linearRampToValueAtTime(to, t + secs);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + secs * peak); g.gain.linearRampToValueAtTime(0, t + secs);
  s.connect(f).connect(g).connect(end).connect(out); s.start(t); s.stop(t + secs);
  return () => { end.gain.setTargetAtTime(0, c.currentTime, 0.08); };
}

const SCALE = [392, 440, 523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5]; // five notes that always sit well together
const pick = (n: number) => SCALE[((n % SCALE.length) + SCALE.length) % SCALE.length];
const PLAY = {
  tap: (c: AudioContext) => note(c, 523.25, 0, 0.05, 0.12),
  nav: (c: AudioContext, n: number) => note(c, pick(n), 0, 0.08, 0.22),
  switch: (c: AudioContext) => { note(c, 587.33, 0, 0.07, 0.12); note(c, 783.99, 0.07, 0.07, 0.18); },
  close: (c: AudioContext) => note(c, 392, 0, 0.05, 0.16),
  pop: (c: AudioContext, n: number) => { note(c, pick(n), 0, 0.12, 0.3); note(c, pick(n) * 2, 0.03, 0.03, 0.2); },
  step: (c: AudioContext, n: number) => note(c, pick(n), 0, 0.06, 0.16),
  save: (c: AudioContext) => [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => note(c, hz, i * 0.09, 0.1, 0.9)),
  leaf: (c: AudioContext) => { note(c, 783.99, 0, 0.06, 0.35); note(c, 1046.5, 0.11, 0.05, 0.5); },
  bloom: (c: AudioContext) => [261.63, 392, 523.25, 659.25, 783.99].forEach((hz, i) => note(c, hz, i * 0.16, 0.07, 1.8)),
  letgo: (c: AudioContext) => { air(c, 1.3, 900, 260, 0.35, 0.2); note(c, 659.25, 0, 0.05, 0.9); },
  oops: (c: AudioContext) => { note(c, 330, 0, 0.09, 0.25); note(c, 277.18, 0.12, 0.09, 0.35); },
};
export type Sound = keyof typeof PLAY;
let was = { what: '', at: 0 };
export function play(what: Sound, n = 0) {
  const now = performance.now(); if (was.what === what + n && now - was.at < 300) return;
  const c = wake(); if (!c) return;
  was = { what: what + n, at: now };
  PLAY[what](c, n);
}

/** One breath: air rising or falling over two low, slow notes. Returns a way to stop it. */
export function breathe(way: 'in' | 'out', secs: number): () => void {
  const c = wake(); if (!c) return () => {};
  const stopAir = way === 'in' ? air(c, secs, 280, 950, 0.5, 0.75) : air(c, secs, 850, 200, 0.5, 0.25);
  const t = c.currentTime, pad = c.createGain(); pad.connect(out);
  pad.gain.setValueAtTime(0, t); pad.gain.linearRampToValueAtTime(0.07, t + secs * 0.5); pad.gain.linearRampToValueAtTime(0, t + secs);
  (way === 'in' ? [196, 293.66] : [174.61, 261.63]).forEach((hz) => { const o = c.createOscillator(); o.frequency.value = hz; o.connect(pad); o.start(t); o.stop(t + secs); });
  return () => { stopAir(); pad.gain.cancelScheduledValues(c.currentTime); pad.gain.setTargetAtTime(0, c.currentTime, 0.08); };
}

/** Gives everything that can be tapped a quiet sound. `data-sound="none"` is for things that play their own. */
export function startSounds() {
  document.addEventListener('click', (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('button, a[href], summary, input[type=checkbox]');
    if (!el || (el as HTMLButtonElement).disabled || el.closest('[data-sound="none"]')) return;
    const bar = el.closest('.tabbar');
    if (bar) play('nav', [...bar.children].indexOf(el)); else if (el.matches('[role=switch], [type=checkbox]')) play('switch'); else play(el.getAttribute('aria-label') === 'Close' ? 'close' : 'tap');
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx?.suspend(); else if (ctx && soundOn()) void ctx.resume().catch(() => {}); });
}
