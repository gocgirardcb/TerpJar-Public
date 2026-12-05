# TerpJar

**A local-first connoisseur cannabis stash manager, session logger, strain library, and terpene journal for Windows — with private mobile access over Tailscale.**

TerpJar keeps every jar, concentrate, vape cart, ingestible, lab terpene profile, tasting note, photo, and session on your own PC in a local SQLite database. Nothing is uploaded to the cloud, there are no accounts to create, and you can pair your phone privately over your own Tailscale network in under two minutes.

---

## Table of Contents

- [Features](#features)
- [Try It First: Sample Data Pack](#try-it-first-sample-data-pack)
- [Installation & Quick Start](#installation--quick-start)
  - [Option 1: Run from Source](#option-1-run-from-source)
  - [Option 2: Build a Standalone Windows Installer / Portable `.exe`](#option-2-build-a-standalone-windows-installer--portable-exe)
- [Phone Access with Tailscale](#phone-access-with-tailscale)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Where Your Data Lives & Backups](#where-your-data-lives--backups)
- [Customization & Themes](#customization--themes)
- [Development & Testing](#development--testing)
- [License](#license)

---

## Features

### 1. Today — Fast Logging, Stash Pools & Mix Recipes
- **One-Tap Logging**: Log a session from your **Flower** pool, **Concentrate** pool, pinned item, or a **Mix** recipe in a single click.
- **Tweakable Flower + Concentrate Mixes**: Combine flower and concentrate in one session (ships with *Live Rosin + Dry Herb*, *Hash + Dry Herb*, and *Hash Hole Joint* presets, or save your own). Both stash pools deduct atomically while counting as a single session in your timeline and analytics.
- **Global Hotkey & System Tray**: Log a hit from anywhere in Windows (default `Ctrl+Shift+B`, customizable in Settings) or switch active jars directly from the system tray icon — with optional silent mode for fullscreen gaming.
- **Pace Strip & 14-Day Chart**: Live readout of today's hits, grams, and spend alongside your 7-day pace, weekly burn rate, estimated days until dry, and a 14-day session chart.
- **Automatic Dose Calibration**: When you finish a jar or stash cycle, TerpJar compares your logged hits against the actual weight/volume bought and offers to update your default per-hit dose.

### 2. Jars — Complete Stash & Batch Tracking
- **Four Formats with Custom Sub-Types**:
  - **Flower** — pooled gram tracking with active rotation cards.
  - **Concentrate** — pooled gram tracking with sub-types (*Live Rosin*, *Hash Rosin*, *Live Resin*, *Hash*, *Badder / Budder*, *Shatter / Wax*, *Diamonds / Sauce*, *Distillate*, plus custom sub-types).
  - **Vape Cart** — per-cart mL tracking with full **Concentrate sub-type** support (e.g., *Live Rosin* vs. *Live Resin* vs. *Distillate* carts).
  - **Ingestible** — piece-counted (*Edible*, *Capsule*) and liquid/non-piece (*Tincture*, *RSO*) tracking in `mg` or `mL`, with optional strain linking so strainless edibles stay out of your Strain Library unless they're strain-specific or full-spectrum.
- **Lab Results & Flexible Terpene Entry**: Record `THC%`, `CBD%`, `CBG%`, `Total Terpenes%`, and individual terpenes in either **Dominant terpenes only** mode (for bags that list top terpenes without numbers) or **Percentages** mode (for full lab COAs).
- **First Nose & Format-Specific Condition Tags**:
  - Log your **First nose** aroma impression the moment you crack a seal, before you've even smoked or reviewed it.
  - Track batch-specific flaws that stay on that buy and never penalize the strain itself — with dedicated tag sets for **Flower** (*Too Dry*, *Hay Smell*, *Poor Trim*…), **Concentrate** (*Sulfur Taste*, *Runny*, *Muted Terps*, *Dirty Melt*…), **Vape Cart** (*Bad Tech*, *Too Thick*, *Air Bubbles*, *Clogged*, *Burnt Coil*…), and **Ingestible** (*Stale / Hard*, *Melted / Stuck*, *Uneven Dosing*…). Every list is customizable in Settings.
- **Local Jar & Label Photos**: Drag-and-drop up to 8 photos per buy (`PNG`, `JPG`, `WebP`) with automatic thumbnails and a full-screen lightbox viewer.
- **Cards & Table Views**: Switch between rich label cards and a dense tabular ledger with catalogue numbers (`TJ-0001…`) and instant `/` search across strains, growers, terpenes, flaws, and tasting notes.

### 3. Library — Strain Verdicts vs. Batch Reviews
- **Separate Strain & Batch Verdicts**: Keep an overall verdict on a strain across every time you've had it, without one old or mishandled batch dragging down your permanent rating.
- **5-Axis Batch Scorecard**: Score *Flavour & terps*, *Potency*, *Smoothness / Draw / Onset*, *Bag / Jar / Hardware appeal*, and *Value* (with automatic or manual 0.5-step overall scores), effects, aroma, taste, format-specific downsides, and *Would buy again*.
- **Quick Check-Ins**: Log fast dated re-reviews (*Better*, *Same*, *Faded*) as a jar cures or ages over weeks.
- **Structured Flavor & Aroma Drawer**: 16 aroma/taste families with 90+ sub-notes (e.g., *Citrus: Tangerine*, *Garlic / Funk: GMO*, *Sweet: Pastry*), plus your own custom families and sub-notes.
- **Library Hygiene**: Fuzzy lookalike detection when logging new buys, plus strain rename, duplicate merge, and dated strain/jar notes.

### 4. Terpene O'clock — Visual Fingerprints & Personal Nose
- **12-Spoke Terpene Fingerprints**: Every labelled jar and strain renders a compact radial terpene clock grouped by smell family (*Citrus & fruit*, *Floral*, *Fresh & pine*, *Woody*, *Earthy & spicy*). Click any fingerprint for a full breakdown, nose-vs-label comparison, and similar profiles in your library.
- **Personal Smell Clocks**: Once you've logged aroma notes across enough jars, TerpJar computes baseline-adjusted lift associations showing which terpenes actually correlate with what *you* smell.
- **Fully Editable Taxonomy**: Edit built-in terpene notes, add custom terpenes, customize smell families and clock spokes, or rearrange words on the 24-slot smell map.

### 5. Insights & Potency
- **Rhythm Heatmap**: 7-day × 24-hour session heatmap with peak day and peak hour callouts.
- **Spend, Grower & Terpene Breakdowns**: Track cost per hit, 30-day & all-time spend, top growers by rating/value/rebuy rate, method breakdowns, and your highest-rated terpenes.
- **Estimated THC Intake**: Computes 30-day average `mg THC / day` and `mg THC / hit` across sessions backed by lab-labelled batches.

---

## Try It First: Sample Data Pack

TerpJar ships with a realistic connoisseur sample dataset ([`sample-data/terpjar-sample.json`](sample-data/terpjar-sample.json)) containing **15 strains, 24 buys across Flower, Live Rosin, Badder, Vape Carts, Gummies, Chews, and Tinctures, 21 reviews, check-ins, Mix sessions, and 115 logged hits** — with dates automatically shifted to today when loaded from the app so every chart and terpene clock lights up right away.

**How to load it:**
1. Open TerpJar on your PC.
2. Either click **Load sample data…** on the empty **Jars** screen, or go to **Settings → Data & backup → Sample data pack → Load sample data…** *(you can also import `sample-data/terpjar-sample.json` manually via **Import JSON…**)*.
3. Explore **Today**, **Jars**, **Library**, **Terpenes**, and **Insights**.
4. Ready to start your real journal? Go to **Settings → Data & backup → Clear stash & history → Clear all data…** to wipe the sample items in one click while keeping all your preferences and paired devices intact.

---

## Installation & Quick Start

### System Requirements
- **OS**: Windows 10 or Windows 11 (64-bit)
- **Node.js** *(for running or building from source)*: **Node.js 22.5+** (LTS recommended; scripts and backend tests use Node's built-in `node:sqlite`)
- **Tailscale** *(optional, for mobile access)*: [Tailscale for Windows](https://tailscale.com/download/windows) + iOS/Android app

### Option 1: Run from Source

```powershell
# 1. Clone the repository
git clone https://github.com/gocgirardcb/TerpJar-Public.git
cd TerpJar-Public

# 2. Install dependencies
npm install

# 3. Build the frontend and launch TerpJar
npm start
```

**Optional — Build the `TerpJar.exe` root launcher:**
If you keep a source checkout and want a native Windows `.exe` shortcut (with taskbar icon and automatic rebuild whenever source files change):
```powershell
npm run build:launcher
```
This uses the built-in Windows .NET Framework C# compiler to create `TerpJar.exe` right in the project folder, which you can pin to Start or your taskbar.

### Option 2: Build a Standalone Windows Installer / Portable `.exe`

```powershell
npm run dist:win
```

Electron Builder outputs two standalone packages in the `release/` folder:
- **NSIS Installer** (`TerpJar Setup x.x.x.exe`) — installs to your chosen directory with Desktop & Start Menu shortcuts.
- **Portable Executable** (`TerpJar x.x.x.exe`) — single-file portable build you can run from anywhere.

---

## Phone Access with Tailscale

TerpJar's embedded remote server binds **exclusively to `127.0.0.1:47830`** — it never opens a port on your local Wi-Fi or LAN. When you enable Phone Access, TerpJar uses **Tailscale Serve** to expose an end-to-end encrypted HTTPS endpoint (`https://<your-pc>.<your-tailnet>.ts.net:8445`) accessible only to devices signed into your Tailscale account.

### Quick Setup (2 Minutes)
1. Install [Tailscale](https://tailscale.com/download) on your **Windows PC** and your **phone**, signed into the same account.
2. In the [Tailscale Admin Console → DNS](https://login.tailscale.com/admin/dns), enable **MagicDNS** and **HTTPS Certificates**.
3. In TerpJar on your PC, open **Settings → Phone access** and click **Turn on** next to **Direct address**.
4. Click **Show pairing code** and scan the QR code with your phone's camera (or open the HTTPS URL on your phone and enter the 8-character one-time code).
5. *(Optional)* Add TerpJar to your phone's Home Screen (`Share → Add to Home Screen` on iOS Safari, or `Install app` on Android Chrome) for a full-screen native-like PWA experience with live sync.

> **Full Guide & Troubleshooting:** See **[docs/TAILSCALE_SETUP.md](docs/TAILSCALE_SETUP.md)** for complete step-by-step instructions, **Tailscale App Hub** integration (`tailscale-app.json`), account locking, device revocation, and common troubleshooting tips.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `1` – `6` | Switch screens: **Today**, **Jars**, **Library**, **Terpenes**, **Insights**, **Settings** |
| `/` | Focus the search bar on **Jars** or **Library** |
| `Esc` | Clear an active search or close an open modal/menu |
| `Ctrl + Enter` | Save any open form, review, check-in, or note |
| `Ctrl + Shift + B` *(default)* | **Global Windows hotkey** — log 1 hit from anywhere, even when minimized to tray |

---

## Where Your Data Lives & Backups

- **Data Directory**: On Windows, TerpJar stores everything in `%LOCALAPPDATA%\TerpJar` (e.g., `C:\Users\<You>\AppData\Local\TerpJar`), intentionally outside OneDrive/cloud-synced folders:
  - `terpjar.db` — SQLite database (strains, batches, hits, reviews, check-ins, notes, settings).
  - `photos/` — Local jar and COA photos + generated thumbnails.
- **Backups & Portability** (**Settings → Data & backup**):
  - **Export JSON**: Full portable snapshot of your entire library, batches, reviews, check-ins, notes, hits, custom terpenes, smell map, and taxonomy settings.
  - **Import JSON**: Non-destructively merges/restores a JSON backup onto a PC.
  - **Export Hits CSV**: Spreadsheet-ready log of every session with timestamps, methods, amounts, and cost estimates.

---

## Customization & Themes

Open **Settings** (`6`) to tailor TerpJar to your workflow:
- **4 Theme Families × 4 Accents × Light/Dark/System**: Choose between *Field Guide*, *Ledger*, *Gage*, and *Draftsman*, each with 4 dedicated light/dark accent swatches, text scaling (`90%`–`120%`), and *Comfortable* / *Compact* density.
- **Custom Sub-Types & Condition Flaws**: Add or remove Concentrate/Cart sub-types, Ingestible forms (counted pieces vs. liquid `mL`/`mg`), and per-format condition/downside chips.
- **Custom Methods & Default Doses**: Create custom consumption methods (e.g., *Ball Vape*, *Chillum*, *Nano Drops*), choose which methods appear under each format, and set 1-tap default doses.

---

## Development & Testing

```powershell
# Start Vite dev server (frontend UI development)
npm run dev

# Type-check & build production frontend bundle into dist/
npm run build

# Run Electron against the built bundle
npm run electron

# Run frontend unit tests (terpene clock & personal nose math)
npm run test:unit

# Run backend SQLite + HTTP server + Tailscale auth tests
npm run test:backend

# Regenerate sample-data/terpjar-sample.json
npm run sample
```

---

## License

Released under the [MIT License](LICENSE).
