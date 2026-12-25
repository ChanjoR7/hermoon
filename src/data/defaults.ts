import type { Settings } from '../db/types';
export const DEFAULT_SETTINGS: Settings = { id: 'app', cycleLength: null, periodLength: null, fertile: true, setup: false, lastBackupAt: null };
/** Used until someone gives their own numbers, or records enough cycles to work them out. */
export const USUAL_CYCLE = 28, USUAL_PERIOD = 5;
