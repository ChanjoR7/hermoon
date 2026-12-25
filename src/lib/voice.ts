/**
 * Speaking instead of typing, with the browser's own speech recognition. It's free and needs no key. Where the browser can do it on the device, it does;
 * otherwise the browser maker (Apple or Google) turns the sound into text online. We never record, keep or receive the sound. Nothing is sent until the person sends it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

interface Heard { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Listener { lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void; abort(): void }
type Maker = { new (): Listener; available?(o: { langs: string[]; processLocally: boolean }): Promise<string> };
const maker = (): Maker | undefined => { const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker }; return w.SpeechRecognition ?? w.webkitSpeechRecognition; };
/** False in browsers that can't, such as Firefox, so no dead button is shown. */
export const canSpeak = () => typeof window !== 'undefined' && !!maker();

/** What was already written, then what was said, with one space between and never too long. */
export function join(before: string, said: string, max: number): string {
  const words = said.replace(/\s+/g, ' ').trim(); if (!words) return before.slice(0, max);
  return `${before}${before && !/\s$/.test(before) ? ' ' : ''}${words}`.slice(0, max);
}
/** null when there's nothing to tell them, such as a pause or their own stop. */
export const sayTrouble = (error: string): string | null => error === 'aborted' ? null : error === 'no-speech' ? 'I didn’t hear anything. Try again?' : error === 'not-allowed' ? 'The microphone is off for Hermoon. You can allow it in your browser’s settings.' : error === 'network' ? 'Voice typing needs the internet.' : 'Voice typing isn’t available here. Try the microphone on your keyboard.';

const LANG = () => navigator.language || 'en-GB';
let local = false;
/** Asked early, so that a tap can start listening at once: phones only allow that straight after a tap. */
const askLocal = () => { void maker()?.available?.({ langs: [LANG()], processLocally: true }).then((a) => { local = a === 'available'; }).catch(() => {}); };

export function useVoice(max: number, onText: (text: string) => void) {
  const [on, setOn] = useState(false), [note, setNote] = useState(''), ear = useRef<Listener | null>(null), tell = useRef(onText); tell.current = onText;
  /** Drops it at once, so late words can't land in a box that was sent or changed. */
  const stop = useCallback(() => { const e = ear.current; ear.current = null; if (e) { e.onresult = e.onerror = e.onend = null; try { e.abort(); } catch { /* already over */ } } setOn(false); setNote(''); }, []);
  useEffect(() => { if (canSpeak()) askLocal(); const away = () => { if (document.hidden) stop(); }; document.addEventListener('visibilitychange', away); return () => { document.removeEventListener('visibilitychange', away); stop(); }; }, [stop]);
  const start = (before: string) => {
    const M = maker(); if (!M) return; stop(); const e = new M(); ear.current = e;
    e.lang = LANG(); e.interimResults = true; e.continuous = false; if (local) e.processLocally = true;
    e.onresult = (r) => tell.current(join(before, Array.from(r.results, (x) => x[0].transcript).join(' '), max));
    e.onerror = (x) => { setNote(sayTrouble(x.error) ?? ''); };
    e.onend = () => { if (ear.current === e) ear.current = null; setOn(false); };
    try { e.start(); setOn(true); } catch { ear.current = null; setNote(sayTrouble('')!); }
  };
  return { on, note, start, stop };
}
