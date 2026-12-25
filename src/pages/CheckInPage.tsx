import { motion } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, Clock, Pencil, RotateCcw, X } from 'lucide-react';
import { CATEGORIES, CATEGORY, cleanAnswers, isEmptyValue, toggleOption, validateAnswers, visibleFields, type Category, type Field } from '../data/categories';
import { db, saveCheckIn, updateSettings } from '../db/db';
import { ageOf } from '../lib/person';
import type { CategoryAnswer, CheckIn, DetailValue } from '../db/types';
import { checkSafety } from '../engine/safety';
import { fmtDay, fmtShort, isISODate, nowTime, today } from '../lib/dates';
import { useHealth } from '../lib/useHealth';
import { Button, buttonClass, cx, Modal, useAction } from '../components/ui';
import { PetalBurst, ProgressButton } from '../components/motion';
import { BodyBubbles, FlowerFigure, MoodBubbles, MoodSlider, PetalCount, TALL } from '../components/MoodPlay';
import { Alerts } from '../components/Guidance';
import petalA from '../assets/bloom/petalA.webp';
import petalC from '../assets/bloom/petalC.webp';

interface Form { date: string; time: string; answers: Record<string, CategoryAnswer> }
const fresh = (date = today()): Form => ({ date, time: nowTime(), answers: {} });
const EMPTY: CategoryAnswer = { selected: [], details: {} };

const STEPS = ['mood', 'body', 'end'] as const;
type Step = (typeof STEPS)[number];
const TITLE: Record<Step, string> = { mood: 'How do you feel?', body: 'Anything else?', end: 'Ready to save?' };
/** Offered first. The rest open with More. */
const COMMON = ['bleeding', 'abdomen', 'headache', 'breast', 'digestion', 'energy', 'mood'];

export default function CheckInPage() {
  const { id } = useParams();
  const key = id ?? 'new';
  const [form, setForm] = useState<Form | null | 'missing'>(null);
  const [restored, setRestored] = useState(false);
  const [saved, setSaved] = useState<CheckIn | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [params] = useSearchParams();
  const [area, setArea] = useState<string | null>(() => { const a = params.get('area'); return a && a !== 'mood' && CATEGORY[a] ? a : null; });
  const [step, setStep] = useState<Step>(area ? 'body' : 'mood');
  // The guide shows all three steps without anything being filled in.
  useEffect(() => { const f = (e: Event) => setStep((e as CustomEvent<Step>).detail); addEventListener('hermoon-guide-step', f); return () => removeEventListener('hermoon-guide-step', f); }, []);
  const [back, setBack] = useState(false); // came from the review to change something, so one tap returns there
  const [wide, setWide] = useState(false);
  const [feeling, setFeeling] = useState<string | null>(null); // the flower wears the last feeling picked
  const asked = params.get('date'), wanted = !id && asked && isISODate(asked) && asked <= today() ? asked : undefined; // opened from a day in the calendar
  const navigate = useNavigate();
  const run = useAction(), age = ageOf(useHealth().settings.born), young = age != null && age < 16; // not asked about sex
  const record = useRef<CheckIn | null>(null);
  const moodRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      const kept = await db.drafts.get(key), draft = wanted && kept?.date !== wanted ? undefined : kept;
      const rec = id ? await db.checkIns.get(id) : undefined;
      if (!live) return;
      if (id && !rec) return setForm('missing');
      const src = draft ?? rec;
      setForm(src ? { date: src.date, time: src.time, answers: src.answers } : fresh(wanted));
      setRestored(!!draft);
    })().catch(() => live && setForm(fresh(wanted)));
    return () => { live = false; };
  }, [id, key, wanted]);

  // Each change is written straight to a draft, so leaving the page never loses an unfinished entry.
  const change = (patch: Partial<Form>) => {
    if (!form || form === 'missing') return;
    const next = { ...form, ...patch };
    setForm(next);
    db.drafts.put({ id: key, ...next }).catch(() => {});
  };
  const reset = async () => {
    await db.drafts.delete(key);
    const rec = id ? await db.checkIns.get(id) : undefined;
    setForm(rec ? { date: rec.date, time: rec.time, answers: rec.answers } : fresh());
    setRestored(false); setErrors({}); setSaved(null);
  };

  if (form === null) return null;
  if (form === 'missing') return <div className="py-20 text-center"><h1 className="text-3xl">Check-in not found</h1><Link to="/timeline" className={cx(buttonClass('soft'), 'mt-5')}>Back to History</Link></div>;
  if (saved) return <Saved record={saved} onAnother={reset} />;

  const done = Object.keys(cleanAnswers(form.answers));
  const submit = async () => {
    const found = validateAnswers(form.answers);
    setErrors(found);
    const bad = Object.keys(found)[0];
    if (bad) {
      if (bad === 'mood' && !form.answers.mood?.selected.length) { setStep('mood'); moodRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });  } else { if (bad !== 'mood') setStep('body'); setArea(bad); }
      return false;
    }
    return run(async () => { record.current = await saveCheckIn({ id, ...form }); navigator.storage?.persist?.().catch(() => {}); });
  };

  // A feeling is the one thing that can't be skipped, so nothing after it opens without one.
  const go = (to: Step) => {
    if (to !== 'mood' && !form.answers.mood?.selected.length) { setErrors((e) => ({ ...e, mood: 'missing' })); return setStep('mood'); }
    setBack(false); setStep(to);
  };

  const answer = (cat: string) => form.answers[cat] ?? EMPTY;
  const setAnswer = (cat: string, a: CategoryAnswer) => { change({ answers: { ...form.answers, [cat]: a } }); if (errors[cat]) setErrors(({ [cat]: _, ...rest }) => rest); };

  const moods = answer('mood').selected, rating = answer('mood').details.rating, score = typeof rating === 'number' ? rating : null;
  const rate = (v: number | null) => { const { rating: _, ...rest } = answer('mood').details; setAnswer('mood', { ...answer('mood'), details: v == null ? rest : { ...rest, rating: v } }); setFeeling(null); };

  const picked = (c: Category) => c.options.filter((x) => answer(c.id).selected.includes(x.id)).map((x) => x.label).join(', ');
  const noted = !isEmptyValue(answer('mood').details.mind) || !isEmptyValue(answer('mood').details.notes);
  const all = wide || done.some((k) => !COMMON.includes(k));
  const extras = noted || done.some((k) => k !== 'mood');
  const review = [
    { id: 'mood', label: 'Feelings', text: `${picked(CATEGORY.mood)}${score != null ? `, ${score}/10` : ''}`, open: () => { setBack(true); setStep('mood'); } },
    ...CATEGORIES.filter((c) => c.id !== 'mood' && done.includes(c.id)).map((c) => ({ id: c.id, label: SHORT[c.id], text: [picked(c), ...(Array.isArray(answer(c.id).details.tags) ? (answer(c.id).details.tags as string[]) : [])].filter(Boolean).join(', ') || 'Noted', open: () => setArea(c.id) })),
    ...(noted ? [{ id: 'note', label: 'Note', text: String(answer('mood').details.notes || answer('mood').details.mind), open: () => setArea('mood') }] : []),
  ];

  return (
    <div className="flex min-h-[calc(100svh-var(--head)-var(--nav)-0.35rem)] flex-col px-2">
      <h1 aria-live="polite" className="text-center text-[2.2rem] [@media(max-height:760px)]:text-[1.5rem] [@media(max-height:600px)]:-mt-2 [@media(max-height:600px)]:text-[1.3rem]">{TITLE[step]}</h1>
      <div className="relative min-h-30 flex-1 [@media(max-height:600px)]:min-h-13">
        <FlowerFigure value={score} mood={feeling} moods={moods} />
        {step !== 'mood' ? <button type="button" aria-label="Back" onClick={() => setStep(step === 'end' ? 'body' : 'mood')} className="key absolute top-1 left-0 grid size-12 place-items-center rounded-full"><ArrowLeft size={20} /></button> : <Button variant="ghost" data-tour="when" className="absolute top-1 left-0 !px-3.5 text-sm" aria-label={`${form.date === today() ? 'Today' : fmtDay(form.date)}, ${form.time}. Change`} onClick={() => setArea('when')}><Clock size={16} aria-hidden />{form.date === today() ? form.time : fmtShort(form.date)}</Button>}
        <div className="absolute top-1 right-0 grid gap-2">
          {restored && <button type="button" aria-label={id ? 'Undo changes' : 'Start again'} onClick={reset} className="key grid size-11 place-items-center rounded-full"><RotateCcw size={18} /></button>}
          {step === 'mood' && score != null && <button type="button" aria-label="Clear rating" onClick={() => rate(null)} className="key grid size-11 place-items-center rounded-full"><X size={18} /></button>}
        </div>
      </div>
      {step === 'mood' && <div data-tour="rate"><MoodSlider value={score} onChange={rate} /></div>}
      {/* Every step is the same size, so nothing jumps. A sideways swipe changes step too. */}
      <motion.div ref={moodRef} data-tour={{ mood: 'moods', body: 'body', end: 'review' }[step]} className="mt-2 mb-2.5 touch-pan-y" onPanEnd={(_, i) => { if (Math.abs(i.offset.x) > 60 && Math.abs(i.offset.x) > Math.abs(i.offset.y) * 1.5) go(STEPS[Math.min(2, Math.max(0, STEPS.indexOf(step) + (i.offset.x < 0 ? 1 : -1)))]); }}>
        {errors.mood && step === 'mood' && <p role="alert" className="sheet mb-3 !py-2 text-center font-semibold text-accent-text">Pick at least one flower.</p>}
        <motion.div key={step} initial={{ x: step === 'mood' ? -70 : 70 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 24 }}>
          {step === 'mood' ? <MoodBubbles selected={moods} onToggle={(x) => {
            const selected = toggleOption(CATEGORY.mood, moods, x), on = selected.includes(x);
            setAnswer('mood', { ...answer('mood'), selected });
            setFeeling(on ? x : selected.at(-1) ?? null);
            if (on && x === 'other') setArea('mood');
          }} /> : step === 'end' ? <Review rows={review} /> : <BodyBubbles onOpen={(x) => (x === 'more' ? setWide(true) : setArea(x))} more={!all} items={(all ? [...CATEGORIES.filter((c) => c.id !== 'mood' && (c.id !== 'intimacy' || !young)), CATEGORY.mood] : COMMON.map((k) => CATEGORY[k])).map((c) => {
            const d = answer('mood').details;
            return c.id === 'mood' ? { id: c.id, label: SHORT.mood, on: !isEmptyValue(d.mind) || !isEmptyValue(d.notes), note: '' }
              : { id: c.id, label: SHORT[c.id], on: done.includes(c.id), note: c.options.filter((x) => answer(c.id).selected.includes(x.id)).map((x) => x.label).join(', ') };
          })} />}
        </motion.div>
      </motion.div>

      <div data-tour="steps" className="glass savebar sticky bottom-[calc(var(--nav)+0.35rem)] z-20 mt-auto -mx-1 flex items-center gap-2 rounded-full p-1.5 pl-2.5">
        <PetalCount total={3} filled={STEPS.indexOf(step) + 1} />
        <p className="min-w-0 flex-1 text-sm leading-tight font-semibold">{STEPS.indexOf(step) + 1} of 3</p>
        {step === 'mood' ? <Button className="min-h-13 min-w-40 max-[350px]:min-w-32" onClick={() => go(back ? 'end' : 'body')}>{back ? 'Done' : 'Next'}{!back && <ArrowRight size={18} aria-hidden />}</Button>
          : step === 'body' ? <>
            {!extras && <Button variant="soft" className="min-h-13 max-[350px]:!px-3.5" onClick={() => go('end')}>Skip</Button>}
            <Button className={cx('min-h-13', extras ? 'min-w-40 max-[350px]:min-w-32' : '!px-5 disabled:opacity-45 max-[350px]:!px-3.5')} disabled={!extras} onClick={() => go('end')}>Next<ArrowRight size={18} aria-hidden /></Button>
          </> : <ProgressButton label="Save" done="Saved" run={submit} className="min-h-13 min-w-40 max-[350px]:min-w-32" onDone={() => { window.scrollTo(0, 0); if (id) navigate('/timeline'); else setSaved(record.current); }} />}
      </div>

      <Modal open={!!area} onClose={() => setArea(null)} title={area === 'when' ? 'When' : area ? SHORT[area] : ''}>
        {area && <>
          {errors[area] && <p role="alert" className="mb-3 font-semibold text-accent-text">{errors[area]}</p>}
          {area === 'when' ? <div className="grid grid-cols-2 gap-3">
            <input aria-label="Date" className="input" type="date" required max={today()} value={form.date} onChange={(e) => e.target.value && change({ date: e.target.value })} />
            <input aria-label="Time" className="input" type="time" required value={form.time} onChange={(e) => e.target.value && change({ time: e.target.value })} />
          </div> : <AreaForm key={area} bare={area === 'mood'} cat={CATEGORY[area]} answer={answer(area)} onChange={(a) => setAnswer(area, a)} />}
          <div className="sticky bottom-0 -mx-5 mt-4 -mb-[max(1.5rem,env(safe-area-inset-bottom))] bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]"><Button className="w-full" onClick={() => setArea(null)}>Done</Button></div>
        </>}
      </Modal>
    </div>
  );
}

/** What is about to be saved. Tapping a line goes back to it. */
const Review = ({ rows }: { rows: { id: string; label: string; text: string; open: () => void }[] }) => (
  <div className="relative w-full" style={{ aspectRatio: `100 / ${TALL}` }}><div className="sheet absolute inset-0 !p-0"><ul className="h-full space-y-2 overflow-y-auto rounded-[inherit] p-3">
    {rows.map((r) => <li key={r.id}><button type="button" onClick={r.open} aria-label={`${r.label}: ${r.text}. Change`} className="key flex min-h-13 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left"><span className="shrink-0 font-semibold">{r.label}</span><span className="min-w-0 flex-1 truncate text-right text-soft">{r.text}</span><Pencil size={15} aria-hidden className="shrink-0 text-soft" /></button></li>)}
    {rows.length === 1 && <li className="px-4 pt-3 text-center text-soft">Nothing else added. That’s fine.</li>}
  </ul></div></div>
);

const SHORT: Record<string, string> = { bleeding: 'Bleeding', discharge: 'Discharge', headache: 'Headache', abdomen: 'Tummy pain', breast: 'Breasts', digestion: 'Stomach', fever: 'Temperature', energy: 'Energy & sleep', urination: 'Urination', skin: 'Skin & body', intimacy: 'Sex & drive', other: 'Something else', mood: 'Note' };
/** Asked straight away. These include every answer the safety rules rely on. The rest sit behind "More detail". */
const KEY_FIELDS = new Set(['rating', 'other', 'severity', 'celsius', 'vomit-time', 'hours', 'bleeding.colour', 'bleeding.amount', 'bleeding.clots', 'bleeding.pain', 'discharge.smell', 'discharge.itching', 'discharge.burning', 'discharge.pain', 'headache.kind', 'drive', 'moved', 'tags', 'headache.with', 'abdomen.trend']);

/** `bare` leaves out what the mood flower and bubbles already ask. */
function AreaForm({ cat, answer, onChange, bare }: { bare?: boolean; cat: Category; answer: CategoryAnswer; onChange: (a: CategoryAnswer) => void }) {
  const fields = visibleFields(cat, answer.selected).filter((f) => !bare || f.id !== 'rating');
  const isKey = (f: Field) => KEY_FIELDS.has(f.id) || KEY_FIELDS.has(`${cat.id}.${f.id}`);
  const extra = fields.filter((f) => !isKey(f));
  const [more, setMore] = useState(() => bare || extra.some((f) => !isEmptyValue(answer.details[f.id])));
  const input = (f: Field) => <FieldInput key={f.id} field={f} value={answer.details[f.id]} onChange={(v) => {
    const details = { ...answer.details };
    if (isEmptyValue(v)) delete details[f.id]; else details[f.id] = v!;
    onChange({ ...answer, details });
  }} />;
  return (
    <div className="space-y-6">
      {!bare && <div role="group" aria-label={cat.title} className="flex flex-wrap gap-x-2.5 gap-y-3">
        {cat.options.map((x) => <Chip key={x.id} label={x.label} on={answer.selected.includes(x.id)} onClick={() => onChange({ ...answer, selected: toggleOption(cat, answer.selected, x.id) })} />)}
      </div>}
      {fields.filter(isKey).map(input)}
      {more ? extra.map(input) : extra.length > 0 && <Button variant="ghost" onClick={() => setMore(true)}>More detail</Button>}
    </div>
  );
}

const Chip = ({ label, on, onClick, small }: { label: string; on: boolean; onClick: () => void; small?: boolean }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cx('key inline-flex min-h-12 items-center gap-1.5 rounded-full px-5 font-semibold', small && 'text-[0.95rem]', on && 'key-on')}>
    {on && <Check size={15} aria-hidden />}{label}
  </button>
);

const TAGS = 5;
/** Her own symptoms, one tap each. A new one is remembered for next time. */
function Tags({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const saved = useHealth().settings.tags ?? [], all = [...new Set([...saved, ...value])], run = useAction(), [text, setText] = useState(''), [edit, setEdit] = useState(false);
  const add = () => { const t = text.trim().replace(/\s+/g, ' ').slice(0, 24); if (!t) return; const had = all.find((x) => x.toLowerCase() === t.toLowerCase()); setText(''); if (!had) void run(() => updateSettings({ tags: [...saved, t] })); if (!value.includes(had ?? t)) onChange([...value, had ?? t]); };
  return <fieldset><legend className="mb-2 font-semibold">My own</legend>
    {all.length > 0 && <div className="mb-3 flex flex-wrap gap-x-2.5 gap-y-3">{all.map((t) => edit ? <button key={t} type="button" aria-label={`Remove ${t}`} onClick={() => { void run(() => updateSettings({ tags: saved.filter((x) => x !== t) })); onChange(value.filter((x) => x !== t)); }} className="key inline-flex min-h-12 items-center gap-1.5 rounded-full px-4 font-semibold">{t}<X size={16} aria-hidden /></button>
      : <Chip key={t} label={t} on={value.includes(t)} onClick={() => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t])} />)}<button type="button" onClick={() => setEdit(!edit)} className="min-h-12 px-3 font-semibold text-accent-text">{edit ? 'Done' : 'Edit'}</button></div>}
    {saved.length < TAGS && <div className="flex gap-2"><input className="input" aria-label="Add your own" placeholder="Add your own" maxLength={24} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><Button variant="soft" disabled={!text.trim()} className="disabled:opacity-45" onClick={add}>Add</Button></div>}
  </fieldset>;
}

function FieldInput({ field: f, value, onChange }: { field: Field; value: DetailValue | undefined; onChange: (v: DetailValue | undefined) => void }) {
  const id = useId();
  if (f.id === 'tags') return <Tags value={Array.isArray(value) ? value : []} onChange={onChange} />;
  if (f.type === 'single' || f.type === 'multi') {
    const list = Array.isArray(value) ? value : value != null ? [String(value)] : [];
    return (
      <fieldset><legend className="mb-2 font-semibold">{f.label}</legend><div className="flex flex-wrap gap-x-2.5 gap-y-3">
        {f.options!.map((x) => { const on = list.includes(x.id); return <Chip small key={x.id} label={x.label} on={on} onClick={() => onChange(f.type === 'single' ? (on ? undefined : x.id) : on ? list.filter((y) => y !== x.id) : [...list, x.id])} />; })}
      </div></fieldset>
    );
  }
  if (f.type === 'scale') {
    const nums = Array.from({ length: f.max! - f.min! + 1 }, (_, i) => f.min! + i);
    return (
      <fieldset><legend className="mb-2 font-semibold">{f.label}</legend>
        <div className="flex items-center gap-2.5"><div className="min-w-0 flex-1">
        <div className="grid max-w-2xl grid-cols-5 gap-2">{nums.map((n) => <button key={n} type="button" aria-pressed={value === n} aria-label={`${n} out of ${f.max}`} onClick={() => onChange(value === n ? undefined : n)} className={cx('key min-h-12 rounded-2xl font-semibold', value === n && 'key-on')}>{n}</button>)}</div>
        <p className="mt-1 flex max-w-2xl justify-between text-sm text-soft"><span>Low</span><span>Good</span></p></div></div>
      </fieldset>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">{f.label}</label>
      {f.type === 'long' ? <textarea id={id} rows={2} maxLength={4000} className="input" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        : f.type === 'number' ? <div className="flex max-w-48 items-center gap-2"><input id={id} type="number" inputMode="decimal" min={f.min} max={f.max} step={f.step} className="input" defaultValue={value as number | undefined} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.valueAsNumber)} /><span className="text-soft">{f.unit}</span></div>
          : <input id={id} maxLength={500} placeholder={f.placeholder} className="input" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

function Saved({ record, onAnother }: { record: CheckIn; onAnother: () => void }) {
  const data = useHealth(), rating = record.answers.mood.details.rating, moods = record.answers.mood.selected;
  // Safety messages appear straight after saving, worked out from the entry itself.
  const alerts = useMemo(() => checkSafety({ ...data, checkIns: [...data.checkIns.filter((c) => c.id !== record.id), record] }, record.date), [data, record]);
  return (
    <div className="px-2 text-center">
      <div className="relative h-[min(30rem,50svh)] [@media(max-height:700px)]:h-[34svh]"><FlowerFigure value={typeof rating === 'number' ? rating : 9} mood={typeof rating === 'number' && rating < 5 ? moods.at(-1) : 'happy'} moods={moods} />{!alerts.length && !(typeof rating === 'number' && rating < 5) && <PetalBurst src={[petalA, petalC]} />}</div>
      <h1 className="mt-5 text-4xl [@media(max-height:700px)]:mt-3 [@media(max-height:700px)]:text-[1.7rem]" role="status">Saved for {fmtDay(record.date)}</h1>
      {alerts.length > 0 && <div className="sheet mt-7 text-left"><Alerts alerts={alerts} /></div>}
      <div className="mx-auto mt-7 grid w-full max-w-88 grid-cols-2 gap-3 max-[350px]:[&>*]:px-2 max-[350px]:[&>*]:text-[0.95rem] [@media(max-height:700px)]:mt-4 [@media(max-height:700px)]:gap-2"><Link to="/" className={cx(buttonClass(), 'min-h-13')}>See today</Link><Link to="/?talk=hello" className={cx(buttonClass('soft'), 'min-h-13')}>Talk to Lutéa</Link><Link to="/timeline?tab=journal&write=1" className={cx(buttonClass('soft'), 'min-h-13')}>Write about it</Link><Button variant="ghost" className="min-h-13" onClick={onAnother}>Check in again</Button></div>
    </div>
  );
}
