// Moves the sample pack's dates so its last day is today.
//
// The pack is shifted by whole days and every time keeps its hour on the clock, so an
// evening session stays an evening session whatever time of day the pack is loaded.
// (Shifting by the exact time since the pack was built would turn the session heatmap
// round by however many hours that happened to be.) Sessions the pack has for later
// today than now are dealt with at the end.

const DAY_MS = 86_400_000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Changes `bundle` (a parsed sample export) in place and returns it. */
export function shiftSampleBundle(bundle, now = new Date()) {
  if (!bundle || typeof bundle !== "object") return bundle;
  const exported = new Date(bundle.exported_at || "");
  const deltaDays = Number.isNaN(exported.getTime())
    ? 0
    : Math.round((startOfDay(now) - startOfDay(exported)) / DAY_MS);
  const nowMs = now.getTime();

  const shiftYmd = (s) => {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(`${s}T12:00:00`);
    if (Number.isNaN(d.getTime())) return s;
    d.setDate(d.getDate() + deltaDays);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  /** The shifted time in ms, or null when `s` is not a date. */
  const shiftMs = (s) => {
    if (typeof s !== "string" || !s) return null;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    d.setDate(d.getDate() + deltaDays);
    return d.getTime();
  };
  const shiftIso = (s) => {
    const ms = shiftMs(s);
    return ms == null ? s : new Date(Math.min(ms, nowMs - 5 * 60_000)).toISOString();
  };

  bundle.exported_at = now.toISOString();
  for (const st of bundle.strains ?? []) {
    st.created_at = shiftIso(st.created_at);
    if (st.review) st.review.updated_at = shiftIso(st.review.updated_at);
  }
  for (const b of bundle.batches ?? []) {
    b.purchase_date = shiftYmd(b.purchase_date);
    b.harvest_date = shiftYmd(b.harvest_date);
    b.created_at = shiftIso(b.created_at);
    if (b.review) {
      b.review.created_at = shiftIso(b.review.created_at);
      b.review.updated_at = shiftIso(b.review.updated_at);
    }
    for (const r of b.reviews ?? []) {
      r.created_at = shiftIso(r.created_at);
      r.updated_at = shiftIso(r.updated_at);
    }
    for (const c of b.checkins ?? []) {
      c.created_at = shiftIso(c.created_at);
      if (c.updated_at) c.updated_at = shiftIso(c.updated_at);
    }
  }
  for (const n of bundle.notes ?? []) {
    n.created_at = shiftIso(n.created_at);
    n.updated_at = shiftIso(n.updated_at);
  }

  // Sessions the pack has later today than now. A few are kept, moved to the last hour
  // or two, as many as the time of day makes believable (none first thing in the
  // morning, four by late afternoon). The rest go back a week to the same hour, or a
  // day when their jar wasn't bought yet a week ago. The two halves of a mix share a time.
  const boughtMs = new Map((bundle.batches ?? []).map((b) => [b.id, Date.parse(b.created_at)]));
  const hits = (bundle.hits ?? []).map((h) => ({ h, ms: shiftMs(h.logged_at) }));
  const groupBoughtMs = new Map();
  for (const { h } of hits) {
    if (!h.mix_group_id) continue;
    const bMs = boughtMs.get(h.batch_id) ?? 0;
    const prev = groupBoughtMs.get(h.mix_group_id) ?? 0;
    if (bMs > prev) groupBoughtMs.set(h.mix_group_id, bMs);
  }
  const late = [...new Set(hits.filter((x) => x.ms != null && x.ms > nowMs).map((x) => x.ms))].sort((a, b) => a - b);
  const keep = Math.min(late.length, Math.max(0, Math.floor((now.getHours() + now.getMinutes() / 60 - 9) / 2)));
  const firstKept = late.length - keep;
  for (const x of hits) {
    if (x.ms == null) continue;
    const i = late.indexOf(x.ms);
    let ms = x.ms;
    if (i >= firstKept) {
      ms = nowMs - ((late.length - i - 1) * 50 + 10) * 60_000;
    } else if (i >= 0) {
      const minBought = x.h.mix_group_id
        ? (groupBoughtMs.get(x.h.mix_group_id) ?? 0)
        : (boughtMs.get(x.h.batch_id) ?? 0);
      const d = new Date(x.ms);
      d.setDate(d.getDate() - 7);
      if (d.getTime() < minBought) d.setDate(d.getDate() + 6);
      if (d.getTime() < minBought) {
        ms = Math.min(nowMs - 60_000, Math.max(minBought + 60_000, nowMs - 30 * 60_000));
      } else {
        ms = d.getTime();
      }
    }
    x.h.logged_at = new Date(ms).toISOString();
  }
  return bundle;
}
