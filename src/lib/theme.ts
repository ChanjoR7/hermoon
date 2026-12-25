import { useEffect, useState } from 'react';
export type Theme = 'light' | 'dark';
const KEY = 'fleur-theme';
const system = () => matchMedia('(prefers-color-scheme: dark)');
const saved = (): Theme | null => { try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch { return null; } };
export const currentTheme = (): Theme => saved() ?? (system().matches ? 'dark' : 'light');
export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#16111d' : '#f6f2fa');
}
/** Follows the device until the person picks a side. */
export function useTheme() {
  const [theme, set] = useState(currentTheme);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => { const m = system(), f = () => set(currentTheme()); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return [theme, () => { const n = theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem(KEY, n); } catch { /* still switches for this visit */ } set(n); }] as const;
}
