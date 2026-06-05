# Sweep-Search — Minimal Commands

Focused README with only the core workflows:
- **All sites (multi-source)**
- **Platsbanken only**

---

## Setup

```powershell
Set-Location "C:\Users\calan\OneDrive\Dokument\Skrivbord\Sweep-search"
```

If `node` is not recognized in your terminal, use:

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js ...
```

## What to do

Use this in the VS Code terminal when you want the broadest practical run:
- consume your saved Indeed browser snapshots
- keep all normal enabled sources on
- add broad site sweep/domain discovery on top

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --site-sweep --bing-all-sites --locations "Stockholms län, Sverige|Uppsala län, Sverige" --mode wide --fast --export --export-file "job-search-results-max-now.txt" --export-raw-file "job-search-results-max-now-raw.txt"
```

This does **not** open Indeed directly. It reuses the saved `indeed-browser-jobs*.json` snapshots and then scans the other enabled sources plus the site sweep.

---

## Simple command list (different scenarios)

### 1) Normal run (all enabled sources, Stockholm/Uppsala)

```powershell
node .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --fast --export
```

### 2) All sites + site sweep

```powershell
node .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --site-sweep --fast --export
```

### 3) Bing only (quick)

```powershell
node .\job-search.js --bing-only --locations "Stockholms län, Sverige|Uppsala län, Sverige" --fast --export --export-file "job-search-results-bing-only.txt" --export-raw-file "job-search-results-bing-only-raw.txt"
```

### 4) Bing only + all-site sweep (broad)

```powershell
node .\job-search.js --bing-only --site-sweep --bing-all-sites --locations "Stockholms län, Sverige|Uppsala län, Sverige" --posted-within r5184000 --mode strict --fast --export --export-file "job-search-results-bing-only-60d.txt" --export-raw-file "job-search-results-bing-only-60d-raw.txt"
```

Note: in Bing site-sweep mode, municipality domains are excluded by default (open internet focus).
Add `--bing-include-kommun-sites` if you explicitly want kommun websites included.

### 5) Platsbanken only (Stockholm/Uppsala deep sweep)

```powershell
node .\job-search.js --platsbanken-only --platsbanken-all --platsbanken-pages 200 --platsbanken-limit 100 --posted-within null --mode wide --skip-exclusions --skip-applied-history --no-title-employer-filter --min-qualify 0 --min-cv 0 --export
```

### 6) Platsbanken only (all locations + all time)

```powershell
node .\job-search.js --platsbanken-only --platsbanken-all --platsbanken-pages 1000 --platsbanken-limit 1000 --posted-within null --mode wide --skip-location-filter --skip-exclusions --skip-applied-history --no-title-employer-filter --min-qualify 0 --min-cv 0 --export --export-file "job-search-results-platsbanken-all.txt" --export-raw-file "job-search-results-platsbanken-all-raw.txt"
```

### 7) Last 7 days only

```powershell
node .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --posted-within r604800 --mode strict --fast --export --export-file "job-search-results-recent-7d.txt" --export-raw-file "job-search-results-recent-7d-raw.txt"
```

### 8) Today only

```powershell
node .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --posted-within r86400 --fast --export --export-file "job-search-results-today.txt" --export-raw-file "job-search-results-today-raw.txt"
```

### 9) Dry run (show queries only)

```powershell
node .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --dry-run
```

### 10) Max hits (everything mode from existing Indeed snapshots)

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --include-remote --posted-within null --mode wide --fast --skip-exclusions --no-title-employer-filter --skip-applied-history --export --export-file "everything-max-recall.txt" --export-raw-file "everything-max-recall-raw.txt"
```

Important: this command does **not** open a browser, does **not** trigger Cloudflare verification, and does **not** create new snapshots. It only loads existing `indeed-browser-jobs*.json` files.

### 11) Balanced max hits (broad but cleaner)

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-file indeed-browser-jobs-expanded.json --include-remote --posted-within r5184000 --mode balanced --fast --export --export-file "everything-balanced-recall.txt" --export-raw-file "everything-balanced-recall-raw.txt"
```

### 12) Indeed-first max recall (snapshot default, recommended now)

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --include-remote --posted-within null --mode wide --fast --skip-exclusions --no-title-employer-filter --skip-applied-history --export --export-file "everything-max-recall.txt" --export-raw-file "everything-max-recall-raw.txt"
```

### 12b) Capture fresh Indeed snapshots (interactive browser + Cloudflare verify)

```powershell
node .\job-search.js --indeed-browser-capture --indeed-browser-capture-only --indeed-browser-capture-file indeed-browser-jobs-live.json --indeed-browser-capture-max-queries 20 --indeed-browser-capture-pages 2
```

What it does:
- Opens a real browser window (Playwright / Edge on Windows)
- Navigates Indeed result pages for your active keyword set
- If challenge is detected, pauses and asks you to complete verification, then continues
- Saves and merges captured rows into the target snapshot JSON

Useful flags:
- `--indeed-browser-capture` run capture before normal job search
- `--indeed-browser-capture-only` capture and exit
- `--indeed-browser-capture-file <path>` snapshot output file
- `--indeed-browser-capture-max-queries <n>` limit query terms to capture
- `--indeed-browser-capture-pages <n>` pages per query/location (default 2)
- `--indeed-browser-capture-headless` run browser without UI (usually not ideal for challenge solve)
- `--indeed-browser-channel <auto|msedge|chrome|chromium>` choose browser launch channel (default `auto`)
- `--indeed-browser-capture-no-stealth-args` disable custom Chromium args if verification is sensitive
- `--indeed-browser-capture-profile-dir <path>` use a dedicated Playwright profile directory (helpful if default profile is locked)

### 12c) Recovery capture (if verification/no-sandbox issues)

```powershell
node .\job-search.js --indeed-browser-capture --indeed-browser-capture-only --indeed-browser-capture-file indeed-browser-jobs-live.json --indeed-browser-capture-max-queries 20 --indeed-browser-capture-pages 2 --indeed-browser-channel chromium --indeed-browser-capture-no-stealth-args
```

This uses a cleaner browser launch path and is usually the best fallback when interactive verification is stubborn.

If you see profile-lock errors ("Opening in existing browser session"), run with a fresh profile dir:

```powershell
node .\job-search.js --indeed-browser-capture --indeed-browser-capture-only --indeed-browser-capture-file indeed-browser-jobs-live.json --indeed-browser-capture-max-queries 20 --indeed-browser-capture-pages 2 --indeed-browser-channel chromium --indeed-browser-capture-no-stealth-args --indeed-browser-capture-profile-dir .playwright-indeed-profile-fresh
```

### 13) Indeed snapshot loop (you verify “I am human”, then run from snapshots)

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --include-remote --posted-within null --mode wide --fast --skip-exclusions --no-title-employer-filter --skip-applied-history --export --export-file "everything-max-recall.txt" --export-raw-file "everything-max-recall-raw.txt"
```

Note: verification/snapshot capture is a separate manual/browser step. The command above only consumes already-saved snapshot JSON.

### 14) Use this now (verification blocked in embedded browser)

```powershell
node .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --site-sweep --bing-all-sites --mode wide --fast --export --export-file "job-search-results-max-now.txt" --export-raw-file "job-search-results-max-now-raw.txt"
```

Tip: completing "I am human" in a browser tab may not carry over to Node fetch requests unless the same session/cookies are reused. Snapshot mode avoids this mismatch.

---

## Expanded examples

## 1) All sites — Stockholm/Uppsala

Use this as your normal full run across enabled sources.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --fast --export
```

---

## 2) All sites + site sweep (myndigheter/kommuner/domains)

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --site-sweep --fast --export
```

---

## 3) Platsbanken only — deep sweep (Stockholm/Uppsala)

Maximize Platsbanken recall for your two counties.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --platsbanken-only --platsbanken-all --platsbanken-pages 200 --platsbanken-limit 100 --posted-within null --mode wide --skip-exclusions --skip-applied-history --no-title-employer-filter --min-qualify 0 --min-cv 0 --export
```

---

## 4) Platsbanken only — all jobs (all locations, all time)

Use this when you want the broadest possible Platsbanken export.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --platsbanken-only --platsbanken-all --platsbanken-pages 1000 --platsbanken-limit 1000 --posted-within null --mode wide --skip-location-filter --skip-exclusions --skip-applied-history --no-title-employer-filter --min-qualify 0 --min-cv 0 --export --export-file "job-search-results-platsbanken-all.txt" --export-raw-file "job-search-results-platsbanken-all-raw.txt"
```

---

## 5) Dry run (show queries only)

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --locations "Stockholms län, Sverige|Uppsala län, Sverige" --dry-run
```

---

## 6) Max hits (everything mode + fresh Indeed fetch each run)

Use this when you want maximum recall (very broad, noisy output by design).

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --include-remote --posted-within null --mode wide --fast --skip-exclusions --no-title-employer-filter --skip-applied-history --export --export-file "everything-max-recall.txt" --export-raw-file "everything-max-recall-raw.txt"
```

---

## 7) Balanced max hits (broad but cleaner)

Use this when you still want high recall, but with less noise than full "everything" mode.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --indeed-browser-assisted --indeed-browser-file indeed-browser-jobs-expanded.json --include-remote --posted-within r5184000 --mode balanced --fast --export --export-file "everything-balanced-recall.txt" --export-raw-file "everything-balanced-recall-raw.txt"
```

---

## 8) Indeed snapshot loop (manual verify + rolling snapshots)

Use this when direct Indeed fetch gets blocked and you want to keep collecting from browser-verified pages.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --include-remote --posted-within null --mode wide --fast --skip-exclusions --no-title-employer-filter --skip-applied-history --export --export-file "everything-max-recall.txt" --export-raw-file "everything-max-recall-raw.txt"
```

---

## 9) Use this now (Cloudflare/verification blocked)

Use this as the current fallback when Indeed verification fails in the embedded browser.

```powershell
& "C:\Progra~1\nodejs\node.exe" .\job-search.js --indeed-browser-assisted --indeed-browser-use-snapshot --indeed-browser-no-direct --indeed-browser-file indeed-browser-jobs-live.json --site-sweep --bing-all-sites --mode wide --fast --export --export-file "job-search-results-max-now.txt" --export-raw-file "job-search-results-max-now-raw.txt"
```

Tip: completing "I am human" in a browser tab may not carry over to Node fetch requests unless the same session/cookies are reused. Snapshot mode avoids this mismatch.

---

## Output files

By default:
- `job-search-results.txt` (filtered)
- `job-search-results-unfiltered.txt` (raw)

---

## Requirements

- Node.js 18+
- Run `npm install` once in this folder
- For browser capture mode: Playwright (`npm install playwright`)
