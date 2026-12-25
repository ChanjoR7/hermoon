/** How a petal falls, sways, and gets out of the way of a finger. No drawing here, so it can be tested. */
export interface Petal { x: number; y: number; /** Being pushed, in pixels a second. It fades away. */ px: number; py: number; size: number; fall: number; sway: number; phase: number; turn: number; spin: number; pic: number; /** Where it likes to be, across: 0 to 1. */ home: number }
export interface Spot { x: number; y: number }
export const REACH = 120;
const PUSH = 3200;

export const makePetals = (n: number, w: number, h: number, edges: boolean, random = Math.random): Petal[] => Array.from({ length: n }, (_, i) => {
  // Spread out from the start, so they don't arrive in a row. Beside words, they keep to the edges.
  const home = edges ? (i % 2 ? 0.88 + random() * 0.1 : 0.02 + random() * 0.1) : (i + random()) / n;
  return { x: home * w, y: ((i * 0.618) % 1) * (h + 80) - 40, px: 0, py: 0, size: 24 + random() * 22, fall: 22 + random() * 26, sway: 10 + random() * 22, phase: random() * 6.28, turn: random() * 6.28, spin: (random() - 0.5) * 1.4, pic: i % 3, home };
});

/** Moves one petal on by `dt` seconds. `up` makes it rise instead. */
export function step(p: Petal, dt: number, t: number, w: number, h: number, touch: Spot | null, up = false): void {
  if (touch) {
    const dx = p.x - touch.x, dy = p.y - touch.y, d = Math.hypot(dx, dy) || 1;
    if (d < REACH) { const f = (1 - d / REACH) * PUSH * dt; p.px += (dx / d) * f; p.py += (dy / d) * f; }
  }
  const fade = Math.exp(-2.4 * dt); p.px *= fade; p.py *= fade;
  p.x += (Math.sin(t * 0.9 + p.phase) * p.sway + p.px + (p.home * w - p.x) * 0.12) * dt;
  p.y += ((up ? -p.fall : p.fall) + p.py) * dt;
  p.turn += (p.spin + p.px * 0.012) * dt;
  const edge = p.size + 10;
  if (up ? p.y < -edge : p.y > h + edge) { p.y = up ? h + edge : -edge; p.x = p.home * w; p.px = p.py = 0; }
  p.x = Math.min(w + edge, Math.max(-edge, p.x)); p.y = Math.min(h + edge, Math.max(-edge, p.y));
}
