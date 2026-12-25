import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { saveFile } from '../db/backup';
import { UserError } from '../db/db';
import { calendarFile, duringReminders, nextWeekday, periodReminders, type Often, type Reminder } from '../engine/summary';
import { predict } from '../engine/predict';
import { useHealth, useToday } from '../lib/useHealth';
import { Button, cx, Modal, useAction } from './ui';

const KINDS = [['check-in', 'Check in'], ['ahead', 'Period coming'], ['during', 'During my period'], ['mine', 'My own']] as const;
type Kind = (typeof KINDS)[number][0];
const TIME: Record<Kind, string> = { 'check-in': '20:00', ahead: '09:00', during: '20:00', mine: '09:00' };
const OFTEN: [Often, string][] = [['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Once a week']];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function RemindersModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title="Remind me">{open && <RemindersForm onClose={onClose} />}</Modal>;
}

/** A web page can't ring while it's closed, so these go into the phone's own calendar, which can. */
function RemindersForm({ onClose }: { onClose: () => void }) {
  const data = useHealth(), on = useToday(), run = useAction();
  const [kind, setKind] = useState<Kind>('check-in'), [time, setTime] = useState(TIME['check-in']), [often, setOften] = useState<Often>('daily'), [day, setDay] = useState(0), [before, setBefore] = useState(2), [words, setWords] = useState('');
  const repeats = kind === 'check-in' || kind === 'mine', unknown = !repeats && !predict(data, on);
  const pill = (active: boolean, label: string, fn: () => void) => <button key={label} type="button" aria-pressed={active} onClick={fn} className={cx('key min-h-12 rounded-full px-2 text-[0.95rem] font-semibold', active && 'key-on')}>{label}</button>;
  const add = () => run(async () => {
    const from = often === 'weekly' ? nextWeekday(on, day) : on;
    const list: Reminder[] = kind === 'ahead' ? periodReminders(data, on, before, time) : kind === 'during' ? duringReminders(data, on, time)
      : [{ id: kind === 'check-in' ? 'daily' : `mine-${Date.now()}`, from, time, often, ...(kind === 'mine' && { title: words }) }];
    if (!list.length) throw new UserError('Add your last period first, so there’s a date to count from.');
    await saveFile('hermoon-reminder.ics', calendarFile(list), 'text/calendar'); onClose();
  });
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <div role="group" aria-label="What for" className="grid grid-cols-2 gap-2">{KINDS.map(([k, t]) => pill(kind === k, t, () => { setKind(k); setTime(TIME[k]); }))}</div>
      {unknown ? <p className="text-soft">{data.settings.paused ? 'Predictions are paused. Turn them on in Settings.' : 'Add your last period first, so there’s a date to count from.'}</p> : <>
        {kind === 'mine' && <label className="block"><span className="mb-1.5 block font-semibold">What should it say?</span><input className="input" maxLength={60} value={words} onChange={(e) => setWords(e.target.value)} /><span className="mt-1.5 block text-sm text-soft">Leave it empty to just say “Hermoon”.</span></label>}
        {repeats && <fieldset><legend className="mb-2 font-semibold">How often?</legend><div className="grid grid-cols-3 gap-1.5">{OFTEN.map(([k, t]) => pill(often === k, t, () => setOften(k)))}</div></fieldset>}
        {kind === 'ahead' && <fieldset><legend className="mb-2 font-semibold">Days before</legend><div className="grid grid-cols-4 gap-1.5">{[1, 2, 3, 5].map((n) => pill(before === n, String(n), () => setBefore(n)))}</div></fieldset>}
        <div className="flex gap-3">
          <label className="block min-w-0 flex-1"><span className="mb-1.5 block font-semibold">Time</span><input className="input" type="time" required value={time} onChange={(e) => e.target.value && setTime(e.target.value)} /></label>
          {repeats && often === 'weekly' && <label className="block min-w-0 flex-1"><span className="mb-1.5 block font-semibold">Day</span><select className="input" value={day} onChange={(e) => setDay(Number(e.target.value))}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
        </div>
        {!repeats && <p className="text-soft">{kind === 'ahead' ? 'For your next 3 expected periods.' : 'Once a day on the days your period is expected, for the next 3.'} Estimates: they won’t move if your dates change.</p>}
        <p className="text-sm text-soft">It goes in your phone’s calendar{kind === 'mine' && words.trim() ? '' : ', named only “Hermoon”'}. Change or remove it there. If your calendar is shared, others may see it.</p>
      </>}
      <Button type="submit" disabled={unknown} className="min-h-14 w-full !text-lg disabled:opacity-45"><CalendarPlus size={19} aria-hidden />Add to my calendar</Button>
    </form>
  );
}
