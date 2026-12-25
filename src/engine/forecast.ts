/**
 * The forecast: a small learning model that is trained on this phone, from this person's own check-ins and nothing else.
 *
 * For each thing it can predict, it fits a weighted logistic regression (mood: ridge regression) on where in the cycle
 * a day falls. Before saying anything it replays the past: for each earlier check-in it trains only on what was known
 * the day before, predicts, and compares. Anything it can't call clearly better than that person's own average stays unsaid.
 * A day checked in without a symptom counts as a day without it.
 */
import type { HealthData } from '../db/types';
import { addDays, diffDays, type ISODate } from '../lib/dates';
import { summariseCycles } from './cycle';
import { digestDay, recordedDays, type DayDigest } from './digest';
import { plausible, predict, usualLengths } from './predict';

/** Everyday things only. Anything that might need a doctor is left to the safety rules, never forecast. */
const TARGETS: { id: string; label: string; from: string[]; moods?: string[] }[] = [
  { id: 'cramps', label: 'cramps', from: ['abdomen:period-like', 'abdomen:lower', 'abdomen:left', 'abdomen:right', 'abdomen:general'] },
  { id: 'back', label: 'back pain', from: ['abdomen:back', 'skin:back'] },
  { id: 'headache', label: 'headache', from: ['headache'] },
  { id: 'breast', label: 'tender breasts', from: ['breast:tender', 'breast:swelling', 'breast:sensitive'] },
  { id: 'bloating', label: 'bloating', from: ['digestion:bloating'] },
  { id: 'nausea', label: 'nausea', from: ['digestion:nausea'] },
  { id: 'tired', label: 'tiredness', from: ['energy:tired', 'energy:fatigued', 'energy:weak'], moods: ['exhausted'] },
  { id: 'sleep', label: 'poor sleep', from: ['energy:insomnia'] },
  { id: 'skin', label: 'spots', from: ['skin:acne'] },
  { id: 'low', label: 'low mood', from: [], moods: ['sad', 'low', 'lonely'] },
  { id: 'anxious', label: 'feeling anxious', from: [], moods: ['anxious', 'stressed'] },
  { id: 'irritable', label: 'feeling irritable', from: [], moods: ['irritable', 'frustrated'] },
];
export const NEED_DAYS = 14, NEED_CYCLES = 2;
const MIN_TRAIN = 10, TESTS = 60, HISTORY = 400, HALF_LIFE = 180, LIKELY = 0.5, MOOD_SHIFT = 1;

export interface Score { label: string; right: number; wrong: number; missed: number }
export interface ForecastDay { date: ISODate; likely: string[]; mood: 'brighter' | 'lower' | null; period: boolean }
export type Forecast =
  | { state: 'learning'; days: number; cycles: number }
  | { state: 'ready'; week: ForecastDay[]; scores: Score[]; mood: boolean; tested: number };

type Row = number[];
/** Where a day falls, 0 to 1. Counted back from the next period in the second half, which varies least between cycles. */
function place(since: number, until: number): number {
  const length = since + until;
  if (length <= 16) return since / length;
  return until <= 14 ? 1 - until / 28 : (0.5 * since) / (length - 14);
}
const features = (x: number): Row => [1, Math.sin(2 * Math.PI * x), Math.cos(2 * Math.PI * x), Math.sin(4 * Math.PI * x), Math.cos(4 * Math.PI * x), Math.sin(6 * Math.PI * x), Math.cos(6 * Math.PI * x)];

/** Turns dates into features using only what was known on `asOf`. */
function clock(data: HealthData, asOf: ISODate) {
  const known = { ...data, periods: data.periods.filter((p) => p.startDate <= asOf) };
  const { starts } = summariseCycles(known.periods, asOf), cycle = usualLengths(known, asOf).cycle, last = starts.at(-1);
  const odd = new Set(known.periods.filter((p) => p.skip).map((p) => p.startDate));
  // A late period could start any day, so it is taken to be tomorrow.
  const next = last ? [addDays(last, cycle), addDays(asOf, 1)].sort()[1] : '';
  return (d: ISODate): { x: Row; cycle: ISODate } | null => {
    if (!last || d < starts[0]) return null;
    if (d >= next) return { x: features(place(diffDays(next, d) % cycle, cycle - (diffDays(next, d) % cycle))), cycle: next };
    const i = starts.findLastIndex((s) => s <= d), from = starts[i], to = starts[i + 1] ?? next;
    if (starts[i + 1] ? !plausible(diffDays(from, to)) || odd.has(from) : diffDays(from, to) > 60) return null;
    return { x: features(place(diffDays(from, d), diffDays(d, to))), cycle: from };
  };
}

function solve(a: number[][], b: number[]): number[] {
  const n = b.length, m = a.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}
const dot = (a: Row, b: Row) => a.reduce((s, v, i) => s + v * b[i], 0);
const squash = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
const PULL = [0.05, 1, 1, 1, 1, 1, 1]; // keeps the curve flat until the days themselves bend it

/** One weighted least-squares step, or several for a yes/no target. */
function fit(xs: Row[], ys: number[], ws: number[], yesNo: boolean): Row {
  let w = PULL.map(() => 0);
  for (let step = 0; step < (yesNo ? 8 : 1); step++) {
    const h = PULL.map((p, i) => PULL.map((_, j) => (i === j ? p : 0))), g = PULL.map((p, i) => -p * w[i]);
    xs.forEach((x, k) => {
      const z = dot(x, w), q = yesNo ? squash(z) : z, curve = ws[k] * (yesNo ? Math.max(1e-4, q * (1 - q)) : 1);
      for (let i = 0; i < PULL.length; i++) { g[i] += ws[k] * (ys[k] - q) * x[i]; for (let j = 0; j < PULL.length; j++) h[i][j] += curve * x[i] * x[j]; }
    });
    const d = solve(h, g); w = w.map((v, i) => v + d[i]);
  }
  return w;
}

const has = (d: DayDigest, t: (typeof TARGETS)[number]) => +(d.symptoms.some((s) => t.from.includes(s.id)) || !!t.moods?.some((m) => d.moods.includes(m)));
const average = (ys: number[], ws: number[]) => dot(ys, ws) / ws.reduce((a, b) => a + b, 0);

function build(data: HealthData, on: ISODate): Forecast {
  const digests = recordedDays(data.checkIns).filter((d) => d <= on && diffDays(d, on) < HISTORY).map((d) => digestDay(data.checkIns, d));
  /** Everything learnable by the end of `asOf`. */
  const lesson = (asOf: ISODate) => {
    const at = clock(data, asOf), rows = digests.filter((d) => d.date <= asOf).flatMap((d) => { const c = at(d.date); return c ? [{ d, x: c.x, cycle: c.cycle, w: 0.5 ** (diffDays(d.date, asOf) / HALF_LIFE) }] : []; });
    return { at, rows };
  };
  const now = lesson(on), cycles = new Set(now.rows.map((r) => r.cycle)).size;
  if (now.rows.length < NEED_DAYS || cycles < NEED_CYCLES) return { state: 'learning', days: now.rows.length, cycles };

  const targets = TARGETS.filter((t) => now.rows.filter((r) => has(r.d, t)).length >= 4);
  const tally = targets.map(() => ({ right: 0, wrong: 0, missed: 0, error: 0, plain: 0 })), mood = { n: 0, error: 0, plain: 0 };
  const rated = (rows: typeof now.rows) => rows.filter((r) => r.d.moodRating != null);
  let tested = 0;
  for (const day of digests.slice(-TESTS)) {
    const past = lesson(addDays(day.date, -1)), here = past.at(day.date);
    if (!here || past.rows.length < MIN_TRAIN) continue;
    tested++;
    const xs = past.rows.map((r) => r.x), ws = past.rows.map((r) => r.w);
    targets.forEach((t, i) => {
      const ys = past.rows.map((r) => has(r.d, t)), y = has(day, t), s = tally[i];
      const q = squash(dot(here.x, fit(xs, ys, ws, true))), usual = average([...ys, 0.5], [...ws, 1]);
      s.error += (q - y) ** 2; s.plain += (usual - y) ** 2;
      if (q >= LIKELY) s[y ? 'right' : 'wrong']++; else if (y) s.missed++;
    });
    const m = rated(past.rows);
    if (day.moodRating != null && m.length >= MIN_TRAIN) {
      const ys = m.map((r) => r.d.moodRating!), w = m.map((r) => r.w), usual = average(ys, w);
      mood.n++; mood.plain += (usual - day.moodRating) ** 2;
      mood.error += (usual + dot(here.x, fit(m.map((r) => r.x), ys.map((y) => y - usual), w, false)) - day.moodRating) ** 2;
    }
  }
  const trusted = targets.flatMap((t, i) => { const s = tally[i]; return s.right >= 3 && s.right > s.wrong && s.right >= s.missed && s.error < s.plain * 0.85 ? [{ t, s }] : []; });
  const xs = now.rows.map((r) => r.x), ws = now.rows.map((r) => r.w);
  const curves = trusted.map(({ t }) => fit(xs, now.rows.map((r) => has(r.d, t)), ws, true));
  const m = rated(now.rows), moodOk = mood.n >= 10 && mood.error < mood.plain * 0.85;
  const usual = moodOk ? average(m.map((r) => r.d.moodRating!), m.map((r) => r.w)) : 0;
  const moodCurve = moodOk ? fit(m.map((r) => r.x), m.map((r) => r.d.moodRating! - usual), m.map((r) => r.w), false) : null;
  const p = predict(data, on);
  return {
    state: 'ready', tested, mood: moodOk,
    scores: trusted.map(({ t, s }) => ({ label: t.label, right: s.right, wrong: s.wrong, missed: s.missed })),
    week: Array.from({ length: 7 }, (_, i): ForecastDay => {
      const date = addDays(on, i), x = now.at(date)?.x, shift = x && moodCurve ? dot(x, moodCurve) : 0;
      return {
        date, period: !!p?.periods.some((s) => date >= s.from && date <= s.to),
        likely: x ? trusted.map(({ t }, k) => ({ label: t.label, q: squash(dot(x, curves[k])) })).filter((c) => c.q >= LIKELY).sort((a, b) => b.q - a.q).map((c) => c.label) : [],
        mood: shift >= MOOD_SHIFT ? 'brighter' : shift <= -MOOD_SHIFT ? 'lower' : null,
      };
    }),
  };
}

const done = new WeakMap<HealthData, { on: ISODate; result: Forecast }>();
/** Training again is only needed when the records or the date change. */
export function forecast(data: HealthData, on: ISODate): Forecast {
  const old = done.get(data);
  if (old?.on === on) return old.result;
  const result = build(data, on); done.set(data, { on, result });
  return result;
}
