# vish-dash

A calm, local-first personal practice dashboard for 2027 Q1 — starting with **Meditation** (30 min/day floor, split however you like).

Built on an extensible module schema (`src/types/modules.ts`) so Mobility, Nutrition (MFP), Writing, Reading, and Presence guardrails can plug in later without rewriting the core app.

## Local Development

```bash
npm install
npm run dev
```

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

### Option 2: In-browser import (zero upload)

Click **Apple Health** in the top bar and drop `export.xml` (unzipped) or a `meditation.json` / Health Auto Export JSON file. Everything parses locally in your browser via chunked streaming.

### Option 3: Automated iPhone sync (optional later)

Use the **Health Auto Export** iOS app (or an iOS Shortcut) to export `mindful_minutes` JSON and commit it to `public/data/meditation.json` via the GitHub Contents API — each commit automatically rebuilds GitHub Pages.

## Hosting on GitHub Pages (`vishar0.github.io/dash` or `vish-da.sh`)

`vite.config.ts` uses `base: './'`, so the same build works on both a project subpath and a custom root domain:

1. Create a repo named `dash` under `vishar0` and push this folder to `main`.
2. In GitHub repo **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. Your site will be live at `https://vishar0.github.io/dash/`.
4. To also point a custom domain (e.g. `vish-da.sh`):
   - Add `public/CNAME` containing `vish-da.sh`
   - Configure DNS `A` records to GitHub Pages IPs (`185.199.108.153` – `185.199.111.153`) or a `CNAME` to `vishar0.github.io`.
