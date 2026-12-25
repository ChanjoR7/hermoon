import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell, ChevronRight, Heart, NotebookPen, type LucideIcon } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AccountCard } from '../components/Account';
import { backupFileName, createBackup, parseBackup, restoreBackup, saveFile, type Backup } from '../db/backup';
import { db, deleteEverything, updateSettings, UserError } from '../db/db';
import { fmtLong, plural, today } from '../lib/dates';
import { mayTalk, setTalk } from '../engine/chatter';
import { play, setSound, soundOn } from '../lib/sound';
import { usualLengths } from '../engine/predict';
import { aiChoice, setAiChoice } from '../lib/chat';
import { RemindersModal } from '../components/Reminders';
import { PinModal } from '../components/Lock';
import { clearPin, isLocked } from '../lib/lock';
import { Stepper } from '../components/Setup';
import { installSteps } from '../lib/install';
import { AGE_MAX, AGE_MIN, ageOf, bornFor, NAME_MAX, tidyName } from '../lib/person';
import { useHealth } from '../lib/useHealth';
import { Button, buttonClass, ConfirmModal, cx, PageHeader, useAction, useToast } from '../components/ui';
import { ProgressButton } from '../components/motion';

const FEEDBACK = 'https://docs.google.com/forms/d/e/1FAIpQLSedLubiIIYO--l8Xpvjc1ihMZBM-qK0IslF_YSgiHOabgj8FQ/viewform';

/** Name and age. Saved when the field is left, so there's no extra button. */
function You({ name, born }: { name: string; born: number | null }) {
  const [talk, setTalking] = useState(mayTalk), [sound, setSounds] = useState(soundOn), [ai, setAi] = useState(aiChoice), run = useAction(), [n, setN] = useState(name), [a, setA] = useState(String(ageOf(born) ?? '')), year = bornFor(a), bad = !!a && !year;
  const save = () => { const next = tidyName(n); setN(next); if (next !== name || (!bad && year !== born)) void run(() => updateSettings({ name: next, ...(!bad && { born: year }) }), 'Saved'); };
  return <section data-tour="you" className="card p-4">
    <h2 className="text-2xl">You</h2>
    <div className="mt-2 grid grid-cols-[1fr_5.5rem] gap-3">
      <label className="block min-w-0"><span className="mb-1.5 block font-semibold">Name</span><input className="input" autoComplete="given-name" autoCapitalize="words" autoCorrect="off" spellCheck={false} maxLength={NAME_MAX} value={n} onChange={(e) => setN(e.target.value)} onBlur={save} /></label>
      <label className="block"><span className="mb-1.5 block font-semibold">Age</span><input className="input" inputMode="numeric" autoComplete="off" maxLength={3} aria-invalid={bad} value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, ''))} onBlur={save} /></label>
    </div>
    {bad && <p role="alert" className="mt-2 font-semibold text-accent-text">Use an age from {AGE_MIN} to {AGE_MAX}.</p>}
    <label className="mt-3 flex min-h-12 items-center justify-between gap-4 border-t border-line pt-3"><span className="font-semibold">Messages from Lutéa</span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={talk} onChange={(e) => { setTalk(e.target.checked); setTalking(e.target.checked); }} /></label>
    <label className="flex min-h-12 items-center justify-between gap-4 border-t border-line pt-3"><span className="font-semibold">Sounds</span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={sound} onChange={(e) => { setSound(e.target.checked); setSounds(e.target.checked); if (e.target.checked) play('switch'); }} /></label>
    {/* Only for someone who was asked, so nobody meets an AI they don't have. */}
    {ai && <label className="flex min-h-12 items-center justify-between gap-4 border-t border-line pt-3"><span className="font-semibold">Lutéa’s AI</span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={ai === 'on'} onChange={(e) => { const v = e.target.checked ? 'on' : 'off'; setAiChoice(v); setAi(v); }} /></label>}
  </section>;
}

const row = 'flex min-h-14 w-full items-center gap-3 text-left font-semibold active:opacity-60';
const Inside = ({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) => <><span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-tint text-accent-text"><Icon size={18} /></span><span className="flex-1">{children}</span><ChevronRight size={18} aria-hidden className="text-soft" /></>;

export default function SettingsPage() {
  const data = useHealth(), s = data.settings;
  const run = useAction(), toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [incoming, setIncoming] = useState<Backup | null>(null);
  const [wipe, setWipe] = useState(false);
  const [sheet, setSheet] = useState<'remind' | 'pin' | null>(null), [pin, setPinOn] = useState(isLocked);
  const me = useLiveQuery(() => db.account.get('me'), []), pages = useLiveQuery(() => db.journal.count(), []) ?? 0;
  const u = usualLengths(data, today());

  const exportNow = () => run(async () => {
    const backup = await createBackup();
    await saveFile(backupFileName(), JSON.stringify(backup, null, 2), 'application/json');
    await updateSettings({ lastBackupAt: today() });
  });

  const pick = async (f: File | undefined) => {
    if (file.current) file.current.value = '';
    if (!f) return;
    await run(async () => {
      if (f.size > 20e6) throw new UserError('This file is too large to be a Hermoon backup.');
      setIncoming(parseBackup(await f.text()));
    });
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Settings" />
      {installSteps() && <section className="card p-4"><h2 className="mb-1 text-2xl">Add to Home Screen</h2><p>{installSteps()}</p></section>}
      <div data-tour="account"><AccountCard /></div>
      <You name={s.name ?? ''} born={s.born ?? null} />
      <nav aria-label="For you" className="card divide-y divide-line px-4 py-1">
        <Link to="/comfort" className={row}><Inside icon={Heart}>What helps me</Inside></Link>
        <Link to="/timeline?tab=journal" className={row}><Inside icon={NotebookPen}>Journal</Inside></Link>
        <button type="button" className={row} onClick={() => setSheet('remind')}><Inside icon={Bell}>Reminders</Inside></button>
      </nav>
      <section data-tour="cycle" className="card space-y-4 p-4">
        <h2 className="text-2xl">Your cycle</h2>
        {u.learned >= 2 ? <p>About {u.cycle} days, from your last {u.learned} cycles.</p> : <><p className="text-center font-semibold">Usual cycle</p><Stepper label="Cycle length" value={s.cycleLength ?? u.cycle} min={15} max={60} onChange={(cycleLength) => run(() => updateSettings({ cycleLength }))} /></>}
        {!data.periods.some((p) => p.endDate) && <><p className="text-center font-semibold">Usual period</p><Stepper label="Period length" value={s.periodLength ?? u.bleed} min={1} max={14} onChange={(periodLength) => run(() => updateSettings({ periodLength }))} /></>}
        <label className="flex min-h-12 items-center justify-between gap-4 border-t border-line pt-3"><span><span className="block font-semibold">Show fertile days</span><span className="block text-sm text-soft">Turn off if you use the pill, patch, injection or implant.</span></span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={s.fertile} onChange={(e) => run(() => updateSettings({ fertile: e.target.checked }))} /></label>
        <label className="flex min-h-12 items-center justify-between gap-4 border-t border-line pt-3"><span><span className="block font-semibold">Pause predictions</span><span className="block text-sm text-soft">Pregnant, or just taking a break.</span></span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={!!s.paused} onChange={(e) => run(() => updateSettings({ paused: e.target.checked }))} /></label>
      </section>
      <section data-tour="records" className="card grid gap-3 p-4">
        <h2 className="text-2xl">Your records</h2>
        <label className="flex min-h-12 items-center justify-between gap-4"><span className="font-semibold">PIN lock</span><input type="checkbox" role="switch" className="size-6 shrink-0 accent-(--accent)" checked={pin} onChange={(e) => { if (e.target.checked) setSheet('pin'); else { clearPin(); setPinOn(false); } }} /></label>
        <details className="group"><summary className="key flex min-h-11 list-none items-center justify-center rounded-full px-5 font-semibold [&::-webkit-details-marker]:hidden">Backup and delete</summary>
          <div className="grid gap-3 pt-3">
            <ProgressButton label="Save a backup file" done="Saved" run={exportNow} />
            <Button variant="ghost" onClick={() => file.current?.click()}>Open a backup file</Button>
            <Button variant="ghost" onClick={() => setWipe(true)}>Delete all records</Button>
            <p className="text-sm text-soft">{s.lastBackupAt ? `Last backup file: ${fmtLong(s.lastBackupAt)}.` : 'No backup file yet.'} The file isn’t locked, so keep it somewhere private.</p>
          </div>
        </details>
        <input ref={file} type="file" accept="application/json,.json" aria-label="Backup file" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </section>
      {/* A Google Form. Nothing from Hermoon goes with it; the replies land in a Google Sheet. */}
      <section className="card grid gap-3 p-4"><h2 className="text-2xl">How is Hermoon?</h2><a href={FEEDBACK} target="_blank" rel="noreferrer" className={cx(buttonClass('soft'), 'min-h-13')}>Give feedback</a></section>
      <p className="px-2 text-sm text-soft">{me ? 'Records are locked with your password before they leave this device, so only you can read them.' : <>Saved only on this device. <strong>Clearing browser data deletes everything</strong>, unless you have an account.</>}</p>
      <PinModal open={sheet === 'pin'} onClose={(set) => { setSheet(null); if (set) setPinOn(true); }} />
      <RemindersModal open={sheet === 'remind'} onClose={() => setSheet(null)} />
      <ConfirmModal open={wipe} onClose={() => setWipe(false)} title="Delete all records?" text={`This permanently deletes ${plural(data.checkIns.length, 'check-in')}, ${plural(data.periods.length, 'period')} and ${plural(pages, 'journal page')}, with your settings and what helps you. ${me ? 'They’re deleted from your account too. ' : ''}It can’t be undone.`} action="delete everything" onConfirm={async () => { await deleteEverything(); toast('All records deleted'); }} />
      <ConfirmModal open={!!incoming} onClose={() => setIncoming(null)} title="Replace your records?" text={incoming ? `This backup from ${fmtLong(incoming.exportedAt.slice(0, 10))} has ${plural(incoming.checkIns.length, 'check-in')}, ${plural(incoming.periods.length, 'period')} and ${plural(incoming.journal?.length ?? 0, 'journal page')}. It will replace everything here now, including ${plural(data.checkIns.length, 'check-in')} and ${plural(pages, 'journal page')}.` : ''} action="replace" onConfirm={async () => { await restoreBackup(incoming!); toast('Backup restored'); }} />
    </div>
  );
}
