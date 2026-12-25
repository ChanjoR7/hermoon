import type { ReactNode } from 'react';
import { Phone } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { replayGuide } from '../data/tour';
import type { Alert } from '../engine/safety';
import { Button, cx, Modal } from './ui';

const LEVEL = {
  emergency: { box: 'border-alarm bg-alarm text-white', label: 'Get help now', call: [['999', 'Call 999'], ['111', 'Call 111']] },
  urgent: { box: 'border-accent bg-tint text-ink', label: 'Get advice today', call: [['111', 'Call 111']] },
  advice: { box: 'border-line bg-tint2 text-ink', label: 'Worth checking', call: [] },
} as const;

export const Alerts = ({ alerts }: { alerts: Alert[] }) => (
  <div className="space-y-3" role={alerts.some((a) => a.level !== 'advice') ? 'alert' : undefined}>
    {alerts.map((a) => {
      const l = LEVEL[a.level];
      return (
        <div key={a.id} className={cx('rounded-2xl border p-5', l.box)}>
          <p className="text-sm font-semibold">{l.label}</p>
          <p className="mt-1.5 text-lg font-semibold">{a.title}</p>
          <p className="mt-1 max-w-prose">{a.text}</p>
          {l.call.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{l.call.map(([n, t]) => <a key={n} href={`tel:${n}`} className={cx('inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-semibold', a.level === 'emergency' ? 'bg-white text-alarm' : 'bg-accent text-on-accent')}><Phone size={16} aria-hidden />{t}</a>)}</div>}
        </div>
      );
    })}
  </div>
);

const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-t border-line pt-3"><h3 className="font-sans font-semibold">{title}</h3><p className="text-soft">{children}</p></section>;
const Call = ({ n }: { n: string }) => <a href={`tel:${n}`} className="font-display text-5xl text-accent-text underline decoration-1 underline-offset-8">{n}</a>;

export function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = useNavigate();
  return <Modal open={open} onClose={onClose} title="Get help">
    <div className="space-y-4">
      <div className="grid grid-cols-[5.5rem_1fr] items-start gap-4"><Call n="999" /><p><strong>Emergency, or go to A&amp;E.</strong> Severe or sudden tummy pain, fainting, severe dizziness, or pain that’s getting worse, or pain with dizziness, very heavy bleeding or shoulder-tip pain.</p></div>
      <div className="grid grid-cols-[5.5rem_1fr] items-start gap-4 border-t border-line pt-4"><Call n="111" /><p><strong>Same day.</strong> One-sided tummy pain, very heavy bleeding, period pain that painkillers don’t help, or you’re not sure.</p></div>
      <div className="grid grid-cols-[5.5rem_1fr] items-start gap-4 border-t border-line pt-4"><a href="tel:116123" className="font-display text-[1.7rem] leading-tight text-accent-text underline decoration-1 underline-offset-8">116 123</a><p><strong>Need to talk?</strong> Samaritans listen day and night, for free.</p></div>
      <Button className="min-h-13 w-full" onClick={() => { onClose(); go('/comfort'); }}>I’m having a hard day</Button>
      <p className="text-sm text-soft">UK numbers. Anywhere else, call your local emergency number.</p>
      <Button variant="soft" className="min-h-13 w-full" onClick={() => { onClose(); go('/'); replayGuide(); }}>Show me how Hermoon works</Button>
      <Block title="What’s usual?">A period lasts 2 to 7 days, and comes every 21 to 35 days. Yours may differ a little each month.</Block>
      <Block title="When should I see a GP?">You miss 3 periods in a row, bleed for more than 7 days, bleed between periods or after sex, or your periods change or stop you living normally.</Block>
      <Block title="Discharge with a strong smell, itching, burning or pelvic pain?">See a sexual health clinic, GP or pharmacist.</Block>
      <Block title="How are dates worked out?">From your own recorded cycles. Ovulation is usually 10 to 16 days before a period, and sperm can live up to 7 days. These are estimates, not birth control.</Block>
      <p className="border-t border-line pt-3 text-sm text-soft">General information, not a diagnosis.</p>
    </div>
  </Modal>;
}
