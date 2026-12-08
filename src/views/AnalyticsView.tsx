import type { AnalyticsSnapshot, Batch, StrainType } from "../types/domain";
import { CATEGORY_LABELS, formatAmount, formatMethodLabel, formatMoney } from "../types/domain";
import { useEffect, useRef, useState } from "react";
import { hourMark, spokenHour, usePrefs } from "../prefs";
import { PotencyView } from "./PotencyView";
import { getLocale, t, tn, tx } from "../i18n";

interface AnalyticsViewProps {
  analytics: AnalyticsSnapshot;
  batches: Batch[];
  currency: string;
}

const DAY_NAMES = [t("Mon"), t("Tue"), t("Wed"), t("Thu"), t("Fri"), t("Sat"), t("Sun")];
const DAY_LONG = [
  t("Mondays"),
  t("Tuesdays"),
  t("Wednesdays"),
  t("Thursdays"),
  t("Fridays"),
  t("Saturdays"),
  t("Sundays"),
];
const HOUR_MARKS = [0, 6, 12, 18];
const TYPE_LABELS: Record<StrainType, string> = {
  indica: t("Indica"),
  hybrid: t("Hybrid"),
  sativa: t("Sativa"),
  cbd: "CBD",
};
const MONTH_FMT = new Intl.DateTimeFormat(getLocale(), { month: "long", year: "numeric" });
const SHORT_FMT = new Intl.DateTimeFormat(getLocale(), { month: "short", day: "numeric" });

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
    label: t("Analytics"),
    subtitle: t("A short report on your last 30 days, then what you keep coming back to."),
  },
  {
    id: "potency",
    label: t("Potency"),
    subtitle: t(
      "THC, CBD and CBG: how strong you buy, how much you take, and whether it shows in your ratings.",
    ),
  },
];

/** The desktop names the two pooled rows in English ("Flower Stash (3 jars)"); reword them here. */
function poolName(batchId: string, name: string) {
  const jars = Number(/\((\d+) jars?\)/.exec(name)?.[1]);
  if (!Number.isFinite(jars)) return name;
  if (batchId === "pool:flower") return tn(jars, "Flower stash ({n} jar)", "Flower stash ({n} jars)");
  if (batchId === "pool:concentrate") return tn(jars, "Concentrate stash ({n} jar)", "Concentrate stash ({n} jars)");
  return name;
}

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
          <h1 className="page-title">{t("Insights")}</h1>
          <p className="page-subtitle">{INSIGHT_TABS.find((it) => it.id === tab)?.subtitle}</p>
        </div>
      </header>
      <div className="report-tabs" role="tablist" aria-label={t("Insights")}>
        {INSIGHT_TABS.map((it) => (
          <button
            key={it.id}
            type="button"
            role="tab"
            aria-selected={tab === it.id}
            className={`report-tab ${tab === it.id ? "active" : ""}`}
            onClick={() => setTab(it.id)}
          >
            {it.label}
          </button>
        ))}
      </div>
    </>
  );

  if (tab === "potency") {
    return (
      <>
        {header}
        <PotencyView analytics={analytics} batches={batches} currency={currency} />
      </>
    );
  }

  return (
    <>
      {header}

      {/* Lede: the pace, in three numbers and a sentence */}
      <section className="report-lede">
        <div className="lbl report-kicker">{t("Your 30-day pace")}</div>
        <dl className="report-figs">
          <div>
            <dt className="num">{br.avg_hits_per_day_30d.toFixed(1)}</dt>
            <dd>{t("hits a day")}</dd>
          </div>
          <div>
            <dt className="num">
              {br.avg_grams_per_day_30d.toFixed(2)}
              <small> g</small>
            </dt>
            <dd>{t("used a day")}</dd>
          </div>
          <div>
            <dt className="num">{formatMoney(br.cost_per_day_30d, currency)}</dt>
            <dd>{t("a day, about {amount} a month", { amount: formatMoney(br.cost_per_month_30d, currency) })}</dd>
          </div>
        </dl>
        <p className="report-prose">
          {(() => {
            const vars = {
              n: <b className="num">{thisWeek}</b>,
              sessions: tn(thisWeek, "session", "sessions"),
              pct: Math.abs(weekDelta ?? 0),
              last: lastWeek,
            };
            if (weekDelta == null) return tx("This week you logged {n} {sessions}.", vars);
            if (weekDelta === 0) return tx("This week you logged {n} {sessions}, the same as the week before.", vars);
            return weekDelta > 0
              ? tx("This week you logged {n} {sessions}, {pct}% more than the week before ({last}).", vars)
              : tx("This week you logged {n} {sessions}, {pct}% fewer than the week before ({last}).", vars);
          })()}{" "}
          {tx("A hit costs about {cost}.", {
            cost: <b className="num">{formatMoney(br.avg_cost_per_rip, currency)}</b>,
          })}{" "}
          {tx("You bought {recent} of product in the last 30 days and {total} all time.", {
            recent: <b className="num">{formatMoney(br.total_spent_30d, currency)}</b>,
            total: <b className="num">{formatMoney(br.total_spent_all_time, currency)}</b>,
          })}
        </p>
      </section>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Last 14 days")}</h2>
            <span className="lbl num">
              {inspectedTrend
                ? `${SHORT_FMT.format(new Date(inspectedTrend.date + "T12:00:00"))} · ${tn(inspectedTrend.hits, "{n} session", "{n} sessions")} · ${inspectedTrend.grams.toFixed(2)} g · ${formatMoney(inspectedTrend.cost, currency)}`
                : `${t("{n} this week", { n: thisWeek })} · ${t("{n} last week", { n: lastWeek })}`}
            </span>
          </div>
          {trend.length > 0 ? (
            <>
              <div
                ref={trendBarsRef}
                className="bars report-bars"
                role="group"
                aria-label={t("Daily sessions over the last 14 days: {thisWeek} this week, {lastWeek} the week before", {
                  thisWeek,
                  lastWeek,
                })}
                onMouseLeave={() => setTrendHoverIdx(null)}
              >
                {trend.map((d, i) => {
                  const isActive = activeTrendIdx === i;
                  const label = t("{label}: {value}", {
                    label: SHORT_FMT.format(new Date(d.date + "T12:00:00")),
                    value: `${tn(d.hits, "{n} session", "{n} sessions")} · ${d.grams.toFixed(2)} g · ${formatMoney(d.cost, currency)}`,
                  });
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
                <span>{t("Week before · This week")}</span>
                <span>{t("Today")}</span>
              </div>
            </>
          ) : (
            <p className="report-empty">{t("Log a few sessions to see your daily rhythm.")}</p>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Runway")}</h2>
            <span className="lbl num">
              {t("{n} g flower", { n: br.active_flower_grams.toFixed(1) })} ·{" "}
              {t("{n} g concentrate", { n: br.active_concentrate_grams.toFixed(1) })}
            </span>
          </div>
          {br.days_until_dry_flower != null && (
            <p className="report-prose small">
              {tx("At your 30-day pace the flower stash lasts about {days}.", {
                days: (
                  <b className="num">
                    {tn(br.days_until_dry_flower, "{n} day", "{n} days", { n: br.days_until_dry_flower.toFixed(1) })}
                  </b>
                ),
              })}
            </p>
          )}
          {forecasts.length === 0 ? (
            <p className="report-empty">{t("Add jars and log hits to forecast how long each one lasts.")}</p>
          ) : (
            <div className="terps report-rows">
              {forecasts.map((f) => {
                const low = f.days_remaining != null && f.days_remaining < 4;
                return (
                  <div className={`terp ${low ? "low" : ""}`} key={f.batch_id}>
                    <span className="report-row-name">
                      {poolName(f.batch_id, f.strain_name)}
                      <small className="num">
                        {t(CATEGORY_LABELS[f.category])} ·{" "}
                        {t("{amount} left", { amount: formatAmount(f.remaining_amount, f.unit) })}
                      </small>
                    </span>
                    <span className="lead" />
                    <span className="p">
                      {f.days_remaining != null
                        ? tn(f.days_remaining, "~{n} day", "~{n} days", { n: f.days_remaining.toFixed(1) })
                        : t("calibrating")}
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
          <h2>{t("Rhythm")}</h2>
          {(anyHits || activeHeat) && (
            <span className="lbl num">
              {activeHeat
                ? `${DAY_NAMES[activeHeat.dayIdx]} · ${formatHour(activeHeat.hour)} · ${tn(heatmap[activeHeat.dayIdx]?.[activeHeat.hour] ?? 0, "{n} hit", "{n} hits")}`
                : t("Peak: {when}", { when: `${DAY_NAMES[peak_day] ?? "—"} · ${formatHour(peak_hour)}` })}
            </span>
          )}
        </div>
        {anyHits ? (
          <>
            <p className="report-prose small">
              {tx("You smoke most on {day}, and most often around {hour}.", {
                day: <b>{DAY_LONG[peak_day] ?? "—"}</b>,
                hour: <b>{spokenHour(peak_hour)}</b>,
              })}
            </p>
            <div
              ref={heatGridRef}
              className="heat"
              role="group"
              aria-label={t("Sessions by weekday and hour")}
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
                    const label = `${day} · ${formatHour(h)} · ${tn(v, "{n} hit", "{n} hits")}`;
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
              {[0, 0.25, 0.5, 0.75, 1].map((step) => (
                <span
                  key={step}
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 2,
                    background:
                      step === 0
                        ? "var(--fill)"
                        : `color-mix(in srgb, var(--accent) ${Math.round((0.2 + 0.8 * step) * 100)}%, var(--fill))`,
                    border: "1px solid var(--line)",
                  }}
                />
              ))}
              <span>{t("→ {n} peak", { n: maxHeat })}</span>
            </div>
          </>
        ) : (
          <p className="report-empty">{t("Your weekday and time-of-day pattern shows up after a few sessions.")}</p>
        )}
      </section>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("By method")}</h2>
            <span className="lbl num">{tn(methodTotal, "{n} hit", "{n} hits")}</span>
          </div>
          {method_breakdown.length === 0 ? (
            <p className="report-empty">{t("Log hits to see how you take it.")}</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable">
                <thead>
                  <tr>
                    <th>{t("Method")}</th>
                    <th className="r-n">{t("Hits")}</th>
                    <th className="r-n r-opt">{t("Amount")}</th>
                    <th className="r-n">{t("Cost")}</th>
                    <th className="r-n">{t("Share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {method_breakdown.map((m) => (
                    <tr key={m.method}>
                      <td>{t(formatMethodLabel(m.method))}</td>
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
            <h2>{t("By format")}</h2>
            <span className="lbl num">{t("{amount} spent", { amount: formatMoney(formatTotal, currency) })}</span>
          </div>
          {category_breakdown.length === 0 ? (
            <p className="report-empty">{t("Add buys to compare flower, concentrates, carts and edibles.")}</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable">
                <thead>
                  <tr>
                    <th>{t("Format")}</th>
                    <th className="r-n">{t("Buys")}</th>
                    <th className="r-n">{t("Hits")}</th>
                    <th className="r-n">{t("Spent")}</th>
                    <th className="r-n">{t("Share")}</th>
                  </tr>
                </thead>
                <tbody>
                  {category_breakdown.map((c) => (
                    <tr key={c.category}>
                      <td>{t(CATEGORY_LABELS[c.category])}</td>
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
              {type_insights.map((ti) => (
                <span key={ti.strain_type}>
                  <span className={`badge badge-${ti.strain_type}`}>{TYPE_LABELS[ti.strain_type]}</span>{" "}
                  <span className="num">
                    {tn(ti.batch_count, "{n} buy", "{n} buys")}
                    {ti.avg_rating != null ? ` · ${t("{n} avg", { n: ti.avg_rating.toFixed(1) })}` : ""}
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
            <h2>{t("Spending by month")}</h2>
            <span className="lbl">{t("From your logged buys")}</span>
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
                  <span className="month-buys num">{tn(m.buys, "{n} buy", "{n} buys")}</span>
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
            <h2>{t("Terpenes you rate highest")}</h2>
          </div>
          {terpene_insights.length === 0 ? (
            <p className="report-empty">
              {t("Log terpenes on your buys and rate them to see which ones work for you.")}
            </p>
          ) : (
            <div className="table-wrap">
              <table className="rtable ranked">
                <thead>
                  <tr>
                    <th className="r-rank">{t("No.")}</th>
                    <th>{t("Terpene")}</th>
                    <th className="r-n">{t("Buys")}</th>
                    <th className="r-n r-opt">{t("Avg %")}</th>
                    <th className="r-n">{t("Rating")}</th>
                  </tr>
                </thead>
                <tbody>
                  {terpene_insights.slice(0, 8).map((terp, i) => (
                    <tr key={terp.name}>
                      <td className="r-rank num">{pad2(i + 1)}</td>
                      <td>
                        <div className="t-name">{t(terp.name)}</div>
                        {terp.top_effects.length > 0 && (
                          <div className="t-sub">{terp.top_effects.map((e) => t(e)).join(", ")}</div>
                        )}
                      </td>
                      <td className="r-n num">{terp.batch_count}</td>
                      <td className="r-n r-opt num">
                        {terp.measured_count > 0 ? `${terp.avg_pct.toFixed(2)}%` : t("no %")}
                      </td>
                      <td className="r-n num">{terp.avg_rating > 0 ? terp.avg_rating.toFixed(1) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Producers")}</h2>
          </div>
          {grower_insights.length === 0 ? (
            <p className="report-empty">{t("Add grower names to your buys to compare consistency and value.")}</p>
          ) : (
            <div className="table-wrap">
              <table className="rtable ranked">
                <thead>
                  <tr>
                    <th className="r-rank">{t("No.")}</th>
                    <th>{t("Grower")}</th>
                    <th className="r-n">{t("Rating")}</th>
                    <th className="r-n r-opt">{t("Value")}</th>
                    <th className="r-n">{t("Rebuy")}</th>
                  </tr>
                </thead>
                <tbody>
                  {grower_insights.slice(0, 8).map((g, i) => (
                    <tr key={g.grower}>
                      <td className="r-rank num">{pad2(i + 1)}</td>
                      <td>
                        <div className="t-name">{g.grower}</div>
                        <div className="t-sub num">
                          {tn(g.batch_count, "{n} buy", "{n} buys")} · {formatMoney(g.total_spent, currency)}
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
