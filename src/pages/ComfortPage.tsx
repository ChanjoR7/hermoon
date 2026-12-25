import { useState } from 'react';
import { MessageSquare, Phone, Plus } from 'lucide-react';
import type { Comfort, ComfortKind } from '../db/types';
import { COMFORT_MAX, deleteComfort, saveComfort, updateSettings } from '../db/db';
import { forgetHelped, ideaOf, mayRemember, SAMARITANS, SHOUT, type Call } from '../engine/carer';
import { CALM, CalmStage, type Calm } from '../components/Calm';
import { HoldButton } from '../components/motion';
import { Button, buttonClass, cx, Modal, PageHeader, useAction } from '../components/ui';
import { useHealth } from '../lib/useHealth';
import petal from '../assets/bloom/petalA.webp';

const KINDS: [ComfortKind, title: string, one: string, hint: string][] = [
  ['do', 'Things to do', 'Something to do', 'A slow walk'], ['music', 'Music', 'A song', 'The song you play on repeat'], ['food', 'Food and drink', 'Food or a drink', 'Toast and tea'],
  ['person', 'People', 'Someone I trust', 'Their name'], ['words', 'Words', 'Words I need', 'This will pass'],
];
const HELP: [Call, string][] = [[SAMARITANS, 'Free, day and night'], [SHOUT, 'Free, day and night'], [['tel:111', 'NHS 111'], 'Choose the mental health option'], [['tel:999', '999'], 'If you’re in danger now']];
type Draft = { id?: string; kind: ComfortKind; text: string; phone: string };

/** What gets this person through a hard day: small exercises, their own list, and real people to call. */
export default function ComfortPage() {
  const data = useHealth(), run = useAction(), [calm, setCalm] = useState<Calm | null>(null), [draft, setDraft] = useState<Draft | null>(null);
  const mine = data.comforts ?? [], people = mine.filter((c) => c.kind === 'person' && c.phone), s = data.settings, remembers = mayRemember(s);
  const add = (kind: ComfortKind) => setDraft({ kind, text: '', phone: '' }), edit = (c: Comfort) => setDraft({ id: c.id, kind: c.kind, text: c.text, phone: c.phone ?? '' });
  const helped = Object.entries(s.care?.helped ?? {}).filter(([id, h]) => h.yes > h.no && ideaOf(data, id)).sort((a, b) => b[1].yes - a[1].yes);
  return <>
    <PageHeader title="What helps me" />
    <section aria-label="Right now">
      <h2 className="text-2xl">Right now</h2>
      <div className="mt-3 grid grid-cols-2 gap-3">{(Object.keys(CALM) as Calm[]).map((c) => <Button key={c} variant="soft" className="!min-h-14 !px-2" onClick={() => setCalm(c)}>{CALM[c]}</Button>)}</div>
      {people.map((c) => <a key={c.id} href={`tel:${c.phone}`} className={cx(buttonClass(), 'mt-3 w-full !min-h-14')}><Phone size={19} aria-hidden className="shrink-0" /><span className="truncate">Call {c.text}</span></a>)}
    </section>

    <section aria-label="My list" className="mt-9">
      <h2 className="text-2xl">My list</h2>
      {!mine.length ? <div className="mt-3">
        <p className="flex items-center gap-3 text-soft"><img src={petal} alt="" className="w-7 shrink-0" />Save what gets you through. Lutéa will offer it on a hard day.</p>
        <div className="mt-4 flex flex-wrap gap-2.5">{KINDS.map(([k, , one]) => <Button key={k} variant="soft" className="!px-4" onClick={() => add(k)}><Plus size={17} aria-hidden />{one}</Button>)}</div>
      </div> : <>
        {KINDS.map(([k, title]) => { const items = mine.filter((c) => c.kind === k); return items.length > 0 && <div key={k} className="mt-4"><h3 className="text-sm font-semibold text-soft">{title}</h3>
          <ul className="mt-2 flex flex-wrap gap-2.5">{items.map((c) => <li key={c.id} className="max-w-full"><button type="button" aria-label={`Change ${c.text}`} onClick={() => edit(c)} className="key min-h-11 max-w-full rounded-3xl px-4 py-2 text-left font-semibold break-words">{k === 'words' ? `“${c.text}”` : c.text}</button></li>)}</ul></div>; })}
        <Button variant="soft" className="mt-5" onClick={() => add('do')}><Plus size={18} aria-hidden />Add</Button>
      </>}
    </section>

    <section aria-label="Lutéa’s memory" className="mt-9">
      <h2 className="text-2xl">Lutéa remembers</h2>
      {remembers && helped.length ? <><ul className="mt-2 divide-y divide-line">{helped.slice(0, 6).map(([id, h]) => <li key={id} className="flex justify-between gap-4 py-2.5"><span className="min-w-0 break-words">{ideaOf(data, id)!.name}</span><span className="shrink-0 text-soft">helped {h.yes === 1 ? 'once' : `${h.yes} times`}</span></li>)}</ul>
        <div className="mt-3"><HoldButton label="forget" onConfirm={() => void run(() => updateSettings({ memory: false, care: forgetHelped(s) }), 'Forgotten')} /></div></>
        : <><p className="mt-1 text-soft">{remembers ? 'Nothing yet. What helps you will show here.' : remembers === null ? 'She’ll ask before she remembers what helps.' : 'She isn’t keeping what helps you.'}</p>
          {remembers !== null && <Button variant="soft" className="mt-3" onClick={() => void run(() => updateSettings({ memory: !remembers, care: forgetHelped(s) }))}>{remembers ? 'Don’t remember' : 'Let her remember'}</Button>}</>}
    </section>

    <section aria-label="Talk to a real person" className="mt-9">
      <h2 className="text-2xl">Talk to a real person</h2>
      <ul className="mt-2 divide-y divide-line">{HELP.map(([[href, label, note], when]) => <li key={href}><a href={href} className="flex min-h-15 items-center gap-3 py-2 active:opacity-60"><span className="flex-1"><span className="block font-semibold">{label}{note && ` ${note}`}</span><span className="block text-sm text-soft">{when}</span></span><span aria-hidden className="key grid size-11 shrink-0 place-items-center rounded-full">{href.startsWith('sms') ? <MessageSquare size={18} /> : <Phone size={18} />}</span></a></li>)}</ul>
      <p className="mt-3 text-sm text-soft">Lutéa isn’t a therapist or an emergency service.</p>
    </section>

    <CalmStage what={calm} onClose={() => setCalm(null)} />
    <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Change it' : 'Add to my list'}>{draft && <Form key={draft.id ?? 'new'} start={draft} onClose={() => setDraft(null)} />}</Modal>
  </>;
}

function Form({ start, onClose }: { start: Draft; onClose: () => void }) {
  const data = useHealth(), run = useAction(), [d, setD] = useState(start), hint = KINDS.find(([k]) => k === d.kind)![3], person = d.kind === 'person';
  // Whatever Lutéa noted about it goes too.
  const remove = () => run(async () => {
    const id = `my:${d.id}`, { waiting, plan, ...care } = data.settings.care ?? { helped: {} }, { [id]: _, ...helped } = care.helped, out = (x: string) => x !== id;
    await deleteComfort(d.id!);
    await updateSettings({ care: { ...care, helped, ...(waiting && waiting.id !== id && { waiting }), ...(plan && { plan: { ...plan, items: plan.items.filter(out), done: plan.done.filter(out) } }) } });
  }, 'Removed').then((ok) => { if (ok) onClose(); });
  return <form onSubmit={(e) => { e.preventDefault(); void run(() => saveComfort(d), 'Saved').then((ok) => { if (ok) onClose(); }); }}>
    <div role="group" aria-label="Kind" className="flex flex-wrap gap-2">{KINDS.map(([k, , one]) => <button key={k} type="button" aria-pressed={d.kind === k} onClick={() => setD({ ...d, kind: k })} className={cx('key min-h-11 rounded-full px-4 font-semibold', d.kind === k && 'key-on')}>{one}</button>)}</div>
    <label className="mt-5 block font-semibold">{person ? 'Name' : 'What is it?'}<input className="input mt-1.5 font-normal" value={d.text} maxLength={COMFORT_MAX} autoComplete="off" placeholder={hint} onChange={(e) => setD({ ...d, text: e.target.value })} /></label>
    {person && <label className="mt-4 block font-semibold">Phone <span className="font-normal text-soft">(optional)</span><input className="input mt-1.5 font-normal" type="tel" inputMode="tel" autoComplete="off" value={d.phone} maxLength={24} onChange={(e) => setD({ ...d, phone: e.target.value })} /></label>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">{d.id ? <HoldButton label="remove" onConfirm={() => void remove()} /> : <span />}<Button type="submit" disabled={!d.text.trim()} className="disabled:opacity-50">Save</Button></div>
  </form>;
}
