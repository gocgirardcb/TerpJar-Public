import type { AnalyticsSnapshot, Batch, StrainType } from "../types/domain";
import { CATEGORY_LABELS, formatAmount, formatMethodLabel, formatMoney } from "../types/domain";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { hourMark, spokenHour, usePrefs } from "../prefs";

const PotencyView = lazy(() => import("./PotencyView").then((m) => ({ default: m.PotencyView })));

interface AnalyticsViewProps {
  analytics: AnalyticsSnapshot;
  batches: Batch[];
  currency: string;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_LONG = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
const HOUR_MARKS = [0, 6, 12, 18];
const TYPE_LABELS: Record<StrainType, string> = {
  indica: "Indica",
  hybrid: "Hybrid",
  sativa: "Sativa",
  cbd: "CBD",
};
const MONTH_FMT = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const SHORT_FMT = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

const formatHour = hourMark;

const pad2 = (n: number) => String(n).padStart(2, "0");
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—");

/** Buys grouped by calendar month, newest first. Batches are complete, so this is exact. */
function spendByMonth(batches: Batch[], limit = 6) {
  const months = new Map<string, { key: string; buys: number; spent: number }>();
  for (const b of batches) {
    const key = b.purchase_date.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
    const m = months.get(key) ?? { key, buys: 0, spent: 0 };
    m.buys += 1;
    m.spent += b.price;
    months.set(key, m);
  }
  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key)).slice(0, limit);
}

type InsightTab = "analytics" | "potency";
const INSIGHT_TABS: { id: InsightTab; label: string; subtitle: string }[] = [
  {
    id: "analytics",
    label: "Analytics",
    subtitle: "A short report on your last 30 days, then what you keep coming back to.",
  },
  {
    id: "potency",
    label: "Potency",
    subtitle: "THC, CBD and CBG: how strong you buy, how much you take, and whether it shows in your ratings.",
  },
];

export function AnalyticsView({ analytics, batches, currency }: AnalyticsViewProps) {
  const prefs = usePrefs();
  const [tab, setTab] = useState<InsightTab>("analytics");
  const [trendHoverIdx, setTrendHoverIdx] = useState<number | null>(null);
  const [trendFocusIdx, setTrendFocusIdx] = useState<number | null>(null);
  const [trendTapIdx, setTrendTapIdx] = useState<number | null>(null);
  const trendBarsRef = useRef<HTMLDivElement>(null);

  const [heatHover, setHeatHover] = useState<{ dayIdx: number; hour: number } | null>(null);
  const [heatFocus, setHeatFocus] = useState<{ dayIdx: number; hour: number } | null>(null);
  const [heatTap, setHeatTap] = useState<{ dayIdx: number; hour: number } | null>(null);
  const heatGridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (trendTapIdx === null) return;
    function onPointerDown(e: PointerEvent) {
      if (trendBarsRef.current?.contains(e.target as Node)) return;
      setTrendTapIdx(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [trendTapIdx]);

  useEffect(() => {
    if (heatTap === null) return;
    function onPointerDown(e: PointerEvent) {
      if (heatGridRef.current?.contains(e.target as Node)) return;
      setHeatTap(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [heatTap]);

  // The backend's heatmap rows run Monday to Sunday
  const dayOrder = prefs.weekStart === "sun" ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
  const {
    burn_rate: br,
    heatmap,
    peak_day,
    peak_hour,
    daily_trend_14d: trend,
    method_breakdown,
    category_breakdown,
    terpene_insights,
    grower_insights,
    type_insights,
  } = analytics;

  // Calendar weeks from the 14-day trend: exact counts, not averages
  const thisWeek = trend.slice(-7).reduce((s, d) => s + d.hits, 0);
  const lastWeek = trend.slice(-14, -7).reduce((s, d) => s + d.hits, 0);
  const weekDelta = lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null;
  const trendMax = Math.max(1, ...trend.map((d) => d.hits));
  const maxHeat = Math.max(1, ...heatmap.flat());
  const anyHits = heatmap.flat().some((v) => v > 0);
  const methodTotal = method_breakdown.reduce((s, m) => s + m.hit_count, 0);
  const formatTotal = category_breakdown.reduce((s, c) => s + c.total_spent, 0);
  const months = spendByMonth(batches);
  const monthMax = Math.max(1, ...months.map((m) => m.spent));
  const forecasts = br.item_forecasts.slice(0, 8);

  const activeTrendIdx = trendHoverIdx ?? trendFocusIdx ?? trendTapIdx;
  const inspectedTrend = activeTrendIdx != null ? trend[activeTrendIdx] : undefined;
  const activeHeat = heatHover ?? heatFocus ?? heatTap;

  const header = (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Insights</h1>
          <p className="page-subtitle">{INSIGHT_TABS.find((t) => t.id === tab)?.subtitle}</p>
        </div>
      </header>
      <div className="report-tabs" role="tablist" aria-label="Insights">
        {INSIGHT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`report-tab ${tab === t.id ? "active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
    </>
  );

  if (tab === "potency") {
    return (
      <>
        {header}
        <Suspense fallback={<p className="report-empty">Loading potency…</p>}>
          <PotencyView analytics={analytics} batches={batches} currency={currency} />
        </Suspense>
      </>
    );
  }

  return (
    <>
      {header}

      {/* Lede: the pace, in three numbers and a sentence */}
      <section className="report-lede">
        <div className="lbl report-kicker">Your 30-day pace</div>
        <dl className="report-figs">
          <div>
            <dt className="num">{br.avg_hits_per_day_30d.toFixed(1)}</dt>
            <dd>hits a day</dd>
          </div>
          <div>
            <dt className="num">
              {br.avg_grams_per_day_30d.toFixed(2)}
              <small> g</small>
            </dt>
            <dd>used a day</dd>
          </div>
          <div>
            <dt className="num">{formatMoney(br.cost_per_day_30d, currency)}</dt>
            <dd>a day, about {formatMoney(br.cost_per_month_30d, currency)} a month</dd>
          </div>
        </dl>
        <p className="report-prose">
          This week you logged <b className="num">{thisWeek}</b> {thisWeek === 1 ? "session" : "sessions"}
          {weekDelta == null
            ? "."
            : weekDelta === 0
              ? ", the same as the week before."
              : `, ${Math.abs(weekDelta)}% ${weekDelta > 0 ? "more" : "fewer"} than the week before (${lastWeek}).`}{" "}
          A hit costs about <b className="num">{formatMoney(br.avg_cost_per_rip, currency)}</b>. You bought{" "}
          <b className="num">{formatMoney(br.total_spent_30d, currency)}</b> of product in the last 30 days and{" "}
          <b className="num">{formatMoney(br.total_spent_all_time, currency)}</b> all time.
        </p>
      </section>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>Last 14 days</h2>
            <span className="lbl num">
              {inspectedTrend
                ? `${SHORT_FMT.format(new Date(inspectedTrend.date + "T12:00:00"))} · ${inspectedTrend.hits} ${inspectedTrend.hits === 1 ? "session" : "sessions"} · ${inspectedTrend.grams.toFixed(2)} g · ${formatMoney(inspectedTrend.cost, currency)}`
                : `${thisWeek} this week · ${lastWeek} last week`}
            </span>
          </div>
          {trend.length > 0 ? (
            <>
              <div
                ref={trendBarsRef}
                className="bars report-bars"
                role="group"
                aria-label={`Daily sessions over the last 14 days: ${thisWeek} this week, ${lastWeek} the week before`}
                onMouseLeave={() => setTrendHoverIdx(null)}
              >
                {trend.map((d, i) => {
                  const isActive = activeTrendIdx === i;
                  const label = `${SHORT_FMT.format(new Date(d.date + "T12:00:00"))}: ${d.hits} ${d.hits === 1 ? "session" : "sessions"} · ${d.grams.toFixed(2)} g · ${formatMoney(d.cost, currency)}`;
                  return (
                    <button
                      key={d.date}
                      type="button"
                      aria-label={label}
                      aria-pressed={trendTapIdx === i}
                      title={label}
                      onMouseEnter={() => setTrendHoverIdx(i)}
                      onFocus={() => setTrendFocusIdx(i)}
                      onBlur={() => setTrendFocusIdx((prev) => (prev === i ? null : prev))}
                      onClick={() => setTrendTapIdx((prev) => (prev === i ? null : i))}
                      style={{
                        flex: 1,
                        height: "100%",
                        display: "flex",
                        alignItems: "flex-end",
                        padding: 0,
                        border: 0,
                        background: "transparent",
                        cursor: "pointer",
                        opacity: activeTrendIdx !== null && !isActive ? 0.45 : 1,
                      }}
                    >
                      <i
                        className={`${i < trend.length - 7 ? "prev" : ""} ${i === trend.length - 1 ? "now" : ""}`}
                        style={{
                          width: "100%",
                          height: `${(d.hits / trendMax) * 100}%`,
                          ...(isActive ? { opacity: 1, background: "var(--accent)" } : null),
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="bars-x">
                <span>{SHORT_FMT.format(new Date(`${trend[0].date}T12:00:00`))}</span>
                <span>Week before · This week</span>
                <span>Today</span>
              </div>
            </>
          ) : (
            <p className="report-empty">Log a few sessions to see your daily rhythm.</p>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>Runway</h2>
            <span className="lbl num">
              {br.active_flower_grams.toFixed(1)} g flower · {br.active_concentrate_grams.toFixed(1)} g concentrate
            </span>
          </div>
          {br.days_until_dry_flower != null && (
            <p className="report-prose small">
              At your 30-day pace the flower stash lasts about{" "}
              <b className="num">{br.days_until_dry_flower.toFixed(1)} days</b>.
            </p>
          )}
          {forecasts.length === 0 ? (
            <p className="report-empty">Add jars and log hits to forecast how long each one lasts.</p>
          ) : (
            <div className="terps report-rows">
              {forecasts.map((f) => {
                const low = f.days_remaining != null && f.days_remaining < 4;
                return (
                  <div className={`terp ${low ? "low" : ""}`} key={f.batch_id}>
                    <span className="report-row-name">
                      {f.strain_name}
                      <small className="num">
                        {CATEGORY_LABELS[f.category]} · {formatAmount(f.remaining_amount, f.unit)} left
                      </small>
                    </span>
                    <span className="lead" />
                    <span className="p">
                      {f.days_remaining != null ? `~${f.days_remaining.toFixed(1)} days` : "calibrating"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <section className="report-sec">
        <div className="group-h">
          <h2>Rhythm</h2>
          {(anyHits || activeHeat) && (
            <span className="lbl num">
              {activeHeat
                ? `${DAY_NAMES[activeHeat.dayIdx]} · ${formatHour(activeHeat.hour)} · ${heatmap[activeHeat.dayIdx]?.[activeHeat.hour] ?? 0} ${(heatmap[activeHeat.dayIdx]?.[activeHeat.hour] ?? 0) === 1 ? "hit" : "hits"}`
                : `Peak: ${DAY_NAMES[peak_day] ?? "—"} · ${formatHour(peak_hour)}`}
            </span>
          )}
        </div>
        {anyHits ? (
          <>
            <p className="report-prose small">
              You smoke most on <b>{DAY_LONG[peak_day] ?? "—"}</b>, and most often around{" "}
              <b>{spokenHour(peak_hour)}</b>.
            </p>
            <div
              ref={heatGridRef}
              className="heat"
              role="group"
              aria-label="Sessions by weekday and hour"
              onMouseLeave={() => setHeatHover(null)}
            >
              <div className="heatmap-grid heat-hours">
                <span />
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="num">
                    {HOUR_MARKS.includes(h) ? formatHour(h) : ""}
                  </span>
                ))}
              </div>
              {dayOrder.map((d) => DAY_NAMES[d]).map((day) => {
                const d = DAY_NAMES.indexOf(day);
                return (
                <div key={day} className="heatmap-grid">
                  <span className="heat-day">{day}</span>
                  {Array.from({ length: 24 }, (_, h) => {
                    const v = heatmap[d]?.[h] ?? 0;
                    const intensity = v > 0 ? 0.2 + 0.8 * (v / maxHeat) : 0;
                    const isActive = activeHeat?.dayIdx === d && activeHeat.hour === h;
                    const label = `${day} · ${formatHour(h)} · ${v} ${v === 1 ? "hit" : "hits"}`;
                    return (
                      <button
                        key={h}
                        type="button"
                        className="heatmap-cell"
                        aria-label={label}
                        aria-pressed={heatTap?.dayIdx === d && heatTap.hour === h}
                        title={label}
                        onMouseEnter={() => setHeatHover({ dayIdx: d, hour: h })}
                        onFocus={() => setHeatFocus({ dayIdx: d, hour: h })}
                        onBlur={() =>
                          setHeatFocus((prev) => (prev && prev.dayIdx === d && prev.hour === h ? null : prev))
                        }
                        onClick={() =>
                          setHeatTap((prev) =>
                            prev && prev.dayIdx === d && prev.hour === h ? null : { dayIdx: d, hour: h },
                          )
                        }
                        style={{
                          padding: 0,
                          border: 0,
                          cursor: "pointer",
                          boxShadow: isActive ? "0 0 0 1.5px var(--ink)" : undefined,
                          ...(v > 0
                            ? {
                                background: `color-mix(in srgb, var(--accent) ${Math.round(intensity * 100)}%, var(--fill))`,
                              }
                            : undefined),
                        }}
                      />
                    );
                  })}
                </div>
                );
              })}
            </div>
            <div
              className="num"
              aria-hidden="true"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "flex-end",
                gap: 5,
                marginTop: 8,
                fontSize: 11,
                color: "var(--muted)",
              }}
            >
              <span>0</span>
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <span
                  key={t}
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 2,
                    background:
                      t === 0
                        ? "var(--fill)"
                        : `color-mix(in srgb, var(--accent) ${Math.round((0.2 + 0.8 * t) * 100)}%, var(--fill))`,
                    border: "1px solid var(--line)",
                  }}
                />
              ))}
              <span>→ {maxHeat} peak</span>
            </div>
          </>
        ) : (
          <p className="report-empty">Your weekday and time-of-day pattern shows up after a few sessions.</p>
        )}
      </section>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>By method</h2>
            <span className="lbl num">{methodTotal} hits</span>
          </div>
          {method_breakdown.length === 0 ? (
            <p className="report-empty">Log hits to see how you take it.</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable">
                <thead>
                  <tr>
                    <th>Method</th>
                    <th className="r-n">Hits</th>
                    <th className="r-n r-opt">Amount</th>
                    <th className="r-n">Cost</th>
                    <th className="r-n">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {method_breakdown.map((m) => (
                    <tr key={m.method}>
                      <td>{formatMethodLabel(m.method)}</td>
                      <td className="r-n num">{m.hit_count}</td>
                      <td className="r-n r-opt num">{formatAmount(m.total_amount, m.unit)}</td>
                      <td className="r-n num">{formatMoney(m.total_cost, currency)}</td>
                      <td className="r-n num">{pct(m.hit_count, methodTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>By format</h2>
            <span className="lbl num">{formatMoney(formatTotal, currency)} spent</span>
          </div>
          {category_breakdown.length === 0 ? (
            <p className="report-empty">Add buys to compare flower, concentrates, carts and edibles.</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable">
                <thead>
                  <tr>
                    <th>Format</th>
                    <th className="r-n">Buys</th>
                    <th className="r-n">Hits</th>
                    <th className="r-n">Spent</th>
                    <th className="r-n">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {category_breakdown.map((c) => (
                    <tr key={c.category}>
                      <td>{CATEGORY_LABELS[c.category]}</td>
                      <td className="r-n num">{c.batch_count}</td>
                      <td className="r-n num">{c.hit_count}</td>
                      <td className="r-n num">{formatMoney(c.total_spent, currency)}</td>
                      <td className="r-n num">{pct(c.total_spent, formatTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {type_insights.length > 0 && (
            <p className="report-types">
              {type_insights.map((t) => (
                <span key={t.strain_type}>
                  <span className={`badge badge-${t.strain_type}`}>{TYPE_LABELS[t.strain_type]}</span>{" "}
                  <span className="num">
                    {t.batch_count} {t.batch_count === 1 ? "buy" : "buys"}
                    {t.avg_rating != null ? ` · ${t.avg_rating.toFixed(1)} avg` : ""}
                  </span>
                </span>
              ))}
            </p>
          )}
        </section>
      </div>

      {months.length > 0 && (
        <section className="report-sec">
          <div className="group-h">
            <h2>Spending by month</h2>
            <span className="lbl">From your logged buys</span>
          </div>
          <div className="months">
            {months.map((m) => {
              const [y, mo] = m.key.split("-").map(Number);
              return (
                <div className="month" key={m.key}>
                  <span className="month-name">{MONTH_FMT.format(new Date(y, mo - 1, 15))}</span>
                  <span className="month-track" aria-hidden="true">
                    <i style={{ width: `${(m.spent / monthMax) * 100}%` }} />
                  </span>
                  <span className="month-buys num">
                    {m.buys} {m.buys === 1 ? "buy" : "buys"}
                  </span>
                  <span className="month-spent num">{formatMoney(m.spent, currency)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>Terpenes you rate highest</h2>
          </div>
          {terpene_insights.length === 0 ? (
            <p className="report-empty">Log terpenes on your buys and rate them to see which ones work for you.</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable ranked">
                <thead>
                  <tr>
                    <th className="r-rank">No.</th>
                    <th>Terpene</th>
                    <th className="r-n">Buys</th>
                    <th className="r-n r-opt">Avg %</th>
                    <th className="r-n">Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {terpene_insights.slice(0, 8).map((t, i) => (
                    <tr key={t.name}>
                      <td className="r-rank num">{pad2(i + 1)}</td>
                      <td>
                        <div className="t-name">{t.name}</div>
                        {t.top_effects.length > 0 && <div className="t-sub">{t.top_effects.join(", ")}</div>}
                      </td>
                      <td className="r-n num">{t.batch_count}</td>
                      <td className="r-n r-opt num">{t.measured_count > 0 ? `${t.avg_pct.toFixed(2)}%` : "no %"}</td>
                      <td className="r-n num">{t.avg_rating > 0 ? t.avg_rating.toFixed(1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>Producers</h2>
          </div>
          {grower_insights.length === 0 ? (
            <p className="report-empty">Add grower names to your buys to compare consistency and value.</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable ranked">
                <thead>
                  <tr>
                    <th className="r-rank">No.</th>
                    <th>Grower</th>
                    <th className="r-n">Rating</th>
                    <th className="r-n r-opt">Value</th>
                    <th className="r-n">Rebuy</th>
                  </tr>
                </thead>
                <tbody>
                  {grower_insights.slice(0, 8).map((g, i) => (
                    <tr key={g.grower}>
                      <td className="r-rank num">{pad2(i + 1)}</td>
                      <td>
                        <div className="t-name">{g.grower}</div>
                        <div className="t-sub num">
                          {g.batch_count} {g.batch_count === 1 ? "buy" : "buys"} ·{" "}
                          {formatMoney(g.total_spent, currency)}
                        </div>
                      </td>
                      <td className="r-n num">{g.avg_rating > 0 ? g.avg_rating.toFixed(1) : "—"}</td>
                      <td className="r-n r-opt num">{g.avg_value_score > 0 ? g.avg_value_score.toFixed(1) : "—"}</td>
                      <td className="r-n num">{Math.round(g.buy_again_rate)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
