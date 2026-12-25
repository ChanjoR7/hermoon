import { Mic as Icon } from 'lucide-react';
import type { useVoice } from '../lib/voice';
import { cx } from './ui';

/** Tap to speak, tap again to stop. It beats gently while it listens. */
export function Mic({ voice, text }: { voice: ReturnType<typeof useVoice>; text: string }) {
  return <button type="button" aria-label={voice.on ? 'Stop listening' : 'Speak instead of typing'} aria-pressed={voice.on} onPointerDown={(e) => e.preventDefault()} onClick={() => (voice.on ? voice.stop() : voice.start(text))} className={cx('key grid size-11 shrink-0 place-items-center rounded-full', voice.on && 'key-main listening')}><Icon size={20} aria-hidden /></button>;
}
