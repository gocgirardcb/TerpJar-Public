import { useMemo, useState, type CSSProperties } from "react";
import type { AddCheckInInput, Batch, StrainSummary, TerpeneEntry } from "../types/domain";
import { CLOCK_TERPENES, TERPENE_INFO, formatStrainTypeLabel } from "../types/domain";
import { clockSimilarity, jarClock, strainClock, type ClockModel } from "../clock";
import { aromaSubsOf, aromaWordsOf, lineUp, noseMarks, terpeneSmells, type NoseMark } from "../nose";
import { entriesOf, strainNoteTags, tallyTags } from "../tasting";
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
  { key: "match", label: "Lines up with the label" },
  { key: "not-on-label", label: "You smell it, the label doesn't name it" },
  { key: "off-clock", label: "No terpene home" },
  { key: "unknown", label: "Removed from your smell map" },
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
    return subs.length > 0 ? `${family} · ${subs.slice(0, 3).join(", ")}` : family;
  };
  const noseBuckets = new Map<ReturnType<typeof lineUp>, NoseMark[]>();
  for (const m of marks) {
    const kind = lineUp(m, clockModel);
    const list = noseBuckets.get(kind) ?? [];
    list.push(m);
    noseBuckets.set(kind, list);
  }
  const notedTags = new Set([...aromaTally, ...tasteTally].map((t) => t.tag));
  const lastNote = entries.find((e) => e.note)?.note ?? "";
  const target = jar ?? buys[0] ?? null;

  const labelBits = [
    total != null ? `${total.toFixed(2)}% total terpenes` : null,
    `${rows.length} listed`,
    detail.averagedOver != null && detail.averagedOver > 1 ? `averaged across ${detail.averagedOver} buys` : null,
  ].filter(Boolean);

  const tagRow = (label: string, tally: { tag: string; count: number; subs: string[] }[], denom: number) =>
    tally.length > 0 && (
      <div className="fpd-notes-row">
        <span className="tn-label">{label}</span>
        <span className="tn-tags">
          {tally.map((t) => (
            <span className="tn-tag" key={t.tag}>
              {t.subs.length > 0 ? `${t.tag} · ${t.subs.join(", ")}` : t.tag}
              {!jar && denom > 1 && (
                <i>
                  {t.count} of {denom}
                </i>
              )}
            </span>
          ))}
        </span>
      </div>
    );

  return (
    <Dialog
      size="md"
      kicker="Terpene fingerprint"
      title={detail.title}
      subtitle={detail.subtitle}
      onClose={onClose}
      footer={
        <>
          <span className="dlg-foot-note">"Typical" is what people commonly report. Your notes are yours.</span>
          {detail.strainId && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                onOpenStrain(detail.strainId!);
                onClose();
              }}
            >
              Open in Library
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      {rows.length === 0 ? (
        <p className="lib-fine">No terpenes logged for this one yet. Add them from the jar's lab label with Edit details.</p>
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
                      !jar && m.of > 1 ? `${withSubs(m.word)} (${m.count} of ${m.of} buys)` : withSubs(m.word),
                    )
                    .join("; ");
                  return (
                    <div key={key}>
                      <b>{label}:</b> {formatted}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="lib-fine fpd-nose-empty">
                No aroma notes yet. Add a check-in to see your nose against the label.
              </p>
            ))}

          <p className="lib-fine num">
            {isRollup && !detail.strainId ? "Average across jars: " : "From the label: "}
            {labelBits.join(" · ")}
          </p>
          {presenceOnly && (
            <p className="lib-fine">
              No percentages were logged, so the spokes show which terpenes are present, not how much.
            </p>
          )}

          {target && (
            <section className="fpd-notes">
              {entries.length > 0 ? (
                <>
                  <div className="fpd-notes-head">
                    <b>{jar ? "Your notes on this jar" : "Your notes on this strain"}</b>
                    <span className="lib-fine">
                      {entries.length} {entries.length === 1 ? "entry" : "entries"} · last {shortDate(entries[0].date)}
                    </span>
                  </div>
                  {tagRow("Aroma", aromaTally, aromaBuys)}
                  {tagRow("Taste", tasteTally, tasteBuys)}
                  {lastNote && <q>{lastNote}</q>}
                </>
              ) : (
                <div className="fpd-notes-empty">
                  <b>What does it smell and taste like?</b>
                  <span className="lib-fine">Nothing noted on this {jar ? "jar" : "strain"} yet.</span>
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
                  + Add a tasting or aroma note
                  {!jar && buys.length > 1 ? ` (${shortDate(target.purchase_date)} buy)` : ""}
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
                    <b>{r.name}</b>
                    {!onClock && <span className="fpd-off">not on the clock</span>}
                    <span className="lead" />
                    <span className="num">
                      {r.kind === "measured" ? `${pctVal.toFixed(2)}%` : "dominant, no %"}
                      {!isRollup && r.kind === "measured" && sumPct > 0 && (
                        <span className="muted"> · {Math.round((pctVal / sumPct) * 100)}% of terps</span>
                      )}
                      {isRollup && clockModel.total && (
                        <span className="muted"> · {r.over ?? 0} of {clockModel.total}</span>
                      )}
                    </span>
                  </div>
                  {info ? (
                    <dl className="fpd-row-body fpd-pairs">
                      <dt>Typical</dt>
                      <dd>
                        {info.aroma} <span className="muted">· also in {info.alsoIn.toLowerCase()}</span>
                      </dd>
                      {notedTags.size > 0 && typical.length > 0 ? (
                        <>
                          <dt>You noted</dt>
                          <dd>
                            {typical.map((t, i) => (
                              <span key={t}>
                                {i > 0 && " · "}
                                <span className={notedTags.has(t) ? "fpd-hit" : "fpd-miss"}>
                                  {t}
                                  {notedTags.has(t) ? " ✓" : ""}
                                </span>
                              </span>
                            ))}
                          </dd>
                        </>
                      ) : (
                        notedTags.size === 0 &&
                        smells.length > 0 && (
                          <>
                            <dt>You smell</dt>
                            <dd className="num">
                              {smells
                                .slice(0, 3)
                                .map((s, i) =>
                                  i === 0
                                    ? `${s.word} (${s.a} of ${s.n} jars, ${s.b} of ${s.m} without)`
                                    : `${s.word} (${s.a} of ${s.n}, ${s.b} of ${s.m})`,
                                )
                                .join(" · ")}
                            </dd>
                          </>
                        )
                      )}
                    </dl>
                  ) : (
                    <div className="fpd-row-body muted">A less common terpene: no notes for it yet.</div>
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
            All about these terpenes →
          </button>

          <section className="fpd-similar">
            <h3 className="lib-h">Similar profiles in your library</h3>
            {similar.length === 0 ? (
              <p className="lib-fine">Nothing close yet. Log terpenes on more buys to see matches here.</p>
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
                            {s.avg_rating != null ? ` · rated ${s.avg_rating.toFixed(1)}` : ""}
                            {noted.length ? ` · you noted ${noted.join(", ").toLowerCase()}` : ""}
                          </span>
                        </span>
                        <span className="fpd-sim-score num">{Math.round(score * 100)}% match</span>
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
