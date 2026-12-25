import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { savePeriod, updateSettings } from '../db/db';
import { USUAL_CYCLE, USUAL_PERIOD } from '../data/defaults';
import { addDays, today } from '../lib/dates';
import { installSteps } from '../lib/install';
import { AGE_MAX, AGE_MIN, bornFor, NAME_MAX, tidyName } from '../lib/person';
import { Button, buttonClass, useAction } from './ui';

export function Stepper({ label, value, unit = 'days', min, max, onChange }: { label: string; value: number; unit?: string; min: number; max: number; onChange: (n: number) => void }) {
  const b = 'key grid size-13 shrink-0 place-items-center rounded-full disabled:opacity-40';
  return (
    <div role="group" aria-label={label} className="flex items-center justify-center gap-5">
      <button type="button" aria-label={`${label}: less`} disabled={value <= min} onClick={() => onChange(value - 1)} className={b}><Minus size={20} /></button>
      <p aria-live="polite" className="min-w-24 text-center"><span className="block font-display text-5xl leading-none tabular-nums">{value}</span><span className="text-soft">{unit}</span></p>
      <button type="button" aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(value + 1)} className={b}><Plus size={20} /></button>
    </div>
  );
}

/**
 * A few quick questions the first time: name, age, then the last period. Each can be skipped, and Settings can change them later.
 * Someone who has used the app since before it asked for a name only gets the first two.
 */
export function Setup({ named, started }: { named: boolean; started: boolean }) {
  const first = named ? 2 : 0, total = started ? 2 : 5;
  const [step, setStep] = useState(first);
  const [name, setName] = useState(''), [age, setAge] = useState('');
  const [start, setStart] = useState(''), [bleed, setBleed] = useState<number>(USUAL_PERIOD), [cycle, setCycle] = useState<number>(USUAL_CYCLE);
  const run = useAction(), on = today(), born = bornFor(age), badAge = age.trim().length > 1 && !born;
  // Saved straight away, so the page can say hello while the other questions are answered.
  const meet = (year: number | null) => run(() => updateSettings({ name: tidyName(name), born: year })).then((ok) => { if (ok && !started) setStep(2); });
  const finish = (known: boolean) => run(async () => {
    // Only a period that could still be going is followed up day by day. An older one is just history.
    if (start) await savePeriod({ startDate: start, endDate: null, source: addDays(start, bleed - 1) >= on ? 'user' : 'history' });
    await updateSettings({ setup: true, periodLength: bleed, cycleLength: known ? cycle : null });
    navigator.storage?.persist?.().catch(() => {});
  });
  const next = () => { if (step === 1) void meet(born); else if (step === 4) void finish(true); else setStep(step + 1); };
  const skip = () => { if (step === 0) setName(''); if (step === 2) setStart(''); if (step === 1) { setAge(''); void meet(null); } else if (step === 4) void finish(false); else setStep(step + 1); };
  const install = installSteps();
  return (
    <form className="sheet mb-3 space-y-4 text-center" onSubmit={(e) => { e.preventDefault(); next(); }}>
      {step === 0 && <>
        {install && <p className="text-[0.95rem]"><strong>First, add Hermoon to your Home Screen.</strong> {install}</p>}
        <h2 className="text-2xl">What’s your name?</h2>
        <input key="name" aria-label="Your name" className="input text-center" autoComplete="given-name" autoCapitalize="words" autoCorrect="off" spellCheck={false} enterKeyHint="next" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
      </>}
      {step === 1 && <>
        <h2 className="text-2xl">{tidyName(name) ? <>How old are you, <span className="break-words">{tidyName(name)}</span>?</> : 'How old are you?'}</h2>
        <input key="age" aria-label="Your age" className="input text-center" inputMode="numeric" autoComplete="off" enterKeyHint="next" maxLength={3} aria-invalid={badAge} value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ''))} />
        {badAge && <p role="alert" className="!mt-2 font-semibold text-accent-text">Use an age from {AGE_MIN} to {AGE_MAX}.</p>}
      </>}
      {step === 2 && <><h2 className="text-2xl">When did your last period start?</h2>
        <input key="start" aria-label="First day of your last period" className="input text-center" type="date" required max={on} min={addDays(on, -365)} value={start} onChange={(e) => setStart(e.target.value)} /></>}
      {step === 3 && <><h2 className="text-2xl">How long does it usually last?</h2><Stepper label="Period length" value={bleed} min={1} max={14} onChange={setBleed} /></>}
      {step === 4 && <><h2 className="text-2xl">How long is your cycle?</h2><p className="!mt-1 text-[0.95rem] text-soft">From one period’s first day to the next one’s.</p><Stepper label="Cycle length" value={cycle} min={15} max={60} onChange={setCycle} /></>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant="ghost" className="min-h-13" onClick={skip}>{step < 2 ? 'Skip' : 'Not sure'}</Button>
        <Button type="submit" className="min-h-13 disabled:opacity-45" disabled={(step === 0 && !tidyName(name)) || (step === 1 && !born) || (step === 2 && !start)}>{step + 1 < total ? 'Next' : 'Done'}</Button>
      </div>
      <div className="flex items-center justify-between"><p className="text-sm text-soft">{step + 1} of {total}</p>{step > first && step !== 2 ? <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button> : step === 0 && !started ? <Link to="/login" className={buttonClass('ghost')}>Log in</Link> : <span className="min-h-11" />}</div>
    </form>
  );
}
