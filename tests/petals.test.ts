import { describe, expect, it } from 'vitest';
import { makePetals, REACH, step } from '../src/lib/petals';
const W = 402, H = 874, one = (x: number, y: number) => ({ ...makePetals(1, W, H, false, () => 0.5)[0], x, y, home: x / W, sway: 0 });
const run = (p: ReturnType<typeof one>, secs: number, touch: { x: number; y: number } | null, up = false) => { for (let t = 0; t < secs; t += 1 / 60) step(p, 1 / 60, t, W, H, touch, up); return p; };
describe('falling petals', () => {
  it('fall, or rise', () => { expect(run(one(200, 300), 1, null).y).toBeGreaterThan(315); expect(run(one(200, 300), 1, null, true).y).toBeLessThan(285); });
  it('get out of the way of a finger, from any side', () => { for (const [dx, dy] of [[20, 0], [-20, 0], [0, 20], [0, -20], [0, 0]]) { const p = run(one(200 + dx, 400 + dy), 0.6, { x: 200, y: 400 }); expect(Math.hypot(p.x - 200, p.y - 400), `${dx},${dy}`).toBeGreaterThan(REACH * 0.6); } });
  it('ignore a finger far away', () => { const a = run(one(50, 100), 0.5, { x: 380, y: 800 }), b = run(one(50, 100), 0.5, null); expect(a).toEqual(b); });
  it('settle again, and never get lost', () => { const p = run(one(200, 400), 1, { x: 205, y: 400 }); run(p, 60, null); expect(Math.abs(p.px)).toBeLessThan(1); for (const q of makePetals(13, W, H, false)) { run(q, 90, { x: 200, y: 400 }); expect(q.x).toBeGreaterThanOrEqual(-50); expect(q.x).toBeLessThanOrEqual(W + 50); expect(Number.isFinite(q.y)).toBe(true); } });
});
