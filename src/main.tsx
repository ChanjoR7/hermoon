import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import './index.css';
import App from './App';
import { LockGate } from './components/Lock';
import { ErrorBoundary, ToastProvider } from './components/ui';
import { applyTheme, currentTheme } from './lib/theme';
import { keepSaved } from './lib/account';
import { startLenses } from './lib/lens';
import { startSounds } from './lib/sound';
import { IS_PHONE_BUILD } from './lib/install';

applyTheme(currentTheme());
// iOS only shows pressed states once something listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });
if (IS_PHONE_BUILD) navigator.serviceWorker?.register('./sw.js').catch(console.error);
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary><HashRouter><ToastProvider><LockGate><App /></LockGate></ToastProvider></HashRouter></ErrorBoundary>
    </MotionConfig>
  </StrictMode>,
);
startLenses();
startSounds();
keepSaved();
