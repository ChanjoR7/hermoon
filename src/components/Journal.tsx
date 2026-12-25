import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { ChevronRight, Eye, EyeOff, Lightbulb, LockKeyhole, PenLine } from 'lucide-react';
import { db, deleteJournal, JOURNAL_DRAFT as DRAFT, JOURNAL_MAX, newId, saveJournal, UserError } from '../db/db';
import type { JournalEntry } from '../db/types';
import { fmtDay, fmtLong, fmtShort, fmtWeekday, nowTime, today } from '../lib/dates';
import { canSpeak, useVoice } from '../lib/voice';
import flower from '../assets/bloom/ring0.webp';
import leaf from '../assets/bloom/leafL.webp';
import petal from '../assets/bloom/petalB.webp';
import { Mic } from './Mic';
import { HoldButton } from './motion';
import { Button, cx, Modal, useAction, useToast } from './ui';

const PROMPTS = ['What happened today?', 'What’s on your mind?', 'What made you smile?', 'What felt heavy?', 'What do you want to remember?', 'What would you tell a friend?', 'What can wait until tomorrow?', 'Something you’ve told no one?'];
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const HIDE = 'hermoon-journal-hide'; // only whether the words are hidden, never the words
const hidden = () => { try { return localStorage.getItem(HIDE) === '1'; } catch { return false; } };

type Page = Pick<JournalEntry, 'id' | 'date' | 'time' | 'text'>;
const blank = (): Page => ({ id: newId(), date: today(), time: nowTime(), text: '' });

/**
 * The last letters typed before a page is closed can be too late for the database, so what isn't saved yet is also kept
 * here for that moment. It goes as soon as the save is done, or the next time the app opens.
 */
const keepDraft = (p: Page) => { try { localStorage.setItem(DRAFT, JSON.stringify(p)); } catch { /* the save itself is still running */ } };
const dropDraft = () => { try { localStorage.removeItem(DRAFT); } catch { /* there was none */ } };
void (async () => {
  try { const p = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as Page | null; if (p?.id && typeof p.text === 'string') await saveJournal({ id: p.id, date: p.date, time: p.time, text: p.text }); dropDraft(); } catch { /* it stays for next time */ }
})();

/** Pages only their writer sees. `write` opens a new one straight away. */
export function Journal({ query, write, onWritten }: { query: string; write: boolean; onWritten: () => void }) {
  const all = useLiveQuery(() => db.journal.toArray(), []), [page, setPage] = useState<Page | null>(null), [hide, setHide] = useState(hidden);
  const opened = useRef(onWritten); opened.current = onWritten;
  useEffect(() => { if (write) { setPage(blank()); opened.current(); } }, [write]);
  const months = useMemo(() => {
    const out = new Map<string, JournalEntry[]>(), q = query.trim().toLowerCase();
    for (const e of [...(all ?? [])].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))) if (!q || `${e.text} ${fmtLong(e.date)}`.toLowerCase().includes(q)) out.set(e.date.slice(0, 7), [...(out.get(e.date.slice(0, 7)) ?? []), e]);
    return [...out];
  }, [all, query]);
  if (!all) return null;
  return (
    <div>
      {all.length === 0 ? <Empty onWrite={() => setPage(blank())} /> : <>
        <div className="flex items-center gap-2"><Button className="min-h-14 flex-1 !text-lg" onClick={() => setPage(blank())}><PenLine size={19} aria-hidden />Write</Button>
          <button type="button" aria-pressed={hide} aria-label="Hide the words in this list" onClick={() => { const v = !hide; setHide(v); try { localStorage.setItem(HIDE, v ? '1' : ''); } catch { /* only for now, then */ } }} className={cx('key grid size-14 shrink-0 place-items-center rounded-full', hide && 'key-on')}>{hide ? <EyeOff size={20} /> : <Eye size={20} />}</button></div>
        <OnlyYou />
        {!months.length && <p className="py-8 text-xl text-soft">No page matches.</p>}
        {months.map(([m, list]) => <section key={m} className="mt-5">
          <h2 className="mb-1 font-sans text-sm font-semibold text-soft">{MONTH.format(new Date(`${m}-01T00:00:00Z`))}</h2>
          <ol>{list.map((e, i) => {
            const same = list[i - 1]?.date === e.date, [first, ...rest] = e.text.trim().split(/\n+/);
            return <li key={e.id} className={cx(!same && 'border-t border-line')}><button type="button" aria-label={`${fmtDay(e.date)}, ${e.time}${hide ? '' : `: ${first.slice(0, 80)}`}`} onClick={() => setPage(e)} className="grid min-h-18 w-full grid-cols-[2.2rem_1fr_auto] items-center gap-x-3 py-2.5 text-left transition-transform active:scale-[.98]">
              <span className="self-start pt-0.5 text-center">{!same && <><span className="block font-display text-[1.45rem] leading-none tabular-nums">{Number(e.date.slice(8))}</span><span className="text-xs text-soft">{fmtWeekday(e.date).slice(0, 3)}</span></>}</span>
              {hide ? <span className="text-soft">Written at {e.time}</span> : <span className="min-w-0"><span className="block truncate font-display text-[1.2rem] leading-snug">{first}</span>{rest.length > 0 && <span className="block truncate text-sm text-soft">{rest.join(' ')}</span>}</span>}
              <ChevronRight size={18} aria-hidden className="text-soft" /></button></li>;
          })}</ol></section>)}
      </>}
      {page && <Editor key={page.id} page={page} saved={all.some((e) => e.id === page.id)} onClose={() => setPage(null)} />}
    </div>
  );
}
const OnlyYou = () => <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-soft"><LockKeyhole size={14} aria-hidden />Only for you. Lutéa never reads it.</p>;

/** A flower pressed onto the first empty page. */
const Empty = ({ onWrite }: { onWrite: () => void }) => (
  <div className="flex flex-col pt-2 text-center">
    <div aria-hidden className="relative mx-auto h-60 w-full max-w-80 [@media(max-height:620px)]:h-44">
      <motion.div initial={{ rotate: -7, y: 14, opacity: 0 }} animate={{ rotate: -2.5, y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 110, damping: 15 }} className="absolute inset-x-8 inset-y-1 rounded-md border border-line bg-surface shadow-[var(--lift)]" style={{ backgroundImage: 'repeating-linear-gradient(transparent 0 1.7rem, var(--line) 1.7rem calc(1.7rem + 1px))' }} />
      <motion.div initial={{ scale: 0.6, rotate: -30, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 80, damping: 13, delay: 0.15 }} className="absolute top-1/2 left-1/2 w-36 -translate-1/2 [@media(max-height:620px)]:w-28">
        <img src={leaf} alt="" className="absolute -bottom-4 -left-9 w-20 -rotate-45" /><img src={leaf} alt="" className="absolute -right-8 -bottom-3 w-18 rotate-[200deg]" /><img src={flower} alt="" className="relative w-full" />
      </motion.div>
      <motion.img src={petal} alt="" initial={{ y: -50, rotate: 60, opacity: 0 }} animate={{ y: 0, rotate: 110, opacity: 1 }} transition={{ duration: 1.3, delay: 0.4, ease: 'easeOut' }} className="absolute right-10 bottom-4 w-6" />
    </div>
    <h2 className="mt-3 text-[1.7rem]">A page of your own</h2>
    <p className="mt-1 text-soft">Anything you like. No questions, no scores.</p>
    <Button className="mt-5 min-h-14 w-full !text-lg [@media(max-height:700px)]:order-first [@media(max-height:700px)]:mt-0 [@media(max-height:700px)]:mb-4" onClick={onWrite}><PenLine size={19} aria-hidden />Write something</Button>
    <OnlyYou />
  </div>
);

/**
 * One full screen to write on. Every change is saved as it's typed, one save after another, so there is nothing to lose
 * by closing it, going back or switching app. A page left empty isn't kept.
 */
function Editor({ page, saved, onClose }: { page: Page; saved: boolean; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null), field = useRef<HTMLTextAreaElement>(null), run = useAction(), toast = useToast();
  const [text, setText] = useState(page.text), [date, setDate] = useState(page.date), [state, setState] = useState<'' | 'Saved' | 'Not saved'>(''), [idea, setIdea] = useState(-1), [when, setWhen] = useState(false), [remove, setRemove] = useState(false), [height, setHeight] = useState<number>();
  const now = useRef<Page>(page), dirty = useRef(false), busy = useRef<Promise<void> | null>(null), gone = useRef(false);

  const save = useCallback(() => {
    busy.current ??= (async () => {
      try { while (dirty.current && !gone.current) { dirty.current = false; await saveJournal(now.current); } dropDraft(); setState(now.current.text.trim() ? 'Saved' : ''); }
      catch (e) { dirty.current = true; setState('Not saved'); toast(e instanceof UserError ? e.message : 'This page couldn’t be saved. Keep it open and copy your words somewhere safe.', true); }
      finally { busy.current = null; }
    })();
    return busy.current;
  }, [toast]);
  const change = (p: Partial<Page>) => { now.current = { ...now.current, ...p }; dirty.current = true; void save(); };

  const voice = useVoice(JOURNAL_MAX, (t) => { setText(t); change({ text: t }); });

  useEffect(() => {
    const d = box.current!; if (!d.open) d.showModal();
    if (!page.text) field.current?.focus();
    const flush = () => { if (gone.current) return; if (dirty.current || busy.current) keepDraft(now.current); if (dirty.current) void save(); };
    // The keyboard covers the page on a phone, so the page shrinks to what can be seen.
    const v = window.visualViewport, fit = () => setHeight(v && v.height < innerHeight - 80 ? v.height : undefined);
    v?.addEventListener('resize', fit); addEventListener('pagehide', flush); document.addEventListener('visibilitychange', flush);
    return () => { flush(); v?.removeEventListener('resize', fit); removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', flush); };
  }, [page, save]);
  // If it couldn't be saved, it stays open: closing would be the only way to lose it.
  const done = async () => { voice.stop(); if (busy.current) await busy.current; if (dirty.current) await save(); if (!dirty.current || gone.current) onClose(); };

  return (
    <dialog ref={box} aria-label="Journal page" onCancel={(e) => { e.preventDefault(); void done(); }} style={{ height }} className="fixed inset-0 m-0 mx-auto h-dvh max-h-none w-full max-w-[30rem] overflow-hidden border-0 bg-bg p-0 text-ink">
      <div className="flex h-full flex-col px-5 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3">
          <Button variant="ghost" className="!px-4" aria-label={`${fmtLong(date)}. Change the day`} onClick={() => setWhen(true)}>{date === today() ? 'Today' : fmtShort(date)}</Button>
          <span role="status" className={cx('min-w-0 flex-1 truncate text-sm', state === 'Not saved' ? 'font-semibold text-accent-text' : 'text-soft')}>{state}</span>
          <Button onClick={() => void done()}>Done</Button>
        </div>
        {idea >= 0 && <motion.p key={idea} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-5 font-display text-[1.75rem] leading-tight text-accent-text">{PROMPTS[idea]}</motion.p>}
        <textarea ref={field} aria-label="Your page" value={text} maxLength={JOURNAL_MAX} spellCheck autoCapitalize="sentences" placeholder={idea >= 0 ? '' : 'Start anywhere…'} onChange={(e) => { voice.stop(); setText(e.target.value); change({ text: e.target.value }); }}
          className="mt-4 min-h-0 w-full flex-1 resize-none bg-transparent font-display text-[1.3rem] leading-[1.65] text-ink caret-accent outline-none placeholder:text-soft" />
        <p role="status" className={voice.note ? 'pt-2 text-sm font-semibold' : 'sr-only'}>{voice.note}</p>
        <div className="flex items-center justify-between gap-2 pt-2">
          <Button variant="ghost" className="!px-4" onClick={() => { setIdea((i) => (i + 1) % PROMPTS.length); field.current?.focus(); }}><Lightbulb size={18} aria-hidden />{idea < 0 ? 'Give me an idea' : 'Another'}</Button>
          {(saved || text.trim()) && <Button variant="ghost" className="!px-4" onClick={() => { voice.stop(); setRemove(true); }}>Delete</Button>}
          {canSpeak() && <Mic voice={voice} text={text} />}
        </div>
      </div>
      <Modal open={when} onClose={() => setWhen(false)} title="Which day?"><input aria-label="Day" type="date" className="input" max={today()} value={date} onChange={(e) => { const d = e.target.value; if (d && d <= today()) { setDate(d); change({ date: d }); } }} /><Button className="mt-4 min-h-13 w-full" onClick={() => setWhen(false)}>Done</Button></Modal>
      <Modal open={remove} onClose={() => setRemove(false)} title="Delete this page?"><p className="text-soft">It can’t be brought back.</p>
        <div className="mt-5 flex flex-wrap justify-end gap-3"><Button variant="ghost" onClick={() => setRemove(false)}>Keep it</Button><HoldButton label="delete" onConfirm={() => run(async () => { gone.current = true; try { if (busy.current) await busy.current; await deleteJournal(page.id); dropDraft(); } catch (e) { gone.current = false; throw e; } }, 'Page deleted').then((ok) => { if (ok) onClose(); })} /></div></Modal>
    </dialog>
  );
}
