# TerpJar Sample Data Pack

[`terpjar-sample.json`](terpjar-sample.json) is a ready-to-import demo dataset so you can explore every view, chart, review workflow, and terpene clock in TerpJar before logging your own stash.

## What's Inside
- **15 Strains** across Indica, Sativa, and balanced/leaning Hybrids (with lineage and independent strain-level verdicts).
- **24 Buys** spanning all four formats:
  - **Flower** jars (both full lab-percentage COAs and dominant-only terpene bag labels, repeat buys across different growers, first-nose-only sealed jars, and cure flaws like *Too Dry* / *Old / Stale*).
  - **Concentrates** (*Live Rosin* and *Badder / Budder*, including concentrate condition flaws like *Runny* / *Muted Terps*).
  - **Vape Carts** (*Live Rosin* ceramic cart and *Distillate* cart, including hardware/oil condition flaws like *Air Bubbles* / *Too Thick*).
  - **Ingestibles** (strainless gummies, strain-linked live-rosin chews, and a liquid `mL` tincture).
- **21 Scorecard Reviews**, **8 Quick Check-Ins** (*Same* / *Faded* over time), and **4 Dated Notes**.
- **115 Logged Sessions**, including **Flower + Live Rosin Mix** sessions, populating the 14-day chart, 7-day/30-day pace metrics, rhythm heatmap, grower leaderboard, potency (`mg THC`), and personal smell clocks.

## How to Load It
1. **One-click inside TerpJar (Recommended)**:
   - Open **Settings → Data & backup → Sample data pack → Load sample data…** (or click **Load sample data…** on an empty **Jars** shelf).
   - When loaded via this button, TerpJar automatically shifts all sample dates relative to today so 7-day, 14-day, and 30-day charts are always fresh.
2. **Manual JSON Import**:
   - Open **Settings → Data & backup → Restore → Import JSON…** and select `sample-data/terpjar-sample.json`.

## How to Clear It Afterwards
When you're done testing and want a clean slate for your own stash:
- Go to **Settings → Data & backup → Clear stash & history → Clear all data…**
- Your theme, display preferences, custom taxonomy, and paired Tailscale devices stay untouched.

## Regenerating the Sample Pack
Developers modifying the sample dataset can edit [`scripts/build-sample-db.mjs`](../scripts/build-sample-db.mjs) and run:

```powershell
npm run sample
```
