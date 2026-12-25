import { useEffect, useId, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, CloudCheck, CloudOff, Copy, Download, LoaderCircle } from 'lucide-react';
import { saveFile } from '../db/backup';
import { db, UserError } from '../db/db';
import { askLogin, changeCode, changePassword, deleteAccount, devices, forget, logout, logoutOthers, sync, useSyncState, type Device } from '../lib/account';
import { relative, toISO, today } from '../lib/dates';
import { Button, buttonClass, cx, Modal, useAction, useToast } from './ui';
import { HoldButton } from './motion';

export function PasswordField({ label, value, onChange, fresh }: { label: string; value: string; onChange: (v: string) => void; fresh?: boolean }) {
  const id = useId(), [show, setShow] = useState(false);
  return <div><label htmlFor={id} className="mb-1.5 block font-semibold">{label}</label>
    <div className="flex gap-2"><input id={id} className="input" type={show ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={fresh ? 8 : 1} maxLength={200} value={value} onChange={(e) => onChange(e.target.value)} /><Button variant="ghost" aria-pressed={show} aria-label={`${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button></div>
    {fresh && <p className="mt-1.5 text-sm text-soft">8 or more characters.</p>}</div>;
}
/** Runs a login step. What went wrong is written in the form itself, where a message at the bottom could be hidden. */
export function useStep() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const step = async (fn: () => Promise<unknown>) => {
    if (busy) return; setBusy(true); setError('');
    try { await fn(); } catch (e) { if (!(e instanceof UserError)) console.error(e); setError(e instanceof UserError ? e.message : 'Something went wrong. Nothing was changed.'); }
    finally { setBusy(false); }
  };
  return { busy, step, clear: () => setError(''), problem: error && <p role="alert" className="font-semibold text-accent-text">{error}</p> };
}

/** The recovery code, shown once. */
export function CodeCard({ code, name, onDone }: { code: string; name: string; onDone: () => void }) {
  const run = useAction(), toast = useToast(), [kept, setKept] = useState(false);
  return (
    <div className="space-y-4">
      <p>If you forget your password, this code is the only way back in. We can’t see it or send it again.</p>
      <p aria-label="Recovery code" className="rounded-2xl border border-edge bg-surface px-2 py-4 text-center font-mono text-[clamp(0.95rem,4.4vw,1.2rem)] font-semibold whitespace-nowrap select-all">{code}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="soft" onClick={() => run(async () => { try { await navigator.clipboard.writeText(code); } catch { throw new UserError('Couldn’t copy. Press and hold the code instead.'); } toast('Copied'); })}><Copy size={17} aria-hidden />Copy</Button>
        <Button variant="soft" onClick={() => run(() => saveFile('hermoon-recovery-code.txt', `Hermoon recovery code\n\nUsername: ${name}\nCode: ${code}\n\nKeep this private. With it, anyone can open your account.\n`, 'text/plain'))}><Download size={17} aria-hidden />Save</Button>
      </div>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-6 shrink-0 accent-(--accent)" checked={kept} onChange={(e) => setKept(e.target.checked)} />I’ve kept it somewhere safe</label>
      <Button className="min-h-14 w-full !text-lg disabled:opacity-45" disabled={!kept} onClick={onDone}>Done</Button>
    </div>
  );
}

const SAYS = { idle: 'Saving…', saving: 'Saving…', saved: 'Saved to your account', offline: 'Not saved to your account yet. It will try again.', login: 'Log in again to keep saving.' };
type Sheet = 'menu' | 'password' | 'code' | 'devices' | 'delete';
const TITLES: Record<Sheet, string> = { menu: 'Your account', password: 'Change password', code: 'Recovery code', devices: 'Devices', delete: 'Delete account' };

export function AccountCard() {
  const me = useLiveQuery(() => db.account.get('me').then((a) => a ?? null), []), state = useSyncState(), run = useAction(), go = useNavigate();
  const [sheet, setSheet] = useState<Sheet | null>(null), [busy, setBusy] = useState(false);
  if (me === undefined) return <div className="card h-40" />;
  const Icon = state === 'saved' ? CloudCheck : state === 'offline' || state === 'login' ? CloudOff : LoaderCircle, close = () => setSheet(null);
  return (
    <section className="card p-4">
      <h2 className="text-2xl">{me ? <span className="break-words">{me.name}</span> : 'Account'}</h2>
      {me ? <>
        <p role="status" className="mt-1 flex items-center gap-2 text-soft"><Icon size={18} aria-hidden className="shrink-0" />{SAYS[state]}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {state === 'login' ? <><Link to="/login" className={buttonClass()}>Log in again</Link><Button variant="ghost" onClick={() => run(forget)}>Stop using it here</Button></>
            : <>{state === 'offline' && <Button onClick={() => void sync()}>Try now</Button>}<Button variant="soft" onClick={() => setSheet('menu')}>Manage</Button><Button variant="ghost" disabled={busy} onClick={async () => { setBusy(true); const out = await run(logout, 'Logged out'); setBusy(false); if (out) { askLogin(true); go('/login'); } }}>Log out</Button></>}
        </div>
      </> : <>
        <p className="mt-1 text-soft">Saves your records, so you can always log in and get them back.</p>
        <div className="mt-4 grid grid-cols-2 gap-2"><Link to="/login?new" className={cx(buttonClass(), '!min-h-13')}>Sign up</Link><Link to="/login" className={cx(buttonClass('soft'), '!min-h-13')}>Log in</Link></div>
      </>}
      <Modal open={!!sheet} onClose={close} title={sheet ? TITLES[sheet] : ''}>
        {sheet === 'menu' && <ul className="divide-y divide-line">{([['password', 'Change password'], ['code', 'New recovery code'], ['devices', 'Devices'], ['delete', 'Delete account']] as [Sheet, string][]).map(([k, t]) => <li key={k}><button type="button" onClick={() => setSheet(k)} className="flex min-h-14 w-full items-center justify-between text-left text-lg font-semibold active:opacity-60">{t}<ChevronRight size={19} aria-hidden className="text-soft" /></button></li>)}</ul>}
        {sheet === 'password' && <ChangePassword onDone={close} />}
        {sheet === 'code' && <NewCode name={me?.name ?? ''} onDone={close} />}
        {sheet === 'devices' && <Devices />}
        {sheet === 'delete' && <DeleteAccount onDone={() => { close(); askLogin(true); go('/login'); }} />}
      </Modal>
    </section>
  );
}

const Form = ({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) => <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;
function ChangePassword({ onDone }: { onDone: () => void }) {
  const [old, setOld] = useState(''), [next, setNext] = useState(''), { busy, step, problem } = useStep(), toast = useToast();
  return <Form onSubmit={() => step(async () => { await changePassword(old, next); toast('Password changed'); onDone(); })}>
    <PasswordField label="Current password" value={old} onChange={setOld} /><PasswordField label="New password" fresh value={next} onChange={setNext} />
    <p className="text-sm text-soft">Your other devices will be logged out.</p>{problem}
    <Button type="submit" className="min-h-14 w-full !text-lg" disabled={busy}>{busy ? 'One moment…' : 'Change password'}</Button>
  </Form>;
}
function NewCode({ name, onDone }: { name: string; onDone: () => void }) {
  const [password, setPassword] = useState(''), [code, setCode] = useState(''), { busy, step, problem } = useStep();
  if (code) return <CodeCard code={code} name={name} onDone={onDone} />;
  return <Form onSubmit={() => step(async () => setCode(await changeCode(password)))}>
    <p>Makes a new code for a forgotten password. The old one stops working.</p><PasswordField label="Password" value={password} onChange={setPassword} />{problem}
    <Button type="submit" className="min-h-14 w-full !text-lg" disabled={busy}>{busy ? 'One moment…' : 'Show my new code'}</Button>
  </Form>;
}
function Devices() {
  const [list, setList] = useState<Device[] | null>(null), { busy, step, problem } = useStep(), toast = useToast();
  useEffect(() => { void step(async () => setList(await devices())); }, []);
  return <div className="space-y-4">{problem}
    {list ? <ul className="divide-y divide-line">{list.map((d, i) => <li key={i} className="flex min-h-14 items-center justify-between gap-3"><span className="font-semibold">{d.name}</span><span className="text-soft">{d.here ? 'This one' : relative(toISO(new Date(d.seen)), today())}</span></li>)}</ul> : !problem && <div className="skeleton h-14" />}
    {list && list.length > 1 && <Button variant="soft" className="min-h-13 w-full" disabled={busy} onClick={() => step(async () => { await logoutOthers(); setList(await devices()); toast('Logged out everywhere else'); })}>Log out everywhere else</Button>}
  </div>;
}
function DeleteAccount({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState(''), { step, problem } = useStep();
  return <Form onSubmit={() => {}}>
    <p>The saved copy is deleted for good. The records on this device stay.</p><PasswordField label="Password" value={password} onChange={setPassword} />{problem}
    <div className="text-center"><HoldButton label="delete" onConfirm={() => step(async () => { if (!password) throw new UserError('Type your password first.'); await deleteAccount(password); onDone(); })} /></div>
  </Form>;
}
