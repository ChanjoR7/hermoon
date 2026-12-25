import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { useLiveQuery } from 'dexie-react-hooks';
import { Delete } from 'lucide-react';
import { db, deleteEverything } from '../db/db';
import { logout } from '../lib/account';
import { clearPin, isLocked, setPin, tryPin, waitLeft } from '../lib/lock';
import { play } from '../lib/sound';
import { Logo } from './Logo';
import { Button, ConfirmModal, cx, Modal, useToast } from './ui';

const AWAY = 60_000; // back within a minute, and it stays open

/** Four dots and a number pad. `onPin` says whether the number was right. */
function Pad({ onPin, off }: { onPin: (pin: string) => Promise<boolean>; off?: boolean }) {
  const [pin, setPinText] = useState(''), [bad, setBad] = useState(0), busy = useRef(false);
  const press = async (d: string) => {
    if (busy.current || off) return;
    const next = (pin + d).slice(0, 4); play('step', Number(d)); setPinText(next);
    if (next.length < 4) return;
    busy.current = true; const right = await onPin(next); busy.current = false; setPinText('');
    if (!right) { setBad((n) => n + 1); play('oops'); }
  };
  const act = useRef(press); act.current = press;
  useEffect(() => { const f = (e: KeyboardEvent) => { if (/^\d$/.test(e.key)) void act.current(e.key); else if (e.key === 'Backspace') setPinText((p) => p.slice(0, -1)); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  const key = 'key grid size-18 place-items-center rounded-full font-display text-3xl max-[350px]:size-15 [@media(max-height:620px)]:size-14';
  return <div className="grid justify-items-center">
    <motion.div key={bad} role="img" aria-label={`${pin.length} of 4 numbers`} animate={bad ? { x: [0, -12, 11, -8, 5, 0] } : undefined} transition={{ duration: 0.45 }} className="flex gap-4">{[0, 1, 2, 3].map((i) => <motion.span key={i} animate={{ scale: i < pin.length ? 1.15 : 1 }} className={cx('size-4 rounded-full border-2 border-accent', i < pin.length && 'bg-accent')} />)}</motion.div>
    <div data-sound="none" className={cx('mt-7 grid grid-cols-3 gap-x-6 gap-y-3', off && 'opacity-40')}>
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => void press(d)} className={key}>{d}</button>)}
      <span /><button type="button" onClick={() => void press('0')} className={key}>0</button>
      <button type="button" aria-label="Delete a number" onClick={() => setPinText((p) => p.slice(0, -1))} className="grid size-18 place-items-center rounded-full max-[350px]:size-15 [@media(max-height:620px)]:size-14"><Delete size={24} aria-hidden /></button>
    </div>
  </div>;
}

/** Stands in front of the whole app until the PIN is right. Nothing behind it is drawn. */
export function LockGate({ children }: { children: ReactNode }) {
  const [shut, setShut] = useState(isLocked), left = useRef(0), toast = useToast();
  const [wait, setWait] = useState(waitLeft), [forgot, setForgot] = useState(false), me = useLiveQuery(() => db.account.get('me'), []);
  useEffect(() => {
    const f = () => { if (document.hidden) left.current = Date.now(); else if (isLocked() && left.current && Date.now() - left.current > AWAY) setShut(true); document.documentElement.toggleAttribute('data-away', document.hidden && isLocked()); };
    document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useEffect(() => { if (!shut) return; const t = setInterval(() => setWait(waitLeft()), 500); return () => clearInterval(t); }, [shut]);
  if (!shut) return children;
  return <main className="mx-auto flex min-h-svh max-w-[30rem] flex-col items-center justify-center bg-bg px-5 py-6 text-center">
    <Logo className="mb-7 h-11 w-auto" /><h1 className="mb-6 text-2xl" role="status">{wait ? `Try again in ${wait}s` : 'Enter your PIN'}</h1>
    <Pad off={!!wait} onPin={async (p) => { const ok = await tryPin(p); if (ok) { play('bloom'); left.current = 0; setShut(false); } else setWait(waitLeft()); return ok; }} />
    <Button variant="ghost" className="mt-6" onClick={() => setForgot(true)}>Forgot it?</Button>
    <ConfirmModal open={forgot} onClose={() => setForgot(false)} title="Forgot your PIN?" text={me ? 'This logs you out here and removes the PIN. Log in again and your records come back.' : 'You have no account, so the only way in is to delete everything on this phone and start again. It can’t be undone.'} action={me ? 'log out' : 'delete everything'}
      onConfirm={async () => { if (me) await logout(); else await deleteEverything(); clearPin(); location.hash = '#/login'; setShut(false); toast('PIN removed'); }} />
  </main>;
}

/** Choosing a PIN: once, then again to be sure. */
export function PinModal({ open, onClose }: { open: boolean; onClose: (set: boolean) => void }) {
  const [first, setFirst] = useState<string | null>(null), toast = useToast();
  useEffect(() => { if (open) setFirst(null); }, [open]);
  return <Modal open={open} onClose={() => onClose(false)} title="PIN lock"><div className="pb-2 text-center"><p role="status" className="mb-6 text-lg">{first ? 'Once more' : 'Choose 4 numbers'}</p>
    <Pad key={first ? 'again' : 'first'} onPin={async (p) => { if (!first) { setFirst(p); return true; } if (p !== first) { setFirst(null); toast('Those didn’t match. Start again.', true); return false; } await setPin(p); toast('PIN set'); onClose(true); return true; }} />
    <p className="mt-6 text-sm text-soft">Only for this phone. It keeps people from looking, but it doesn’t encrypt your records.</p></div></Modal>;
}
