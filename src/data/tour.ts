/**
 * The guide shown the first time: one walk through every page, from Today and back to it.
 * `at` finds the thing to point to; the later ones are for when the first isn't there yet, as with an empty history.
 */
export interface Step { page: string; at?: string[]; stage?: 'mood' | 'body' | 'end'; title: string; text: string }
const on = (page: string, steps: Omit<Step, 'page'>[]): Step[] => steps.map((s) => ({ page, ...s }));
const tab = (to: string) => [`nav a[href="#${to}"]`], it = (name: string) => `[data-tour="${name}"]`;

export const tour = (name: string): Step[] => [
  ...on('/', [
    { title: name ? `Hello, ${name}` : 'Welcome to Hermoon', text: 'I’ll show you every page and every button. Skip whenever you like.' },
    { at: ['[aria-label="Talk to Lutéa"]'], title: 'Lutéa', text: 'Your cycle companion. Tap her to write or speak, or see today’s list.' },
    { at: [it('lutea')], title: 'What she can do', text: 'She gets you ready for hard days, writes a message for you, and tests what really helps.' },
    { at: [it('next')], title: 'What’s coming', text: 'Where you are in your cycle. Tap it for more.' },
    { at: [it('breathe')], title: 'Breathe', text: 'A slow minute with a flower. It opens as you breathe in, and closes as you breathe out.' },
    { at: [it('facts')], title: 'Your cycle', text: 'One petal is one day. Tall ones are your period, the dot is today, pale ones are still to come.' },
    { at: [it('period')], title: 'Your period', text: 'Tap this the day it starts. Come back to add how heavy it is, and when it ends.' },
    { at: [it('check-in')], title: 'Check in', text: 'Save how you feel today: mood, pain, sleep and more.' },
    { at: ['header [role="switch"]'], title: 'Light or dark', text: 'Changes the colours, for day or night.' },
    { at: ['header [aria-label="Help"]'], title: 'Help', text: 'Who to call, and help for a hard day. You can replay this guide there too.' },
    { at: tab('/calendar'), title: 'Calendar', text: 'Your past periods, and the next one. Let’s look inside.' },
  ]),
  ...on('/calendar', [
    { at: [it('today')], title: 'Any day', text: 'Tap a day to see it or add to it. Tap one ahead to see if your period is likely.' },
    { at: [it('months')], title: 'Change month', text: 'Use the arrows, or swipe the calendar.' },
    { at: [it('colours')], title: 'The colours', text: 'A filled ribbon is a period you saved. A dashed one is only expected.' },
    { at: [it('next-period')], title: 'Next period', text: 'The date, and how sure it is.' },
    { at: [it('share')], title: 'Share dates', text: 'Sends someone only your next expected dates. Nothing else goes with them.' },
    { at: [it('add')], title: 'Add a period', text: 'For one you forgot, or from before Hermoon.' },
    { at: tab('/check-in'), title: 'Check in', text: 'Do this once a day. It has three short steps.' },
  ]),
  ...on('/check-in', [
    { at: [it('moods')], stage: 'mood', title: '1. Your mood', text: 'Tap one flower, or a few. This is the only part you have to fill in.' },
    { at: [it('rate')], stage: 'mood', title: 'Rate your day', text: 'Slide it from low to good, if you like.' },
    { at: [it('when')], stage: 'mood', title: 'Another day?', text: 'Tap here to change the day or the time.' },
    { at: [it('body')], stage: 'body', title: '2. Your body', text: 'Tap anything you noticed, like bleeding, pain or sleep. Or skip it.' },
    { at: [it('steps')], stage: 'end', title: '3. Save', text: 'Look it over, then tap Save. That’s your check-in done.' },
    { at: tab('/insights'), stage: 'end', title: 'Charts', text: 'What you save turns into charts here.' },
  ]),
  ...on('/insights', [
    { at: ['[role="group"][aria-label="Chart"]'], title: 'Four charts', text: 'Switch between periods, mood, symptoms and your patterns.' },
    { at: [it('one-period'), it('periods')], title: 'Each period', text: 'The day it started and the day it ended. Tap one to change it.' },
    { at: [it('report')], title: 'Doctor’s report', text: 'Makes a PDF to show a doctor. You choose what goes in.' },
    { at: tab('/timeline'), title: 'History', text: 'Everything you’ve saved, newest first.' },
  ]),
  ...on('/timeline', [
    { at: [it('entry'), 'main h1'], title: 'Your days', text: 'Each day you save gets a line here. Tap it to read, change or delete it.' },
    { at: ['[aria-label="Search"]'], title: 'Search', text: 'Find a day, a mood or a symptom.' },
    { at: ['[role="group"][aria-label="Show"] button:last-child'], title: 'Journal', text: 'Write or speak here. It’s only for you, and Lutéa never reads it.' },
    { at: ['header a[href="#/settings"]'], title: 'Settings', text: 'The last page. Your details live here.' },
  ]),
  ...on('/settings', [
    { at: [it('account')], title: 'Your account', text: 'Keeps your records safe online, so you can log in on another phone.' },
    { at: [it('you')], title: 'You', text: 'Change your name or age, or turn messages and sounds off.' },
    { at: ['nav[aria-label="For you"]'], title: 'For you', text: 'Your list of things that help, your journal, and reminders.' },
    { at: [it('cycle')], title: 'Your cycle', text: 'Used to work out your dates. You can hide fertile days, or pause predictions.' },
    { at: [it('records')], title: 'Your records', text: 'Lock the app with a PIN, save a backup file, or delete everything.' },
  ]),
  ...on('/', [
    { at: tab('/'), title: name ? `You’re ready, ${name}` : 'You’re ready', text: 'Today is always here. Start with a check-in whenever you like.' },
  ]),
];

const KEY = 'hermoon-tour', DONE = 'done';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let here = read(); // also kept in memory, for a browser that can't store it
const write = (v: string) => { here = v; try { localStorage.setItem(KEY, v); } catch { /* it may show again next time */ } };
export const tourDone = () => here === DONE;
/** Where to go on from, if the app was closed halfway. */
export const tourAt = () => Number(here) || 0;
export const keepTour = (i: number) => write(String(i));
export const endTour = () => write(DONE);
export const replayGuide = () => { write('0'); dispatchEvent(new Event('hermoon-guide')); };
