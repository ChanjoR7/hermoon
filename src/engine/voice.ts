/**
 * Lutéa's wording. Several ways to say each thing, so she never sounds like a recording. Which one she uses is remembered by its id
 * (`settings.care.said`), and the ones said lately wait their turn.
 *
 * Tone: plain and warm. No forced cheer, no emojis, no diagnosis, nothing about hormones, and nothing that makes a hard day sound small.
 */
import { diffDays, type ISODate } from '../lib/dates';

export const SAID_MAX = 40;
/** `say` is for the talk. `short` fits on her leaf on Today. */
interface Bank { say: string[]; short?: string[] }
const BANK = {
  greet: { say: ['How are you feeling?', 'How has today been?', 'What’s today like for you?', 'How are you, really?'], short: ['How are you feeling today?', 'How’s today going?', 'What’s today like for you?'] },
  cramps: { say: ['That doesn’t sound comfortable. Would you like a few gentle ideas?', 'You’re sore today. I’m sorry. Let me look after you.', 'Pain takes a lot out of a day. Go slowly.'], short: ['You’re sore today. Can I help?', 'Still sore? Let’s go gently.', 'That sounds uncomfortable. Come here.'] },
  bright: { say: ['Sore, but still a good day. I’m glad there’s some light in it.', 'A good day, even with the pain. Let’s keep it that way.'], short: ['Sore, but a good day? I’m glad.'] },
  sorelow: { say: ['Hurting and feeling low at once is a lot. You don’t have to push through it.', 'Your body hurts and your heart’s heavy. Today only needs to be small.', 'That’s a lot to carry in one day. I’m here.'], short: ['That’s a lot for one day. I’m here.', 'Sore and low? Let’s make today small.'] },
  low: { say: ['Today feels heavy. You don’t have to fix it.', 'I’m sorry it’s one of those days. I’m not going anywhere.', 'It’s okay if today is just about getting through it.', 'You don’t have to be fine with me.'], short: ['Rough day? I’m here.', 'You don’t have to be fine with me.', 'Today sounds heavy. I’m here.'] },
  lonely: { say: ['Feeling alone is hard. I’m glad you told me.', 'Lonely days are long ones. Stay with me a minute.', 'I’m here. And someone else might be glad to hear from you, too.'], short: ['Feeling alone? Sit with me.', 'Lonely day? I’m here.'] },
  stress: { say: ['Seems like today has been a lot. You don’t have to figure everything out right now.', 'There’s a lot on your mind. One thing at a time.', 'Your head sounds full. Let’s put some of it down.'], short: ['A lot on your mind? Breathe with me.', 'Busy head? Let’s slow down.', 'You don’t have to solve it all today.'] },
  worn: { say: ['Stressed and worn out. No wonder today is hard.', 'You’ve been running on empty with a full head. Something can wait.'], short: ['Stressed and tired? Something can wait.'] },
  headache: { say: ['Your head hurts. Let’s make today quieter.', 'A sore head makes everything louder. Go easy.'], short: ['Sore head? Let’s be gentle.', 'Sore head? Dim the lights a little.'] },
  nausea: { say: ['You feel sick. Small sips, small bites, no rush.', 'Feeling sick is miserable. Slowly does it.'], short: ['Feeling sick? Let’s go slowly.', 'Small sips today.'] },
  sleep: { say: ['You didn’t sleep well. Let’s make tonight easier.', 'A short night makes a long day. Be kind to yourself.'], short: ['Slept badly? Let’s fix tonight.', 'Short night? Take it easy.'] },
  tired: { say: ['You’re low on energy. It’s okay to do less today.', 'You sound worn out. What could wait until tomorrow?', 'Rest counts as doing something.'], short: ['You’re tired. Take it slowly.', 'Worn out? Rest counts too.', 'What could wait until tomorrow?'] },
  bloating: { say: ['You’re bloated. That’s uncomfortable, I know.', 'Bloated days are for soft clothes and slow walks.'], short: ['Bloated? I know, sorry.', 'Bloated? Soft clothes today.'] },
  breast: { say: ['Your chest is sore. Let’s get you comfy.', 'Tender today. Soft things only.'], short: ['Sore chest? Be comfy today.'] },
  edge: { say: ['Everything’s a bit much today. That’s allowed.', 'Some days are all sharp corners. You don’t need to explain it.', 'You’re feeling a lot. Let it pass through, no hurry.'], short: ['Everything a bit much today?', 'Sharp corners today? That’s allowed.'] },
  good: { say: ['Something feels different today. I’m glad you’re having a good one.', 'You sound well today. I like hearing that.', 'A good day. Worth noticing.'], short: ['You’re having a good one. I’m glad.', 'A good day. Worth noticing.', 'You sound well today.'] },
  energetic: { say: ['You’ve got energy today. What would you like to spend it on?', 'There’s a spring in today. Enjoy it.'], short: ['Energy today? Spend it on you.', 'There’s a spring in today.'] },
  okay: { say: ['Thanks for telling me about today.', 'An ordinary day. Those are good to have.', 'Got it. Nothing needs fixing, then.'], short: ['Thanks for checking in.', 'An ordinary day. Those are nice.'] },
  run: { say: ['I noticed a few difficult days lately. Want to talk about it?', 'The last few days have looked hard. Do you want to talk?', 'You’ve had several heavy days. I don’t want to just skip past that.'], short: ['A few hard days lately. Want to talk?', 'These days look hard. Talk to me?'] },
  offer: { say: ['Shall we try something?', 'Would one of these help?', 'Want a small idea?', 'Pick one, or none. Both are fine.'] },
  enjoy: { say: ['Want to keep it going?', 'What would make it nicer still?'] },
  again: { say: ['Hi again.', 'You’re back.', 'There you are.'] },
  chosen: { say: ['Good choice. It’s on today’s list.', 'It’s on today’s list.', 'Okay. I’ve put it on today’s list.'] },
  heard: { say: ['Thank you for telling me.', 'I’m glad you said it.', 'That makes sense.', 'I hear you.'] },
  glad: { say: ['I’m so glad.', 'Good. I hoped it would.', 'That’s nice to hear.'] },
  nohelp: { say: ['Thank you for being honest.', 'That’s okay. Not everything works every time.', 'Fair enough. It was worth a try.'] },
  bye: { say: ['I’m always here.', 'Come back whenever you like.', 'Take care of yourself today.'] },
} satisfies Record<string, Bank>;
export type Topic = keyof typeof BANK;
export interface Spoken { id: string; text: string }

/** One that hasn't been said lately, starting from a different one each day. When all have been, the one said longest ago. */
export function voice(topic: Topic, said: string[], on: ISODate): Spoken {
  const all = BANK[topic].say.map((text, i) => ({ id: `${topic}.${i}`, text })), from = Math.abs(diffDays('2026-01-01', on)) % all.length;
  const turn = [...all.slice(from), ...all.slice(0, from)];
  return turn.find((x) => !said.includes(x.id)) ?? turn.sort((a, b) => said.lastIndexOf(a.id) - said.lastIndexOf(b.id))[0];
}
/** For her leaf. It changes from day to day but not within one, so she doesn't say the same thing in two ways. */
export function leaf(topic: Topic, on: ISODate): string {
  const all: readonly string[] = (BANK[topic] as Bank).short ?? BANK[topic].say; return all[Math.abs(diffDays('2026-01-01', on)) % all.length];
}
export const heard = (said: string[], more: string[]) => [...said.filter((x) => !more.includes(x)), ...more].slice(-SAID_MAX);
export const allLines = () => Object.values(BANK).flatMap((b: Bank) => [...b.say, ...(b.short ?? [])]);
export const allShort = () => Object.values(BANK).flatMap((b: Bank) => b.short ?? []);
