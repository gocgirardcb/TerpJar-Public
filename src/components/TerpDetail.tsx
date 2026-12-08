import { useMemo, useState, type CSSProperties } from "react";
import type { AddCheckInInput, Batch, StrainSummary, TerpeneEntry } from "../types/domain";
import { CLOCK_TERPENES, TERPENE_INFO, formatStrainTypeLabel } from "../types/domain";
import { clockSimilarity, jarClock, strainClock, type ClockModel } from "../clock";
import { aromaSubsOf, aromaWordsOf, lineUp, noseMarks, terpeneSmells, type NoseMark } from "../nose";
import { entriesOf, strainNoteTags, tallyTags } from "../tasting";
import { t, tn } from "../i18n";
import { Dialog } from "./Dialog";
import { CheckInForm } from "./CheckInForm";
import { shortDate } from "./JarParts";
import { TerpFingerprint, terpColorVar, type FingerprintDetail } from "./TerpFingerprint";

export function similarProfiles(
  target: ClockModel | TerpeneEntry[],
  strains: StrainSummary[],
  excludeStrainId?: string,
  limit = 3,
) {
  const mine = Array.isArray(target) ? jarClock(target) : target;
  return strains
    .filter((s) => s.strain.id !== excludeStrainId)
    .map((s) => {
      const model = strainClock(s.batches);
      return { summary: s, model, score: clockSimilarity(mine, model) };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

function swatch(name: string): CSSProperties {
  return { "--terp": terpColorVar(name) } as CSSProperties;
}

const NOSE_LEGEND_GROUPS: { key: ReturnType<typeof lineUp>; label: string }[] = [
  { key: "match", label: t("Lines up with the label") },
  { key: "not-on-label", label: t("You smell it, the label doesn't name it") },
  { key: "off-clock", label: t("No terpene home") },
  { key: "unknown", label: t("Removed from your smell map") },
];

interface TerpDetailModalProps {
  detail: FingerprintDetail;
  strains: StrainSummary[];
  batches?: Batch[];
  onClose: () => void;
  onOpenStrain: (strainId: string) => void;
  onOpenTerpenes: () => void;
  onAddCheckin: (input: AddCheckInInput) => Promise<void>;
  onOpenReview: (batch: Batch) => void;
}

export function TerpDetailModal({
  detail,
  strains,
  batches,
  onClose,
  onOpenStrain,
  onOpenTerpenes,
  onAddCheckin,
  onOpenReview,
}: TerpDetailModalProps) {
  const [adding, setAdding] = useState(false);
  const clockModel = useMemo(
    () => detail.model ?? jarClock(detail.terpenes),
    [detail.model, detail.terpenes],
  );
  const rows = [...clockModel.spokes, ...clockModel.off]
    .filter((s) => s.kind !== "none")
    .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0) || a.name.localeCompare(b.name));
  const isRollup = Boolean(clockModel.total);
  const presenceOnly = rows.length > 0 && rows.every((r) => r.kind === "named");
  const sumPct = rows.reduce((s, r) => s + (r.kind === "measured" ? (r.pct ?? 0) : 0), 0);
  const total = isRollup ? null : (detail.totalTerpsPct ?? (sumPct > 0 ? sumPct : null));
  const similar = useMemo(
    () => similarProfiles(clockModel, strains, detail.strainId),
    [clockModel, strains, detail.strainId],
  );
  const smellsByTerp = useMemo(
    () => terpeneSmells(batches ?? strains.flatMap((s) => s.batches)),
    [batches, strains],
  );

  // The card is about one jar, or (from a Library page) every buy of a strain
  const isJarOrStrain = Boolean(detail.strainId || detail.batchId);
  const summary = detail.strainId ? strains.find((s) => s.strain.id === detail.strainId) ?? null : null;
  const jar = detail.batchId
    ? summary?.batches.find((b) => b.id === detail.batchId) ??
      batches?.find((b) => b.id === detail.batchId) ??
      null
    : null;
  const buys = jar
    ? [jar]
    : [...(summary?.batches ?? [])].sort((a, b) => b.purchase_date.localeCompare(a.purchase_date));
  const entries = buys.flatMap(entriesOf).sort((a, b) => b.date.localeCompare(a.date));
  const perBuy = (pick: (b: Batch) => string[]) => buys.map(pick).filter((l) => l.length > 0);
  const aromaTally = tallyTags(jar ? entries.map((e) => e.aromas) : perBuy((b) => entriesOf(b).flatMap((e) => e.aromas)));
  const tasteTally = tallyTags(jar ? entries.map((e) => e.tastes) : perBuy((b) => entriesOf(b).flatMap((e) => e.tastes)));
  const aromaBuys = buys.filter((b) => aromaWordsOf(b).length > 0).length;
  const tasteBuys = buys.filter((b) => entriesOf(b).some((e) => e.tastes.length > 0)).length;
  const marks = isJarOrStrain ? noseMarks(buys) : [];
  // Sub-notes follow their family on the clock; the legend spells them out ("Sweet · Pastry")
  const noseSubs = aromaSubsOf(buys);
  const withSubs = (family: string) => {
    const subs = noseSubs.get(family) ?? [];
    return subs.length > 0
      ? `${t(family)} · ${subs
          .slice(0, 3)
          .map((s) => t(s))
          .join(", ")}`
      : t(family);
  };
  const noseBuckets = new Map<ReturnType<typeof lineUp>, NoseMark[]>();
  for (const m of marks) {
    const kind = lineUp(m, clockModel);
    const list = noseBuckets.get(kind) ?? [];
    list.push(m);
    noseBuckets.set(kind, list);
  }
  const notedTags = new Set([...aromaTally, ...tasteTally].map((x) => x.tag));
  const lastNote = entries.find((e) => e.note)?.note ?? "";
  const target = jar ?? buys[0] ?? null;

  const labelBits = [
    total != null ? t("{pct}% total terpenes", { pct: total.toFixed(2) }) : null,
    tn(rows.length, "{n} listed", "{n} listed##plural"),
    detail.averagedOver != null && detail.averagedOver > 1 ? t("averaged across {n} buys", { n: detail.averagedOver }) : null,
  ].filter(Boolean);

  const tagRow = (label: string, tally: { tag: string; count: number; subs: string[] }[], denom: number) =>
    tally.length > 0 && (
      <div className="fpd-notes-row">
        <span className="tn-label">{label}</span>
        <span className="tn-tags">
          {tally.map((x) => (
            <span className="tn-tag" key={x.tag}>
              {x.subs.length > 0 ? `${t(x.tag)} · ${x.subs.map((s) => t(s)).join(", ")}` : t(x.tag)}
              {!jar && denom > 1 && <i>{t("{count} of {total}", { count: x.count, total: denom })}</i>}
            </span>
          ))}
        </span>
      </div>
    );

  return (
    <Dialog
      size="md"
      kicker={t("Terpene fingerprint")}
      title={detail.title}
      subtitle={detail.subtitle}
      onClose={onClose}
      footer={
        <>
          <span className="dlg-foot-note">
            {t('"Typical" is what people commonly report. Your notes are yours.')}
          </span>
          {detail.strainId && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                onOpenStrain(detail.strainId!);
                onClose();
              }}
            >
              {t("Open in Library")}
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t("Done")}
          </button>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="lib-fine">
          {t("No terpenes logged for this one yet. Add them from the jar's lab label with Edit details.")}
        </p>
      ) : (
        <div className="fpd">
          <div className="fpd-clock">
            <TerpFingerprint
              model={clockModel}
              weight={detail.weight}
              nose={isJarOrStrain && marks.length > 0 ? marks : undefined}
              size={200}
              labels
            />
          </div>

          {isJarOrStrain &&
            (marks.length > 0 ? (
              <div className="fpd-nose-legend">
                {NOSE_LEGEND_GROUPS.map(({ key, label }) => {
                  const group = noseBuckets.get(key);
                  if (!group || group.length === 0) return null;
                  const formatted = group
                    .map((m) =>
                      !jar && m.of > 1
                        ? t("{word} ({count} of {total} buys)", { word: withSubs(m.word), count: m.count, total: m.of })
                        : withSubs(m.word),
                    )
                    .join("; ");
                  return (
                    <div key={key}>
                      <b>{t("{label}:", { label })}</b> {formatted}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="lib-fine fpd-nose-empty">
                {t("No aroma notes yet. Add a check-in to see your nose against the label.")}
              </p>
            ))}

          <p className="lib-fine num">
            {isRollup && !detail.strainId
              ? t("Average across jars: {details}", { details: labelBits.join(" · ") })
              : t("From the label: {details}", { details: labelBits.join(" · ") })}
          </p>
          {presenceOnly && (
            <p className="lib-fine">
              {t("No percentages were logged, so the spokes show which terpenes are present, not how much.")}
            </p>
          )}

          {target && (
            <section className="fpd-notes">
              {entries.length > 0 ? (
                <>
                  <div className="fpd-notes-head">
                    <b>{jar ? t("Your notes on this jar") : t("Your notes on this strain")}</b>
                    <span className="lib-fine">
                      {tn(entries.length, "{n} entry · last {date}", "{n} entries · last {date}", {
                        date: shortDate(entries[0].date),
                      })}
                    </span>
                  </div>
                  {tagRow(t("Aroma"), aromaTally, aromaBuys)}
                  {tagRow(t("Taste"), tasteTally, tasteBuys)}
                  {lastNote && <q>{lastNote}</q>}
                </>
              ) : (
                <div className="fpd-notes-empty">
                  <b>{t("What does it smell and taste like?")}</b>
                  <span className="lib-fine">
                    {jar ? t("Nothing noted on this jar yet.") : t("Nothing noted on this strain yet.")}
                  </span>
                </div>
              )}
              {adding ? (
                <CheckInForm
                  batch={target}
                  onSave={onAddCheckin}
                  onCancel={() => setAdding(false)}
                  onFullReview={() => {
                    onClose();
                    onOpenReview(target);
                  }}
                />
              ) : (
                <button type="button" className="btn btn-sm fpd-notes-add" onClick={() => setAdding(true)}>
                  {!jar && buys.length > 1
                    ? t("+ Add a tasting or aroma note ({date} buy)", { date: shortDate(target.purchase_date) })
                    : t("+ Add a tasting or aroma note")}
                </button>
              )}
            </section>
          )}

          <ul className="fpd-list">
            {rows.map((r) => {
              const info = TERPENE_INFO[r.name];
              const onClock = (CLOCK_TERPENES as readonly string[]).includes(r.name);
              const typical = info ? [...new Set([...info.aromaTags, ...info.tasteTags])] : [];
              const smells = smellsByTerp.get(r.name) ?? [];
              const pctVal = r.kind === "measured" ? (r.pct ?? 0) : 0;
              return (
                <li key={r.name} className="fpd-row" style={swatch(r.name)}>
                  <div className="fpd-row-head">
                    <i className="terp-dot" aria-hidden="true" />
                    <b>{t(r.name)}</b>
                    {!onClock && <span className="fpd-off">{t("not on the clock")}</span>}
                    <span className="lead" />
                    <span className="num">
                      {r.kind === "measured" ? `${pctVal.toFixed(2)}%` : t("dominant, no %")}
                      {!isRollup && r.kind === "measured" && sumPct > 0 && (
                        <span className="muted">
                          {" · "}
                          {t("{pct}% of terps", { pct: Math.round((pctVal / sumPct) * 100) })}
                        </span>
                      )}
                      {isRollup && clockModel.total && (
                        <span className="muted">
                          {" · "}
                          {t("{count} of {total}", { count: r.over ?? 0, total: clockModel.total })}
                        </span>
                      )}
                    </span>
                  </div>
                  {info ? (
                    <dl className="fpd-row-body fpd-pairs">
                      <dt>{t("Typical")}</dt>
                      <dd>
                        {t(info.aroma)}{" "}
                        <span className="muted">· {t("also in {plants}", { plants: t(info.alsoIn).toLowerCase() })}</span>
                      </dd>
                      {notedTags.size > 0 && typical.length > 0 ? (
                        <>
                          <dt>{t("You noted")}</dt>
                          <dd>
                            {typical.map((tag, i) => (
                              <span key={tag}>
                                {i > 0 && " · "}
                                <span className={notedTags.has(tag) ? "fpd-hit" : "fpd-miss"}>
                                  {t(tag)}
                                  {notedTags.has(tag) ? " ✓" : ""}
                                </span>
                              </span>
                            ))}
                          </dd>
                        </>
                      ) : (
                        notedTags.size === 0 &&
                        smells.length > 0 && (
                          <>
                            <dt>{t("You smell")}</dt>
                            <dd className="num">
                              {smells
                                .slice(0, 3)
                                .map((s, i) =>
                                  i === 0
                                    ? t("{word} ({a} of {n} jars, {b} of {m} without)", {
                                        word: t(s.word),
                                        a: s.a,
                                        n: s.n,
                                        b: s.b,
                                        m: s.m,
                                      })
                                    : t("{word} ({a} of {n}, {b} of {m})", {
                                        word: t(s.word),
                                        a: s.a,
                                        n: s.n,
                                        b: s.b,
                                        m: s.m,
                                      }),
                                )
                                .join(" · ")}
                            </dd>
                          </>
                        )
                      )}
                    </dl>
                  ) : (
                    <div className="fpd-row-body muted">{t("A less common terpene: no notes for it yet.")}</div>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="linkish fpd-more"
            onClick={() => {
              onOpenTerpenes();
              onClose();
            }}
          >
            {t("All about these terpenes →")}
          </button>

          <section className="fpd-similar">
            <h3 className="lib-h">{t("Similar profiles in your library")}</h3>
            {similar.length === 0 ? (
              <p className="lib-fine">{t("Nothing close yet. Log terpenes on more buys to see matches here.")}</p>
            ) : (
              <ul>
                {similar.map(({ summary: s, model: m, score }) => {
                  const tags = strainNoteTags(s);
                  const noted = [...new Set([...tags.aromas, ...tags.tastes])].slice(0, 3);
                  return (
                    <li key={s.strain.id}>
                      <button
                        type="button"
                        className="fpd-sim"
                        onClick={() => {
                          onOpenStrain(s.strain.id);
                          onClose();
                        }}
                      >
                        <TerpFingerprint model={m} size={34} />
                        <span className="fpd-sim-text">
                          <b>{s.strain.name}</b>
                          <span className="muted">
                            {formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct)}
                            {s.avg_rating != null ? ` · ${t("rated {rating}", { rating: s.avg_rating.toFixed(1) })}` : ""}
                            {noted.length
                              ? ` · ${t("you noted {tags}", {
                                  tags: noted
                                    .map((x) => t(x))
                                    .join(", ")
                                    .toLowerCase(),
                                })}`
                              : ""}
                          </span>
                        </span>
                        <span className="fpd-sim-score num">{t("{pct}% match", { pct: Math.round(score * 100) })}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
