import { useMemo, type CSSProperties } from "react";
import type { Batch, SmellWord } from "../types/domain";
import { batchTitle, formatStrainTypeLabel, groupTags } from "../types/domain";
import { MIN_JARS, type SmellClock } from "../nose";
import type { ClockModel } from "../clock";
import { analyzeSmellPatterns, type PatternJar, type PatternStat, type SmellPattern } from "../smellPatterns";
import { TerpFingerprint, terpColorVar } from "./TerpFingerprint";
import { t, tn } from "../i18n";

const swatch = (name: string) => ({ "--terp": terpColorVar(name) }) as CSSProperties;
const share = (a: number, n: number) => `${n ? Math.round((a / n) * 100) : 0}%`;

function Dot({ name }: { name: string }) {
  return <i className="terp-dot" aria-hidden="true" style={swatch(name)} />;
}

function UsualTag() {
  return (
    <span className="sp-usual-tag" title={t("One of your usual terpenes: dominant on at least half of your jars")}>
      {t("usual##terpene")}
    </span>
  );
}

function LeadTag() {
  return (
    <span className="sp-lead-tag" title={t("Stands out by leading #1 on these jars")}>
      {t("leads #1")}
    </span>
  );
}

/** One jar behind a smell: what you noted on it, then its dominant three and secondary terpenes. */
function JarCard({
  jar,
  word,
  passing,
  onOpenStrain,
}: {
  jar: PatternJar;
  word: string;
  passing: Set<string>;
  onOpenStrain: (strainId: string) => void;
}) {
  const b = jar.batch;
  const title = batchTitle(b);
  const active = b.status === "active";
  const meta = [formatStrainTypeLabel(b.strain_type, b.sativa_pct), b.grower].filter(Boolean).join(" · ");
  const notes = groupTags(jar.aromas).flatMap(({ family, subs }): { key: string; label: string; mine: boolean }[] => {
    const mine = family === word;
    const fam = t(family);
    // Under its own smell a sub-note stands alone; elsewhere it keeps its family for context
    if (mine) return (subs.length > 0 ? subs : [family]).map((s) => ({ key: `${family}|${s}`, label: t(s), mine }));
    return [{ key: family, label: subs.length > 0 ? `${fam}: ${subs.map((s) => t(s)).join(", ")}` : fam, mine }];
  });
  const body = (
    <>
      <span className="sp-jar-name">
        {title}
        {active && <em className="sp-jar-live" role="img" aria-label={t("Active jar")} />}
      </span>
      {meta && <span className="sp-jar-meta">{meta}</span>}
      <span className="sp-jar-notes">
        {notes.map((n) => (
          <span key={n.key} className={n.mine ? "mine" : undefined}>
            {n.label}
          </span>
        ))}
      </span>
      <span className="sp-jar-terps num">
        {jar.dominant.map((name) => (
          <span key={name} className={passing.has(name) ? "hit" : undefined}>
            <Dot name={name} />
            {t(name)}
          </span>
        ))}
        {jar.secondary.length > 0 && <span className="muted">+ {jar.secondary.map((n) => t(n)).join(", ")}</span>}
      </span>
    </>
  );
  // Strainless products (some edibles) have no strain page to open
  return b.strain_id ? (
    <button
      type="button"
      className="sp-jar"
      title={t("{name}. Open in Library", { name: title })}
      onClick={() => onOpenStrain(b.strain_id as string)}
    >
      {body}
    </button>
  ) : (
    <div className="sp-jar">{body}</div>
  );
}

function SmellCard({
  pattern,
  usual,
  model,
  onOpenStrain,
}: {
  pattern: SmellPattern;
  usual: Set<string>;
  model?: ClockModel;
  onOpenStrain: (strainId: string) => void;
}) {
  const passing = new Set(pattern.drivers.map((s) => s.key));
  const others = (s: PatternStat) => tn(s.m, "{b} of {n} other", "{b} of {n} others", { b: s.b });
  const telling = pattern.secondary.filter((s) => s.telling);
  const recurring = pattern.secondary.filter((s) => !s.telling);
  const ready = pattern.subs.filter((s) => s.drivers !== null);
  const few = pattern.subs.filter((s) => s.drivers === null);
  // The terpene most of these jars share, for the "no clear pattern" line
  const top = [...pattern.all].sort((x, y) => y.a - x.a || x.b - y.b)[0];

  return (
    <article className="sp-card">
      <div className="sp-top">
        {model && (
          <TerpFingerprint
            model={model}
            weight
            size={96}
            detail={{
              title: t(pattern.word),
              subtitle: tn(pattern.jars, "average of {n} jar", "average of {n} jars"),
              model,
              weight: true,
            }}
          />
        )}
        <div>
          <h3>{t(pattern.word)}</h3>
          <span className="num muted">{tn(pattern.jars, "{n} jar", "{n} jars")}</span>
        </div>
      </div>

      <div className="sp-lbl">{t("What drives it")}</div>
      {pattern.drivers.length > 0 ? (
        pattern.drivers.map((s) => (
          <div className="sp-row" key={s.key} style={swatch(s.key)}>
            <i className="terp-dot" aria-hidden="true" />
            <span className="sp-name">
              {t(s.key)}
              {s.mode === "lead" && <LeadTag />}
              {s.mode === "lead" && s.domCount > s.a && <small>{t("dominant on {n}", { n: s.domCount })}</small>}
              {s.mode === "top3" && s.first && <small>{t("first on {n}", { n: s.first.a })}</small>}
              {usual.has(s.key) && <UsualTag />}
            </span>
            <div className="sp-bars num">
              <span className="sp-bar">
                <i style={{ width: share(s.a, s.n) }} />
              </span>
              <span>
                {s.mode === "top3"
                  ? tn(s.n, "{a} of {n} jar with this smell", "{a} of {n} jars with this smell", { a: s.a })
                  : tn(s.n, "first on {a} of {n} jar", "first on {a} of {n} jars", { a: s.a })}
              </span>
              <span className="sp-bar other">
                <i style={{ width: share(s.b, s.m) }} />
              </span>
              <span className="muted">
                {s.mode === "top3"
                  ? tn(s.m, "{b} of {n} other jar", "{b} of {n} other jars", { b: s.b })
                  : tn(s.m, "first on {b} of {n} other jar", "first on {b} of {n} other jars", { b: s.b })}
              </span>
            </div>
          </div>
        ))
      ) : (
        <p className="sp-none num">
          {!top
            ? t("no clear pattern yet")
            : top.a < 2
              ? t("No clear pattern yet. No single terpene is dominant on two of these jars.")
              : top.m === 0
                ? t("No clear pattern yet. Log a jar without this smell so there is something to compare against.")
                : tn(
                    top.m,
                    "No clear pattern yet. {name} is dominant on {a} of {total}, but also on {b} of {n} other jar.",
                    "No clear pattern yet. {name} is dominant on {a} of {total}, but also on {b} of {n} other jars.",
                    {
                      name: t(top.key),
                      a: top.a,
                      total: top.n,
                      b: top.b,
                    },
                  )}
        </p>
      )}

      {pattern.without.length > 0 && (
        <>
          <div className="sp-lbl">{t("Often without")}</div>
          {pattern.without.map((s) => (
            <p className="sp-line num" key={s.key}>
              <Dot name={s.key} /> <b>{t(s.key)}</b>{" "}
              <span className="muted">
                {t("missing from {a} of {n}", { a: s.a, n: s.n })}, {others(s)}
              </span>
            </p>
          ))}
        </>
      )}

      {pattern.combos.length > 0 && (
        <>
          <div className="sp-lbl">{t("Together")}</div>
          {pattern.combos.map((combo) => (
            <div className="sp-combo num" key={combo.key}>
              {combo.terpenes.map((name, i) => (
                <span key={name} className="sp-combo-part">
                  {i > 0 && <span className="muted">+</span>}
                  <span className="sp-pill">
                    <Dot name={name} />
                    {t(name)}
                  </span>
                </span>
              ))}
              {combo.plus.map((name) => (
                <span key={name} className="sp-combo-part">
                  <span className="muted">+</span>
                  <span className="sp-pill sec" title={t("Secondary##rank")}>
                    <Dot name={name} />
                    {t(name)}
                  </span>
                </span>
              ))}
              <span className="muted">
                {t("{count} of {total}", { count: combo.a, total: combo.n })}, {others(combo)}
              </span>
            </div>
          ))}
        </>
      )}

      {pattern.secondary.length > 0 && (
        <>
          <div className="sp-lbl">{t("Secondary on fuller labels")}</div>
          {telling.map((s) => (
            <div className="sp-row sec" key={s.terpene} style={swatch(s.terpene)}>
              <i className="terp-dot" aria-hidden="true" />
              <span className="sp-name">
                {t(s.terpene)}
                <small>{t("secondary, but it keeps showing up")}</small>
              </span>
              <div className="sp-bars num">
                <span className="sp-bar">
                  <i style={{ width: share(s.count, s.of) }} />
                </span>
                <span>
                  {tn(s.of, "{a} of {n} fuller label with this smell", "{a} of {n} fuller labels with this smell", {
                    a: s.count,
                  })}
                </span>
                <span className="sp-bar other">
                  <i style={{ width: share(s.others, s.otherOf) }} />
                </span>
                <span className="muted">
                  {tn(s.otherOf, "{b} of {n} other fuller label", "{b} of {n} other fuller labels", { b: s.others })}
                </span>
              </div>
            </div>
          ))}
          {recurring.length > 0 && (
            <div className="sp-chips num">
              {recurring.map((s) => (
                <span className="sp-pill sec" key={s.terpene}>
                  <Dot name={s.terpene} />
                  {t(s.terpene)} · {t("{count} of {total}", { count: s.count, total: s.of })}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      {pattern.subs.length > 0 && (
        <>
          <div className="sp-lbl">{t("Sub-notes")}</div>
          {ready.map((sub) => (
            <p className="sp-line num" key={sub.sub}>
              <b>{t(sub.sub)}</b> <span className="muted">{tn(sub.jars, "{n} jar", "{n} jars")}:</span>{" "}
              {sub.drivers && sub.drivers.length > 0 ? (
                sub.drivers.map((s, i) => (
                  <span key={s.key}>
                    {i > 0 && " · "}
                    <Dot name={s.key} /> {t(s.key)}{" "}
                    <span className="muted">
                      {s.mode === "lead"
                        ? t("first on {a} of {n}", { a: s.a, n: s.n })
                        : t("{count} of {total}", { count: s.a, total: s.n })}
                      , {others(s)}
                    </span>
                    {usual.has(s.key) && <UsualTag />}
                  </span>
                ))
              ) : (
                <span className="muted">{t("no clear pattern of its own yet")}</span>
              )}
            </p>
          ))}
          {few.length > 0 && (
            <p className="sp-line num muted">
              {t("Needs {n} jars: {list}", {
                n: MIN_JARS,
                list: few.map((s) => `${t(s.sub)} (${s.jars})`).join(", "),
              })}
            </p>
          )}
        </>
      )}

      <details className="sp-jars">
        <summary>{tn(pattern.jars, "The {n} jar", "The {n} jars")}</summary>
        <div className="sp-jar-grid">
          {pattern.members.map((j) => (
            <JarCard key={j.batch.id} jar={j} word={pattern.word} passing={passing} onOpenStrain={onOpenStrain} />
          ))}
        </div>
      </details>
    </article>
  );
}

/**
 * "What each smell means for you": one card per aroma family, with the average
 * clock of its jars and the patterns among their three dominant terpenes.
 */
export function SmellPatterns({
  batches,
  smellWords,
  clocks,
  onEditSmellMap,
  onOpenStrain,
}: {
  batches: Batch[];
  smellWords: SmellWord[];
  /** The average clock per smell, from analyzeNose(). */
  clocks: SmellClock[];
  onEditSmellMap: () => void;
  onOpenStrain: (strainId: string) => void;
}) {
  // Smell words move families around, so they are part of what the analysis reads
  const { total, usual, patterns, underMin } = useMemo(() => analyzeSmellPatterns(batches), [batches, smellWords]);
  const usualSet = useMemo(() => new Set(usual.map((u) => u.terpene)), [usual]);
  const modelByWord = useMemo(() => new Map(clocks.map((c) => [c.word, c.model])), [clocks]);

  return (
    <section className="tsmells-section sp-section">
      <div className="tsmells-head">
        <h2 className="tsec-h">{t("What each smell means for you")}</h2>
        <button type="button" className="btn btn-sm" onClick={onEditSmellMap}>
          {t("Edit smell map")}
        </button>
      </div>
      <p className="lib-fine">
        {t(
          "Each clock is the average label of the jars with that smell. The patterns beside it only count each jar's three dominant terpenes, equally: the three highest percentages, or the first three picked when the label has none. A pattern needs {n} jars with the smell, at least 2 of them showing it, and a lead of 25 points over your other jars.",
          { n: MIN_JARS },
        )}
      </p>
      {patterns.length === 0 ? (
        <p className="lib-fine">{t("Note the aroma on three jars and this fills in.")}</p>
      ) : (
        <>
          {usual.length > 0 && (
            <p className="sp-usual num">
              <b>{t("Your usual:")}</b>{" "}
              {usual.map((u) => (
                <span className="sp-pill" key={u.terpene}>
                  <Dot name={u.terpene} />
                  {t(u.terpene)} · {t("{count} of {total}", { count: u.jars, total })}
                </span>
              ))}{" "}
              <span className="muted">
                {t(
                  "These are dominant on at least half of your jars, so on their own they rarely clear a 25-point lead unless they lead at #1, or go missing.",
                )}
              </span>
            </p>
          )}
          <div className="sp-grid">
            {patterns.map((p) => (
              <SmellCard key={p.word} pattern={p} usual={usualSet} model={modelByWord.get(p.word)} onOpenStrain={onOpenStrain} />
            ))}
          </div>
        </>
      )}
      {underMin.length > 0 && (
        <p className="lib-fine tsmells-under num">
          {t("Needs {n} jars: {list}", {
            n: MIN_JARS,
            list: underMin.map((u) => `${t(u.word)} (${u.jars})`).join(", "),
          })}
        </p>
      )}
    </section>
  );
}
