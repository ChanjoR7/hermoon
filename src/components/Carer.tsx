import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { animate, AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ArrowUp, Check, ChevronRight, HandHeart, ListChecks, MessageSquare, Phone, X } from 'lucide-react';
import { aiSaid, answered, beat, choose, forgetHelped, KNOWN, mayAsk, mayRemember, NHS111, reminders, reply, resting, SAMARITANS, spoke, stands, tick, warn, type Beat, type Pick } from '../engine/carer';
import { calendarFile, reminderFile } from '../engine/summary';
import { predict } from '../engine/predict';
import { buildContext } from '../engine/context';
import type { Sign } from '../data/redflags.ts';
import { carryOver, recordedSigns } from '../engine/redflags.ts';
import { aiChoice, helper, setAiChoice, talkTo, type Turn } from '../lib/chat';
import { saveFile } from '../db/backup';
import { addToDraft, updateSettings } from '../db/db';
import { addDays, nowTime } from '../lib/dates';
import type { MenstrualEvent, Settings } from '../db/types';
import { useHealth, useToday } from '../lib/useHealth';
import { canSpeak, useVoice } from '../lib/voice';
import garden from '../assets/bloom/garden.webp';
import flower from '../assets/bloom/ring0.webp';
import leafL from '../assets/bloom/leafL.webp';
import leafT from '../assets/bloom/leafT.webp';
import { BreathWords, Grounding, HALF, useBreath } from './Calm';
import { FaceMarks } from './Faces';
import { Mic } from './Mic';
import { Petals } from './Petals';
import { PeriodModal } from './RecordForms';
import { cx, useAction, useToast } from './ui';

/** Her words arrive one after another, the way someone speaks. */
export const Words = ({ text }: { text: string }) => {
  const still = useReducedMotion();
  return <>{text.split(' ').map((w, i) => <motion.span key={i} initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.075, duration: 0.18 }}>{i ? ' ' : ''}{w}</motion.span>)}</>;
};
export const Dots = () => <span role="status" aria-label="Lutéa is typing" className="inline-flex gap-1.5 py-1.5">{[0, 1, 2].map((i) => <span key={i} className="thinking size-2 rounded-full bg-accent" style={{ animationDelay: `${i * 0.14}s` }} />)}</span>;

/** Looked up in the records, never talked about. */
const EXACT = /\b(when|(next|last) period|period (started|ended)|(what|which) day|remind|calendar|my week)\b/i;
/** Trying to talk a warning away. */
const DOUBT = /\b(do i (really |actually )?(need|have) to|should i (really|still|just)|can i (just )?(wait|ignore)|ignore (it|that|this)|overreact\w*|are you sure|(i.?m|i.?ll be) (fine|ok|okay))\b/i;
const WORD = 0.11; // seconds between her words

/** The womb, drawn from the same photos as on Today. She comes forward from the very place she had there, then floats. */
function Womb({ look, talking, breath, small }: { look: string; talking: boolean; breath: 'in' | 'out' | null; small: boolean }) {
  const still = useReducedMotion(), box = useRef<HTMLDivElement>(null), x = useMotionValue(0), y = useMotionValue(0), size = useMotionValue(1), puff = useMotionValue(1), rotate = useMotionValue(0);
  const scale = useTransform([size, puff], ([a, b]: number[]) => a * b);
  useLayoutEffect(() => {
    const from = document.querySelector('[data-womb]')?.getBoundingClientRect(), to = box.current!.getBoundingClientRect(); if (still || !from?.width) return;
    x.set(from.left + from.width / 2 - to.left - to.width / 2); y.set(from.top + from.height / 2 - to.top - to.height / 2); size.set(from.width / to.width);
    const go = { type: 'spring' as const, stiffness: 42, damping: 11 }, runs = [animate(x, 0, go), animate(y, 0, go), animate(size, 1, go)];
    return () => runs.forEach((r) => r.stop());
  }, [still, x, y, size]);
  useEffect(() => { if (!still && !breath) { const a = animate(rotate, [0, -4, 3, -1.5, 0], { duration: 1.1 }); return () => a.stop(); } }, [look, talking, still, breath, rotate]);
  useEffect(() => { const a = animate(puff, breath === 'in' ? 1.16 : breath === 'out' ? 0.88 : 1, { duration: still ? 0 : breath ? HALF : 0.6, ease: 'easeInOut' }); return () => a.stop(); }, [breath, still, puff]);
  return <motion.div ref={box} aria-hidden style={{ x, y, scale, rotate }} className={cx('relative mx-auto aspect-[1568/1344] shrink-0 transition-[width] duration-300', small ? '-mt-10 w-28' : 'w-[min(84vw,23rem,42svh)] [@media(max-height:720px)]:w-[30svh] [@media(max-height:600px)]:-mt-7 [@media(max-height:600px)]:w-[22svh]')}>
    <div className={breath ? 'absolute inset-0' : 'afloat absolute inset-0'}>
      <img src={leafT} alt="" className="absolute top-[15%] left-[43%] w-[15%] max-w-none" /><img src={leafL} alt="" className="absolute top-[42%] left-[25%] w-[16%] max-w-none" />
      <img src={garden} alt="" className="absolute inset-0 size-full" /><img src={flower} alt="" className="absolute top-[22%] left-[32%] w-[36%]" />
      <svg viewBox="0 0 100 60" className="absolute top-[36%] left-[40.5%] w-[19%] overflow-visible"><FaceMarks mood={look} bend={3.2} talking={talking} /></svg>
    </div>
  </motion.div>;
}

const KEY = 'key min-h-12 rounded-full px-5 font-semibold [@media(max-height:720px)]:min-h-11 [@media(max-height:720px)]:px-4';
interface Way { onClose: () => void; onPeriod: () => void; onForecast: () => void; onMeaning: () => void }

/**
 * Talking with Lutéa. Today melts away, she floats forward, and her words rise out of her, one thought at a time.
 * The answers drift beside her; the one that's tapped flies to her. Someone can write to her too: that's answered on the phone, then forgotten.
 */
export function Carer({ start, name, ...way }: { start: string | null; name: string } & Way) {
  const ref = useRef<HTMLDialogElement>(null), [period, setPeriod] = useState<Partial<MenstrualEvent> | null>(null);
  useEffect(() => { const d = ref.current; if (start && d && !d.open) d.showModal(); if (!start && d?.open) d.close(); }, [start]);
  // A phone keyboard covers the page without making it shorter, so the scene is fitted to what can still be seen.
  useEffect(() => {
    const v = window.visualViewport, d = ref.current; if (!start || !v || !d) return;
    const fit = () => { const cover = v.scale === 1 && window.innerHeight - v.height > 80; d.style.height = cover ? `${v.height}px` : ''; d.style.top = cover ? `${v.offsetTop}px` : ''; d.style.bottom = cover ? 'auto' : ''; };
    fit(); v.addEventListener('resize', fit); v.addEventListener('scroll', fit);
    return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); d.style.height = d.style.top = d.style.bottom = ''; };
  }, [start]);
  return <><dialog ref={ref} aria-label="Lutéa" onClose={way.onClose} className="stage">{start && <Talk start={start} name={name} onDraft={setPeriod} {...way} />}</dialog><PeriodModal value={period} onClose={() => setPeriod(null)} /></>;
}

function Talk({ start, name, onDraft, onClose, onPeriod, onForecast, onMeaning }: { start: string; name: string; onDraft: (p: Partial<MenstrualEvent>) => void } & Way) {
  const data = useHealth(), on = useToday(), still = useReducedMotion(), run = useAction(), toast = useToast(), navigate = useNavigate();
  const [now, setNow] = useState<{ n: number; b: Beat } | null>(null), [talking, setTalking] = useState(false), [ready, setReady] = useState(false), [picked, setPicked] = useState(''), [list, setList] = useState(false);
  const [text, setText] = useState(''), [sent, setSent] = useState(''), [typing, setTyping] = useState(false), [ground, setGround] = useState(false), field = useRef<HTMLInputElement>(null), voice = useVoice(300, setText);
  const timers = useRef<number[]>([]), latest = useRef(data), turn = useRef(0); latest.current = data;
  const [live, setLive] = useState<string | null>(null), asking = useRef<AbortController | null>(null), history = useRef<Turn[]>([]), earlier = useRef<Sign[]>([]), danger = useRef<Beat | null>(null), aiSpoke = useRef(false);
  const clear = () => { asking.current?.abort(); asking.current = null; setLive(null); timers.current.forEach(clearTimeout); timers.current = []; };

  const speak = useCallback((next: string | (() => Beat), wait = 700) => {
    clear(); setBreath(null); setGround(false); setList(false); setReady(false); setNow(null); setTalking(false);
    const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, still ? 0 : ms)); };
    later(wait, () => {
      const b = typeof next === 'string' ? beat(next, latest.current, on, Date.now(), name) : next(), long = b.still ? 0 : b.say.join(' ').split(' ').length * WORD * 1000 + 450;
      // Which lines she used, so she words it differently next time.
      if (b.used.length) void updateSettings({ care: spoke(latest.current.settings, b.used) }).catch(() => {});
      setSent(''); setPicked(''); setNow({ n: ++turn.current, b }); setTalking(!still && !b.still); later(long, () => { setTalking(false); setReady(true); });
    });
  }, [on, name, still]); // eslint-disable-line react-hooks/exhaustive-deps
  const [breath, setBreath] = useBreath(() => speak('breathed'));
  useEffect(() => { speak(start, 900); return clear; }, [start, speak]);

  /** When the AI can't answer: her own answer if she has one, and otherwise she says so plainly. */
  const instead = (words: string) => { const b = reply(words, latest.current, on, undefined, earlier.current); return b.unknown ? resting() : b; };
  /** Asks the AI, through our own server. Its sentences are checked by the server before they come here. */
  const askAi = async (words: string, own?: Beat) => {
    clear(); setNow(null); setReady(false); setList(false); setSent(''); setPicked(''); setLive('');
    const stop = new AbortController(); asking.current = stop; let text = '';
    const t0 = performance.now(), context = buildContext(latest.current, on, words), signs = [...recordedSigns(latest.current, on), ...earlier.current], turns = [...history.current, { role: 'user' as const, content: words }].slice(-7);
    const tell = (b: Beat) => { asking.current = null; speak(() => b, 0); };
    await talkTo(turns, context, signs, performance.now() - t0, (e) => {
      if (e.t === 'text') { text += `${text ? ' ' : ''}${e.v.trim()}`; setLive(text); }
      else if (e.t === 'replace') { text = e.v; setLive(text); }
      else if (e.t === 'flag') { const b = warn(e.text, e.calls.map(([n, l]) => KNOWN[n] ?? [`tel:${n}`, l]), e.calm); if (!e.calm) danger.current = b; tell(b); }
      else if (e.t === 'done') { if (text) history.current = [...turns, { role: 'assistant' as const, content: text }].slice(-6); aiSpoke.current = !!text; tell(text ? aiSaid(text, own) : instead(words)); }
      else tell(instead(words));
    }, stop.signal);
  };
  const write = (words: string) => { const about = now?.b.about; earlier.current = carryOver(words, earlier.current); const b = reply(words, latest.current, on, about, earlier.current); if (b.danger) danger.current = b; else if (danger.current && (b.unknown || DOUBT.test(words))) return answer(words, stands(danger.current)); // An answer to something the AI asked goes back to it, unless it's a fact she knows for certain.
    const follows = aiSpoke.current && !b.calls && !EXACT.test(words), wants = aiChoice() === 'on' ? b.unknown || b.teach || b.chat || follows : b.unknown || b.teach;
    if (wants && aiChoice() !== 'off') return void helper().then((h) => (h === 'no' ? answer(words, b) : h === 'resting' ? answer(words, instead(words)) : aiChoice() === 'on' ? askAi(words, b) : answer(words, mayAsk(words))));
    answer(words, b); };
  const answer = (words: string, b: Beat) => { aiSpoke.current = false; if (!b.calls && !b.unknown && !b.picks.some((p) => 'ai' in p.step)) history.current = [...history.current, { role: 'user' as const, content: words }, { role: 'assistant' as const, content: b.say.join(' ') }].slice(-6); setSent(b.calls ? '' : words); speak(() => b, b.calls ? 0 : 1000); };
  const send = (e: FormEvent) => { e.preventDefault(); const words = text.trim(); if (!words) return; voice.stop(); setText(''); field.current?.blur(); setTyping(false); write(words); };
  const save = (patch: Partial<Settings>) => run(() => updateSettings(patch)), remember = (care: ReturnType<typeof choose>) => save({ care });
  const checkIn = async (answers: Parameters<typeof addToDraft>[2]) => { if (!(await addToDraft(on, nowTime(), answers))) toast('You have an unfinished check-in. Finish that one first.'); onClose(); navigate('/check-in'); };
  const pick = async (p: Pick) => {
    const s = p.step, set = latest.current.settings; if (picked) return;
    flushSync(() => setPicked(p.label)); // so that the leaving answers know which one flies to her
    if ('to' in s) return speak(s.to);
    if ('write' in s) return write(s.write);
    if ('calm' in s) { setReady(false); setNow(null); return setGround(true); }
    if ('care' in s) {
      if (s.care === 'breathe') { const { waiting: _, ...c } = choose(set, on, 'breathe', Date.now()); await remember(c); setReady(false); setNow(null); return setBreath({ n: 1, way: 'in' }); } // asked straight after, not later
      await remember(choose(set, on, s.care, Date.now())); return speak(`care:${s.care}`);
    }
    if ('helped' in s) { const asks = s.yes && mayRemember(set) === null; await remember(answered(set, on, s.helped, s.yes)); return speak(`${asks ? 'ask' : s.yes ? 'yes' : 'no'}:${s.helped}`); }
    if ('remember' in s) { await save(s.yes ? { memory: true, care: answered({ ...set, memory: true }, on, s.remember, true) } : { memory: false, care: forgetHelped(set) }); return speak(s.yes ? 'kept' : 'unkept'); }
    if ('prepare' in s) { await remember({ ...(set.care ?? { helped: {} }), ready: s.prepare }); return speak('prepared'); }
    if ('test' in s) { const { test: _, ...c } = set.care ?? { helped: {} }; await remember(s.test ? { ...c, test: { ...s.test, log: [] } } : c); return speak(s.test ? 'testing' : 'stopped'); }
    if ('mark' in s) return speak((await run(() => saveFile('hermoon-reminder.ics', calendarFile([{ id: 'ready', from: s.mark, time: '09:00' }]), 'text/calendar'))) ? 'marked' : 'ready');
    if ('ai' in s) { setAiChoice(s.ai); return s.ai === 'on' ? void askAi(s.ask) : speak(() => reply(s.ask, latest.current, on)); }
    if ('feel' in s) return checkIn(s.feel);
    if ('daily' in s) {
      const p = predict(data, on), next = p ? (p.late ? p.periods.slice(1) : p.periods).slice(0, 3).map((x) => x.from) : [];
      const ok = await run(() => saveFile('hermoon-reminders.ics', reminderFile(next, (d) => addDays(d, 1), new Date(), { from: on, hour: s.daily }), 'text/calendar'));
      return speak(ok ? `set:${s.daily}` : 'daily');
    }
    if ('act' in s) {
      const a = s.act; if (a.do === 'check-in') return checkIn(a.answers);
      onClose(); if (a.do === 'period') { if (Object.keys(a.value).length) onDraft(a.value); else onPeriod(); } else if (a.to.includes('show=forecast')) onForecast(); else navigate(a.to);
      return;
    }
    onClose(); if (s.open === 'forecast') onForecast(); else if (s.open === 'period') onPeriod(); else if (s.open === 'comfort') navigate('/comfort');
  };

  const todo = reminders(data, on, new Date().getHours()), left = todo.filter((r) => !r.done).length, say = now?.b.say ?? [], size = say.join('').length, calls = now?.b.calls;
  let word = 0;
  const line = 'inline-flex min-h-11 whitespace-nowrap items-center gap-1.5 font-semibold';
  return <div className="flex h-full flex-col px-5 pt-[max(.75rem,env(safe-area-inset-top))] pb-[max(.75rem,env(safe-area-inset-bottom))]">
    <Petals count={7} up edges />
    <div className="relative z-10 flex items-center justify-between"><h2 className="text-[1.75rem]">Lutéa</h2><button type="button" onClick={onClose} aria-label="Close" className="key grid size-11 place-items-center rounded-full"><X size={20} /></button></div>
    <Womb look={breath ? 'calm' : now?.b.look ?? 'happy'} talking={talking} breath={breath?.way ?? null} small={typing || !!calls || size > 260 || (live?.length ?? 0) > 260} />
    <div className="relative flex min-h-0 flex-1 flex-col items-center overflow-y-auto overscroll-contain pt-3 text-center [scrollbar-width:none]">
      <AnimatePresence mode="wait">
        {list ? <motion.section key="list" aria-label="Today’s reminders" initial={still ? false : { opacity: 0, y: -40, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -30, scale: 0.8 }} transition={{ type: 'spring', stiffness: 120, damping: 15 }} className="my-auto w-full max-w-80 text-left">
          <h3 className="text-center text-2xl">Today</h3>
          <ul className="mt-1 divide-y divide-line">{todo.map((r) => <li key={r.id}>
            {r.go && !r.done ? <button type="button" onClick={() => { onClose(); if (r.go === 'period') onPeriod(); else navigate('/check-in'); }} className="flex min-h-12 w-full items-center gap-3 text-left font-semibold"><Tick on={false} /><span className="flex-1">{r.text}</span><ChevronRight size={18} aria-hidden /></button>
              : <button type="button" role="checkbox" aria-checked={r.done} disabled={!!r.go} onClick={() => void remember(tick(data.settings, on, r.id))} className="flex min-h-12 w-full items-center gap-3 text-left font-semibold"><Tick on={r.done} /><span className={cx('flex-1', r.done && 'line-through opacity-70')}>{r.text}</span></button>}
          </li>)}</ul>
          <button type="button" onClick={() => { onClose(); onMeaning(); }} className={cx(line, 'mt-2')}>What today means<ChevronRight size={18} aria-hidden /></button>
        </motion.section>
        : breath ? <motion.div key="breath" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="my-auto">
          <BreathWords breath={breath} onStop={() => speak('breathed')} />
        </motion.div>
        : ground ? <motion.div key="ground" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="my-auto w-full"><Grounding onDone={() => speak('grounded')} /></motion.div>
        : live !== null ? <p key="live" aria-live="polite" aria-busy className="my-auto max-w-[22rem] font-display text-[1.3rem] leading-snug text-pretty [@media(max-height:720px)]:text-[1.1rem]">{live || <span className="text-soft">Thinking…</span>}</p>
        : sent ? <motion.p key="sent" initial={still ? false : { opacity: 0, y: 160 }} animate={still ? {} : { opacity: [0, 1, 0], y: [160, 60, -60], scale: [1, 0.9, 0.3] }} transition={{ duration: 1, ease: 'easeIn' }} exit={{ opacity: 0, transition: { duration: 0 } }} className="line-clamp-2 max-w-72 font-semibold break-words">{sent}</motion.p>
        : now && <motion.div key={now.n} exit={{ opacity: 0, transition: { duration: 0.25, delay: 0.4 } }} className="my-auto flex w-full flex-col items-center">
          {/* Each word leaves her, rises a little too far, and settles. When it's over, they all drift up and away. */}
          <motion.div aria-live="polite" exit={still ? {} : { y: -70, scale: 0.86 }} transition={{ duration: 0.55, ease: 'easeIn' }} className={cx('max-w-[22rem] space-y-1.5 font-display leading-[1.18]', size > 260 ? 'text-[1.15rem] leading-snug [@media(max-height:720px)]:text-[1.05rem]' : size > 150 ? 'text-[1.3rem] [@media(max-height:720px)]:text-[1.15rem]' : size > 80 ? 'text-[1.5rem] [@media(max-height:720px)]:text-[1.3rem]' : 'text-[1.9rem] [@media(max-height:720px)]:text-[1.5rem]')}>
            {say.map((s) => <p key={s} className={size > 260 ? 'text-pretty' : 'text-balance'}>{s.split(' ').map((w, i) => { const at = word++; return <span key={i}>{i ? ' ' : ''}<motion.span className="inline-block" initial={still || calls || now.b.still ? false : { opacity: 0, y: -64, x: at % 2 ? 16 : -16, scale: 0.3, rotate: at % 2 ? 24 : -24 }} animate={{ opacity: 1, y: 0, x: 0, scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 85, damping: 11, delay: at * WORD, opacity: { duration: 0.3, delay: at * WORD } }}>{w}</motion.span></span>; })}</p>)}
          </motion.div>
          {ready && now.b.letter && <Letter text={now.b.letter} onSent={() => speak('told')} />}
          {ready && <div className="order-2 mt-5 flex max-w-[23rem] flex-wrap justify-center gap-x-2.5 gap-y-3 pb-3 [@media(max-height:720px)]:mt-3 [@media(max-height:720px)]:gap-x-2 [@media(max-height:720px)]:gap-y-2">
            {now.b.picks.map((p, i) => <motion.div key={p.label} initial={still ? false : { opacity: 0, x: i % 2 ? 90 : -90, y: 50, scale: 0.5 }} animate={{ opacity: 1, x: 0, y: 0, scale: 1 }} exit={still ? {} : p.label === picked ? { y: -260, scale: 0.2, transition: { duration: 0.6, ease: [0.5, 0, 0.3, 1] } } : { y: 50, scale: 0.7, opacity: 0, transition: { duration: 0.28 } }} transition={{ type: 'spring', stiffness: 90, damping: 13, delay: picked ? 0 : i * 0.08 }}>
              <div className="adrift" style={{ animationDelay: `${i * -0.9}s` }}>{p.href ? <a href={p.href} onClick={() => void pick(p)} className={cx(KEY, 'inline-flex items-center gap-2')}><Phone size={17} aria-hidden />{p.label}</a> : <button type="button" onClick={() => void pick(p)} className={KEY}>{p.label}</button>}</div>
            </motion.div>)}
          </div>}
          {/* Numbers for a person in danger never wait for her words or an animation. */}
          {calls ? <ul aria-label="Real people to talk to" className="order-1 mt-4 grid w-full max-w-[21rem] grid-cols-2 gap-2.5">{calls.map(([href, label, note]) => <li key={href} className="last:odd:col-span-2"><a href={href} className="key key-main flex min-h-15 items-center justify-center gap-2 rounded-3xl px-2 text-left leading-tight font-semibold">{href.startsWith('sms') ? <MessageSquare size={17} aria-hidden /> : <Phone size={17} aria-hidden className="shrink-0" />}<span>{label}{note && <span className="block text-sm font-normal">{note}</span>}</span></a></li>)}</ul>
            : now.b.call && <p className="order-3 flex flex-wrap items-center justify-center gap-x-4 pb-2 text-[0.95rem]">{[SAMARITANS, NHS111].map(([href, label, note]) => <a key={href} href={href} className={cx(line, 'underline underline-offset-4')}><Phone size={16} aria-hidden />{label}{note && ` ${note}`}</a>)}</p>}
        </motion.div>}
      </AnimatePresence>
    </div>
    {!breath && !ground && <div className="relative z-10 pt-1">
      <form onSubmit={send} className="flex items-center gap-2"><input ref={field} aria-label="Write to her" placeholder={voice.on ? 'I’m listening…' : 'Write to her'} value={text} maxLength={300} autoComplete="off" enterKeyHint="send" onChange={(e) => { voice.stop(); setText(e.target.value); }} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} className="min-h-11 min-w-0 flex-1 rounded-full border border-edge bg-transparent px-4 text-base placeholder:text-soft" />
        {canSpeak() && <Mic voice={voice} text={text} />}
        {text.trim() && <button type="submit" aria-label="Send" onPointerDown={(e) => e.preventDefault()} className="key key-main grid size-11 shrink-0 place-items-center rounded-full"><ArrowUp size={20} /></button>}</form>
      <p role="status" className={voice.note ? 'pt-2 text-center text-sm font-semibold' : 'sr-only'}>{voice.note}</p>
      {!typing && <div className="flex items-center justify-between gap-3">
        <button type="button" aria-expanded={list} onClick={() => setList(!list)} className={line}><ListChecks size={19} aria-hidden />{list ? 'Back to Lutéa' : 'Today’s list'}{!list && left > 0 && <span className="grid size-6 place-items-center rounded-full bg-accent text-sm text-on-accent"><span className="sr-only">, left: </span>{left}</span>}</button>
        <button type="button" data-power onClick={() => speak('powers', 300)} className={line}><HandHeart size={19} aria-hidden />Her powers</button>
      </div>}
    </div>}
  </div>;
}
const Tick = ({ on }: { on: boolean }) => <span aria-hidden className={cx('grid size-6 shrink-0 place-items-center rounded-full border-2', on ? 'border-accent bg-accent text-on-accent' : 'border-edge')}>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 15 }}><Check size={15} strokeWidth={3.2} /></motion.span>}</span>;

/** Her draft, on a sheet of paper. It goes out through the phone's own share menu, and nothing is kept here. */
function Letter({ text, onSent }: { text: string; onSent: () => void }) {
  const [t, setT] = useState(text), run = useAction(), toast = useToast();
  const send = () => run(async () => {
    if (navigator.share) { try { await navigator.share({ text: t }); return onSent(); } catch (e) { if ((e as Error).name === 'AbortError') return; } }
    await navigator.clipboard.writeText(t); toast('Copied. Paste it anywhere.'); onSent();
  });
  return <motion.div initial={{ opacity: 0, y: 60, rotate: -4 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 120, damping: 14 }} className="mt-4 w-full max-w-[22rem]">
    <textarea aria-label="Your message" rows={5} maxLength={600} value={t} onChange={(e) => setT(e.target.value)} className="input !rounded-3xl !p-4 text-left leading-relaxed [@media(max-height:620px)]:!p-3 [@media(max-height:620px)]:leading-snug" />
    <button type="button" disabled={!t.trim()} onClick={() => void send()} className="key key-main mt-2.5 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full font-semibold disabled:opacity-45"><ArrowUp size={19} aria-hidden />Send it</button>
  </motion.div>;
}
