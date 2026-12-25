// A phone-sized page with sample records made only for this test browser. Each run has its own empty storage.
import { chromium } from 'playwright-core';
export const B = process.env.B || 'http://localhost:5199';
export async function start({ w = 402, h = 874, seed = null, theme = 'light', now, guide = false, login = false } = {}) {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(process.env.DSF || 2), hasTouch: true, isMobile: true, colorScheme: theme, reducedMotion: 'no-preference', timezoneId: 'Europe/London', acceptDownloads: true });
  const p = await c.newPage(), errors = [], external = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/401|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  p.on('request', (r) => { if (!r.url().startsWith(B) && !/^(data|blob):/.test(r.url())) external.push(r.url()); });
  if (now) await p.clock.install({ time: new Date(now) });
  await p.addInitScript(([g, l]) => { if (!g) localStorage.setItem('hermoon-tour', 'done'); if (!l) localStorage.setItem('hermoon-login-seen', '1'); }, [guide, login]);
  await p.goto(B + '/#/settings'); await p.waitForTimeout(700);
  if (seed) await p.evaluate(async (s) => { await new Promise((ok, no) => { const r = indexedDB.open('fleur'); r.onerror = no; r.onsuccess = () => { const d = r.result, t = d.transaction(Object.keys(s), 'readwrite'); for (const [k, rows] of Object.entries(s)) for (const x of rows) t.objectStore(k).put(x); t.oncomplete = () => { d.close(); ok(); }; t.onerror = no; }; }); }, seed);
  let bad = 0; const ok = (v, m) => { console.log(v ? 'ok  ' : 'FAIL', m); if (!v) bad++; };
  const go = async (path) => { await p.goto(B + '/#' + path); await p.waitForTimeout(900); };
  if (seed) { await p.reload(); await p.waitForTimeout(900); }
  /** True when nothing sticks out sideways. */
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const tall = () => p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  return { b, c, p, ok, go, fits, tall, errors, external, end: async () => { ok(!errors.length, 'no errors ' + errors.slice(0, 3).join(' | ')); ok(!external.length, 'nothing sent outside ' + external.slice(0, 2)); await b.close(); process.exitCode = bad ? 1 : 0; } };
}
const add = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
/** Five made-up cycles with a pattern: tired and bloated before a period, cramps during it. `since` is how many days ago the last one started. */
export function sample({ on = today(), since = 12, todayMood = null, name = 'Maya' } = {}) {
  const lens = [27, 29, 28, 26], starts = [add(on, -since)]; lens.forEach((l) => starts.unshift(add(starts[0], -l)));
  const periods = starts.map((s, i) => ({ id: 'p' + i, startDate: s, endDate: i === starts.length - 1 && since < 5 ? null : add(s, 4), source: 'user', flow: { [s]: 'light', ...(add(s, 1) <= on ? { [add(s, 1)]: 'heavy' } : {}), ...(add(s, 2) <= on ? { [add(s, 2)]: 'moderate' } : {}) }, days: { [s]: { pain: 'moderate' } } }));
  const checkIns = []; let k = 0;
  for (let d = starts[0]; d < on; d = add(d, 2)) {
    const from = starts.filter((s) => s <= d).at(-1), next = starts.find((s) => s > d), day = (Date.parse(d) - Date.parse(from)) / 864e5, left = next ? (Date.parse(next) - Date.parse(d)) / 864e5 : 99, answers = { mood: { selected: [left <= 6 ? 'irritable' : day < 4 ? 'emotional' : ['happy', 'calm', 'normal'][k % 3]], details: { rating: left <= 6 ? 4 : day < 4 ? 5 : 8 } } };
    if (day < 4) answers.abdomen = { selected: ['period-like'], details: { severity: 'moderate' } };
    if (left <= 6) { answers.digestion = { selected: ['bloating'], details: {} }; answers.energy = { selected: ['tired'], details: {} }; }
    checkIns.push({ id: 'c' + k++, date: d, time: '20:15', answers, createdAt: 1, updatedAt: 1 });
  }
  if (todayMood) checkIns.push({ id: 'now', date: on, time: '09:00', answers: todayMood, createdAt: 2, updatedAt: 2 });
  return { periods, checkIns, settings: [{ id: 'app', cycleLength: 28, periodLength: 5, fertile: true, setup: true, name, born: 2004, lastBackupAt: null }] };
}
