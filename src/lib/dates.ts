/** Dates are plain local calendar days ("YYYY-MM-DD"), so time zones and clock changes can't shift a record. */
export type ISODate = string;

const pad = (n: number) => String(n).padStart(2, '0');
const utc = (d: ISODate) => {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
};

export const toISO = (d: Date): ISODate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): ISODate => toISO(new Date());
export const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

export const addDays = (d: ISODate, n: number): ISODate => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
/** Whole days from a to b (positive when b is later). */
export const diffDays = (a: ISODate, b: ISODate) => Math.round((utc(b) - utc(a)) / 864e5);

export const isISODate = (s: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;

const f = (o: Intl.DateTimeFormatOptions) => {
  const x = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...o });
  return (d: ISODate) => x.format(utc(d));
};
export const fmtLong = f({ day: 'numeric', month: 'long', year: 'numeric' });
export const fmtDay = f({ day: 'numeric', month: 'long' });
export const fmtShort = f({ day: 'numeric', month: 'short' });
export const fmtWeekday = f({ weekday: 'long', day: 'numeric', month: 'long' });

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
export const relative = (d: ISODate, from: ISODate) => {
  const n = diffDays(from, d);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
};
export const listText = (xs: string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
