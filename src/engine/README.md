# Interpretation engine

Pure functions: `HealthData` and a date in, plain objects out. No React, no database, no network.

| File | Answers |
|---|---|
| `digest.ts` | What was recorded on a day, and what changed since the previous recorded day |
| `cycle.ts` | Intervals between confirmed period starts |
| `phase.ts` | Which phase is plausible, how sure that is, and why |
| `predict.ts` | Usual lengths, the next periods, fertile days, and how each calendar day looks |
| `forecast.ts` | The on-phone learning model: likely symptoms and mood for the next 7 days, tested on past days first |
| `lumi.ts` | What Lutéa understands and answers |
| `patterns.ts` | When in the cycle a symptom tends to come |
| `trends.ts` | This week beside the last, and what has been recorded as stronger over 3 cycles |
| `summary.ts` | The page for a doctor, and the calendar reminder file |
| `redflags.ts` | Danger in what someone writes, before anything else reads it |
| `context.ts` | The short summary of records the AI is given |
| `safety.ts` | Which records call for medical attention |
| `interpret.ts` | Combines all of these into the six-part daily overview |

## Rules every change must keep

- Each statement is tagged `recorded`, `estimate`, `possible` or `unknown`.
- A category with no answer is unknown. It never means "no symptoms".
- Bleeding records never confirm a period. Only `MenstrualEvent` rows do.
- Nothing states or implies a pregnancy, a chance of pregnancy, an infection, or that contraception worked.
- Ovulation and fertile days are always called estimates, and never offered as birth control.

## The AI

See “Typed questions and Lutéa's AI” in the main README. `redflags.ts` and `safety.ts` stay rule-based, and nothing is sent before the person says yes.
