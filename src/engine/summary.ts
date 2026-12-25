/** What to show or send to a doctor, and the entries for the phone's calendar. Only what was recorded, with nothing interpreted. */
import { CATEGORIES, optionOf } from '../data/categories';
import type { HealthData } from '../db/types';
import { addDays, diffDays, fmtLong, plural, type ISODate } from '../lib/dates';
import { helpedRows } from './carer';
import { currentPeriod, describeDay, FLOWS, flowByDay, flowLevel, summariseCycles } from './cycle';
import { digestDay, recordedDays } from './digest';
import { plausible, predict } from './predict';

// ---------- the report ----------
export interface ReportChoice { /** The first day to include, or null for everything. */ from: ISODate | null; name: boolean; periods: boolean; flow: boolean; symptoms: boolean; mood: boolean; /** Words written in check-ins. The journal is never read here. */ notes: boolean; /** What they've told Lutéa helps. */ helps?: boolean }
export type Block = { h: string } | { p: string; small?: boolean } | { table: { head: string[]; widths: number[]; rows: string[][] } };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const STRONG = ['', 'Mild', 'Moderate', 'Severe'], PAIN = ['none', 'mild', 'moderate', 'severe'], CLOTS = ['none', 'small', 'medium', 'large'];
const most = (xs: (string | undefined)[], order: string[]) => { const i = Math.max(-1, ...xs.map((x) => (x ? order.indexOf(x) : -1))); return i < 0 ? 'Not noted' : cap(order[i]); };

/** The report as plain blocks, so what goes in can be tested without making a PDF. */
export function buildReport(data: HealthData, on: ISODate, c: ReportChoice): Block[] {
  const inRange = (d: ISODate) => d <= on && (!c.from || d >= c.from), out: Block[] = [];
  const sorted = [...data.periods].filter((p) => p.startDate <= on).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const list = sorted.filter((p) => inRange(p.startDate) || (p.endDate && inRange(p.endDate))), newest = [...list].reverse();
  const days = recordedDays(data.checkIns).filter(inRange), digests = days.map((d) => digestDay(data.checkIns, d));

  if (c.periods) {
    const all = summariseCycles(data.periods, on).intervals.filter((i) => inRange(i.from)), gaps = all.filter((i) => plausible(i.days)).map((i) => i.days);
    const lengths = list.filter((p) => p.endDate && p.endDate <= on).map((p) => diffDays(p.startDate, p.endDate!) + 1), avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
    const range = (xs: number[]) => (Math.min(...xs) === Math.max(...xs) ? '' : `, from ${Math.min(...xs)} to ${Math.max(...xs)}`);
    out.push({ h: 'Periods and cycles' });
    if (!list.length) out.push({ p: 'No periods recorded in this time.' });
    else {
      if (gaps.length) out.push({ p: `Cycle length: average ${avg(gaps)} days${range(gaps)} (${plural(gaps.length, 'cycle')}).` });
      if (lengths.length) out.push({ p: `Period length: average ${plural(avg(lengths), 'day')}${range(lengths)}.` });
      out.push({ table: { head: ['First day', 'Last day', 'Lasted', 'Next period after'], widths: [3, 3, 2, 3], rows: newest.map((p) => {
        const gap = summariseCycles(data.periods, on).intervals.find((i) => i.from === p.startDate)?.days;
        return [fmtLong(p.startDate), p.endDate ? fmtLong(p.endDate) : currentPeriod(data.periods, on)?.id === p.id ? 'Still going' : 'Not recorded', p.endDate ? plural(diffDays(p.startDate, p.endDate) + 1, 'day') : '–', gap ? `${gap} days${p.skip ? ' (marked unusual)' : ''}` : '–'];
      }) } });
      if (all.length > gaps.length) out.push({ p: 'Gaps under 15 or over 60 days are left out of the average, as a period may not have been recorded.', small: true });
    }
    const p = predict(data, on);
    if (p) out.push({ p: p.late ? `Estimate, not a record: the next period was expected around ${fmtLong(p.next)}, ${plural(p.late, 'day')} ago.` : `Estimate, not a record: next period around ${fmtLong(p.next)}, give or take ${plural(p.give, 'day')}.`, small: true });
  }

  if (c.flow) {
    out.push({ h: 'Flow and pain' });
    const rows = newest.map((p) => {
      const flow = Object.values(flowByDay(p, data.checkIns, on)).map(flowLevel), noted = Object.values(p.days ?? {});
      return [fmtLong(p.startDate), flow.length ? FLOWS[Math.max(...flow) - 1][1] : 'Not noted', most(noted.map((d) => d.pain), PAIN), most(noted.map((d) => d.clots), CLOTS)];
    });
    if (!rows.length) out.push({ p: 'No periods recorded in this time.' });
    else {
      out.push({ table: { head: ['Period from', 'Heaviest flow', 'Worst pain', 'Largest clots'], widths: [3, 3, 2, 2.5], rows } });
      const each = newest.flatMap((p) => { const flow = flowByDay(p, data.checkIns, on); return [...new Set([...Object.keys(flow), ...Object.keys(p.days ?? {})])].sort().filter(inRange).flatMap((d) => { const t = describeDay(flow[d], p.days?.[d]); return t ? [[fmtLong(d), `Day ${diffDays(p.startDate, d) + 1}`, t]] : []; }); });
      if (each.length) out.push({ table: { head: ['Date', 'Period day', 'Noted'], widths: [3, 2, 6], rows: each } });
    }
  }

  const check = `From ${plural(days.length, 'day')} with a check-in. Days without one are unknown, not symptom-free.`;
  if (c.symptoms) {
    const seen = new Map<string, { label: string; days: number; worst: number }>();
    digests.forEach((d) => d.symptoms.forEach((s) => { const k = s.key === 'other' || s.key === 'custom' ? `${s.id}:${s.label.toLowerCase()}` : s.id, x = seen.get(k) ?? { label: s.category === 'headache' ? 'headache' : s.label, days: 0, worst: 0 }; x.days++; x.worst = Math.max(x.worst, s.severity ?? 0); seen.set(k, x); }));
    out.push({ h: 'Symptoms' });
    if (!seen.size) out.push({ p: 'None recorded in this time.' });
    else out.push({ table: { head: ['Symptom', 'Days noted', 'Strongest'], widths: [5, 2, 2], rows: [...seen.values()].sort((a, b) => b.days - a.days).map((s) => [cap(s.label), String(s.days), STRONG[s.worst] || 'Not noted']) } });
    out.push({ p: check, small: true });
  }
  if (c.mood) {
    const count = new Map<string, number>(), rated = digests.filter((d) => d.moodRating != null).map((d) => d.moodRating!);
    digests.forEach((d) => d.moods.forEach((m) => count.set(m, (count.get(m) ?? 0) + 1)));
    out.push({ h: 'Mood' });
    if (rated.length) out.push({ p: `Overall rating: average ${Math.round((rated.reduce((a, b) => a + b, 0) / rated.length) * 10) / 10} out of 10, from ${Math.min(...rated)} to ${Math.max(...rated)} (${plural(rated.length, 'day')}).` });
    if (!count.size) out.push({ p: 'None recorded in this time.' });
    else out.push({ table: { head: ['Feeling', 'Days noted'], widths: [5, 4], rows: [...count].sort((a, b) => b[1] - a[1]).map(([m, n]) => [optionOf('mood', m)?.label ?? m, String(n)]) } });
    if (!c.symptoms) out.push({ p: check, small: true });
  }
  if (c.helps) { const rows = helpedRows(data); out.push({ h: 'What helps' }, rows.length ? { table: { head: ['Tried', 'Helped'], widths: [5, 3], rows: rows.map((r) => [r.name, `${r.yes} of ${plural(r.of, 'time')}`]) } } : { p: 'Nothing noted yet.' }); }
  if (c.notes) {
    const rows = data.checkIns.filter((x) => inRange(x.date)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).flatMap((x) => CATEGORIES.flatMap((k) => ['mind', 'notes', ...(k.id === 'mood' ? ['other'] : [])].flatMap((f) => { const v = x.answers[k.id]?.details[f]; return typeof v === 'string' && v.trim() ? [[fmtLong(x.date), k.title, v.trim()]] : []; })));
    out.push({ h: 'Notes from check-ins' }, rows.length ? { table: { head: ['Date', 'About', 'Note'], widths: [2.6, 2.6, 6], rows } } : { p: 'None written in this time.' });
  }
  return out;
}

// ---------- the same in plain text ----------

export function doctorSummary(data: HealthData, on: ISODate): string {
  const c = summariseCycles(data.periods, on), out = ['PERIOD SUMMARY', `Made on ${fmtLong(on)} with Hermoon. Self-recorded.`, ''];
  if (c.average) out.push(`Cycle length: average ${Math.round(c.average)} days, from ${c.shortest} to ${c.longest}.`, '');
  out.push('PERIODS, newest first');
  const list = data.periods.filter((p) => p.startDate <= on).slice(-12).reverse();
  if (!list.length) out.push('None recorded.');
  for (const p of list) {
    const flow = Object.values(flowByDay(p, data.checkIns, on)).map(flowLevel), days = Object.values(p.days ?? {}), gap = c.intervals.find((i) => i.from === p.startDate)?.days;
    const n = (k: 'pain' | 'clots', v: string) => days.filter((d) => d[k] === v).length;
    out.push(`- ${fmtLong(p.startDate)}: ` + [p.endDate ? `lasted ${plural(diffDays(p.startDate, p.endDate) + 1, 'day')}` : 'last day not recorded', flow.length && `heaviest flow ${FLOWS[Math.max(...flow) - 1][1].toLowerCase()}`,
      n('pain', 'severe') && `severe pain on ${plural(n('pain', 'severe'), 'day')}`, n('clots', 'large') && `large clots on ${plural(n('clots', 'large'), 'day')}`, gap && `next period after ${gap} days`].filter(Boolean).join(', '));
  }
  const days = recordedDays(data.checkIns).filter((d) => d <= on && diffDays(d, on) < 180), count = new Map<string, number>();
  days.forEach((d) => new Set(digestDay(data.checkIns, d).symptoms.map((s) => (s.category === 'headache' ? 'headache' : s.label))).forEach((l) => count.set(l, (count.get(l) ?? 0) + 1)));
  out.push('', `SYMPTOMS, last 6 months (${plural(days.length, 'day')} with a check-in)`);
  if (!count.size) out.push('None recorded.');
  [...count].sort((a, b) => b[1] - a[1]).slice(0, 12).forEach(([l, k]) => out.push(`- ${l}: ${plural(k, 'day')}`));
  return out.join('\n') + '\n';
}

// ---------- reminders ----------
const ics = (d: ISODate) => d.replaceAll('-', '');
export type Often = 'daily' | 'weekdays' | 'weekly';
export interface Reminder { /** The same id again replaces the old entry in calendars that support it. */ id: string; from: ISODate; /** "HH:MM", on the phone's own clock. */ time: string; often?: Often; /** For a daily one that stops by itself. */ times?: number; /** What it says. Only ever "Hermoon" unless the person typed something. */ title?: string }
/** Calendar text can't hold bare commas, semicolons or new lines, and a line can't be longer than 75 bytes. */
const safe = (t: string) => t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, ' ');
const fold = (line: string) => { let out = '', size = 0; for (const ch of line) { const n = new TextEncoder().encode(ch).length; if (size + n > 74) { out += '\r\n '; size = 1; } out += ch; size += n; } return out; };
const weekday = (d: ISODate) => new Date(`${d}T00:00:00Z`).getUTCDay();
const REPEAT: Record<Often, string> = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY' };

export function calendarFile(list: Reminder[], stamp = new Date()): string {
  const now = stamp.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hermoon//EN', ...list.flatMap((r) => {
    let from = r.from; while (r.often === 'weekdays' && [0, 6].includes(weekday(from))) from = addDays(from, 1);
    const title = safe(r.title?.trim() || 'Hermoon');
    return ['BEGIN:VEVENT', `UID:hermoon-${r.id}@hermoon`, `DTSTAMP:${now}`, `DTSTART:${ics(from)}T${r.time.replace(':', '')}00`, 'DURATION:PT10M', ...(r.often ? [`RRULE:${REPEAT[r.often]}${r.times ? `;COUNT=${r.times}` : ''}`] : []),
      `SUMMARY:${title}`, 'TRANSP:TRANSPARENT', 'CLASS:PRIVATE', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${title}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'];
  }), 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

/** The next three expected periods: one entry a few days ahead of each. */
export function periodReminders(data: HealthData, on: ISODate, before: number, time: string): Reminder[] {
  const p = predict(data, on); if (!p) return [];
  return (p.late ? p.periods.slice(1) : p.periods).map((x) => addDays(x.from, -before)).filter((d) => d > on).slice(0, 3).map((from, i) => ({ id: `ahead-${i}`, from, time }));
}
/** Once a day while a period lasts: the rest of this one, then the next three. */
export function duringReminders(data: HealthData, on: ISODate, time: string): Reminder[] {
  const p = predict(data, on), now = currentPeriod(data.periods, on); if (!p) return [];
  const left = now && !now.endDate ? Math.max(1, p.bleed - diffDays(now.startDate, on)) : 0;
  return [...(left ? [{ id: 'during-now', from: on, time, often: 'daily' as const, times: left }] : []), ...(p.late ? p.periods.slice(1) : p.periods).slice(0, 3).map((x, i) => ({ id: `during-${i}`, from: x.from, time, often: 'daily' as const, times: p.bleed }))];
}
/** The first of these weekdays from `on`, 0 for Sunday. */
export const nextWeekday = (on: ISODate, day: number) => addDays(on, (day - weekday(on) + 7) % 7);

/** Entries for the phone's own calendar, which can remind someone even when Hermoon is closed. The title gives nothing away. */
export function reminderFile(starts: ISODate[], dayAfter: (d: ISODate) => ISODate, stamp = new Date(), daily?: { from: ISODate; hour: number }): string {
  const now = stamp.toISOString().replace(/[-:]|\.\d{3}/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hermoon//EN', ...(daily ? ['BEGIN:VEVENT', 'UID:hermoon-daily@hermoon', `DTSTAMP:${now}`, `DTSTART:${ics(daily.from)}T${String(daily.hour).padStart(2, '0')}0000`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY', 'SUMMARY:Hermoon', 'URL:https://hermoon.pages.dev', 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hermoon', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'] : []), ...starts.flatMap((d, i) => ['BEGIN:VEVENT', `UID:hermoon-${ics(d)}-${i}@hermoon`, `DTSTAMP:${now}`, `DTSTART;VALUE=DATE:${ics(d)}`, `DTEND;VALUE=DATE:${ics(dayAfter(d))}`, 'SUMMARY:Hermoon', 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Hermoon', 'TRIGGER:-P1DT15H', 'END:VALARM', 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n');
}
