import { today } from './dates';

export const NAME_MAX = 24, AGE_MIN = 8, AGE_MAX = 80;
const year = () => Number(today().slice(0, 4));
export const ageOf = (born?: number | null) => (born ? year() - born : null);
/** Null when it isn't an age this app could be for. */
export const bornFor = (age: string) => { const n = Number(age); return /^\d{1,3}$/.test(age.trim()) && n >= AGE_MIN && n <= AGE_MAX ? year() - n : null; };
export const tidyName = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
/** A long name is greeted by its first word, so it fits. */
export const shortName = (s: string) => (s.length > 12 ? s.split(' ')[0] : s);
