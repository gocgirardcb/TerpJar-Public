<div align="center">

  <img src="build/128x128@2x.png" alt="TerpJar Logo" width="96" height="96" />

  <h1>TerpJar</h1>

  <p>
    <strong>A local-first connoisseur cannabis stash manager, session logger, strain library, and terpene journal for Windows — with private mobile sync over Tailscale.</strong>
  </p>

  <p>
    <sub>Every jar, lab COA, tasting note, photo, and session stays on your PC in a local SQLite database. Zero cloud accounts, zero telemetry.</sub>
  </p>

  <p>
    <a href="https://github.com/gocgirardcb/TerpJar-Public/releases/latest"><img src="https://img.shields.io/github/v/release/gocgirardcb/TerpJar-Public?label=Download&color=2FA376" alt="Latest Release" /></a>
    <img src="https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011%20(x64)-1E3F31" alt="Windows 10/11" />
    <a href="docs/TAILSCALE_SETUP.md"><img src="https://img.shields.io/badge/Mobile-Tailscale%20Sync-4A6B5D" alt="Tailscale Mobile" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue" alt="MIT License" /></a>
  </p>

  <p>
    <a href="#quick-start"><strong>Download &amp; Quick Start</strong></a> ·
    <a href="#screenshots"><strong>Screenshots</strong></a> ·
    <a href="#features"><strong>Features</strong></a> ·
    <a href="#phone-sync"><strong>Phone Sync</strong></a> ·
    <a href="#shortcuts--data"><strong>Shortcuts &amp; Data</strong></a> ·
    <a href="#developers"><strong>Developers</strong></a>
  </p>

</div>

---

## Screenshots

<p align="center">
  <img src="docs/screenshots/today-hero.png" alt="TerpJar Today view — 1-tap Flower, Concentrate & Mix logging, pace strip, and 14-day session chart" width="100%" />
</p>

<table>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/jars-shelf.png" alt="Jars & Batch Shelf" width="100%" />
      <br />
      <sub><strong>Jars &amp; Batch Shelf</strong> — Lab COAs, radial terpene clocks, first-nose impressions &amp; batch-only flaw tags</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/library-verdicts.png" alt="Strain Library, Stepped Reviews & 6-Axis Scorecard" width="100%" />
      <br />
      <sub><strong>Resizable Library &amp; Verdicts</strong> — Permanent strain verdicts insulated from one bad batch, click-a-buy cards &amp; 90+ sub-notes</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/review-trichomes.png" alt="Stepped Batch Review — Flower Trichomes Step" width="100%" />
      <br />
      <sub><strong>Stepped Reviews &amp; Trichomes</strong> — One question at a time, plus clear / cloudy / amber maturity &amp; head checks for flower</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/new-buy-coa.png" alt="Batch & COA Editor with Dominant and Secondary Terpene Ranking" width="100%" />
      <br />
      <sub><strong>COA Entry &amp; Terpene Ranking</strong> — Live Dominant / Secondary badges, lab sum check &amp; personal nose forecast</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/terpene-oclock.png" alt="Terpene O'clock & Pinned Reference Card" width="100%" />
      <br />
      <sub><strong>Terpene O'clock</strong> — 12-spoke library fingerprint with ranked centre slices &amp; pinned terpene reference cards</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/smell-patterns.png" alt="Personal Smell Patterns — What Each Smell Means for You" width="100%" />
      <br />
      <sub><strong>Personal Smell Patterns</strong> — Dominant-terpene lift bars, usual staples, combos, secondary tells &amp; expandable jar cards</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/terpene-breakdown.png" alt="Terpene Fingerprint Breakdown & Nose vs. Label Comparison" width="100%" />
      <br />
      <sub><strong>Nose vs. Label Breakdown</strong> — Click any clock to compare your aroma notes against lab COAs &amp; find similar jars</sub>
    </td>
    <td width="50%" valign="top" align="center">
      <img src="docs/screenshots/insights-heatmap.png" alt="Insights, Rhythm Heatmap & Spend" width="100%" />
      <br />
      <sub><strong>Insights &amp; Potency</strong> — 7×24 session heatmap, method &amp; format splits, monthly spend &amp; estimated mg THC/day</sub>
    </td>
  </tr>
</table>

---

## Quick Start

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>1. Download for Windows (10 / 11 x64)</h3>
      <ul>
        <li>
          <strong><a href="https://github.com/gocgirardcb/TerpJar-Public/releases/download/v0.1.9/TerpJar.Setup.0.1.9.exe">Download Installer (<code>TerpJar.Setup.0.1.9.exe</code>)</a></strong><br />
          <sub>Recommended — installs with Desktop &amp; Start Menu shortcuts.</sub>
        </li>
        <li>
          <strong><a href="https://github.com/gocgirardcb/TerpJar-Public/releases/download/v0.1.9/TerpJar.0.1.9.exe">Download Portable (<code>TerpJar.0.1.9.exe</code>)</a></strong><br />
          <sub>Single-file executable — drop anywhere and run with zero installation.</sub>
        </li>
      </ul>
      <p><sub>Browse release notes on <a href="https://github.com/gocgirardcb/TerpJar-Public/releases/latest">GitHub Releases</a>. The executables are not code-signed; each release ships a <code>SHA256SUMS.txt</code> to verify your download against, and GitHub lists a SHA-256 digest for every asset.</sub></p>
    </td>
    <td width="50%" valign="top">
      <h3>2. Explore the Built-In Sample Stash</h3>
      <ol>
        <li>Launch TerpJar and click <strong>Load sample data…</strong> on the empty <strong>Jars</strong> shelf <em>(or in <strong>Settings → Data &amp; backup</strong>)</em>.</li>
        <li>Explore <strong>19 strains and 30 buys</strong> (Flower, Rosin, Hash, Carts, Edibles), <strong>26 reviews</strong> (with flower trichome checks), and <strong>about 600 sessions</strong> over five months — shifted by whole days up to today so every session keeps its time of day.</li>
        <li>Ready for your real stash? Click <strong>Settings → Data &amp; backup → Clear all data…</strong> to wipe sample items while keeping your theme &amp; paired phone.</li>
      </ol>
    </td>
  </tr>
</table>

<details>
<summary><strong>Run or Build from Source (Requires Node.js 22.5+ on Windows)</strong></summary>

TerpJar uses Node's built-in `node:sqlite` module (**Node.js 22.5+** LTS recommended).

```powershell
# Clone, install dependencies, build UI, and launch Electron
git clone https://github.com/gocgirardcb/TerpJar-Public.git
cd TerpJar-Public
npm install
npm start
```

**Optional — Build the `TerpJar.exe` root launcher** *(taskbar-pinnable shortcut that auto-rebuilds when source changes)*:

```powershell
npm run build:launcher
```

**Build standalone NSIS Installer + Portable `.exe` into `release/`**:

```powershell
npm run dist:win
```

</details>

---

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Today &amp; Mix Recipes</h3>
      <ul>
        <li><strong>1-Tap Session Logging</strong> across your <strong>Flower</strong> pool, <strong>Concentrate</strong> pool, pinned jar, or saved <strong>Mix</strong>.</li>
        <li><strong>Atomic Flower + Concentrate Mixes</strong> (<em>Live Rosin + Dry Herb</em>, <em>Hash + Dry Herb</em>, <em>Hash Hole Joint</em>, or custom) deduct both pools in one session.</li>
        <li><strong>Global Hotkey &amp; System Tray</strong> — log hits from anywhere (even fullscreen games) and track live 7-day pace, burn rate, days-until-dry &amp; auto dose calibration.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Stash &amp; Batch Flaws</h3>
      <ul>
        <li><strong>4 Formats</strong> — pooled <strong>Flower</strong> &amp; <strong>Concentrates</strong> (<code>g</code>), per-cart <strong>Vape Carts</strong> (<code>mL</code>, <code>510</code> or <code>AIO</code>), and piece or liquid <strong>Ingestibles</strong> (<code>mg</code> / <code>mL</code>).</li>
        <li><strong>Flexible COA Entry &amp; Photos</strong> — log full lab <code>%</code> COAs or bag-listed terpenes with live <strong>Dominant / Secondary</strong> ranking, plus up to 8 local photos per buy with lightbox zoom &amp; delete.</li>
        <li><strong>First Nose &amp; Batch Flaws</strong> — record seal-crack aroma impressions and batch-specific condition tags that never penalize the strain itself.</li>
      </ul>
      <details>
        <summary><sub>View built-in sub-types &amp; per-format flaw chips</sub></summary>
        <ul>
          <li><strong>Concentrate &amp; Cart sub-types:</strong> <em>Live Rosin, Hash Rosin, Live Resin, Hash, Badder / Budder, Shatter / Wax, Diamonds / Sauce, Distillate</em> + custom.</li>
          <li><strong>Ingestibles:</strong> <em>Edible, Capsule</em> (piece-counted) &amp; <em>Tincture, RSO</em> (<code>mg</code>/<code>mL</code>), with optional strain linking so strainless gummies stay out of your Strain Library.</li>
          <li><strong>Batch flaw sets:</strong> Flower (<em>Too Dry, Hay Smell, Poor Trim…</em>), Concentrate (<em>Sulfur Taste, Runny, Muted Terps, Dirty Melt…</em>), Vape Cart (<em>Bad Tech, Too Thick, Air Bubbles, Clogged, Burnt Coil…</em>), Ingestible (<em>Stale / Hard, Melted / Stuck, Uneven Dosing…</em>).</li>
        </ul>
      </details>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Stepped Reviews &amp; Strain Library</h3>
      <ul>
        <li><strong>One-Question-at-a-Time Reviews &amp; Separate Verdicts</strong> — stepped flow (<em>Smell &amp; taste → Effects → Trichomes → Scorecard → Score → Note</em>) for dated checkpoint batch reviews (<em>Fresh crack</em>, <em>2 weeks cured</em>…) and permanent strain verdicts that one bad jar never overwrites.</li>
        <li><strong>Flower Trichomes &amp; 6-Axis Scorecard</strong> — log optional loupe checks (<em>clear / cloudy / amber</em> split, head integrity, frost coverage &amp; head size) alongside <code>1–10</code> scores for <em>Flavour</em>, <em>Potency</em>, <em>Smoothness / Draw / Onset</em>, <em>Burn</em>, <em>Bag / Hardware appeal</em>, and <em>Value</em>.</li>
        <li><strong>Resizable Full-Width Library</strong> — drag-resizable strain index, click-a-buy batch cards to scope stats &amp; journal to one purchase, <strong>16 aroma families (90+ sub-notes</strong> + custom), and duplicate-strain merging.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Terpene O'clock &amp; Smell Patterns</h3>
      <ul>
        <li><strong>12-Spoke Radial Clocks</strong> — every labelled jar, strain, and smell roll-up renders a terpene fingerprint grouped into 5 smell families, with ranked hover tooltips (<em>Top</em>, <em>2nd</em>, <em>3rd</em>, or <em>Dominant</em>) on the centre slices.</li>
        <li><strong>Dominant-Terpene Smell Patterns</strong> — analyzes each jar's <strong>3 dominant terpenes</strong> (highest <code>%</code> or first 3 listed) to show what drives each aroma for <em>your</em> nose: <em>Your usual</em> staples, +25-point lift bars, <em>Listed first</em>, <em>Often without</em>, <em>Together</em> combos, telling secondary terpenes &amp; sub-note patterns.</li>
        <li><strong>Nose vs. Label &amp; Custom Taxonomy</strong> — click any clock to compare what you smelled against lab numbers, find chemically similar jars, or edit terpenes, smell families, clock spokes &amp; the 24-slot smell map right on the Terpenes page.</li>
      </ul>
      <details>
        <summary><sub>How Smell Patterns &amp; custom taxonomy work</sub></summary>
        <p>Once an aroma family appears on at least 3 labelled jars, TerpJar compares each jar's 3 dominant terpenes against your other jars (requiring at least 2 matching jars and a +25-point lead) and lets you expand the exact jars behind every smell. Every built-in terpene, smell family, spoke assignment, and 24-slot smell map word is editable directly on the <strong>Terpenes</strong> page.</p>
      </details>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Insights, Spend &amp; Potency</h3>
      <ul>
        <li><strong>7×24 Rhythm Heatmap</strong> — spot your peak session days and hours at a glance.</li>
        <li><strong>Spend &amp; Grower Leaderboards</strong> — track cost per hit, 30-day &amp; all-time spend, method breakdowns, and top growers by rating, value &amp; rebuy rate.</li>
        <li><strong>Estimated THC Intake</strong> — calculates 30-day average <code>mg THC / day</code> and <code>mg THC / hit</code> across lab-labelled batches.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h3>Private Phone Sync</h3>
      <ul>
        <li><strong>Zero LAN Exposure</strong> — TerpJar's local server binds strictly to <code>127.0.0.1:47830</code> and never opens a Wi-Fi or router port.</li>
        <li><strong>Tailscale End-to-End HTTPS</strong> — pairs your phone in 2 minutes via <strong>Tailscale Serve</strong> (<code>:8445</code>) and a one-time QR code.</li>
        <li><strong>Installable Mobile PWA</strong> — add to your iOS or Android Home Screen for full-screen native-feel logging with live SSE sync.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Phone Sync

1. Install [Tailscale](https://tailscale.com/download) on your **Windows PC** and **phone** (signed into the same tailnet) and enable **MagicDNS** + **HTTPS Certificates** in [Tailscale DNS Settings](https://login.tailscale.com/admin/dns).
2. In TerpJar on your PC, open **Settings → Phone access**, turn on **Direct address**, and click **Show pairing code**.
3. Scan the QR code from your phone *(and optionally choose **Add to Home Screen** / **Install app** for full-screen PWA mode)*.

> **Language:** TerpJar speaks English and French. It follows each device's language; change it in **Settings → Appearance → Language**.

> Full step-by-step walkthrough, `tailscale-app.json` App Hub setup, device revocation, and troubleshooting: **[docs/TAILSCALE_SETUP.md](docs/TAILSCALE_SETUP.md)**

---

## Shortcuts & Data

<table>
  <tr>
    <td width="52%" valign="top">
      <h3>Keyboard Shortcuts</h3>
      <table>
        <tr>
          <td><kbd>1</kbd> – <kbd>6</kbd></td>
          <td>Switch views (<strong>Today</strong>, <strong>Jars</strong>, <strong>Library</strong>, <strong>Terpenes</strong>, <strong>Insights</strong>, <strong>Settings</strong>)</td>
        </tr>
        <tr>
          <td><kbd>/</kbd></td>
          <td>Focus instant search on <strong>Jars</strong> or <strong>Library</strong></td>
        </tr>
        <tr>
          <td><kbd>Esc</kbd></td>
          <td>Clear active search or close modal / drawer</td>
        </tr>
        <tr>
          <td><kbd>Ctrl</kbd> + <kbd>Enter</kbd></td>
          <td>Save open form, stepped review (from any step), first impression, or note</td>
        </tr>
        <tr>
          <td><kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd></td>
          <td><strong>Global Windows hotkey</strong> — log 1 hit from anywhere (customizable)</td>
        </tr>
      </table>
    </td>
    <td width="48%" valign="top">
      <h3>Local Data, Backups &amp; Themes</h3>
      <ul>
        <li><strong>Offline Storage:</strong> Saved in <code>%LOCALAPPDATA%\TerpJar</code> (<code>terpjar.db</code> + <code>photos/</code>), outside OneDrive/cloud folders.</li>
        <li><strong>Portable Backups:</strong> Full <strong>JSON Export / non-destructive Import</strong> plus spreadsheet-ready <strong>Hits CSV</strong> in <em>Settings → Data &amp; backup</em>. Importing into a stash that already has jars merges: your pool totals grow by the jars added and your pinned jar stays. Backups from v0.1.4 and earlier (1–5 ratings) are converted to the 1–10 scale on import.</li>
        <li><strong>4 Theme Families &amp; Full-Width Layout:</strong> <em>Field Guide</em>, <em>Ledger</em>, <em>Gage</em>, and <em>Draftsman</em> — each with 4 light/dark accents, <code>90%–120%</code> text scaling, compact density, full-width pages, and a persisted resizable Library list.</li>
      </ul>
    </td>
  </tr>
</table>

---

## Developers

<details>
<summary><strong>Development, Testing &amp; Sample Data Commands</strong></summary>

```powershell
# Start Vite dev server (frontend UI iteration)
npm run dev

# Type-check & build production frontend bundle into dist/
npm run build

# Launch Electron against the built dist/ bundle
npm run electron

# Run frontend unit tests (terpene clock, smell patterns, tasting journal & i18n)
npm run test:unit

# Check that every UI string has a French translation
npm run check:i18n

# Run backend SQLite + HTTP server + Tailscale auth tests
npm run test:backend

# Build standalone offline dist-docs/README.html & TAILSCALE_SETUP.html
npm run build:docs

# Regenerate sample-data/terpjar-sample.json (see sample-data/README.md)
npm run sample
```

**Translations.** The English text in the source is the key: wrap anything a user reads in `t("…")` (or `tn` for plurals, `tx` for sentences with markup) from `src/i18n.ts`, and add its French to a file in `src/i18n/fr/`. `npm run check:i18n` lists strings that have no French yet; the unit tests fail on them too.

</details>

---

## License

Released under the [MIT License](LICENSE).
