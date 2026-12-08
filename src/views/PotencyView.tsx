import { useEffect, useRef, useState } from "react";
import type { AnalyticsSnapshot, Batch, BatchCategory } from "../types/domain";
import { CATEGORY_LABELS, batchTitle, formatMoney } from "../types/domain";
import { getLocale, t, tn, tx } from "../i18n";

interface PotencyViewProps {
  analytics: AnalyticsSnapshot;
  batches: Batch[];
  currency: string;
}

const MONTH_FMT = new Intl.DateTimeFormat(getLocale(), { month: "long", year: "numeric" });
const SHORT_FMT = new Intl.DateTimeFormat(getLocale(), { month: "short", day: "numeric" });
const FORMAT_ORDER: BatchCategory[] = ["flower", "concentrate", "cart", "edible"];

const THC_BANDS = [
  { label: t("Under 20%"), min: 0, max: 20 },
  { label: t("20 to 25%"), min: 20, max: 25 },
  { label: t("25 to 30%"), min: 25, max: 30 },
  { label: t("30% and up"), min: 30, max: Infinity },
];
const TERP_BANDS = [
  { label: t("Under 1.5%"), min: 0, max: 1.5 },
  { label: t("1.5 to 2.5%"), min: 1.5, max: 2.5 },
  { label: t("2.5% and up"), min: 2.5, max: Infinity },
];

const mg = (n: number) => Math.round(n).toLocaleString(getLocale());
const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);

function weightedThc(list: Batch[]): number | null {
  let sum = 0;
  let weight = 0;
  for (const b of list) {
    if (b.thc_pct == null || b.initial_amount <= 0) continue;
    sum += b.thc_pct * b.initial_amount;
    weight += b.initial_amount;
  }
  return weight > 0 ? sum / weight : null;
}

/** Pearson correlation, or null when there is too little spread to say anything. */
function correlation(pairs: [number, number][]): number | null {
  if (pairs.length < 4) return null;
  const mx = mean(pairs.map((p) => p[0]));
  const my = mean(pairs.map((p) => p[1]));
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : null;
}

interface BandRow {
  label: string;
  buys: number;
  rating: number;
  rebuy: number;
}

/** Reviewed buys grouped by a lab number, with the rating and rebuy rate of each group. */
function bandRows(
  list: Batch[],
  valueOf: (b: Batch) => number | null,
  bands: { label: string; min: number; max: number }[],
): BandRow[] {
  return bands.map((band) => {
    const inBand = list.filter((b) => {
      const v = valueOf(b);
      return v != null && v >= band.min && v < band.max;
    });
    return {
      label: band.label,
      buys: inBand.length,
      rating: mean(inBand.map((b) => b.review!.overall_rating)),
      rebuy: inBand.length > 0 ? (inBand.filter((b) => b.review!.would_buy_again).length / inBand.length) * 100 : 0,
    };
  });
}

function BandTable({ head, rows }: { head: string; rows: BandRow[] }) {
  const best = Math.max(...rows.filter((r) => r.buys > 0).map((r) => r.rating));
  return (
    <div className="table-wrap">
      <table className="rtable">
        <thead>
          <tr>
            <th>{head}</th>
            <th className="r-n">{t("Buys")}</th>
            <th className="r-rate">{t("Rating")}</th>
            <th className="r-n">{t("Rebuy")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className={r.buys > 0 && r.rating === best ? "r-best" : ""}>
              <td>{r.label}</td>
              <td className="r-n num">{r.buys}</td>
              <td className="r-rate">
                {r.buys > 0 ? (
                  <span className="rate">
                    <span className="rate-track" aria-hidden="true">
                      <i style={{ width: `${Math.min(100, (r.rating / 10) * 100)}%` }} />
                    </span>
                    <span className="num">{r.rating.toFixed(1)}</span>
                  </span>
                ) : (
                  <span className="rate num">—</span>
                )}
              </td>
              <td className="r-n num">{r.buys > 0 ? `${Math.round(r.rebuy)}%` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PotencyView({ analytics, batches, currency }: PotencyViewProps) {
  const { potency, daily_trend_14d: trend } = analytics;
  const [doseHoverIdx, setDoseHoverIdx] = useState<number | null>(null);
  const [doseFocusIdx, setDoseFocusIdx] = useState<number | null>(null);
  const [doseTapIdx, setDoseTapIdx] = useState<number | null>(null);
  const doseBarsRef = useRef<HTMLDivElement>(null);

  const [feltHoverId, setFeltHoverId] = useState<string | null>(null);
  const [feltFocusId, setFeltFocusId] = useState<string | null>(null);
  const [feltTapId, setFeltTapId] = useState<string | null>(null);
  const scatterRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (doseTapIdx === null) return;
    function onPointerDown(e: PointerEvent) {
      if (doseBarsRef.current?.contains(e.target as Node)) return;
      setDoseTapIdx(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [doseTapIdx]);

  useEffect(() => {
    if (feltTapId === null) return;
    function onPointerDown(e: PointerEvent) {
      if (scatterRef.current?.contains(e.target as Node)) return;
      setFeltTapId(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [feltTapId]);

  const smokable = batches.filter((b) => b.category !== "edible");
  const labelled = smokable.filter((b) => b.thc_pct != null);
  const flower = labelled.filter((b) => b.category === "flower");
  const flowerThc = weightedThc(flower);
  const flowerPcts = flower.map((b) => b.thc_pct!);
  const flowerTerps = batches
    .filter((b) => b.category === "flower" && b.total_terps_pct != null)
    .map((b) => b.total_terps_pct!);

  // THC a day, over the same 14 days the Analytics tab shows
  const thisWeek = trend.slice(-7).reduce((s, d) => s + d.thc_mg, 0);
  const lastWeek = trend.slice(-14, -7).reduce((s, d) => s + d.thc_mg, 0);
  const trendMax = Math.max(1, ...trend.map((d) => d.thc_mg));
  const anyDose = trend.some((d) => d.thc_mg > 0);
  const uncovered = potency.hits_30d - potency.hits_with_thc_30d;

  const formats = FORMAT_ORDER.map((category) => {
    const all = batches.filter((b) => b.category === category);
    const withThc = all.filter((b) => b.thc_pct != null).map((b) => b.thc_pct!);
    return {
      category,
      buys: all.length,
      avg: weightedThc(all),
      low: withThc.length > 0 ? Math.min(...withThc) : null,
      high: withThc.length > 0 ? Math.max(...withThc) : null,
    };
  }).filter((f) => f.buys > 0);

  // Does the label predict the rating? Flower only: concentrates would swamp the bands.
  const reviewed = flower.filter((b) => b.review != null);
  const thcRows = bandRows(reviewed, (b) => b.thc_pct, THC_BANDS);
  const terpReviewed = reviewed.filter((b) => b.total_terps_pct != null);
  const terpRows = bandRows(terpReviewed, (b) => b.total_terps_pct, TERP_BANDS);
  const thcR = correlation(reviewed.map((b) => [b.thc_pct!, b.review!.overall_rating]));
  const terpR = correlation(terpReviewed.map((b) => [b.total_terps_pct!, b.review!.overall_rating]));
  const thcVerdict =
    thcR == null
      ? null
      : thcR > 0.3
        ? t("So far, yes: your stronger jars tend to rate higher.")
        : thcR < -0.3
          ? t("Not for you: your stronger jars tend to rate lower.")
          : t("Not much either way: THC barely moves your ratings.");
  const terpVerdict =
    terpR == null
      ? null
      : thcR != null && Math.abs(terpR) > Math.abs(thcR) + 0.1
        ? t("Total terpenes track your ratings more closely than THC does.")
        : thcR != null && Math.abs(thcR) > Math.abs(terpR) + 0.1
          ? t("THC tracks your ratings more closely than total terpenes do.")
          : terpR > 0.3
            ? t("Your terpier jars tend to rate higher.")
            : t("Terpenes and THC say about as much as each other so far.");

  // Label vs felt: how far each jar's potency score sits from where its label ranks it
  const felt = reviewed
    .filter((b) => b.review!.potency_score > 0)
    .map((b) => ({ b, thc: b.thc_pct!, score: b.review!.potency_score }));
  const thcMean = mean(felt.map((f) => f.thc));
  const scoreMean = mean(felt.map((f) => f.score));
  const thcSd = Math.sqrt(mean(felt.map((f) => (f.thc - thcMean) ** 2)));
  const scoreSd = Math.sqrt(mean(felt.map((f) => (f.score - scoreMean) ** 2)));
  const gaps =
    felt.length >= 4 && thcSd > 0 && scoreSd > 0
      ? felt
          .map((f) => ({ ...f, gap: (f.score - scoreMean) / scoreSd - (f.thc - thcMean) / thcSd }))
          .sort((a, b) => b.gap - a.gap)
      : [];
  const harder = gaps.filter((g) => g.gap >= 1).slice(0, 2);
  const softer = gaps
    .filter((g) => g.gap <= -1)
    .slice(-2)
    .reverse();
  const outliers = new Map<string, "hard" | "soft">([
    ...harder.map((g) => [g.b.id, "hard"] as [string, "hard"]),
    ...softer.map((g) => [g.b.id, "soft"] as [string, "soft"]),
  ]);
  const xLo = felt.length > 0 ? Math.floor(Math.min(...felt.map((f) => f.thc)) / 5) * 5 : 15;
  const xHi = Math.max(xLo + 5, felt.length > 0 ? Math.ceil(Math.max(...felt.map((f) => f.thc)) / 5) * 5 : 35);
  const rawMinScore = felt.length > 0 ? Math.min(10, ...felt.map((f) => f.score)) : 6;
  const yLo = Math.max(0, Math.min(6, Math.floor((rawMinScore - 1) / 2) * 2));
  const px = (thc: number) => 30 + ((thc - xLo) / (xHi - xLo)) * 360;
  const py = (score: number) => 10 + ((10 - score) / (10 - yLo)) * 160;
  const xTicks = Array.from({ length: (xHi - xLo) / 5 + 1 }, (_, i) => xLo + i * 5);
  const yTicks = Array.from({ length: (10 - yLo) / 2 + 1 }, (_, i) => 10 - i * 2);

  // Edibles are bought by the milligram, so price per mg is a fair comparison there
  const edibles = batches
    .filter((b) => b.category === "edible" && b.unit === "mg" && b.initial_amount > 0 && b.price > 0)
    .map((b) => ({ b, per10: (b.price / b.initial_amount) * 10 }))
    .sort((a, b) => a.per10 - b.per10);
  const edibleMg = edibles.reduce((s, e) => s + e.b.initial_amount, 0);
  const ediblePer10 = edibleMg > 0 ? (edibles.reduce((s, e) => s + e.b.price, 0) / edibleMg) * 10 : 0;

  // CBD and CBG: counts, not averages. Most jars sit under 1%, so a mean would be noise.
  const minor = smokable.filter((b) => b.thc_pct != null || b.cbd_pct != null);
  const kind = (b: Batch) => {
    const thc = b.thc_pct ?? 0;
    const cbd = b.cbd_pct ?? 0;
    if (cbd <= 0 || thc > cbd * 2) return "thc";
    return cbd > thc * 2 ? "cbd" : "bal";
  };
  const split = { thc: 0, bal: 0, cbd: 0 };
  for (const b of minor) split[kind(b)] += 1;
  const cbgRich = minor.filter((b) => (b.cbg_pct ?? 0) >= 1);
  const cbgRated = cbgRich.filter((b) => b.review).map((b) => b.review!.overall_rating);
  const restRated = minor.filter((b) => (b.cbg_pct ?? 0) < 1 && b.review).map((b) => b.review!.overall_rating);

  const months = (() => {
    const map = new Map<string, Batch[]>();
    for (const b of flower) {
      const key = b.purchase_date.slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(key)) continue;
      map.set(key, [...(map.get(key) ?? []), b]);
    }
    return [...map.entries()]
      .map(([key, list]) => ({ key, buys: list.length, thc: weightedThc(list) }))
      .filter((m): m is { key: string; buys: number; thc: number } => m.thc != null)
      .sort((a, b) => b.key.localeCompare(a.key))
      .slice(0, 6);
  })();
  const monthMax = Math.max(1, ...months.map((m) => m.thc));

  const hasEdibleBatches = batches.some((b) => b.category === "edible" && b.unit === "mg" && b.initial_amount > 0);
  if (labelled.length === 0 && edibles.length === 0 && !hasEdibleBatches && potency.hits_with_thc_30d === 0) {
    return (
      <section className="report-lede">
        <p className="report-empty">
          {t(
            "Add the THC % from the label when you log a buy, and this tab fills in: how strong you buy, how much THC you take in a day, and whether stronger jars actually rate higher for you.",
          )}
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="report-lede">
        <div className="lbl report-kicker">
          {t("What you smoke, by the numbers")}
          <span className="num">
            {" "}
            ·{" "}
            {tn(smokable.length, "{with} of {n} buy has a lab THC %", "{with} of {n} buys have a lab THC %", {
              with: labelled.length,
            })}
          </span>
        </div>
        <dl className="report-figs">
          <div>
            <dt className="num">
              {flowerThc != null ? flowerThc.toFixed(1) : "—"}
              <small> %</small>
            </dt>
            <dd>{t("average THC in your flower")}</dd>
          </div>
          <div>
            <dt className="num">
              {mg(potency.thc_mg_per_day_30d)}
              <small> mg</small>
            </dt>
            <dd>{t("THC a day, last 30 days")}</dd>
          </div>
          <div>
            <dt className="num">
              {mg(potency.thc_mg_per_hit_30d)}
              <small> mg</small>
            </dt>
            <dd>{t("THC a hit")}</dd>
          </div>
        </dl>
        {flowerPcts.length > 0 && (
          <p className="report-prose">
            {(() => {
              const vars = {
                lo: <b className="num">{Math.min(...flowerPcts).toFixed(1)}%</b>,
                hi: <b className="num">{Math.max(...flowerPcts).toFixed(1)}%</b>,
                terps: <b className="num">{mean(flowerTerps).toFixed(1)}%</b>,
              };
              return flowerTerps.length > 0
                ? tx("Your flower runs from {lo} to {hi} THC, with {terps} terpenes on average.", vars)
                : tx("Your flower runs from {lo} to {hi} THC.", vars);
            })()}
            {uncovered > 0 &&
              ` ${tn(
                uncovered,
                "{n} hit in the last 30 days had no lab number to go on and is left out of the THC figures.",
                "{n} hits in the last 30 days had no lab number to go on and are left out of the THC figures.",
              )}`}
          </p>
        )}
      </section>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("THC a day")}</h2>
            <span className="lbl num">
              {(() => {
                const idx = doseHoverIdx ?? doseFocusIdx ?? doseTapIdx;
                const d = idx != null ? trend[idx] : undefined;
                return d
                  ? `${SHORT_FMT.format(new Date(`${d.date}T12:00:00`))} · ${t("{n} mg THC", { n: mg(d.thc_mg) })} · ${tn(d.hits, "{n} session", "{n} sessions")}`
                  : `${t("{n} mg this week", { n: mg(thisWeek) })} · ${t("{n} mg last week", { n: mg(lastWeek) })}`;
              })()}
            </span>
          </div>
          {anyDose ? (
            <>
              <div
                ref={doseBarsRef}
                className="bars report-bars"
                role="group"
                aria-label={t(
                  "Milligrams of THC a day over the last 14 days: {thisWeek} this week, {lastWeek} the week before",
                  { thisWeek: mg(thisWeek), lastWeek: mg(lastWeek) },
                )}
                onMouseLeave={() => setDoseHoverIdx(null)}
              >
                {trend.map((d, i) => {
                  const activeIdx = doseHoverIdx ?? doseFocusIdx ?? doseTapIdx;
                  const isActive = activeIdx === i;
                  const label = t("{label}: {value}", {
                    label: SHORT_FMT.format(new Date(`${d.date}T12:00:00`)),
                    value: `${t("{n} mg THC", { n: mg(d.thc_mg) })} · ${tn(d.hits, "{n} session", "{n} sessions")}`,
                  });
                  return (
                    <button
                      key={d.date}
                      type="button"
                      aria-label={label}
                      aria-pressed={doseTapIdx === i}
                      title={label}
                      onMouseEnter={() => setDoseHoverIdx(i)}
                      onFocus={() => setDoseFocusIdx(i)}
                      onBlur={() => setDoseFocusIdx((prev) => (prev === i ? null : prev))}
                      onClick={() => setDoseTapIdx((prev) => (prev === i ? null : i))}
                      style={{
                        flex: 1,
                        height: "100%",
                        display: "flex",
                        alignItems: "flex-end",
                        padding: 0,
                        border: 0,
                        background: "transparent",
                        cursor: "pointer",
                        opacity: activeIdx !== null && !isActive ? 0.45 : 1,
                      }}
                    >
                      <i
                        className={`${i < trend.length - 7 ? "prev" : ""} ${i === trend.length - 1 ? "now" : ""}`}
                        style={{
                          width: "100%",
                          height: `${(d.thc_mg / trendMax) * 100}%`,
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
              <p className="report-fine">
                {t(
                  "Each hit's amount times its jar's THC %. Stash hits with no jar use the average of your open jars. Edibles count their labelled mg.",
                )}
              </p>
            </>
          ) : (
            <p className="report-empty">{t("Log hits from jars with a THC % to see your daily dose.")}</p>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>{t("By format")}</h2>
            <span className="lbl">{t("What you buy")}</span>
          </div>
          <div className="table-wrap">
            <table className="rtable">
              <thead>
                <tr>
                  <th>{t("Format")}</th>
                  <th className="r-n">{t("Buys")}</th>
                  <th className="r-n">{t("Avg THC")}</th>
                  <th className="r-n r-wide">{t("Range")}</th>
                </tr>
              </thead>
              <tbody>
                {formats.map((f) => (
                  <tr key={f.category}>
                    <td>{t(CATEGORY_LABELS[f.category])}</td>
                    <td className="r-n num">{f.buys}</td>
                    <td className="r-n num">
                      {f.category === "edible" ? t("in mg") : f.avg != null ? `${f.avg.toFixed(1)}%` : "—"}
                    </td>
                    <td className="r-n r-wide num">
                      {f.category === "edible" || f.low == null || f.high == null
                        ? "—"
                        : f.low === f.high
                          ? `${f.low.toFixed(1)}`
                          : t("{lo} to {hi}", { lo: f.low.toFixed(1), hi: f.high.toFixed(1) })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="report-fine">{t("Average THC is weighted by the amount bought.")}</p>
        </section>
      </div>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Does more THC rate higher?")}</h2>
            <span className="lbl num">
              {tn(reviewed.length, "{n} reviewed flower buy", "{n} reviewed flower buys")}
            </span>
          </div>
          {reviewed.length === 0 ? (
            <p className="report-empty">{t("Review flower that has a THC % to see if stronger jars rate higher.")}</p>
          ) : (
            <>
              {thcVerdict && <p className="report-prose small">{thcVerdict}</p>}
              <BandTable head={t("THC on the label")} rows={thcRows} />
            </>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Or more terpenes?")}</h2>
            <span className="lbl num">
              {tn(terpReviewed.length, "{n} buy with total terpenes", "{n} buys with total terpenes")}
            </span>
          </div>
          {terpReviewed.length === 0 ? (
            <p className="report-empty">{t("Add total terpenes to your buys to compare them against THC.")}</p>
          ) : (
            <>
              {terpVerdict && <p className="report-prose small">{terpVerdict}</p>}
              <BandTable head={t("Total terpenes")} rows={terpRows} />
              {terpReviewed.length < 12 && (
                <p className="report-fine">{t("With this few buys per row, read these as a lean, not a rule.")}</p>
              )}
            </>
          )}
        </section>
      </div>

      <div className="report-two">
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Label vs felt")}</h2>
            {(() => {
              const activeFeltId = feltHoverId ?? feltFocusId ?? feltTapId;
              const activeFelt = activeFeltId ? felt.find((f) => f.b.id === activeFeltId) : undefined;
              return (
                <span className={activeFelt ? "lbl num" : "lbl"}>
                  {activeFelt
                    ? t("{name} · {thc}% THC vs {score} felt", {
                        name: batchTitle(activeFelt.b),
                        thc: activeFelt.thc.toFixed(1),
                        score: activeFelt.score.toFixed(1),
                      })
                    : t("Lab THC % against your potency score")}
                </span>
              );
            })()}
          </div>
          {felt.length < 2 ? (
            <p className="report-empty">
              {t("Review a few flower buys to see which jars hit harder than their label.")}
            </p>
          ) : (
            <>
              <div className="scatter">
                <svg
                  ref={scatterRef}
                  viewBox="0 0 400 190"
                  role="group"
                  aria-label={tn(
                    felt.length,
                    "Label THC percent against your potency score for {n} flower jar",
                    "Label THC percent against your potency score for {n} flower jars",
                  )}
                  onMouseLeave={() => setFeltHoverId(null)}
                >
                  <line
                    x1={px(xLo)}
                    y1={py(yLo)}
                    x2={px(xHi)}
                    y2={py(10)}
                    stroke="var(--line)"
                    strokeWidth={1}
                    strokeDasharray="4 4"
                    aria-hidden="true"
                  />
                  {yTicks.map((tick) => (
                    <g key={tick}>
                      <line className="scatter-grid" x1="30" x2="390" y1={py(tick)} y2={py(tick)} />
                      <text className="scatter-axis" x="22" y={py(tick) + 3} textAnchor="end">
                        {tick}
                      </text>
                    </g>
                  ))}
                  {xTicks.map((tick, i) => (
                    <text
                      key={tick}
                      className="scatter-axis"
                      x={px(tick)}
                      y="186"
                      textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
                    >
                      {tick}%{i === xTicks.length - 1 ? " THC" : ""}
                    </text>
                  ))}
                  {felt.map((f) => {
                    const activeId = feltHoverId ?? feltFocusId ?? feltTapId;
                    const isActive = activeId === f.b.id;
                    const dotLabel = t("{name}: {thc}% THC, felt {score}", {
                      name: batchTitle(f.b),
                      thc: f.thc.toFixed(1),
                      score: f.score.toFixed(1),
                    });
                    const baseR = outliers.has(f.b.id) ? 6 : 5;
                    return (
                      <g
                        key={f.b.id}
                        role="button"
                        tabIndex={0}
                        aria-label={dotLabel}
                        aria-pressed={feltTapId === f.b.id}
                        style={{ cursor: "pointer" }}
                        onMouseEnter={() => setFeltHoverId(f.b.id)}
                        onFocus={() => setFeltFocusId(f.b.id)}
                        onBlur={() => setFeltFocusId((prev) => (prev === f.b.id ? null : prev))}
                        onClick={() => setFeltTapId((prev) => (prev === f.b.id ? null : f.b.id))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setFeltTapId((prev) => (prev === f.b.id ? null : f.b.id));
                          }
                        }}
                      >
                        <circle cx={px(f.thc)} cy={py(f.score)} r={12} fill="transparent" />
                        <circle
                          className={`scatter-dot ${outliers.get(f.b.id) ?? ""}`}
                          cx={px(f.thc)}
                          cy={py(f.score)}
                          r={isActive ? baseR + 1.5 : baseR}
                          stroke={isActive ? "var(--ink)" : undefined}
                          strokeWidth={isActive ? 2 : undefined}
                        >
                          <title>{dotLabel}</title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>
              </div>
              {harder.length + softer.length > 0 ? (
                <div className="table-wrap">
                  <table className="rtable">
                    <thead>
                      <tr>
                        <th>{t("Jar")}</th>
                        <th className="r-n">{t("Label")}</th>
                        <th className="r-n">{t("Felt")}</th>
                        <th className="r-n r-wide">{t("Verdict")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...harder, ...softer].map((g) => (
                        <tr key={g.b.id}>
                          <td>
                            <div className="t-name">{batchTitle(g.b)}</div>
                            <div className="t-sub num">
                              {[
                                g.b.grower,
                                g.b.total_terps_pct != null ? t("{n}% terps", { n: g.b.total_terps_pct.toFixed(1) }) : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          </td>
                          <td className="r-n num">{g.thc.toFixed(1)}%</td>
                          <td className="r-n num">{g.score.toFixed(1)}</td>
                          <td className={`r-n r-wide verdict-${g.gap > 0 ? "hard" : "soft"}`}>
                            {g.gap > 0 ? t("Hits harder") : t("Softer")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="report-fine">{t("No jar stands out from its label yet.")}</p>
              )}
            </>
          )}
        </section>

        <section className="report-sec">
          <div className="group-h">
            <h2>{t("Edibles and oils")}</h2>
            <span className="lbl">{t("Where price per mg means something")}</span>
          </div>
          {edibles.length === 0 ? (
            <p className="report-empty">{t("Log an edible or an oil in mg to compare what a dose costs.")}</p>
          ) : (
            <>
              <p className="report-prose small">
                {tx("You paid about {price} per 10 mg across {n} {buys}.", {
                  price: <b className="num">{formatMoney(ediblePer10, currency)}</b>,
                  n: <b className="num">{edibles.length}</b>,
                  buys: tn(edibles.length, "buy", "buys"),
                })}
              </p>
              <div className="table-wrap">
                <table className="rtable">
                  <thead>
                    <tr>
                      <th>{t("Product")}</th>
                      <th className="r-n">{t("Total")}</th>
                      <th className="r-n">{t("Price")}</th>
                      <th className="r-n r-wide">{t("Per 10 mg")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {edibles.slice(0, 8).map(({ b, per10 }, i) => (
                      <tr key={b.id} className={i === 0 && edibles.length > 1 ? "r-best" : ""}>
                        <td>
                          <div className="t-name">{batchTitle(b)}</div>
                          <div className="t-sub num">
                            {[
                              b.product_name && b.strain_name ? b.strain_name : "",
                              b.grower,
                              b.pieces_total ? tn(b.pieces_total, "{n} pc", "{n} pcs") : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </td>
                        <td className="r-n num">{mg(b.initial_amount)} mg</td>
                        <td className="r-n num">{formatMoney(b.price, currency)}</td>
                        <td className="r-n r-wide num">{formatMoney(per10, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>

      {minor.length > 0 && (
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("CBD and CBG")}</h2>
            <span className="lbl num">
              {tn(minor.length, "{n} buy with lab numbers", "{n} buys with lab numbers")}
            </span>
          </div>
          <p className="report-prose small">
            {split.thc === minor.length
              ? t("Everything you buy is THC-dominant.")
              : tn(
                  minor.length,
                  "{thc} of your {n} buy is THC-dominant.",
                  "{thc} of your {n} buys are THC-dominant.",
                  { thc: split.thc },
                )}{" "}
            {cbgRich.length === 0 ? (
              t("None of them has 1% CBG or more.")
            ) : (
              <>
                {(() => {
                  const vars = {
                    n: <b className="num">{cbgRich.length}</b>,
                    cbg: <b>{t("1% CBG or more")}</b>,
                    a: <b className="num">{mean(cbgRated).toFixed(1)}</b>,
                    b: <b className="num">{mean(restRated).toFixed(1)}</b>,
                  };
                  // Never zero here, so "exactly one" is the singular in French as well
                  const one = cbgRich.length === 1;
                  if (cbgRated.length > 0 && restRated.length > 0) {
                    return one
                      ? tx("{n} has {cbg}, averaging {a} against {b} for the rest.", vars)
                      : tx("{n} have {cbg}, averaging {a} against {b} for the rest.", vars);
                  }
                  return one ? tx("{n} has {cbg}.", vars) : tx("{n} have {cbg}.", vars);
                })()}
                {cbgRated.length > 0 && cbgRated.length < 5 && ` ${t("That is too few to lean on yet.")}`}
              </>
            )}
          </p>
          <div
            className="split"
            role="img"
            aria-label={t("{thc} THC-dominant, {bal} balanced, {cbd} CBD-dominant", split)}
          >
            <i className="split-thc" style={{ flexGrow: split.thc }} />
            <i className="split-bal" style={{ flexGrow: split.bal }} />
            <i className="split-cbd" style={{ flexGrow: split.cbd }} />
          </div>
          <div className="split-keys num">
            <span className="split-thc">
              {t("THC-dominant")} · {split.thc}
            </span>
            <span className="split-bal">
              {t("Balanced, about 1:1")} · {split.bal}
            </span>
            <span className="split-cbd">
              {t("CBD-dominant")} · {split.cbd}
            </span>
          </div>
        </section>
      )}

      {months.length > 0 && (
        <section className="report-sec">
          <div className="group-h">
            <h2>{t("THC by month")}</h2>
            <span className="lbl">{t("Are you buying stronger or lighter?")}</span>
          </div>
          <div className="months">
            {months.map((m) => {
              const [y, mo] = m.key.split("-").map(Number);
              return (
                <div className="month" key={m.key}>
                  <span className="month-name">{MONTH_FMT.format(new Date(y, mo - 1, 15))}</span>
                  <span className="month-track" aria-hidden="true">
                    <i style={{ width: `${(m.thc / monthMax) * 100}%` }} />
                  </span>
                  <span className="month-buys num">{tn(m.buys, "{n} buy", "{n} buys")}</span>
                  <span className="month-spent num">{m.thc.toFixed(1)}%</span>
                </div>
              );
            })}
          </div>
          <p className="report-fine">
            {t("Flower only, weighted by grams, so one cart doesn't drag a month to 80%.")}
          </p>
        </section>
      )}
    </>
  );
}
