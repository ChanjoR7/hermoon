/**
 * What Lutéa, the womb on Today, says, a line at a time. Reminders come from the person's own records and go first; the rest is for fun.
 * No jokes on a low day, and nothing at all beside a health warning.
 * Facts: nhs.uk/conditions/periods (1 to 5 tablespoons) and nhs.uk/conditions/period-pain (the womb tightens, warmth helps).
 */
import type { HealthData } from '../db/types';
import { addDays, diffDays, type ISODate } from '../lib/dates';
import { currentPeriod, flowByDay } from './cycle';
import { digestDay } from './digest';
import { ahead, dueAsk, hardRun, ideaOf, isHard, needOf, reminders } from './carer';
import { hardStretch, readyNow, turnOf } from './powers';
import { leaf } from './voice';

/** Tapping a line opens the talk at `talk`, or the period form. */
export interface Line { text: string; look: string; go?: 'talk' | 'period'; talk?: string; hi?: boolean }
const FUN: Line[] = [
  { text: 'I’m about the size of your fist.', look: 'happy' },
  { text: 'Had some water today?', look: 'normal' },
  { text: 'I’m shaped like an upside-down pear. Cute?', look: 'wink' },
  { text: 'Just hanging out in here.', look: 'calm' },
  { text: 'Most periods are only 1 to 5 tablespoons of blood.', look: 'wow' },
  { text: 'I’m mostly muscle, you know.', look: 'wink' },
];

/** Today or yesterday was a hard day. Then she leaves the fun out. */
export const feelsLow = (data: HealthData, on: ISODate) => [on, addDays(on, -1)].some((d) => data.checkIns.some((x) => x.date === d) && isHard(digestDay(data.checkIns, d)));

export function chatter(data: HealthData, on: ISODate, hour: number, name = '', at = Date.now()): Line[] {
  const out: Line[] = [], days = new Set(data.checkIns.map((c) => c.date)), low = feelsLow(data, on);
  const now = currentPeriod(data.periods, on), bleeding = now && !now.endDate, due = dueAsk(data, on, at), need = needOf(data, on), next = ahead(data, on);
  let row = 0; while (days.has(addDays(on, -row))) row++;

  out.push({ text: `Hi${name && ` ${name}`}, I’m Lutéa, your cycle companion.`, look: 'happy', go: 'talk', hi: true });
  if (due) out.push({ text: ideaOf(data, due)!.ask, look: 'normal', go: 'talk' });
  const heavy = hardRun(data, on);
  if (heavy && !due) out.push({ text: leaf('run', on), look: 'calm', go: 'talk' });
  if (!need) out.push({ text: hour >= 5 && hour < 12 ? 'How are you this morning?' : hour >= 18 || hour < 5 ? 'How was today?' : leaf('greet', on), look: heavy ? 'calm' : 'happy', go: 'talk' });
  else if (!due && !heavy) out.push({ text: need.say ? 'I’ve read today’s check-in.' : leaf(need.topic, on), look: need.look, go: 'talk' });

  // What she can do, offered at the moment it's useful.
  const plan = readyNow(data.settings, on), hard = plan ? null : hardStretch(data, on), test = data.settings.care?.test;
  if (test && !turnOf(test)) out.push({ text: 'Our test has a result.', look: 'wow', go: 'talk', talk: 'test' });
  if (plan && plan.from <= on) out.push({ text: 'I got a few things ready for today.', look: 'calm', go: 'talk', talk: 'ready' });
  else if (hard && diffDays(on, hard.from) <= 5) out.push({ text: 'Harder days may be close. Shall I get us ready?', look: 'calm', go: 'talk', talk: 'ready' });
  if (need?.low) out.push({ text: 'Want me to tell someone for you?', look: 'calm', go: 'talk', talk: 'say' });

  if (bleeding && !flowByDay(now, data.checkIns, on)[on]) out.push({ text: 'How’s your flow today?', look: 'normal', go: 'period' });
  if (!data.periods.length) out.push({ text: 'When was your last period?', look: 'normal', go: 'period' });
  else if (next && (next.pack || !next.short.startsWith('Next period'))) out.push({ text: next.short, look: next.pack ? 'wow' : 'normal', go: 'talk', talk: 'ahead' });
  const left = reminders(data, on, hour).filter((r) => !r.done && !r.go && r.id !== 'water');
  if (left.length && hour >= 12) out.push({ text: left[0].id.startsWith('my:') ? 'Something of yours is still on today’s list.' : `Still on your list: ${left[0].text.toLowerCase().replace(/\bmy\b/g, 'your').replace(/\bi\b/g, 'you')}.`, look: 'wink', go: 'talk' });
  if (need && !low && row >= 3) out.push({ text: `${row} days in a row. Lovely to have you.`, look: 'happy' });
  if (hour >= 22 || hour < 5) out.push({ text: 'It’s late. Sleep well.', look: 'sleepy' });
  if (!low) { const from = diffDays('2026-01-01', on); for (let i = 0; i < 3; i++) out.push(FUN[(((from * 3 + i) % FUN.length) + FUN.length) % FUN.length]); }
  return out;
}

const KEY = 'hermoon-talk';
export const mayTalk = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export const setTalk = (on: boolean) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* stays on */ } };
