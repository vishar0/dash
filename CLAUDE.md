# vish-dash

A personal 2027 goals dashboard: one static page, `public/index.html`, deployed to GitHub Pages at vish-da.sh (vishar0.github.io/dash redirects there) by `.github/workflows/deploy.yml` on every push to main. Data lives in `public/data/*.json`. Everything here is public.

## Who changes what

- **Claude Code sessions on this repo** change code, docs and data, and commit and push.
- **Muse** (the assistant Vish texts) only posts data to the Worker: `/checkin` for wind-down, `/log` for the entries below. It never edits, commits or pushes anything in this repo, code or data. If something needs a code change, it tells Vish instead.

## Logging by text (Worker `/log` and `/checkin`)

Frequent entries with no automatic path go to the Worker: a `POST` to `https://dash-health-sync.vishar0.workers.dev/log` (or `/checkin`) with the `x-dash-secret` header. The Worker checks the entry and answers at once: a 400 with the reason if something is wrong (tell Vish), or `accepted`. About a minute later the deploy workflow applies it, commits it with a message saying what changed, and redeploys.

Every entry has a key, and an action that says what to do with it:

| What | Key | Actions |
|---|---|---|
| Workout Apple Health never saw | date + kind | `add` (default) appends a session; `set` replaces that day's texted sessions of that kind with this one; `delete` removes them |
| Finished book | title | `set` (default) adds it or replaces the book with that title; `delete` removes it |
| Weight, waist, body fat % | date + measurement | `set` (default) writes the given values and keeps the others; `delete` clears the listed ones (all if none listed) |
| Wind-down (`/checkin`) | night | answering again overwrites; `{"night": ..., "action": "delete"}` clears the night |

Wind-down answers: `{"night": "2026-12-20", "screens": true, "journal": false}`. Always send `night`, the evening the answers are about (usually yesterday where Vish is). Without it the Worker guesses from where the request comes from, which is Muse's server, not Vish.

Payloads:

- **Workout** (no Watch, or an app without Health sync such as Bodyweight Warrior): `{"kind": "training", "action": "add", "entry": {"date": "2026-12-21", "type": "Mobility", "kind": "mobility", "min": 20}}`. `kind` is strength, cardio, mobility or other; add `"start": "HH:MM"` only if he gives a time. "Another 20 min of mobility" is `add`; "today's mobility was 30 min total" is `set`; "remove today's mobility" is `delete` with `{"date", "kind"}`. Don't log a session the Watch already recorded.
- **Book**: `{"kind": "reading", "book": {...}}`, fields as in "Logging a finished book" below. Delete: `{"kind": "reading", "action": "delete", "book": {"title": ...}}`.
- **Body**: Vish gives pounds and inches: `{"kind": "body", "entry": {"date": "2027-01-10", "weight_lb": 128.4, "waist_in": 33.1, "body_fat_pct": 21.5}}`, any of the three. They're stored as kg and cm; the card shows pounds and inches. (`weight_kg` and `waist_cm` work too.) Delete: `{"kind": "body", "action": "delete", "entry": {"date": ..., "fields": ["waist_in"]}}`.

Only texted entries can be changed this way. Data from Apple Health (meditation, nutrition, sleep, Watch workouts) is fixed at the source: edit it in the Health app and the next sync replaces the day. After logging, wait a minute, read the published file (for example `https://vish-da.sh/data/training.json`) and tell Vish what the day now shows, such as "mobility today: 40 min (20 + 20)".

Bloodwork and scans (DEXA) are rare and need care, so `/log` doesn't take them: they go through a Claude Code session, as below.

## Logging a finished book

Vish texts something like "finished Sutton & Barto today" or "finished Deep Learning on Jan 12, 4 stars". Add the book to `public/data/reading.json`, then commit and push to main. The push redeploys the site.

Each entry (newest first in `books`):

```json
{"title": "Reinforcement Learning: An Introduction", "author": "Richard S. Sutton, Andrew G. Barto",
 "read": "2027-01-12", "pages": 552, "words": 270000, "words_exact": false,
 "url": "https://www.goodreads.com/book/show/739791"}
```

- `read`: the day he finished it, in New York time. "Today" means the date the message was sent.
- `title` and `author`: the full title and every author, from the edition he most likely read. If the book is ambiguous (several editions or similarly named books), ask before writing.
- `pages`: the page count of that edition.
- `url`: the book's Goodreads page if you can find it; otherwise the publisher's or author's page.
- `words`: an exact count only from a full text the author or publisher offers free online (count it, set `words_exact: true`). Otherwise use a published word count or, as a last resort, pages × 275, with `words_exact: false` (the page shows these as "~"). Use `null` if you can't estimate.
- `rating`: add it (1 to 5) only if he gives one.
- If the book is already listed, update that entry instead of adding a second one (for example, a reread on a new date replaces the old date only if he says so).

Commit message: `reading: <title>`. Reply with one line saying what was added and the date used.

## Logging bloodwork and body measurements

Vish sends lab report photos or PDFs, or a DEXA report, in a Claude Code session. Add blood tests to `public/data/bloodwork.json` and DEXA scans to `public/data/body-comp.json`, then commit and push (`bloodwork: <date>` or `body comp: <what>`). Weight, waist and scale body fat % arrive by `/log` instead.

- **Blood tests** go in `blood`, one entry per test date: `{"date": "2027-03-28", "fasting": true, "results": [{"panel": "Lipids", "name": "LDL", "value": 128, "unit": "mg/dL", "lo": 75, "hi": 170}]}`. Copy every result with the range printed on that report (`lo`/`hi`, either may be `null`), for the record only: the card shows US adult-male reference ranges from `US_RANGES` in `public/index.html`, not the report's (Vish's labs so far are Indian and their ranges differ). A test not yet in `US_RANGES` shows no range: add it there, taking the range from Labcorp (chemistry, lipids, thyroid, vitamins), Mayo Clinic Laboratories (blood count) or Quest, in the file's units, with `[null, null]` if no US lab publishes one. Reuse the exact `name` and `panel` strings already in the file for the same test (for example "Vitamin D (25-OH)", "HbA1c", "AST (SGOT)"), converting units to the ones used there if a lab reports differently (mmol/L lipids to mg/dL: × 38.67 for cholesterol, × 88.57 for triglycerides). New tests (B12, ApoB, Lp(a)) get new names in a fitting panel.
- **Never publish** personal identifiers printed on a report: name, date of birth, age, lab or patient ID, doctor. Reports sometimes carry the wrong name or age; ignore them. Only the test date and results go in the file.
- **Leave out** infection screens (HIV, hepatitis, syphilis/RPR, chlamydia, gonorrhea and any other STI test) and all urinalysis results, even numeric ones. Don't publish them in any form; mention in the reply that they were left out.
- **DEXA scans** go in `public/data/body-comp.json` under `body`, one entry per scan, tagged `"source": "dexa"` so they stay apart from texted weight, waist and scale body fat % (which `/log` writes, untagged). The body comp card reads `body_fat_pct`, `visceral_fat_g` and `almi`; store the rest for later. Kilograms and grams (BodySpec reports pounds: × 0.4536 for kg, × 453.6 for g). Fields, any the report gives:
  `{"date": "2027-01-10", "source": "dexa", "body_fat_pct": 23.6, "fat_kg": 15.1, "lean_kg": 46.4, "bmc_kg": 2.6, "visceral_fat_g": 470, "almi": 7.3, "almi_pctile": 40, "ffmi": 17.0, "android_gynoid_ratio": 1.1, "bmd_g_cm2": 1.152, "bone_t": 0.4, "bone_z": 0.3, "height_cm": 170, "regions": {"arms": {"fat_kg": 1.5, "lean_kg": 6.2}, "legs": {...}, "trunk": {...}, "android": {...}, "gynoid": {...}, "left_arm": {...}, "right_arm": {...}, "left_leg": {...}, "right_leg": {...}}}`. If the report has no ALMI, compute it as (arms + legs lean kg) ÷ (height m)². The card's "Show all results" list shows every one of these fields a scan has. Never publish the report's body images.
- Reply with what was added and anything outside range.
