import { useState } from 'react';
import { Check } from 'lucide-react';
import { buildReport, type ReportChoice } from '../engine/summary';
import { helpedRows } from '../engine/carer';
import { addDays, fmtLong } from '../lib/dates';
import { useHealth, useToday } from '../lib/useHealth';
import { Button, cx, Modal, useAction } from './ui';

const SPANS = [[91, '3 months'], [183, '6 months'], [365, '1 year'], [0, 'Everything']] as const;
const PARTS = [['periods', 'Periods and cycle lengths'], ['flow', 'Flow and pain'], ['symptoms', 'Symptoms'], ['mood', 'Mood'], ['helps', 'What helps me'], ['notes', 'My check-in notes'], ['name', 'My name']] as const;
type Part = (typeof PARTS)[number][0];

export function ReportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <Modal open={open} onClose={onClose} title="Doctor’s report">{open && <ReportForm />}</Modal>;
}

/** Anything written by hand, and the name, stay out until they're ticked. The PDF is made first, then saved with a second tap, because phones only open their share sheet straight from a tap. */
function ReportForm() {
  const data = useHealth(), on = useToday(), run = useAction();
  const [span, setSpan] = useState<number>(183), [parts, setParts] = useState<Record<Part, boolean>>({ periods: true, flow: true, symptoms: true, mood: false, helps: false, notes: false, name: false });
  const [busy, setBusy] = useState(false), [ready, setReady] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const change = (fn: () => void) => { setReady(null); fn(); };
  const none = !(['periods', 'flow', 'symptoms', 'mood', 'helps', 'notes'] as const).some((k) => parts[k]), name = data.settings.name?.trim();
  const make = async () => {
    setBusy(true);
    await run(async () => {
      const from = span ? addDays(on, -span) : null, choice: ReportChoice = { from, ...parts }, first = [...data.periods.map((p) => p.startDate), ...data.checkIns.map((c) => c.date)].sort()[0] ?? on;
      const { makeReport } = await import('../lib/report');
      setReady(await makeReport({ title: 'Cycle report', footer: `Self-recorded with Hermoon. Not a medical record or a diagnosis.`, blocks: buildReport(data, on, choice), lines: [...(parts.name && name ? [name] : []), `${fmtLong(from && from > first ? from : first)} to ${fmtLong(on)}`, 'Written down by the person themselves. Not checked by a clinician.'] }));
    });
    setBusy(false);
  };
  const save = () => run(async () => { const { saveBytes } = await import('../lib/report'); await saveBytes(`hermoon-report-${on}.pdf`, ready!, 'application/pdf'); });
  return (
    <div className="space-y-5">
      <fieldset><legend className="mb-2 text-lg font-semibold">How far back?</legend><div className="grid grid-cols-2 gap-2">{SPANS.map(([n, t]) =>
        <button key={n} type="button" aria-pressed={span === n} onClick={() => change(() => setSpan(n))} className={cx('key min-h-12 rounded-full px-3 font-semibold', span === n && 'key-on')}>{t}</button>)}</div></fieldset>
      <fieldset><legend className="mb-1 text-lg font-semibold">What goes in?</legend><div className="divide-y divide-line">{PARTS.filter(([k]) => (k !== 'name' || name) && (k !== 'helps' || helpedRows(data).length)).map(([k, t]) =>
        <label key={k} className="flex min-h-12 items-center justify-between gap-4 font-semibold">{t}<input type="checkbox" className="size-6 shrink-0 accent-(--accent)" checked={parts[k]} onChange={(e) => { const v = e.target.checked; change(() => setParts((p) => ({ ...p, [k]: v }))); }} /></label>)}</div></fieldset>
      <p className="text-sm text-soft">Your journal is never included. The PDF is made on this device and isn’t locked.</p>
      <div className="sticky bottom-0 -mx-5 -mb-[max(1.5rem,env(safe-area-inset-bottom))] bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {ready ? <Button className="min-h-14 w-full !text-lg" onClick={() => void save()}><Check size={19} aria-hidden />Ready. Save or share</Button>
          : <Button className="min-h-14 w-full !text-lg disabled:opacity-45" disabled={none || busy} aria-busy={busy} onClick={() => void make()}>{busy ? 'Making it…' : 'Make the PDF'}</Button>}
      </div>
    </div>
  );
}
