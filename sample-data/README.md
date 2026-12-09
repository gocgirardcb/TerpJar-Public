# TerpJar Sample Data Pack

[`terpjar-sample.json`](terpjar-sample.json) is a ready-to-import demo stash, so you can explore every view, chart, review workflow, and terpene clock in TerpJar before logging your own.

It is one made-up person's last five months: what they bought, what they smoked and when, and what they thought of it. Growers and shops are invented; strain names are common cultivar names.

## What's Inside
- **19 Strains, 30 Buys** across all four formats:
  - **Flower** (20 buys): eighths, quarters and two half ounces; full lab-percentage labels and dominant-only labels; the same strain from different growers; one strain bought fresh and again four months old; two jars still sealed.
  - **Concentrates** (4): two *Live Rosin*, a pressed *Hash*, and a runny *Badder*.
  - **Vape Carts** (2): a *Live Rosin* all-in-one and a clogged *Distillate* 510.
  - **Ingestibles** (4): strainless gummies bought twice, strain-linked rosin chews, and a tincture measured in `mL`.
- **26 Scorecard Reviews** with their own scores on every axis and a **trichome check** on the flower, **18 First-Nose Entries**, **12 Sesh Check-Ins** (*Better* / *Same* / *Faded*, some with timed moments), **7 Notes**, and **9 Strain Verdicts** kept apart from the jars.
- **About 600 Sessions** over roughly 160 days: mostly evenings, heavier on Friday night and the weekend, five days away with nothing logged, plus **Flower + Live Rosin Mix** sessions.

The numbers agree with each other. Every finished jar was smoked down to its full weight, the flower and concentrate totals equal what is left in the open jars, and spend, pace, cost per hit and `mg THC` a day all come from the same sessions.

## How to Load It
1. **One-click inside TerpJar (Recommended)**:
   - Open **Settings → Data & backup → Sample data pack → Load sample data…** (or click **Load sample data…** on an empty **Jars** shelf).
   - Loaded this way, the dates move forward by whole days so the pack ends today, and every session keeps its time of day. Sessions the pack has for later today than now are held back, so the **Today** view fills in as the day goes on: load it in the evening for a full day.
2. **Manual JSON Import**:
   - Open **Settings → Data & backup → Restore → Import JSON…** and select `sample-data/terpjar-sample.json`. Dates stay as they were when the pack was built.

Loading adds to what is already there. To look at the sample on its own, load it into an empty stash.

## How to Clear It Afterwards
When you're done testing and want a clean slate for your own stash:
- Go to **Settings → Data & backup → Clear stash & history → Clear all data…**
- Your theme, display preferences, custom taxonomy, and paired Tailscale devices stay untouched.

## Regenerating the Sample Pack
Developers modifying the sample dataset can edit [`scripts/build-sample-db.mjs`](../scripts/build-sample-db.mjs) and run:

```powershell
npm run sample
```

The jars and what is written about them are listed by hand in that script. The sessions are worked out from the jars, so the session count changes a little with the weekday the pack is built on.
