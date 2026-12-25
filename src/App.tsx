import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarDays, ChartColumn, Clock, Flower2, Settings, SmilePlus } from 'lucide-react';
import { db, loadHealthData } from './db/db';
import type { HealthData } from './db/types';
import { HealthContext } from './lib/useHealth';
import { HelpModal } from './components/Guidance';
import { DailyPeriod } from './components/RecordForms';
import { Logo } from './components/Logo';
import { Scene } from './components/Scene';
import { ThemeToggle } from './components/motion';
import { Button, buttonClass, cx, ErrorBoundary } from './components/ui';
import Dashboard from './pages/Dashboard';
import CheckInPage from './pages/CheckInPage';
import Timeline from './pages/Timeline';
import CalendarPage from './pages/CalendarPage';
import SettingsPage from './pages/SettingsPage';
import ComfortPage from './pages/ComfortPage';
import LoginPage from './pages/LoginPage';
import { shouldAskLogin } from './lib/account';
import { Tour } from './components/Tour';
import { IS_PHONE_BUILD } from './lib/install';
const Insights = lazy(() => import('./pages/Insights'));

const NAV = [['/', 'Today', Flower2], ['/calendar', 'Calendar', CalendarDays], ['/check-in', 'Check in', SmilePlus], ['/insights', 'Charts', ChartColumn], ['/timeline', 'History', Clock]] as const;

/** Same shape as the page it stands in for, so content fades in without anything moving. */
const Skeleton = () => (
  <div role="status" aria-label="Loading" className="space-y-5">
    <div className="skeleton mt-2 mb-8 h-12 w-56" />
    <div className="grid grid-cols-3 gap-5">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24" />)}</div>
    <div className="skeleton h-60" />
  </div>
);

export default function App() {
  const result = useLiveQuery(async (): Promise<HealthData | 'error'> => { try { return await loadHealthData(); } catch (e) { console.error(e); return 'error'; } }, []);
  const me = useLiveQuery(() => db.account.get('me').then((a) => a ?? null, () => null), []);
  const [help, setHelp] = useState(false);
  const { pathname, key } = useLocation();
  const open = pathname === '/' || pathname.startsWith('/check-in'); // these sit straight on the photo, without a card
  useEffect(() => { window.scrollTo(0, 0); const n = NAV.find(([to]) => to === pathname); document.title = n && n[0] !== '/' ? `${n[1]} · Hermoon` : pathname === '/login' ? 'Log in · Hermoon' : pathname === '/comfort' ? 'What helps me · Hermoon' : 'Hermoon'; }, [pathname]);

  const atLogin = pathname === '/login';
  if (result === 'error') return <div className="mx-auto max-w-md px-6 py-24 text-center"><h1 className="text-3xl">Your journal can’t open here</h1><p className="mt-3 mb-6 text-soft">This browser is blocking storage. Try a normal window, not a private one.</p><Button onClick={() => location.reload()}>Reload</Button></div>;

  // The login page stands alone: no menu until someone is in, or has said "Not now". The phone build has no server to log in to.
  if (pathname === '/' && me === null && !IS_PHONE_BUILD && shouldAskLogin()) return <Navigate to="/login" replace />;
  if (atLogin) return result && me !== undefined ? <HealthContext.Provider value={result}><LoginPage me={me} /></HealthContext.Provider> : <div className="night" />;
  const ready = result && (pathname !== '/' || me !== undefined);

  return (
    <>
      <Scene path={pathname} />
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-bg">Skip to content</a>
      <header className={cx('topbar z-20 flex w-full items-center justify-between px-4 max-[350px]:px-2.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3', pathname === '/' && 'absolute top-0')}>
        <Link to="/" className={cx('flex min-h-11 items-center transition-transform active:scale-95', /^\/(calendar|settings)/.test(pathname) && 'logo-white')}><Logo className="h-9 w-auto max-[390px]:h-8 max-[350px]:h-6" /></Link>
        <div className="flex items-center gap-1.5 max-[350px]:gap-1"><Button variant="ghost" aria-label="Help" className="!size-11 !p-0 !text-xl" onClick={() => setHelp(true)}>?</Button><Link to="/settings" aria-current={pathname === '/settings' ? 'page' : undefined} className={cx(buttonClass('ghost'), '!size-11 !p-0')} aria-label="Settings"><Settings size={20} aria-hidden /></Link><ThemeToggle /></div>
      </header>
      <main id="main" tabIndex={-1} className={cx('relative outline-none', open && pathname !== '/' && 'mx-2', pathname === '/' ? '' : pathname.startsWith('/check-in') ? 'pb-[calc(var(--nav)+0.35rem)]' : '', !open && 'pt-30 [@media(max-height:700px)]:pt-24')}>
        {/* The skeleton fades out on top while the page fades in underneath, so neither waits for the other. */}
        <AnimatePresence initial={false}>{!ready && <motion.div key="skeleton" exit={{ opacity: 0 }} transition={{ duration: 0.3 }} className={cx('pointer-events-none absolute inset-x-0 z-10', open ? 'top-0' : 'sheet top-30 [@media(max-height:700px)]:top-24')}>{!open && <Skeleton />}</motion.div>}</AnimatePresence>
        {ready && (
            <motion.div key={pathname} initial={{ opacity: 0, y: pathname === '/' ? 0 : 18 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 210, damping: 24 }} className={open ? undefined : 'sheet !pb-[calc(var(--nav)+1.5rem)]'}>
              <HealthContext.Provider value={result}>
                <ErrorBoundary key={pathname}>
                  <Suspense fallback={<Skeleton />}>
                    <Routes>
                      <Route path="/" element={<Dashboard />} />
                      <Route path="/check-in" element={<CheckInPage key={`new-${key}`} />} />
                      <Route path="/check-in/:id" element={<CheckInPage key={pathname} />} />
                      <Route path="/timeline" element={<Timeline />} />
                      <Route path="/insights" element={<Insights />} />
                      <Route path="/calendar" element={<CalendarPage />} />
                      <Route path="/comfort" element={<ComfortPage />} />
                      <Route path="/plan" element={<Navigate to="/calendar" replace />} />
                      <Route path="/settings" element={<SettingsPage />} />
                      <Route path="*" element={<div className="py-20 text-center"><h1 className="text-3xl">There’s no page here</h1><Link to="/" className="mt-4 inline-block text-accent-text underline">Go to Today</Link></div>} />
                    </Routes>
                  </Suspense>
                </ErrorBoundary>
              </HealthContext.Provider>
            </motion.div>
        )}
      </main>
      <nav aria-label="Main" className="tabbar glass fixed bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-1/2 z-30 grid w-[min(100%-1rem,29rem)] -translate-x-1/2 grid-cols-5 gap-1 rounded-full p-1.5">
        {NAV.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cx('drop relative grid h-15 min-w-0 place-content-center justify-items-center gap-0.5 rounded-full text-xs font-semibold whitespace-nowrap', isActive && 'drop-on')}>
            {({ isActive }) => <>{isActive && <motion.span layoutId="nav" className="drop-lens absolute inset-0 rounded-full" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<Icon size={21} aria-hidden className="relative" /><span className="relative">{label}</span></>}
          </NavLink>
        ))}
      </nav>
      {result && <HealthContext.Provider value={result}><DailyPeriod /></HealthContext.Provider>}
      <HelpModal open={help} onClose={() => setHelp(false)} />
      {result && <Tour path={pathname} name={result.settings.name || ''} />}
    </>
  );
}
