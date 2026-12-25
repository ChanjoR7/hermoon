import type { ISODate } from '../lib/dates';

export type DetailValue = string | string[] | number;
export interface CategoryAnswer {
  selected: string[];
  details: Record<string, DetailValue>;
}

/** One saved check-in. A day can have several. */
export interface CheckIn {
  id: string;
  date: ISODate;
  time: string;
  /** Keyed by category id. An absent category means "not recorded", never "no symptoms". */
  answers: Record<string, CategoryAnswer>;
  createdAt: number;
  updatedAt: number;
}

/** One flattened observation, rebuilt from its check-in on each save. Used for charts and lookups. */
export interface Observation {
  id: string;
  checkInId: string;
  date: ISODate;
  category: string;
  key: string;
  label: string;
  /** symptom: something noticed. clear: explicitly recorded as absent or normal. mood: a feeling. */
  kind: 'symptom' | 'clear' | 'mood';
  /** 1 mild, 2 moderate, 3 severe. Null when not given. */
  severity: number | null;
}

export type Flow = 'very-light' | 'light' | 'moderate' | 'heavy' | 'very-heavy';

/** Anything else noted about one day of a period. The ids match the bleeding questions in a check-in. */
export interface PeriodDay { pain?: 'none' | 'mild' | 'moderate' | 'severe'; colour?: 'bright-red' | 'dark-red' | 'brown' | 'pink'; clots?: 'none' | 'small' | 'medium' | 'large' }

/** A period the user has confirmed. Bleeding records never create one of these. */
export interface MenstrualEvent {
  id: string;
  startDate: ISODate;
  endDate: ISODate | null;
  source: 'history' | 'user';
  /** How heavy each day was, for the days it was noted. */
  flow?: Record<ISODate, Flow>;
  days?: Record<ISODate, PeriodDay>;
  /** The cycle that began with this period was unusual (illness, travel, a new pill), so predictions ignore it. */
  skip?: boolean;
}

/** From an older version. Nothing shows or uses these any more, but they are kept in place and in backups. */
export interface MedicationEvent {
  id: string;
  type: 'contraceptive-failure' | 'emergency-contraception';
  date: ISODate;
  time: string | null;
  label: string;
  doseMg: number | null;
  doseVerified: boolean;
  /** Vomiting within about three hours of taking it. "advised": a pharmacist has already been asked. */
  vomited: 'unknown' | 'no' | 'yes' | 'advised';
}

/** Free writing, separate from check-ins. Only its writer reads it: Lutéa, the patterns and the report never do. */
export interface JournalEntry { id: string; date: ISODate; time: string; text: string; createdAt: number; updatedAt: number }

/** Something that helps this person: a thing to do, music, food, someone to call, or words to remember. */
export type ComfortKind = 'do' | 'music' | 'food' | 'person' | 'words';
export interface Comfort { id: string; kind: ComfortKind; text: string; /** Only for a person. */ phone?: string; createdAt: number; updatedAt: number }

export interface Settings {
  id: 'app';
  /** What the person says is usual for them. Recorded cycles take over once there are two. */
  cycleLength: number | null;
  periodLength: number | null;
  /** Show fertile days. Turned off by anyone whose contraception stops ovulation, or who would rather not see them. */
  fertile: boolean;
  /** The first questions have been answered or skipped. */
  setup: boolean;
  /** What to call them. Empty when they'd rather not say, missing until asked. Never sent to the online helper. */
  name?: string | null;
  /** Year of birth, worked out from their age, so the age stays right later on. */
  born?: number | null;
  /** What the womb remembers: what helped, today's list, and what to ask about later. */
  care?: {
    helped: Record<string, { yes: number; no: number }>;
    plan?: { date: ISODate; items: string[]; done: string[] };
    waiting?: { id: string; date: ISODate; at: number };
    /** The last lines she said, so she doesn't repeat herself. */
    said?: string[];
    /** Comforts got ready for the hard days she saw coming. */
    ready?: { from: ISODate; to: ISODate; items: string[] };
    /** Two comforts being tried in turn against one trouble. */
    test?: { need: string; a: string; b: string; log: { date: ISODate; id: string; yes: boolean }[] };
  };
  /** Whether Lutéa may remember what helped. Missing until she has asked. */
  memory?: boolean;
  /** Predictions are switched off for a while: pregnancy, or any break. */
  paused?: boolean;
  /** Their own symptoms, saved as buttons. At most five. */
  tags?: string[];
  lastBackupAt: ISODate | null;
}

/** Who is logged in here. `key` locks the records and can't be read out of the browser. */
export interface Account {
  id: 'me';
  name: string;
  key: CryptoKey;
  /** The account's copy this device last matched: its number, and what was in it (empty if never). */
  version: number; last: string;
}

export interface Draft {
  /** "new", or the id of the check-in being edited. */
  id: string;
  date: ISODate;
  time: string;
  answers: Record<string, CategoryAnswer>;
}

/** Everything the interpretation engine is allowed to see. */
export interface HealthData {
  checkIns: CheckIn[];
  periods: MenstrualEvent[];
  settings: Settings;
  /** What this person says helps them. The journal is left out on purpose: nothing here may read it. */
  comforts?: Comfort[];
}
