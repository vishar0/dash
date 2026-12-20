# vish-dash

A calm personal dashboard for 2027 goals, starting with **Meditation** (30 min/day, split however you like).

Each goal is one entry in `GOALS` plus one data file.

## Layout

- `public/index.html`: the whole dashboard, plain HTML and JS. Goals are listed in `GOALS` at the top of its script.
- `public/data/*.json`: one data file per goal: `{ "days": { "YYYY-MM-DD": minutes } }`.
- `scripts/`: Apple Health export import (manual) and Health Auto Export ingest (automatic).
- `worker/`: the Cloudflare Worker that receives Health Auto Export posts.

Preview locally: `cd public && python3 -m http.server`.

## Loading Apple Health Data

### Option 1: Manual export (fallback)

1. On your iPhone, open **Health → Profile icon → Export All Health Data** and AirDrop `export.zip` to your Mac.
2. Run the zero-dependency streaming parser:

```bash
python3 scripts/import_apple_health.py ~/Downloads/export.zip
```

Optional flags:
- `--since 2026-01-01` — filter sessions on/after a date

This parses `HKCategoryTypeIdentifierMindfulSession`, deduplicates overlapping multi-app records, and writes `public/data/meditation.json`. Commit and push to update the live site.

### Option 2: Automatic sync (recommended)

Your meditation app writes to Apple Health. The **Health Auto Export** iPhone app sends daily totals to a small Cloudflare Worker (`worker/`), which hands them to the deploy workflow (`health-sync` dispatch). The workflow merges them with `scripts/ingest_hae.py`, commits `public/data/` and redeploys. Each day's total overwrites the stored one, so re-sending days is harmless.

**One-time setup**

1. Sign up for a free Cloudflare account at dash.cloudflare.com.
2. Deploy the Worker (the first command opens a browser to sign in):
   ```bash
   cd worker
   npx wrangler login
   npx wrangler deploy
   ```
   Note the `https://dash-health-sync.<you>.workers.dev` address it prints.
3. Create a GitHub token at github.com/settings/personal-access-tokens/new: repository access *Only select repositories* → `vishar0/dash`, permission **Contents: Read and write**. Then store it in the Worker (paste when asked):
   ```bash
   npx wrangler secret put GITHUB_TOKEN
   ```
4. Make a shared secret, which prints it and stores it in the Worker:
   ```bash
   openssl rand -hex 16 | tee /dev/tty | npx wrangler secret put SHARED_SECRET
   ```
5. On the iPhone, in Health Auto Export, add an automation of type **REST API**:
   - URL: the Worker address from step 2
   - Header: `x-dash-secret` = the secret from step 4
   - Data: Health Metrics → **Mindful Minutes**; format JSON; time grouping **Day**; range the last 7 days
   - Turn on background sync.

To watch incoming syncs: `npx wrangler tail` in `worker/`.

To add a metric later: add its Health Auto Export name to `METRICS` in `worker/worker.js` and `scripts/ingest_hae.py`, then `npx wrangler deploy`.

## Morning check-in (wind-down card)

An iPhone Shortcut, run when the morning alarm is stopped, asks two Yes/No questions about last night (no screens in bed, journaled) and posts them to the Worker's `/checkin` endpoint with the same `x-dash-secret` header. The Worker files them under last night's date in the phone's time zone (from Cloudflare's location for the request, New York if unknown) and dispatches `checkin`; the workflow runs `scripts/ingest_checkin.py`, which writes `public/data/winddown.json`, and redeploys.

## Sleep (Apple Watch)

Turn on **Sleep Analysis** in Health Auto Export's metrics. The Worker forwards it with the other metrics, and `scripts/ingest_hae.py` writes `public/data/sleep.json`, one entry per night keyed by the evening it began. Awake stretches appear on the chart only if the app sends one record per sleep stage (Summarize Data off); with whole-night records, the bars have no gaps.

## Training (Apple Watch workouts)

In Health Auto Export, include **Workouts** in the REST API export. The Worker forwards each workout's name, start and end; `scripts/ingest_hae.py` sorts them into strength, cardio, mobility or other by name (see `KINDS`) and writes `public/data/training.json`, one list per day. Peloton rides that land twice (Peloton and the Watch) count once. Targets live in the training goal in `public/index.html`: 4 strength sessions and 90 cardio minutes a week, 15 mobility minutes a day.

## Reading

Goodreads shut off its shelf RSS feeds in late 2026, so books are logged by message instead: tell a Claude Code session on this repo "finished <book> today", and it adds the book to `public/data/reading.json` and pushes, following `CLAUDE.md`. The writing card reads the blog's Atom feed directly in the browser.

## Hosting on GitHub Pages (`vishar0.github.io/dash` or `vish-da.sh`)

Paths are relative, so the same page works on both a project subpath and a custom root domain:

1. Create a repo named `dash` under `vishar0` and push this folder to `main`.
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Your site will be live at `https://vishar0.github.io/dash/`.
4. To also point a custom domain (e.g. `vish-da.sh`):
   - Add `public/CNAME` containing `vish-da.sh`
   - Configure DNS `A` records to GitHub Pages IPs (`185.199.108.153` – `185.199.111.153`) or a `CNAME` to `vishar0.github.io`.
