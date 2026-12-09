# TerpJar README Screenshots

`README.md` embeds nine screenshots in this folder (captured after clicking **Load sample data…** so every chart, batch card, stepped review, trichome check, and terpene clock is populated):

| Filename | Screen to Capture |
| :--- | :--- |
| `today-hero.png` | **Today** (`1`) — Flower & Concentrate pools, Mix recipes, recent sessions, 7-day pace strip, and active rotation |
| `jars-shelf.png` | **Jars** (`2`) — Full-width batch cards with 1–10 ratings, COA terpenes, radial terpene clocks, and batch flaw tags |
| `library-verdicts.png` | **Library** (`3`) — Resizable strain index, permanent strain verdict, and multi-buy batch cards |
| `review-trichomes.png` | **Stepped Batch Review** — 6-step progress bar on the flower **Trichomes** step (clear / cloudy / amber split & head checks) |
| `new-buy-coa.png` | **Batch / COA Editor** — Terpene picker with live **Dominant / Secondary** ranking badges, lab sum, and nose forecast |
| `terpene-oclock.png` | **Terpenes** (`4`) — 12-spoke Terpene O'clock fingerprint with a pinned terpene reference card |
| `smell-patterns.png` | **Terpenes — Smell Patterns** — *What each smell means for you* cards, *Your usual* callout, lift bars, combos, secondary tells & expanded jars |
| `terpene-breakdown.png` | **Fingerprint Breakdown** — Labelled 12-spoke dial with outer nose arcs, nose-vs-label comparison, and tasting notes |
| `insights-heatmap.png` | **Insights** (`5`) — 7×24 session rhythm heatmap, method & format tables, and monthly spend |

> **Packaging note:** `package.json` (`build.files`) does not bundle `docs/screenshots/*.png` inside `app.asar`, so images here only embed into the standalone `README.html` built by `npm run build:docs`.
