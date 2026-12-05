import { useEffect, useMemo, useState, type CSSProperties, Fragment } from "react";
import type { SaveSmellWordInput, SaveTerpeneInput, SmellWord, StrainSummary, TerpeneLayout } from "../types/domain";
import {
  CLOCK_FAMILIES,
  CLOCK_TERPENES,
  COMMON_TERPENES,
  TERPENE_FAMILIES,
  TERPENE_INFO,
  clockHour,
  familyColor,
  familyIndex,
  familyLabel,
  isSubNoteWord,
  terpeneState,
} from "../types/domain";
import { RIM_PCT, libraryClock, strainClock } from "../clock";
import { terpeneStats, type TerpeneStat } from "../tasting";
import { MIN_JARS, smellClocks, terpeneJarCounts, terpeneSmells, underMinSmellWords, type TerpeneSmell } from "../nose";
import { TerpFingerprint, arcPath, clockGeometry, polar as polarAt, terpColorVar } from "../components/TerpFingerprint";
import { TerpeneEditor } from "../components/TerpeneEditor";
import { FamilyEditor } from "../components/FamilyEditor";
import { SmellMapEditor } from "../components/SmellMapEditor";

interface TerpenesViewProps {
  strains: StrainSummary[];
  smellWords: SmellWord[];
  onOpenStrain: (strainId: string) => void;
  onSaveTerpene: (input: SaveTerpeneInput) => Promise<void>;
  /** Resets a built-in to its original notes, or deletes one of the user's own. */
  onRemoveTerpene: (name: string, custom: boolean) => Promise<void>;
  /** Saves the smell families and clock spokes; null puts the defaults back. */
  onSaveLayout: (layout: TerpeneLayout | null) => Promise<void>;
  onSaveSmellWord: (input: SaveSmellWordInput) => Promise<void>;
  onRemoveSmellWord: (name: string) => Promise<void>;
  onResetSmellWords: () => Promise<void>;
}

type SortKey = "mine" | "az" | "family";
const SORTS: [SortKey, string][] = [
  ["mine", "In my strains first"],
  ["az", "A–Z"],
  ["family", "By smell family"],
];
/** A terpene's place among the smell families; TERPENE_FAMILIES.length for one the app knows nothing about. */
const groupOf = (name: string) => familyIndex(TERPENE_INFO[name]?.family);
/** Its spoke on the clock, or 99 when it is off the clock. */
const spokeOf = (name: string) => {
  const i = CLOCK_TERPENES.indexOf(name);
  return i < 0 ? 99 : i;
};

// Big clock canvas in viewBox units, using the shared dial geometry
const VB_W = 680;
const VB_H = 520;
const CX = VB_W / 2;
const CY = VB_H / 2;
const CLOCK_SIZE = 380;

const swatch = (name: string) => ({ "--terp": terpColorVar(name) }) as CSSProperties;
const famSwatch = (color: string) => ({ "--terp": color }) as CSSProperties;
const strainWord = (n: number) => (n === 1 ? "strain" : "strains");

export function TerpenesView({
  strains,
  smellWords,
  onOpenStrain,
  onSaveTerpene,
  onRemoveTerpene,
  onSaveLayout,
  onSaveSmellWord,
  onRemoveSmellWord,
  onResetSmellWords,
}: TerpenesViewProps) {
  // undefined: editor closed · null: adding a terpene · a name: editing that one
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const [smellEditorOpen, setSmellEditorOpen] = useState(false);
  const [familyEditorOpen, setFamilyEditorOpen] = useState(false);
  const stats = useMemo(() => terpeneStats(strains), [strains]);
  const libModel = useMemo(() => libraryClock(strains), [strains]);
  const allBatches = useMemo(() => strains.flatMap((s) => s.batches), [strains]);
  const smellRollups = useMemo(() => smellClocks(allBatches), [allBatches, smellWords]);
  const underMinSmells = useMemo(() => underMinSmellWords(allBatches), [allBatches]);
  const smellsByTerp = useMemo(() => terpeneSmells(allBatches), [allBatches]);
  const jarCountsByTerp = useMemo(() => terpeneJarCounts(allBatches), [allBatches]);
  const [sort, setSort] = useState<SortKey>("mine");
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const active = pinned ?? hovered;

  useEffect(() => {
    if (!pinned || editing !== undefined || smellEditorOpen || familyEditorOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinned, editing, smellEditorOpen, familyEditorOpen]);

  // How many strains each terpene leads: the highest measured percentage on the label
  const leadsByTerp = useMemo(() => {
    const leads = new Map<string, number>();
    for (const s of strains) {
      const m = strainClock(s.batches);
      const top = [...m.spokes, ...m.off]
        .filter((sp) => sp.kind === "measured")
        .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))[0];
      if (top) leads.set(top.name, (leads.get(top.name) ?? 0) + 1);
    }
    return leads;
  }, [strains]);

  // Every terpene the app knows, plus any odd ones that turned up on a label.
  // `strains` is a new array after every save, which is when the known list can change.
  const names = useMemo(() => {
    const all = [...COMMON_TERPENES, ...[...stats.keys()].filter((n) => !COMMON_TERPENES.includes(n))];
    const count = (n: string) => stats.get(n)?.strains.length ?? 0;
    return all.sort((a, b) => {
      if (sort === "az") return a.localeCompare(b);
      if (sort === "family") return groupOf(a) - groupOf(b) || spokeOf(a) - spokeOf(b) || a.localeCompare(b);
      return count(b) - count(a) || (stats.get(b)?.avgPct ?? -1) - (stats.get(a)?.avgPct ?? -1) || a.localeCompare(b);
    });
  }, [stats, sort, strains]);
  const added = names.filter((n) => terpeneState(n) === "custom").length;
  const edited = names.filter((n) => terpeneState(n) === "edited").length;

  const inLibrary = [...stats.values()].filter((s) => s.strains.length > 0);
  const mostCommon = [...inLibrary].sort((a, b) => b.strains.length - a.strains.length || (b.avgPct ?? -1) - (a.avgPct ?? -1))[0];

  const { r1, coreR, r0, ringR, sw } = clockGeometry(CLOCK_SIZE);
  const pt = (deg: number, r: number) => polarAt(CX, CY, deg, r);
  const libTotal = libModel.total ?? 0;

  // A swap or a deleted terpene can take the pinned spoke off the clock
  const pinnedOnClock = pinned && CLOCK_TERPENES.includes(pinned) ? pinned : null;

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Terpene O'clock</h1>
          <p className="page-subtitle num">
            {names.length} terpenes · {inLibrary.length} show up in your strains
            {mostCommon ? ` · most common for you: ${mostCommon.name}` : ""}
            {added ? ` · ${added} added by you` : ""}
            {edited ? ` · ${edited} edited` : ""}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
          + Add terpene
        </button>
      </header>

      <section className="tclock-section">
        <div className="tsec-head">
          <h2 className="tsec-h">Your library on one clock</h2>
          <button type="button" className="btn btn-sm" onClick={() => setFamilyEditorOpen(true)}>
            Edit families
          </button>
        </div>
        {inLibrary.length === 0 ? (
          <p className="lib-fine">
            No terpenes logged yet. Add them from a jar's lab label and the clock fills in with the shape of your library.
          </p>
        ) : (
          <>
            <div className="tclock-stage">
              <svg
                className={`tclock ${active && CLOCK_TERPENES.includes(active) ? "has-active" : ""}`}
                viewBox={`0 0 ${VB_W} ${VB_H}`}
                role="group"
                aria-label="Terpene clock for your library"
              >
                <circle cx={CX} cy={CY} r={r1} fill="none" stroke="var(--line)" />
                <circle
                  cx={CX}
                  cy={CY}
                  r={ringR}
                  fill="none"
                  stroke="var(--line)"
                  strokeDasharray="2 4"
                />
                {CLOCK_FAMILIES.map((f) => (
                  <path
                    key={f.from}
                    d={arcPath(CX, CY, r1 + 6, f.from * 30 - 10, f.to * 30 + 10)}
                    fill="none"
                    stroke={f.color}
                    strokeWidth={3.5}
                  >
                    <title>{f.label}</title>
                  </path>
                ))}
                {libModel.spokes.map((sp, i) => {
                  const on = sp.kind !== "none";
                  const over = sp.over ?? 0;
                  const deg = i * 30;
                  const k = on && libTotal ? sw * (0.45 + 1.1 * (over / libTotal)) : sw;
                  const barW = !on ? 1 : sp.kind === "measured" ? k : Math.max(1.25, k * 0.45);
                  const [x0, y0] = pt(deg, r0);
                  const [x1, y1] = pt(
                    deg,
                    !on ? r0 + 4 : sp.kind === "measured" ? r0 + (r1 - r0) * sp.len : ringR,
                  );
                  const [xe, ye] = pt(deg, r1);
                  const [lx, ly] = pt(deg, r1 + 24);
                  const side = Math.sin((deg * Math.PI) / 180);
                  const up = Math.cos((deg * Math.PI) / 180);
                  const anchor = Math.abs(side) < 0.3 ? "middle" : side > 0 ? "start" : "end";
                  const dy = up > 0.9 ? -10 : up < -0.9 ? 12 : 0;
                  const hit = [pt(deg - 14, r0), pt(deg - 14, r1 + 110), pt(deg + 14, r1 + 110), pt(deg + 14, r0)]
                    .map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`)
                    .join("L");
                  const sub = !on
                    ? "none yet"
                    : sp.kind === "measured"
                      ? `avg ${(sp.pct ?? 0).toFixed(2)}% · ${over} of ${libTotal} ${strainWord(libTotal)}`
                      : `dominant, no % · ${over} of ${libTotal} ${strainWord(libTotal)}`;
                  return (
                    <g
                      key={sp.name}
                      className={`tclock-spoke ${on ? "" : "none"} ${active === sp.name ? "active" : ""}`}
                      style={{ "--sw": `${barW.toFixed(2)}px` } as CSSProperties}
                      tabIndex={0}
                      role="button"
                      aria-label={`${sp.name}, ${clockHour(i)}: ${over} ${strainWord(over)}`}
                      aria-pressed={pinned === sp.name}
                      onMouseEnter={() => setHovered(sp.name)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(sp.name)}
                      onBlur={() => setHovered(null)}
                      onClick={() => setPinned(pinned === sp.name ? null : sp.name)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPinned(pinned === sp.name ? null : sp.name);
                        }
                      }}
                    >
                      <path className="hit" d={`M${hit}Z`} />
                      <line className="ghost" x1={x0} y1={y0} x2={xe} y2={ye} />
                      <line
                        className="bar"
                        x1={x0}
                        y1={y0}
                        x2={x1}
                        y2={y1}
                        stroke={on ? terpColorVar(sp.name) : "var(--line)"}
                        strokeLinecap={sp.kind === "measured" ? "butt" : "round"}
                      />
                      <text x={lx} y={ly + dy} textAnchor={anchor} dominantBaseline="middle">
                        <tspan x={lx} dy="-0.4em">
                          {sp.name}
                        </tspan>
                        <tspan className="s" x={lx} dy="1.25em">
                          {sub}
                        </tspan>
                      </text>
                    </g>
                  );
                })}
                {libModel.core.length === 0 ? (
                  <circle cx={CX} cy={CY} r={coreR} fill="none" stroke="var(--line)" />
                ) : libModel.core.length === 1 ? (
                  <circle className="fp-core" cx={CX} cy={CY} r={coreR} fill={terpColorVar(libModel.core[0].name)} />
                ) : (
                  (() => {
                    const tot = libModel.core.reduce((a, c) => a + c.w, 0);
                    let from = 0;
                    return libModel.core.map((c) => {
                      const to = from + (c.w / tot) * 360;
                      const [x0, y0] = pt(from, coreR);
                      const [x1, y1] = pt(to, coreR);
                      const large = to - from > 180 ? 1 : 0;
                      const d = `M${CX} ${CY}L${x0.toFixed(2)} ${y0.toFixed(2)}A${coreR} ${coreR} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
                      from = to;
                      return (
                        <path
                          key={c.name}
                          className="fp-core"
                          d={d}
                          fill={terpColorVar(c.name)}
                          stroke="var(--bg)"
                          strokeWidth={1}
                        />
                      );
                    });
                  })()
                )}
              </svg>

              {pinnedOnClock ? (
                <aside className="tpin" aria-label={pinnedOnClock}>
                  <TerpeneCard
                    name={pinnedOnClock}
                    stat={stats.get(pinnedOnClock)}
                    leads={leadsByTerp.get(pinnedOnClock) ?? 0}
                    smells={smellsByTerp.get(pinnedOnClock) ?? []}
                    eligibleJars={jarCountsByTerp.get(pinnedOnClock) ?? 0}
                    onOpenStrain={onOpenStrain}
                    onEdit={() => setEditing(pinnedOnClock)}
                    onClose={() => setPinned(null)}
                  />
                </aside>
              ) : (
                <aside className="tpin empty">
                  Click a terpene on the clock
                  <br />
                  to see its card here.
                </aside>
              )}
            </div>

            <div className="tclock-fams">
              {TERPENE_FAMILIES.map((f) => (
                <span key={f.id} style={famSwatch(familyColor(f.id))}>
                  <i />
                  {f.label}
                </span>
              ))}
            </div>
            <p className="lib-fine tclock-note">
              Length is the average for the strains that measured it. Thickness is how many of your strains list it. A
              slim spoke means it was only listed as dominant, with no percentage. Click a terpene to see its card
              beside the clock.
            </p>
          </>
        )}
      </section>

      <section className="tsmells-section">
        <div className="tsmells-head">
          <h2 className="tsec-h">What each smell means for you</h2>
          <button type="button" className="btn btn-sm" onClick={() => setSmellEditorOpen(true)}>
            Edit smell map
          </button>
        </div>
        {smellRollups.length === 0 ? (
          <p className="lib-fine">Note the aroma on three jars and this fills in.</p>
        ) : (
          <div className="tsmells-grid">
            {smellRollups.map(({ word, jars, model, best }) => (
              <figure key={word} className="tsmell-fig">
                <TerpFingerprint
                  model={model}
                  weight
                  size={120}
                  detail={{
                    title: word,
                    subtitle: `average of ${jars} jars`,
                    model,
                    weight: true,
                  }}
                />
                <figcaption>
                  <b>{word}</b>
                  <span className="num">
                    {best
                      ? `${jars} jars · ${best.terpene} on ${best.a} of ${best.n}, against ${best.b} of ${best.m} other ${best.m === 1 ? "jar" : "jars"}`
                      : `${jars} jars · no clear pattern yet`}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
        {underMinSmells.length > 0 && (
          <p className="lib-fine tsmells-under num">
            Needs {MIN_JARS} jars: {underMinSmells.map((u) => `${u.word} (${u.jars})`).join(", ")}
          </p>
        )}
      </section>

      <section>
        <div className="tsec-head">
          <h2 className="tsec-h">
            All terpenes <small className="num">{names.length}</small>
          </h2>
        </div>
        <div className="toolbar">
          <div className="segmented" role="group" aria-label="Sort terpenes">
            {SORTS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`segmented-btn ${sort === key ? "active" : ""}`}
                onClick={() => setSort(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="tgrid">
          {names.map((name, i) => {
            const g = groupOf(name);
            const group = TERPENE_FAMILIES[g];
            const startsFamily = sort === "family" && (i === 0 || g !== groupOf(names[i - 1]));
            return (
              <Fragment key={name}>
                {startsFamily && (
                  <h4 className="tgrid-fam" style={group ? famSwatch(familyColor(group.id)) : undefined}>
                    {group && <i />}
                    {group ? group.label : "Other"}
                    <small>{names.filter((n) => groupOf(n) === g).length}</small>
                  </h4>
                )}
                <TerpeneCard
                  name={name}
                  stat={stats.get(name)}
                  leads={leadsByTerp.get(name) ?? 0}
                  smells={smellsByTerp.get(name) ?? []}
                  eligibleJars={jarCountsByTerp.get(name) ?? 0}
                  onOpenStrain={onOpenStrain}
                  onEdit={() => setEditing(name)}
                />
              </Fragment>
            );
          })}
          <button type="button" className="tcard-add" onClick={() => setEditing(null)}>
            + Add a terpene
          </button>
        </div>
        <p className="lib-fine tclock-note">
          Aroma and taste are what people commonly report, unless you have edited them. Everyone reacts differently.
          Sorted by smell family, each family lists its clock spokes first, in clock order. The tags under each
          terpene are compared with your notes: solid for aroma, dashed for taste. A green dot marks a strain with an
          active jar. "You smell" only shows aroma words that show up
          noticeably more often on jars listing a terpene (across at least {MIN_JARS} jars with aroma notes) than on
          your other jars.
        </p>
      </section>

      {editing !== undefined && (
        <TerpeneEditor
          key={editing ?? "new"}
          name={editing}
          strainCount={editing ? (stats.get(editing)?.strains.length ?? 0) : 0}
          onClose={() => setEditing(undefined)}
          onSave={onSaveTerpene}
          onRemove={onRemoveTerpene}
          onSaveLayout={onSaveLayout}
        />
      )}

      {familyEditorOpen && <FamilyEditor onClose={() => setFamilyEditorOpen(false)} onSave={onSaveLayout} />}

      {smellEditorOpen && (
        <SmellMapEditor
          // Custom sub-notes ("Family: Sub") follow their family, so only families are placed on the map
          smellWords={smellWords.filter((w) => !isSubNoteWord(w.name))}
          onClose={() => setSmellEditorOpen(false)}
          onSave={onSaveSmellWord}
          onRemove={onRemoveSmellWord}
          onResetAll={onResetSmellWords}
        />
      )}
    </>
  );
}

/** How many strain cards a terpene shows before "+N more". */
const MINI_MAX = 4;

function TerpeneCard({
  name,
  stat,
  leads,
  smells,
  eligibleJars,
  onOpenStrain,
  onEdit,
  onClose,
}: {
  name: string;
  stat: TerpeneStat | undefined;
  /** How many strains have it as their top measured terpene. */
  leads: number;
  smells: TerpeneSmell[];
  eligibleJars: number;
  onOpenStrain: (strainId: string) => void;
  onEdit: () => void;
  /** Set on the card pinned beside the clock. */
  onClose?: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const info = TERPENE_INFO[name];
  const state = terpeneState(name);
  const list = stat?.strains ?? [];
  const n = list.length;
  const shown = showAll || n <= MINI_MAX ? list : list.slice(0, MINI_MAX - 1);
  const libBits: string[] = [];
  if (stat && n > 0) {
    libBits.push(`${n} ${strainWord(n)}`);
    if (stat.avgPct != null) {
      libBits.push(
        `avg ${stat.avgPct.toFixed(2)}%${stat.measuredIn < n ? ` over the ${stat.measuredIn} with a %` : ""}`,
      );
    } else libBits.push("dominant, no %");
    if (leads > 0) libBits.push(`top terpene in ${leads}`);
    if (stat.avgRating != null) libBits.push(`you rate them ${stat.avgRating.toFixed(1)}`);
  }
  return (
    <article className="tcard" style={swatch(name)}>
      <div className="tcard-top">
        <i className="terp-dot" aria-hidden="true" />
        <b>{name}</b>
        {state === "custom" && <span className="tcard-tag yours">yours</span>}
        {state === "edited" && <span className="tcard-tag">edited</span>}
        <button type="button" className="btn btn-sm tcard-edit" onClick={onEdit} aria-label={`Edit ${name}`}>
          {info ? "Edit" : "Add notes"}
        </button>
        {onClose && (
          <button type="button" className="btn btn-sm tcard-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        )}
      </div>
      {info ? (
        <>
          <div className="tcard-where" style={famSwatch(familyColor(info.family))}>
            <em>{familyLabel(info.family)}</em>
          </div>
          <dl>
            <dt>Aroma</dt>
            <dd>{info.aroma || "—"}</dd>
            <dt>Taste</dt>
            <dd>{info.taste || "—"}</dd>
            <dt>Also in</dt>
            <dd>{info.alsoIn || "—"}</dd>
          </dl>
          {info.notes && <p className="tcard-about">{info.notes}</p>}
          {(info.aromaTags.length > 0 || info.tasteTags.length > 0) && (
            <div className="tcard-chips" aria-label="Typical tags">
              {info.aromaTags.map((t) => (
                <span key={`a-${t}`} title="Aroma tag">
                  {t}
                </span>
              ))}
              {info.tasteTags.map((t) => (
                <span key={`t-${t}`} className="taste" title="Taste tag">
                  {t}
                </span>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="lib-fine">A less common terpene: no reference notes for it yet.</p>
      )}
      {stat && n > 0 ? (
        <>
          <p className="tcard-smell num">
            {smells.length > 0 ? (
              <>
                <b>You smell:</b>{" "}
                {smells.slice(0, 3).map((s, i) => {
                  const agree = Boolean(info?.aromaTags.includes(s.word));
                  return (
                    <span key={s.word}>
                      {i > 0 && " · "}
                      <span className={agree ? "tcard-agree" : undefined}>{s.word}</span>
                      {i === 0 ? ` (${s.a} of ${s.n} jars, ${s.b} of ${s.m} without)` : ` (${s.a} of ${s.n}, ${s.b} of ${s.m})`}
                    </span>
                  );
                })}
              </>
            ) : eligibleJars >= MIN_JARS ? (
              <span className="muted">No clear smell pattern across {eligibleJars} jars with aroma notes yet.</span>
            ) : (
              <span className="muted">Too few jars with aroma notes to say what you smell.</span>
            )}
          </p>
          <div className="tcard-mine">
            <div className="num">
              <b>In your library:</b> {libBits.join(" · ")}
            </div>
            <div className="tmini-h">Most in</div>
            <div className="tminis">
              {shown.map(({ summary, pct, measured }) => {
                const active = summary.batches.some((b) => b.status === "active");
                return (
                  <button
                    key={summary.strain.id}
                    type="button"
                    className="tmini"
                    title={`${summary.strain.name}${active ? ": active jar" : ""}. Open in Library`}
                    onClick={() => onOpenStrain(summary.strain.id)}
                  >
                    <b>{summary.strain.name}</b>
                    {measured ? (
                      <>
                        <span className="v num">{pct.toFixed(2)}%</span>
                        <i style={{ width: `${Math.min(100, (pct / RIM_PCT) * 100).toFixed(0)}%` }} />
                      </>
                    ) : (
                      <>
                        <span className="v dom">dominant</span>
                        <i className="dash" />
                      </>
                    )}
                    {active && <em className="tmini-live" role="img" aria-label="Active jar" />}
                  </button>
                );
              })}
              {shown.length < n && (
                <button type="button" className="tmini more" aria-expanded={false} onClick={() => setShowAll(true)}>
                  <b className="num">+{n - shown.length}</b>
                  <span className="v dom">more</span>
                </button>
              )}
              {showAll && n > MINI_MAX && (
                <button type="button" className="tmini more" aria-expanded onClick={() => setShowAll(false)}>
                  <b>Show less</b>
                  <span className="v dom">first {MINI_MAX - 1} only</span>
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="tcard-mine muted">Not in any of your strains yet.</div>
      )}
    </article>
  );
}
