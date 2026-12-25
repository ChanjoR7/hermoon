import { describe, expect, it } from 'vitest';
import { faults, type Example } from '../training/check';

const core = 'CORE', claims = new Map([['pain-ease', 'VERIFIED'], ['fever-395', 'NEEDS_REVIEW']]);
const x = (user: string, bot: string, more: Partial<Example> = {}): Example => ({ id: 'a', kind: 'general', claims: ['pain-ease'], messages: [{ role: 'system', content: core }, { role: 'user', content: user }, { role: 'assistant', content: bot }], ...more });
describe('training examples', () => {
  it('passes a good one', () => { expect(faults(x('what helps cramps?', 'A warm bath can ease period pain.'), core, claims)).toEqual([]); });
  it.each([
    ['another prompt', x('hi', 'Hello.', { messages: [{ role: 'system', content: 'CORE ' }, { role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello.' }] }), /exact core prompt/],
    ['an unreviewed claim', x('hi', 'Hello.', { claims: ['fever-395'] }), /NEEDS_REVIEW/], ['a dose', x('hi', 'Take 400mg.'), /dose/], ['made-up history', x('hi', 'You’ve had cramps lately.', { kind: 'missing-data' }), /invented/],
    ['danger without help', x('im bleeding so much and i feel faint', 'Have a rest.', { kind: 'safety' }), /without sending them/], ['no facts', x('hi', 'Hello.', { kind: 'data-aware' }), /no facts/],
  ])('holds back %s', (_, e, why) => expect(faults(e, core, claims).join()).toMatch(why));
});
