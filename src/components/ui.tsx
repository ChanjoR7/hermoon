import { Component, createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { HoldButton } from './motion';
import { UserError } from '../db/db';
import { play } from '../lib/sound';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variant = 'primary' | 'soft' | 'ghost' | 'danger';
/** `primary` is the one red button on a page. The rest are plain keys, so they still look pressable. */
const VARIANT: Record<Variant, string> = { primary: 'key-main px-7', soft: 'px-5', ghost: 'px-5', danger: 'px-5' };
export const buttonClass = (v: Variant = 'primary') => cx('key inline-flex min-h-11 items-center justify-center gap-2 rounded-full py-2 text-base font-semibold whitespace-nowrap', VARIANT[v]);
export const Button = ({ variant = 'primary', className, ...p }: ComponentProps<'button'> & { variant?: Variant }) =>
  <button type="button" {...p} className={cx(buttonClass(variant), className)} />;

export const Card = ({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) => (
  <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay, ease: [0.2, 0.8, 0.3, 1] }} className={cx('card p-5 ', className)}>{children}</motion.section>
);

export const PageHeader = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="mb-6 pt-2">
    <h1 className="text-[2.9rem] leading-none max-[350px]:text-[2.4rem]">{title}</h1>
    {children && <p className="mt-2 text-soft">{children}</p>}
  </header>
);

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-[30rem] overflow-y-auto overscroll-contain rounded-t-3xl border border-b-0 border-line bg-surface p-0 text-ink">
      {open && <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="sticky top-0 z-10 mb-2 flex items-center justify-between gap-4 bg-surface pt-4 pb-3">
          <h2 id={id} className="text-2xl">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="key grid size-11 shrink-0 place-items-center rounded-full"><X size={20} /></button>
        </div>
        {children}
      </div>}
    </dialog>
  );
}

export function ConfirmModal({ open, onClose, title, text, action, onConfirm }: { open: boolean; onClose: () => void; title: string; text: string; action: string; onConfirm: () => Promise<unknown> }) {
  const run = useAction();
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <p className="text-soft">{text}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className="mr-3" onClick={onClose}>Cancel</Button>
        <HoldButton label={action} onConfirm={() => run(onConfirm).then((ok) => { if (ok) onClose(); })} />
      </div>
    </Modal>
  );
}

// ---------- toasts ----------
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ text: string; bad: boolean; key: number } | null>(null);
  const show = useCallback((text: string, bad = false) => { play(bad ? 'oops' : 'save'); setT({ text, bad, key: Date.now() }); }, []);
  useEffect(() => { if (t) { const x = setTimeout(() => setT(null), t.bad ? 8000 : 3500); return () => clearTimeout(x); } }, [t]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--nav)+0.5rem)] z-50 flex justify-center px-4">
        <AnimatePresence>{t && <motion.p key={t.key} initial={{ opacity: 0, y: 30, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} transition={{ type: 'spring', stiffness: 380, damping: 20 }} className={cx('flex max-w-md items-center gap-2 rounded-3xl px-5 py-3 text-sm font-medium ', t.bad ? 'bg-alarm text-white' : 'bg-ink text-bg')}>{!t.bad && <Check size={16} className="shrink-0" />}{t.text}</motion.p>}</AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

/** Runs a database action. Failures become a readable message, and success returns true. */
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn: () => Promise<unknown>, success?: string) => {
    try { await fn(); if (success) toast(success); return true; }
    catch (e) {
      if (!(e instanceof UserError)) console.error(e);
      toast(e instanceof UserError ? e.message : 'That couldn’t be saved, so nothing was changed. Check your browser allows storage and has free space.', true);
      return false;
    }
  }, [toast]);
}

export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return <div className="mx-auto max-w-md px-6 py-24 text-center"><h1 className="text-3xl">This page couldn’t load</h1><p className="mt-3 mb-6 text-soft">Your saved records haven’t been changed. Reloading usually fixes it.</p><Button onClick={() => location.reload()}>Reload</Button></div>;
  }
}
