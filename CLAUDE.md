# vish-dash

A personal 2027 goals dashboard: one static page, `public/index.html`, deployed to GitHub Pages (vishar0.github.io/dash) by `.github/workflows/deploy.yml` on every push to main. Data lives in `public/data/*.json`. Everything here is public.

## Who changes what

- **Claude Code sessions on this repo** change code, docs and data, and commit and push.
- **Muse** (the assistant Vish texts) only posts data to the Worker: `/checkin` for wind-down, `/log` for the entries below. It never edits, commits or pushes anything in this repo, code or data. If something needs a code change, it tells Vish instead.

## Logging by text (Worker `/log`)

`/log` takes frequent entries that have no automatic path. Each is a `POST` to `https://dash-health-sync.vishar0.workers.dev/log` with the `x-dash-secret` header; the deploy workflow then runs `scripts/ingest_log.py`, which validates the entry and drops unknown fields.

- **Workout Apple Health never saw** (no Watch, or an app without Health sync such as Bodyweight Warrior), for example "20 min mobility today": `{"kind": "training", "entry": {"date": "2026-12-21", "type": "Mobility", "kind": "mobility", "min": 20}}`. `kind` is strength, cardio, mobility or other; add `"start": "HH:MM"` only if he gives a time. Don't log a session the Watch already recorded. The script stores it with `"source": "manual"`, which Health syncs keep.
- **Finished book**: `{"kind": "reading", "book": {...}}`, fields as in "Logging a finished book" below.
- **Weight, waist or body fat %** (tape, or a scale's reading): `{"kind": "body", "entry": {"date": "2027-01-10", "weight_kg": 58.1, "waist_cm": 84.0, "body_fat_pct": 21.5}}`, any of the three.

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

Vish sends lab report photos or PDFs, or a DEXA report, in a Claude Code session. Add them to `public/data/measurements.json`, then commit and push (`measurements: <what>`). Weight, waist and scale body fat % arrive by `/log` instead.

- **Blood tests** go in `blood`, one entry per test date: `{"date": "2027-03-28", "fasting": true, "results": [{"panel": "Lipids", "name": "LDL", "value": 128, "unit": "mg/dL", "lo": 75, "hi": 170}]}`. Copy every result with the range printed on that report (`lo`/`hi`, either may be `null`). Reuse the exact `name` and `panel` strings already in the file for the same test (for example "Vitamin D (25-OH)", "HbA1c", "AST (SGOT)"), converting units to the ones used there if a lab reports differently (mmol/L lipids to mg/dL: × 38.67 for cholesterol, × 88.57 for triglycerides). New tests (B12, ApoB, Lp(a)) get new names in a fitting panel.
- **Never publish** personal identifiers printed on a report: name, date of birth, age, lab or patient ID, doctor. Reports sometimes carry the wrong name or age; ignore them. Only the test date and results go in the file.
- **Leave out** infection screens (HIV, hepatitis, syphilis/RPR, chlamydia, gonorrhea and any other STI test) and all urinalysis results, even numeric ones. Don't publish them in any form; mention in the reply that they were left out.
- **Body composition** goes in `body`: `{"date": "2027-01-10", "waist_cm": 84.0}`, `{"date": ..., "weight_kg": 58.1}`, or a DEXA scan as its own entry with `"source": "dexa"`, `body_fat_pct`, `lean_kg`, `fat_kg`, `visceral_fat_g` and regional numbers if the report has them (the tag keeps it apart from a scale's body fat %). No card shows these yet (a separate "body comp" card is planned).
- Reply with what was added and anything outside range.
