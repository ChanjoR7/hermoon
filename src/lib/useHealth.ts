import { createContext, useContext, useEffect, useState } from 'react';
import type { HealthData } from '../db/types';
import { today } from './dates';

export const HealthContext = createContext<HealthData | null>(null);
export const useHealth = () => useContext(HealthContext)!;

/** Today's date, kept right if the page stays open past midnight. */
export function useToday() {
  const [d, set] = useState(today);
  useEffect(() => {
    const check = () => set(today());
    const t = setInterval(check, 30_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  return d;
}
