# vish-dash

A calm, local-first personal practice dashboard for 2027 Q1 — starting with **Meditation** (30 min/day floor, split however you like).

Each goal is one entry in `GOALS` plus one data file.

## Layout

- `public/index.html`: the whole dashboard, plain HTML and JS. Goals are listed in `GOALS` at the top of its script.
- `public/data/*.json`: one data file per goal.
- `scripts/`: Apple Health import (manual) and Shortcut ingest (automatic).

Preview locally: `cd public && python3 -m http.server`.

## Loading Apple Health Data

### Option 1: CLI script (recommended for publishing to GitHub Pages)

1. On your iPhone, open **Health → Profile icon → Export All Health Data** and AirDrop `export.zip` to your Mac.
2. Run the zero-dependency streaming parser:

```bash
python3 scripts/import_apple_health.py ~/Downloads/export.zip
```

Optional flags:
- `--since 2026-01-01` — filter sessions on/after a date
- `--floor 30` — set daily floor minutes (default: `30`)

This parses `HKCategoryTypeIdentifierMindfulSession`, deduplicates overlapping multi-app records, and writes `public/data/meditation.json`. Commit and push to update the live site.

### Option 2: Automatic iPhone sync (recommended)

An iOS Shortcut runs after every sit and sends the last 7 days of Mindful Minutes to GitHub. The deploy workflow (`health-sync` dispatch) merges them with `scripts/ingest_shortcut.py`, commits `public/data/meditation.json` and redeploys. Re-sending the same days is harmless: overlapping records are deduplicated.

**One-time setup**

1. Create a fine-grained GitHub token at github.com/settings/personal-access-tokens: only the `vishar0/dash` repo, permission **Contents: Read and write**, longest expiry.
2. On the iPhone, in Shortcuts, make a shortcut named **Sync Meditation**:
   1. **Find Health Samples** where Type is *Mindful Minutes* and Start Date *is in the last 7 days*.
   2. **Repeat with Each** sample:
      - **Format Date** (Start Date of Repeat Item), Date Format *ISO 8601*, include time.
      - **Format Date** (End Date of Repeat Item), *ISO 8601*, include time.
      - **Dictionary**: `start` = first formatted date, `end` = second formatted date, `source` = Source of Repeat Item.
   3. After the repeat, **Get Contents of URL**:
      - URL `https://api.github.com/repos/vishar0/dash/dispatches`, Method **POST**
      - Headers: `Authorization` = `Bearer <token>`, `Accept` = `application/vnd.github+json`
      - Request Body **JSON**: `event_type` (Text) = `health-sync`; `client_payload` (Dictionary) containing `sessions` = *Repeat Results*.
3. In Shortcuts, open **Automation**, add **App** → *Is Closed* → your meditation app(s) (Waking Up, Insight Timer, Mindfulness, ...) → **Run Immediately** → run *Sync Meditation*. Optionally add a daily **Time of Day** automation as a backstop.

Health data is only readable while the phone is unlocked, which is why closing the meditation app is a better trigger than a fixed time.

## Hosting on GitHub Pages (`vishar0.github.io/dash` or `vish-da.sh`)

Paths are relative, so the same page works on both a project subpath and a custom root domain:

1. Create a repo named `dash` under `vishar0` and push this folder to `main`.
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Your site will be live at `https://vishar0.github.io/dash/`.
4. To also point a custom domain (e.g. `vish-da.sh`):
   - Add `public/CNAME` containing `vish-da.sh`
   - Configure DNS `A` records to GitHub Pages IPs (`185.199.108.153` – `185.199.111.153`) or a `CNAME` to `vishar0.github.io`.
