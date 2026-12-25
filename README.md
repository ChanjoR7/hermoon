# Hermoon

A cycle and wellbeing companion for anyone. Calendar, honest forecasts, daily check-ins, Lutéa, a private journal, patterns, a doctor's report and backups. Records are saved on the device. With an account (optional) a locked copy is also kept in the database.

```bash
npm install
npm start        # build, then run the app and its database at http://localhost:5180 (Node 22.18 or newer)
npm run dev      # development
npm test
npm run build:phone   # installable phone app in dist-phone
```

- **Always open it at `http://localhost:5180`.** Browsers store records per address, so `127.0.0.1` or another port shows an empty journal.
- **Never publish `private/`.** It holds an old period history as a backup file, for Settings > Backup and delete. The app doesn't use it and no build includes it.
- Back up from Settings. Clearing site data deletes the records.

Photo: "Camelia" from Unsplash via Wikimedia Commons, CC0, recoloured and cut into layers so it can open.

Today is kept plain on purpose: one photo, the flowers with nothing on them, words, two buttons. `src/lib/glass.ts` (the old 3D glass balls and drifting petals) is no longer used or built; it's kept in case it is wanted again.

The womb of flowers on Today (`src/assets/bloom/garden.webp`) is our own collage of real photos, all CC0: "Delicate white pink roses bloom" and "Peonies, black background" (rawpixel), a dahlia (Wanda Bowers, StockSnap) and the camellia.

`src/data/categories.ts` defines the check-in, `src/engine` holds the health rules (see its README), and `src/db` handles storage and backups.

The logo is in `brand/`. "Her" is outlined from Italianno (SIL Open Font License), and "moon" is drawn for this app.

The browser database is still called `fleur`, the app's first name. Renaming it would lose everyone's records.

The moon on the login page: Moon Phase and Libration 2024, NASA's Scientific Visualization Studio (https://svs.gsfc.nasa.gov/5187/), 12 of its hourly pictures.

Scenes behind the pages, all CC0: sea at dusk (Tiago Muraro, Unsplash via Wikimedia Commons), clouds (Rodion Kutsaev, StockSnap), misty lake (Sergei Gussev, StockSnap), mountain meadow (Laura Aziz, StockSnap), lavender path and magnolia (rawpixel).

## Accounts

Accounts are kept online, in **MongoDB Atlas**. Nothing is stored in a database on this computer. The free cluster holds 512 MB and has no backups.

- The first `npm start` asks for the link to the database, tries it, and keeps it in `.env.local`. `npm run database` changes it. **That link is a secret: never put it in the code, a chat or a public place.**
- If the database stops answering, the usual reason is a new internet connection. In Atlas: Security > Network Access > Add Current IP Address.
- `npm run dev` uses a practice database called `hermoon-dev`, never the real one. If the database user isn't allowed to open it, accounts are simply off in that preview.
- To look inside, open the cluster in Atlas and press Browse Collections > `hermoon`: `people`, `sessions` and `tries`. Records and keys show up as scrambled text. That is on purpose.
- `server/setup.ts` asks for the link, `server/mongo.ts` opens the database, `server/account.ts` is the whole login API, `src/lib/account.ts` is the browser's side, and `src/pages/LoginPage.tsx` is the first page.
- Only a username and a password. No email.
- One random key locks each person's records. It is stored locked twice: with the password, and with a recovery code shown once at sign-up. Neither is ever sent, so neither the server nor MongoDB can read records. **Without the password and the code, an account can't be opened by anyone.**
- 10 wrong tries on one name in 15 minutes makes it wait. A login lasts 90 days from when it was last used. Changing the password logs out the other devices.
- The device keeps its own copy, so the app works offline and without an account. It saves online a moment after each change. If two devices both changed, the changes are joined.
- Logging out saves first, then clears the records from that device.
- `dist-phone` has no server, so accounts don't work there.
- The account tests need an empty MongoDB: `TEST_MONGODB_URI=… npm test`. Never use the real one. Without it they are skipped.
- Sign-ups stop when the database holds 150 MB, and one person's records can be 1.5 MB, because the free 512 MB is shared.

## Online

Hermoon runs on Cloudflare's free plan. `npm run host` builds it and puts it online; run it again after any change.

- The address is https://hermoon.pages.dev.
- `pages/` publishes the site, and hands `/api` to the server. `wrangler.jsonc` has the server's settings; it has no address of its own. `server/worker.ts` is the online version of `server/index.ts`, and uses the same `server/account.ts`.
- Only `dist` is published. The database link goes along as a Cloudflare secret, from `.env.local`. After changing it with `npm run database`, run `npm run host` again.
- Atlas must allow connections from Cloudflare, which has no fixed address: the `0.0.0.0/0` entry in Network Access is needed. If it is removed, nobody can log in.
- The free plan stops for the day if it is used up. It doesn't charge.
- Search engines are asked not to list the site, but anyone who has the address can open it and sign up.

## Typed questions and Lutéa's AI

Lutéa answers dates, records, reminders and danger herself, on the phone, from `src/engine/`. Explanations, "why" questions and conversation go to one AI, Groq's free plan (`openai/gpt-oss-120b`), but only after the person says yes. There is no second provider and no paid fallback. When the free quota runs out, she says her AI is temporarily unavailable, and everything else keeps working.

| Step | Where |
|---|---|
| 1. Danger check, on the phone and again on the server. No AI. | `src/engine/redflags.ts`, rules in `src/data/redflags.ts` |
| 2. Short summary of the records the question needs, or none | `buildContext` in `src/engine/context.ts` |
| 3. Core prompt, unchanged, then working rules and summary | `server/lutea.ts` |
| 4. Groq, streamed. The key never leaves the server. | `server/groq.ts`, `server/chat.ts` |
| 5. Each sentence is checked before it is shown | `server/validate.ts` |

**To test it on this computer:** paste the original prompt into `server/core-prompt.txt`, run `npm run lutea:key`, then `npm run lutea:trial` (about 20 questions, made-up records only).

**Who has it** is set by `LUTEA_AI`. Not set: nobody. `test`: only this computer. `on`: everyone. Don't set `on` before the privacy review: messages go to Groq in the US, and its terms say it should not be used for medical advice.

Free limits listed by Groq in December 2026, shared by everyone who uses Hermoon: 10 questions a minute, 100 a day, 8,000 tokens a minute. Never add a payment card to the Groq account. Each person gets up to 6 a minute and 20 a day.

Other settings for `.env.local`: `LUTEA_TEMPERATURE`, `LUTEA_MAX_TOKENS`, `LUTEA_FIRST_TOKEN_MS`, `LUTEA_IDLE_MS`, `LUTEA_TOTAL_MS`.

**Medical claims** are listed with sources and status in `medical/claims.json`. No clinician has reviewed them. **Training examples** go in `training/examples.jsonl`; `npm run lutea:check` sorts them into ready and to review.

## Voice typing

The microphone in Lutéa's chat and in the journal uses the browser's own speech recognition (`src/lib/voice.ts`): free, with no key. It runs on the device where the browser can do that; otherwise the browser maker (Apple or Google) turns the sound into text online. Hermoon never receives the sound, and words are never sent until the person taps send. Browsers without it show no microphone.

## The PDF

`brand/pdf/make.mjs` builds the booklet from the pictures in `brand/pdf/img`.

## The forecast

`src/engine/forecast.ts` trains a small model in the browser on the person's own check-ins: nothing is sent anywhere, and there is no API key. It replays past days to test itself, and only shows what clearly beats that person's own average. `tests/forecast.test.ts` checks that it stays quiet on random data.

## The next period

`src/engine/predict.ts` gives a date and a window. How sure it is, is said in words with the reason, never as a percentage. "Past guesses" replays earlier periods using only what was known before each one.

`src/engine/patterns.ts` compares how often something is noted in one part of the cycle with the rest of that person's own check-in days. It needs at least 4 check-in days on each side and 2 cycles, always shows the counts, and never says why. `src/engine/compare.ts` puts two cycles side by side.

## Journal

`src/components/Journal.tsx`, table `journal`. It is left out of `loadHealthData()` on purpose, so Lutéa, the charts and the report can't read it. It is in backup files and in the locked account copy. Words typed in the last moment before a page closes wait in `localStorage` until they are saved, and are cleared on log out and on delete.

A backup or account copy from before the journal has no `journal` or `comforts` in it. That means "not known", never "deleted" (`fill` in `src/lib/account.ts`). Both are optional in the schema for that reason. An old app that is still open somewhere saves a copy without them, and the next new one puts them back.

## Report for a doctor

Opened from the top of Charts, not Settings. `src/lib/report.ts` makes a PDF in the browser with `pdf-lib`, loaded only then. Notes and name are off until ticked, and the journal is never offered. Lines in scripts the PDF's own font lacks are drawn as pictures.

## Name and age

Asked once, before the first period questions, and both can be skipped. The name is only for saying hello. Only the year of birth is kept, not the age. Both are locked with the other records in an account, and neither is sent to Lutéa's online helper (`src/engine/records.ts`).

## Lutéa, the womb on Today

She is a carer (`src/engine/carer.ts`, `src/components/Carer.tsx`). She answers to today's check-in, suggests everyday comforts from the NHS, asks half an hour later whether it helped, and puts what helped first next time. She also says what's likely tomorrow, keeps today's list and can breathe along. What she remembers is `settings.care`, so it is locked and synced like every other record.

Rules: no medicines, no diagnosis, no jokes on a low day (help numbers are shown instead), and she stays quiet beside a health warning. The short lines on Today come from `src/engine/chatter.ts`; Settings can turn them off.

A web page can't ring while it is closed without a push server, so "Remind me every day" adds a repeating entry to the phone's own calendar, titled only "Hermoon".

## First-time guide

After the first questions, one guide walks through every page by itself, starting and ending on Today. The words are in `src/data/tour.ts`, the pointer is `src/components/Tour.tsx`. If the app is closed halfway it carries on from there, and “?” can play it again.

## Feedback

A Google Form, "How is Hermoon for you?", in the owner's Google account. Its replies go to the Google Sheet "Hermoon feedback (Responses)". "Give feedback" in Settings opens it, and so does `hermoon.pages.dev/feedback` (`public/_redirects`).

## What Lutéa can do

In `src/engine/powers.ts`, all worked out on the phone, with no AI service and no cost.

- **Get me ready**: sees the days that are often hard, from the person's own pattern (needs two cycles), and puts what helps on those days' lists.
- **Say it for me**: drafts a message to a partner, friend, family or work. The person edits it and sends it through the phone's share menu. Work is never told a reason; sex and typed words are never included. Drafts aren't saved.
- **Find what works**: tries two comforts in turn, three times each, then says which helped more, or that it's too close to call.

## Sound, breathing and extras

- `src/lib/sound.ts` makes every sound in the browser. No files. Off switch in Settings, kept on the phone.
- Breathing (`src/components/Calm.tsx`) opens from Today, "What helps me" and Lutéa: in for 5, out for 5, five times.
- "Sex & drive" is never treated as a symptom and stays out of patterns, the doctor's report and Lutéa. It isn't offered under 16.
- The PIN (`src/lib/lock.ts`) is per phone and stops a glance. It is not encryption.
- "Pause predictions" makes `predict()` return null everywhere. `src/engine/plan.ts` answers "is my period likely that day?".
