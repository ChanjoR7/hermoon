import { describe, expect, it } from 'vitest';
import { join, sayTrouble } from '../src/lib/voice';

describe('voice typing', () => {
  it('adds what was said after what was written', () => { expect(join('', ' i feel  tired ', 300)).toBe('i feel tired'); expect(join('Today', 'was long', 300)).toBe('Today was long'); expect(join('Today\n', 'was long', 300)).toBe('Today\nwas long'); });
  it('never loses what was written, or runs over', () => { expect(join('Today', '  ', 300)).toBe('Today'); expect(join('abc', 'defgh', 6)).toBe('abc de'); });
  it('explains trouble, but not a stop', () => { expect(sayTrouble('aborted')).toBeNull(); for (const e of ['not-allowed', 'network', 'no-speech', 'service-not-allowed']) expect(sayTrouble(e)).toBeTruthy(); });
});
