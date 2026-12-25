import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CodeCard, PasswordField, useStep } from '../components/Account';
import { Logo } from '../components/Logo';
import { Moon, NightLake, useMoon } from '../components/Moon';
import { Tabs } from '../components/motion';
import { Button, useToast } from '../components/ui';
import type { Account } from '../db/types';
import { askLogin, cleanName, join, login, resetPassword, useSyncState } from '../lib/account';
import { plural } from '../lib/dates';
import { useHealth } from '../lib/useHealth';

/** The first page. Log in, sign up, get back in with the recovery code, or carry on without an account. */
export default function LoginPage({ me }: { me: Account | null }) {
  const data = useHealth(), toast = useToast(), go = useNavigate(), [params] = useSearchParams(), sync = useSyncState();
  const [inside] = useState(!!me && sync !== 'login'), known = me && sync === 'login' ? me.name : undefined;
  const [mode, setMode] = useState<'login' | 'join' | 'forgot' | 'both' | 'code'>(params.has('new') ? 'join' : 'login');
  const [name, setName] = useState(known ?? ''), [password, setPassword] = useState(''), [code, setCode] = useState('');
  const { busy, step, problem, clear } = useStep(), [done, setDone] = useState(false);
  // The moon fills as the form does, and is only full once someone is in.
  const part = (s: string, enough: number) => Math.min(1, s.length / enough);
  const at = useMoon(done || mode === 'code' ? 1 : mode === 'both' ? 0.9 : mode === 'forgot' ? part(name, 6) * 0.25 + part(code, 20) * 0.35 + part(password, 10) * 0.3 : part(name, 6) * 0.42 + part(password, 10) * 0.48);
  if (inside) return <Navigate to="/" replace />;

  const move = (m: typeof mode) => { clear(); setMode(m); };
  const enter = () => { askLogin(false); go('/', { replace: true }); };
  const logIn = async (use?: 'add' | 'account') => { if ((await login(name, password, use)) === 'both') return move('both'); setDone(true); await new Promise((r) => setTimeout(r, 1300)); toast('Logged in'); enter(); };
  const submit = () => step(async () => {
    if (mode === 'join') { setCode(await join(name, password)); setMode('code'); }
    else { if (mode === 'forgot') await resetPassword(name, code, password); await logIn(); }
  });
  const title = { login: '', join: '', forgot: 'Forgot your password?', both: 'Keep what’s on this device?', code: 'Your recovery code' }[mode];
  return (
    <main className="night relative mx-auto flex min-h-svh flex-col px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <NightLake at={at} />
      <div className="grid min-h-28 [@media(max-height:700px)]:min-h-18 flex-1 basis-0 place-items-center"><Moon at={at} /></div>
      <h1 className="my-5 flex justify-center [@media(max-height:700px)]:my-3"><Logo intro className="w-[min(58vw,15rem)]" /></h1>
      <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 150, damping: 24, delay: 0.7 }}>
        {title && <h2 className="mb-3 text-2xl">{title}</h2>}
        {mode === 'code' ? <CodeCard code={code} name={cleanName(name)} onDone={enter} />
          : mode === 'both' ? <div className="space-y-3">
            <p>It has {plural(data.checkIns.length, 'check-in')} and {plural(data.periods.length, 'period')}.</p>{problem}
            <Button className="min-h-14 w-full" disabled={busy} onClick={() => step(() => logIn('add'))}>Add them to my account</Button>
            <Button variant="ghost" className="min-h-14 w-full" disabled={busy} onClick={() => step(() => logIn('account'))}>Delete them, use my account’s</Button>
          </div>
          : <form className="space-y-4 [@media(max-height:700px)]:space-y-2.5" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            {!known && mode !== 'forgot' && <Tabs id="login" label="Log in or sign up" tabs={[['login', 'Log in'], ['join', 'Sign up']]} value={mode} onChange={move} />}
            {mode !== 'forgot' && <motion.div key={`title-${mode}`} initial={{ opacity: 0, x: mode === 'join' ? 24 : -24 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }}>
              <h2 className="text-[1.9rem] leading-tight [@media(max-height:700px)]:text-2xl">{mode === 'join' ? 'Create an account' : 'Welcome back'}</h2>
              <p className="mt-0.5 text-soft">{mode === 'join' ? 'Just a username and a password.' : known ? 'Log in again to keep saving.' : 'Log in to see your records.'}</p>
            </motion.div>}
            <label className="block"><span className="mb-1.5 block font-semibold">Username</span><input className="input" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={3} maxLength={60} readOnly={!!known} value={name} onChange={(e) => setName(e.target.value)} /></label>
            {mode === 'forgot' && <label className="block"><span className="mb-1.5 block font-semibold">Recovery code</span><input className="input" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} required maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} /></label>}
            <PasswordField key={mode} label={mode === 'forgot' ? 'New password' : 'Password'} fresh={mode !== 'login'} value={password} onChange={setPassword} />
            {problem}
            <Button type="submit" className="min-h-14 w-full !text-lg" disabled={busy}>{busy ? 'One moment…' : { login: 'Log in', join: 'Create account', forgot: 'Save and log in' }[mode]}</Button>
            {!known && mode !== 'forgot' && <button type="button" onClick={() => move(mode === 'login' ? 'join' : 'login')} className="!my-1 min-h-11 w-full text-center [@media(max-height:700px)]:!my-0">
              {mode === 'login' ? 'Don’t have an account? ' : 'Already have an account? '}<span className="font-semibold underline underline-offset-4">{mode === 'login' ? 'Sign up' : 'Log in'}</span></button>}
            <div className="flex justify-center gap-2">
              {mode === 'login' && <Button variant="ghost" onClick={() => { setPassword(''); move('forgot'); }}>Forgot password?</Button>}
              {mode === 'forgot' ? <Button variant="ghost" onClick={() => { setPassword(''); setCode(''); move('login'); }}>Back</Button> : <Button variant="ghost" onClick={enter}>Not now</Button>}
            </div>
          </form>}
      </motion.div>
    </main>
  );
}
