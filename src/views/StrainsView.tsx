import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AddCheckInInput, Batch, StrainReviewInput, StrainSummary, StrainType, TerpeneEntry } from "../types/domain";
import {
  CATEGORY_LABELS,
  DATE_KIND_LABELS,
  formatConcentrateKind,
  formatIngestibleKind,
  formatMoney,
  formatStrainTypeLabel,
  isConditionTag,
} from "../types/domain";
import { TerpFingerprint, terpColorVar } from "../components/TerpFingerprint";
import { PhotoThumb } from "../components/PhotoThumb";
import { PhotoViewer, type PhotoSlide } from "../components/PhotoViewer";
import { jarClock, strainClock } from "../clock";
import { entriesOf, profileOf, type TastingEntry } from "../tasting";
import { CheckInForm, TREND_LABELS } from "../components/CheckInForm";
import { GroupedTagPills } from "../components/FlavorDrawer";
import { MoreMenu, shortDate, useAccessionNumbers, useSlashToFocus, type MenuItem } from "../components/JarParts";
import { NotesLog, noteStamp } from "../components/NotesLog";
import { MergeStrainModal, RenameStrainModal, StrainReviewModal } from "../components/StrainDialogs";
import { similarStrains } from "../strainMatch";
import { usePrefs } from "../prefs";

export interface StrainActions {
  rename: (summary: StrainSummary, name: string) => Promise<void>;
  merge: (source: StrainSummary, targetId: string) => Promise<void>;
  remove: (summary: StrainSummary) => Promise<void>;
  /** Saves your own review of the strain; null removes it. */
  saveReview: (summary: StrainSummary, review: StrainReviewInput | null) => Promise<void>;
  addNote: (strainId: string, body: string) => Promise<void>;
  updateNote: (noteId: string, body: string) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  addCheckin: (input: AddCheckInInput) => Promise<void>;
  deleteCheckin: (checkinId: string) => Promise<void>;
}

interface StrainsViewProps {
  strains: StrainSummary[];
  batches: Batch[];
  currency: string;
  onOpenReview: (batch: Batch) => void;
  onAddPhotos: (batch: Batch, files: FileList | File[]) => Promise<void>;
  actions: StrainActions;
  /** Set when another screen (the fingerprint popup) asks to show a strain. */
  focusStrainId: string | null;
  onFocusHandled: () => void;
}

type SortKey = "az" | "rating" | "recent" | "most";
const SORT_LABELS: Record<SortKey, string> = {
  az: "A–Z",
  rating: "Top rated",
  recent: "Recently bought",
  most: "Most bought",
};
const TYPE_FILTERS: (StrainType | "all")[] = ["all", "indica", "hybrid", "sativa", "cbd"];
const TYPE_LABELS: Record<StrainType | "all", string> = {
  all: "All",
  indica: "Indica",
  hybrid: "Hybrid",
  sativa: "Sativa",
  cbd: "CBD",
};

function avg(values: number[]): number | null {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

function letterOf(name: string) {
  const c = name.trim().charAt(0).toUpperCase();
  return c >= "A" && c <= "Z" ? c : "#";
}

/** The back button only shows when index and page take turns. */
function singleColumn() {
  const back = document.querySelector(".lib-back");
  return back != null && getComputedStyle(back).display !== "none";
}

function lastBought(s: StrainSummary) {
  return s.last_purchased_at ?? s.batches.reduce((m, b) => (b.purchase_date > m ? b.purchase_date : m), "");
}

export function StrainsView({
  strains,
  batches,
  currency,
  onOpenReview,
  onAddPhotos,
  actions,
  focusStrainId,
  onFocusHandled,
}: StrainsViewProps) {
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<StrainType | "all">("all");
  const [buyAgainOnly, setBuyAgainOnly] = useState(false);
  const prefs = usePrefs();
  const [sort, setSort] = useState<SortKey>(prefs.librarySort);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // On narrow windows the index and the strain page take turns
  const [pageOpen, setPageOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useSlashToFocus(searchRef);

  const accession = useAccessionNumbers(batches);
  const profiles = useMemo(() => new Map(strains.map((s) => [s.strain.id, profileOf(s.batches)])), [strains]);
  const [renaming, setRenaming] = useState<StrainSummary | null>(null);
  const [reviewing, setReviewing] = useState<StrainSummary | null>(null);
  const [merging, setMerging] = useState<{ source: StrainSummary; targetId?: string } | null>(null);

  // Jump to a strain picked elsewhere; clear filters that would hide it
  useEffect(() => {
    if (!focusStrainId) return;
    if (strains.some((s) => s.strain.id === focusStrainId)) {
      setQuery("");
      setTypeFilter("all");
      setBuyAgainOnly(false);
      setSelectedId(focusStrainId);
      setPageOpen(true);
      requestAnimationFrame(() => {
        document.querySelector(".lib-row.selected")?.scrollIntoView({ block: "center" });
        if (singleColumn()) document.querySelector(".main-viewport")?.scrollTo({ top: 0 });
      });
    }
    onFocusHandled();
  }, [focusStrainId, strains, onFocusHandled]);

  const q = query.trim().toLowerCase();
  const filtered = strains
    .filter((s) => {
      if (typeFilter !== "all" && s.strain.strain_type !== typeFilter) return false;
      if (buyAgainOnly && !s.rebuy) return false;
      if (q) {
        const hay = [
          s.strain.name,
          s.strain.lineage,
          ...(s.strain.review ? [s.strain.review.notes, ...s.strain.review.effects, ...s.strain.review.negatives] : []),
          ...s.notes_log.map((n) => n.body),
          ...s.batches.flatMap((b) => b.notes_log.map((n) => n.body)),
          ...s.top_terpenes,
          ...s.batches.flatMap((b) => [
            b.product_name,
            b.grower,
            b.dispensary,
            ...b.bud_flaws,
            ...b.terpenes.map((t) => t.name),
          ]),
          ...s.batches.flatMap((b) =>
            b.review
              ? [b.review.notes, ...b.review.effects, ...b.review.negatives, ...b.review.aromas, ...b.review.flavors]
              : [],
          ),
          ...s.batches.flatMap((b) => b.checkins.flatMap((c) => [...c.aromas, ...c.tastes, c.note])),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const byName = a.strain.name.localeCompare(b.strain.name, undefined, { sensitivity: "base" });
      if (sort === "rating") return (b.avg_rating ?? -1) - (a.avg_rating ?? -1) || byName;
      if (sort === "recent") return lastBought(b).localeCompare(lastBought(a)) || byName;
      if (sort === "most") return b.batch_count - a.batch_count || b.total_hits - a.total_hits || byName;
      return byName;
    });

  const current = filtered.find((s) => s.strain.id === selectedId) ?? filtered[0] ?? null;

  function openStrain(id: string) {
    setSelectedId(id);
    setPageOpen(true);
    // When the page replaces the index (narrow window, phone), start it at the top
    if (singleColumn()) document.querySelector(".main-viewport")?.scrollTo({ top: 0 });
  }

  const totalBuys = strains.reduce((n, s) => n + s.batch_count, 0);
  const totalSpent = strains.reduce((n, s) => n + s.total_spent, 0);
  const rebuyCount = strains.filter((s) => s.rebuy).length;

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Library</h1>
          <p className="page-subtitle num">
            {strains.length} {strains.length === 1 ? "strain" : "strains"} · {totalBuys}{" "}
            {totalBuys === 1 ? "buy" : "buys"} · {formatMoney(totalSpent, currency)} spent · {rebuyCount} worth
            buying again
          </p>
        </div>
      </header>

      <div className="toolbar">
        <label className="search">
          <span className="sr-only">Search the library</span>
          <input
            ref={searchRef}
            className="input"
            type="search"
            placeholder="Search strain, terpene, aroma, sub-note…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <span className="kbd" aria-hidden="true">
            /
          </span>
        </label>

        <div className="segmented" role="group" aria-label="Type">
          {TYPE_FILTERS.map((t) => (
            <button
              key={t}
              type="button"
              className={`segmented-btn ${typeFilter === t ? "active" : ""}`}
              onClick={() => setTypeFilter(t)}
            >
              {TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`btn ${buyAgainOnly ? "btn-primary" : ""}`}
          aria-pressed={buyAgainOnly}
          onClick={() => setBuyAgainOnly((v) => !v)}
        >
          Would buy again
        </button>

        <label className="sort toolbar-end">
          <span className="lbl">Sort</span>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <option key={k} value={k}>
                {SORT_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {strains.length === 0 ? (
        <div className="empty-state">
          <p>The library fills itself in as you log buys. Each strain gets a page here with its history and notes.</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <p>Nothing matches {q ? `“${query.trim()}”` : "these filters"}.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setQuery("");
              setTypeFilter("all");
              setBuyAgainOnly(false);
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="lib" data-open={pageOpen && current ? "page" : "index"}>
          <nav className="lib-index" aria-label="Strains">
            {filtered.map((s, i) => {
              const letter = letterOf(s.strain.name);
              const showLetter = sort === "az" && (i === 0 || letterOf(filtered[i - 1].strain.name) !== letter);
              const selected = current?.strain.id === s.strain.id;
              return (
                <div key={s.strain.id}>
                  {showLetter && (
                    <div className="lib-letter" aria-hidden="true">
                      {letter}
                    </div>
                  )}
                  <button
                    type="button"
                    className={`lib-row ${selected ? "selected" : ""}`}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => openStrain(s.strain.id)}
                  >
                    <TerpFingerprint model={strainClock(s.batches)} size={30} />
                    <span className="lib-row-text">
                      <span className="lib-row-name">{s.strain.name}</span>
                      <span className="lib-row-sub num">
                        {formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct)} ·{" "}
                        {s.batch_count === 0 ? (
                          <span className="lib-nobuys">no buys</span>
                        ) : (
                          <>
                            {s.batch_count} {s.batch_count === 1 ? "buy" : "buys"}
                          </>
                        )}
                      </span>
                    </span>
                    <span className="lib-row-end">
                      <span
                        className={`lib-row-rating num ${s.rating_source === "batches" ? "from-batches" : ""}`}
                        title={
                          s.rating_source === "own"
                            ? "Your strain review"
                            : s.rating_source === "batches"
                              ? "Average of its batches; you haven't reviewed the strain"
                              : "Not rated"
                        }
                      >
                        {s.avg_rating != null ? s.avg_rating.toFixed(1) : "—"}
                      </span>
                      {s.rebuy && <span className="lib-rebuy">Rebuy</span>}
                    </span>
                  </button>
                </div>
              );
            })}
          </nav>

          {current && (
            <StrainPage
              key={current.strain.id}
              summary={current}
              accession={accession}
              profile={profiles.get(current.strain.id) ?? []}
              currency={currency}
              onBack={() => {
                setPageOpen(false);
                // Land back on the strain you came from
                requestAnimationFrame(() =>
                  document.querySelector(".lib-row.selected")?.scrollIntoView({ block: "center" }),
                );
              }}
              onOpenReview={onOpenReview}
              onAddPhotos={onAddPhotos}
              strains={strains}
              actions={actions}
              onRename={() => setRenaming(current)}
              onReview={() => setReviewing(current)}
              onMerge={(targetId) => setMerging({ source: current, targetId })}
            />
          )}
        </div>
      )}

      {renaming && (
        <RenameStrainModal
          summary={renaming}
          strains={strains}
          onClose={() => setRenaming(null)}
          onRename={(name) => actions.rename(renaming, name)}
          onMergeInstead={(target) => {
            const source = renaming;
            setRenaming(null);
            setMerging({ source, targetId: target.strain.id });
          }}
        />
      )}

      {reviewing && (
        <StrainReviewModal
          summary={reviewing}
          onClose={() => setReviewing(null)}
          onSave={(review) => actions.saveReview(reviewing, review)}
        />
      )}

      {merging && (
        <MergeStrainModal
          source={merging.source}
          strains={strains}
          initialTargetId={merging.targetId}
          onClose={() => setMerging(null)}
          onMerge={async (targetId) => {
            await actions.merge(merging.source, targetId);
            setSelectedId(targetId);
          }}
        />
      )}
    </>
  );
}

interface StrainPageProps {
  summary: StrainSummary;
  accession: Map<string, string>;
  profile: TerpeneEntry[];
  currency: string;
  strains: StrainSummary[];
  actions: StrainActions;
  onBack: () => void;
  onOpenReview: (batch: Batch) => void;
  onAddPhotos: (batch: Batch, files: FileList | File[]) => Promise<void>;
  onRename: () => void;
  /** Opens your own review of the strain. */
  onReview: () => void;
  /** Opens the merge dialog, optionally with a target already picked. */
  onMerge: (targetId?: string) => void;
}

function StrainPage({
  summary,
  accession,
  profile,
  currency,
  strains,
  actions,
  onBack,
  onOpenReview,
  onAddPhotos,
  onRename,
  onReview,
  onMerge,
}: StrainPageProps) {
  const s = summary;
  const lookalike = similarStrains(s.strain.name, strains, s.strain.id)[0] ?? null;
  const withLabel = s.batches.filter((b) => b.terpenes.length).length;
  const menu: MenuItem[] = [
    { label: s.strain.review ? "Edit strain review…" : "Rate this strain…", onSelect: onReview },
    { label: "Rename…", onSelect: onRename },
    {
      label: "Merge into another strain…",
      hint: "Moves every buy and note to the strain you pick, then removes this one",
      onSelect: () => onMerge(),
    },
    ...(s.batch_count === 0
      ? [
          {
            label: "Delete strain…",
            danger: true,
            onSelect: () => {
              if (window.confirm(`Delete ${s.strain.name} from the library? Its notes go too. This can't be undone.`)) {
                actions.remove(s).catch(() => {});
              }
            },
          },
        ]
      : []),
  ];
  const batches = [...s.batches].sort(
    (a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at),
  );
  const reviews = batches.flatMap((b) => (b.review ? [b.review] : []));
  const last = lastBought(s);
  const batchNumber = (b: Batch) => b.batch_code.trim() || accession.get(b.id) || "";
  const buyLabel = (b: Batch) => [shortDate(b.purchase_date), b.grower].filter(Boolean).join(" · ");
  const batchRefLabel = (b: Batch) => [batchNumber(b), b.grower].filter(Boolean).join(" · ");

  // "All buys", or one buy: drives scores, terpenes and tasting notes together
  const [scope, setScope] = useState<string>("all");
  const scoped = scope === "all" ? null : batches.find((b) => b.id === scope) ?? null;
  const effectiveScope = scoped ? scope : "all";
  const shown = scoped ? [scoped] : batches;

  const entryCount = batches.reduce((n, b) => n + entriesOf(b).length, 0);
  // The newest entry on the most recent buy that has any
  // First-nose entries carry no score, so they don't count as "rated"
  const scored = (b: Batch) => entriesOf(b).filter((e) => e.overall != null);
  const latestRated = batches.find((b) => scored(b).length > 0) ?? null;
  const latestOverall = latestRated ? scored(latestRated)[0].overall : null;

  /** One number per batch: its review, or the average of its rated check-ins. */
  const batchScore = (b: Batch): number | null => {
    if (b.review) return b.review.overall_rating;
    const rated = b.checkins.filter((c) => c.overall_rating > 0);
    return rated.length ? rated.reduce((sum, c) => sum + c.overall_rating, 0) / rated.length : null;
  };
  const ratedBatches = batches.filter((b) => batchScore(b) != null);
  /** A batch's downsides, with what was wrong with the batch/hardware itself listed first. */
  const flawsOf = (b: Batch) => {
    const all = [...new Set([...(b.bud_flaws ?? []), ...(b.review?.negatives ?? [])])];
    return [...all.filter((n) => isConditionTag(n)), ...all.filter((n) => !isConditionTag(n))];
  };

  const scoreBatch = scoped ?? batches.find((b) => b.review) ?? null;
  const scoreEntry = scoped ? scored(scoped)[0] ?? null : latestRated ? scored(latestRated)[0] : null;
  const rv = scoreBatch?.review ?? null;
  const scores: [string, number | null, number | null][] = [
    ["Overall", scoreEntry?.overall ?? null, s.batch_avg_rating],
    ["Flavour", rv?.flavor_score ?? null, avg(reviews.map((r) => r.flavor_score))],
    ["Potency", rv?.potency_score ?? null, avg(reviews.map((r) => r.potency_score))],
    ["Smoothness", rv?.smoothness_score ?? null, avg(reviews.map((r) => r.smoothness_score))],
    ["Bag appeal", rv?.bag_appeal_score ?? null, avg(reviews.map((r) => r.bag_appeal_score))],
    ["Value", rv?.value_score ?? null, avg(reviews.map((r) => r.value_score))],
  ];

  // Terpenes: scoped buy or strain average next to the measured range across buys
  const labelled = batches.filter((b) => b.terpenes.length > 0);
  const activeClock = scoped ? jarClock(scoped.terpenes) : strainClock(batches);
  const batchClocks = labelled.map((b) => jarClock(b.terpenes));
  const terpRows = [...activeClock.spokes, ...activeClock.off]
    .filter((s) => s.kind !== "none")
    .map((s) => {
      const pct = s.kind === "measured" ? (s.pct ?? 0) : 0;
      const measuredVals = batchClocks
        .map((m) => [...m.spokes, ...m.off].find((x) => x.name === s.name))
        .filter((x): x is NonNullable<typeof x> => Boolean(x && x.kind === "measured"))
        .map((x) => x.pct ?? 0);
      const hasRange = measuredVals.length > 1;
      return {
        name: s.name,
        pct,
        lo: hasRange ? Math.min(...measuredVals) : pct,
        hi: hasRange ? Math.max(...measuredVals) : pct,
        mean: hasRange ? (avg(measuredVals) ?? pct) : pct,
        hasRange,
      };
    })
    .sort((a, b) => Number(b.pct > 0) - Number(a.pct > 0) || b.pct - a.pct || a.name.localeCompare(b.name))
    .slice(0, 6);
  const terpScale = Math.max(0.1, ...terpRows.map((r) => r.hi)) * 1.08;
  const hasAnyRange = terpRows.some((r) => r.hasRange);
  const spread = labelled.length > 1;

  // Quick check-in: for the scoped buy, or the newest one
  const [quickFor, setQuickFor] = useState<string | null>(null);
  const quickBatch = quickFor ? batches.find((b) => b.id === quickFor) ?? null : null;
  const quickWrapRef = useRef<HTMLDivElement>(null);
  const quickPopRef = useRef<HTMLDivElement>(null);
  const quickOpen = quickBatch != null;
  // It opens below the button: bring the whole form into view and close on outside click / Escape
  useEffect(() => {
    if (!quickOpen) return;
    quickPopRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    function onDown(e: MouseEvent) {
      if (quickWrapRef.current && !quickWrapRef.current.contains(e.target as Node)) {
        setQuickFor(null);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setQuickFor(null);
      }
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [quickOpen]);

  const [viewer, setViewer] = useState<{ slides: PhotoSlide[]; index: number } | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const slideSubtitle = (b: Batch) =>
    [
      b.purchase_date ? `Bought ${shortDate(b.purchase_date)}` : "",
      b.grower,
      b.category === "concentrate" && b.concentrate_kind
        ? formatConcentrateKind(b.concentrate_kind)
        : b.category === "cart" && b.concentrate_kind
          ? `${formatConcentrateKind(b.concentrate_kind)} Cart`
          : b.category === "edible" && b.ingestible_kind
            ? formatIngestibleKind(b.ingestible_kind)
            : CATEGORY_LABELS[b.category],
    ]
      .filter(Boolean)
      .join(" · ");

  const shownPhotoItems = shown.flatMap((b) =>
    b.photos.map((filename) => ({
      batch: b,
      slide: {
        filename,
        title: s.strain.name,
        subtitle: slideSubtitle(b),
      } satisfies PhotoSlide,
    })),
  );

  function openBatchPhotos(b: Batch, startIndex = 0) {
    if (b.photos.length === 0) return;
    const subtitle = slideSubtitle(b);
    setViewer({
      slides: b.photos.map((filename) => ({
        filename,
        title: s.strain.name,
        subtitle,
      })),
      index: startIndex,
    });
  }

  const photoTargetBatch = scoped ?? batches[0] ?? null;

  async function handleStrainPhotoPicked(files: FileList | null) {
    if (!photoTargetBatch || !files || files.length === 0) return;
    setUploadingPhotos(true);
    try {
      await onAddPhotos(photoTargetBatch, files);
    } finally {
      setUploadingPhotos(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  }

  return (
    <article className="lib-page" aria-label={s.strain.name}>
      <button type="button" className="btn btn-sm lib-back" onClick={onBack}>
        ← All strains
      </button>

      {(lookalike || s.batch_count === 0) && (
        <div className="callout lib-dupe" role="status">
          {lookalike ? (
            <p>
              Looks like <b>{lookalike.strain.name}</b> (
              {lookalike.batch_count} {lookalike.batch_count === 1 ? "buy" : "buys"}). If it's the same strain, merge
              this one into it.
            </p>
          ) : (
            <p>
              No buys left on this strain, probably from a rename or a typo that was fixed on the jar. Delete it, or
              merge its notes into the right strain.
            </p>
          )}
          <span className="callout-actions">
            {lookalike && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => onMerge(lookalike.strain.id)}>
                Merge into {lookalike.strain.name}
              </button>
            )}
            {!lookalike && (
              <button type="button" className="btn btn-sm" onClick={() => onMerge()}>
                Merge…
              </button>
            )}
            {s.batch_count === 0 && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (window.confirm(`Delete ${s.strain.name} from the library? Its notes go too.`)) {
                    actions
                      .remove(s)
                      .then(() => onBack())
                      .catch(() => {});
                  }
                }}
              >
                Delete strain
              </button>
            )}
          </span>
        </div>
      )}

      <header className="lib-head">
        <TerpFingerprint
          model={strainClock(s.batches)}
          terpenes={profile}
          size={88}
          detail={{
            title: s.strain.name,
            subtitle:
              withLabel > 1
                ? `Averaged across ${withLabel} buys`
                : formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct),
            strainId: s.strain.id,
            averagedOver: withLabel,
          }}
        />
        <div className="lib-head-text">
          <h2>{s.strain.name}</h2>
          {s.strain.lineage && <p className="lineage">{s.strain.lineage}</p>}
          <div className="lib-head-tags">
            <span className={`badge badge-${s.strain.strain_type}`}>
              {formatStrainTypeLabel(s.strain.strain_type, s.strain.sativa_pct)}
            </span>
            {s.rebuy && <span className="badge badge-accent">Would buy again</span>}
            {s.strain.review && !s.strain.review.would_buy_again && <span className="badge">Wouldn't rebuy</span>}
          </div>
        </div>
        <div className="lib-head-end">
          <div className="lib-scores">
            {latestOverall != null && ratedBatches.length > 1 && (
              <div className="lib-score" aria-label="Latest rating">
                <span className="lib-score-n num">{(batchScore(ratedBatches[0]) ?? latestOverall).toFixed(1)}</span>
                <span className="lbl">Latest buy</span>
              </div>
            )}
            <div
              className={`lib-score ${s.rating_source === "batches" ? "lib-score-avg" : ""}`}
              aria-label={s.rating_source === "own" ? "Your strain review" : "Average of its batches"}
            >
              <span className="lib-score-n num">{s.avg_rating != null ? s.avg_rating.toFixed(1) : "—"}</span>
              <span className="lbl">
                {s.rating_source === "own"
                  ? "Your strain review"
                  : s.rating_source === "batches"
                    ? `From ${ratedBatches.length === 1 ? "1 batch" : `${ratedBatches.length} batches`}`
                    : "Not rated"}
              </span>
            </div>
          </div>
          <MoreMenu items={menu} label="Edit strain" />
        </div>
      </header>

      <section className={`lib-verdict ${s.strain.review ? "" : "lib-verdict-open"}`} aria-label="Strain review">
        {s.strain.review ? (
          <>
            <div className="lib-verdict-text">
              <span className="lbl">Your strain review</span>
              {s.strain.review.effects.length > 0 && (
                <div className="chips">
                  {s.strain.review.effects.map((e) => (
                    <span key={e} className="chip">
                      {e}
                    </span>
                  ))}
                </div>
              )}
              {s.strain.review.negatives.length > 0 && (
                <div className="chips">
                  {s.strain.review.negatives.map((e) => (
                    <span key={e} className="chip selected-danger">
                      {e}
                    </span>
                  ))}
                </div>
              )}
              {s.strain.review.notes && <p>{s.strain.review.notes}</p>}
              {!s.strain.review.notes &&
                s.strain.review.effects.length === 0 &&
                s.strain.review.negatives.length === 0 && (
                <p className="lib-fine">A score only. Add effects or a few words whenever you like.</p>
              )}
            </div>
            <button type="button" className="btn btn-sm" onClick={onReview}>
              Edit strain review
            </button>
          </>
        ) : (
          <>
            <div className="lib-verdict-text">
              <span className="lbl">{s.batch_avg_rating != null ? "From batches" : "Not rated yet"}</span>
              <p>
                {s.batch_avg_rating != null
                  ? "You haven't reviewed this strain. The score is the average of its batches, so one bad jar still moves it."
                  : "You haven't reviewed this strain yet."}
              </p>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={onReview}>
              Rate this strain
            </button>
          </>
        )}
      </section>

      {ratedBatches.length > 0 && (
        <section className="lib-batches" aria-label="Batches">
          <div className="lib-batches-h">
            <span className="lbl">
              Batches · {batches.length} bought
              {s.batch_avg_rating != null ? ` · batch average ${s.batch_avg_rating.toFixed(1)}` : ""}
            </span>
            {s.strain.review && <span className="lib-fine">These don't change your strain review.</span>}
          </div>
          <div className="lib-batch-chips">
            {batches.map((b) => {
              const n = batchScore(b);
              const low = n != null && s.avg_rating != null && n <= s.avg_rating - 1.5;
              const bNum = batchNumber(b);
              return (
                <button
                  key={b.id}
                  type="button"
                  className={`lib-batch ${low ? "low" : ""} ${effectiveScope === b.id ? "on" : ""}`}
                  title={low ? "Well under your score for the strain" : undefined}
                  onClick={() => setScope(effectiveScope === b.id ? "all" : b.id)}
                >
                  <span className="lib-batch-n num">{n != null ? n.toFixed(1) : "—"}</span>
                  <span className="lib-batch-body">
                    <span className="lib-batch-t">{b.grower || "Unknown producer"}</span>
                    <span className="lib-batch-s">
                      {shortDate(b.purchase_date)}
                      {n == null ? " · not reviewed" : ""}
                      {flawsOf(b).length ? ` · ${flawsOf(b).slice(0, 3).join(", ").toLowerCase()}` : ""}
                    </span>
                    {bNum && <span className="lib-batch-code num">{bNum}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <dl className="lib-stats">
        <div>
          <dt className="lbl">Buys</dt>
          <dd className="num">{s.batch_count}</dd>
        </div>
        <div>
          <dt className="lbl">Spent</dt>
          <dd className="num">{formatMoney(s.total_spent, currency)}</dd>
        </div>
        <div>
          <dt className="lbl">Sessions</dt>
          <dd className="num">{s.total_hits}</dd>
        </div>
        <div>
          <dt className="lbl">Last bought</dt>
          <dd>{last ? shortDate(last) : "—"}</dd>
        </div>
        <div>
          <dt className="lbl">Buy again</dt>
          <dd className="num">
            {reviews.length > 0 ? `${s.buy_again_count} of ${reviews.length}` : "—"}
          </dd>
        </div>
      </dl>

      {batches.length > 0 && (
        <div className="lib-scope">
          {batches.length > 1 && (
            <>
              <span className="lbl">Showing</span>
              <div className="segmented" role="group" aria-label="Which buy">
                <button
                  type="button"
                  className={`segmented-btn ${effectiveScope === "all" ? "active" : ""}`}
                  onClick={() => setScope("all")}
                >
                  All buys
                </button>
                {batches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`segmented-btn ${effectiveScope === b.id ? "active" : ""}`}
                    onClick={() => setScope(b.id)}
                  >
                    {buyLabel(b)}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="lib-quick" ref={quickWrapRef}>
            <button
              type="button"
              className="btn btn-primary"
              aria-expanded={quickBatch != null}
              onClick={() => setQuickFor(quickBatch ? null : (scoped ?? batches[0]).id)}
            >
              + Quick check-in
            </button>
            {quickBatch && (
              <div
                className="lib-quick-pop"
                role="dialog"
                aria-label="Quick check-in"
                ref={quickPopRef}
              >
                {batches.length > 1 && (
                  <label className="lib-quick-which">
                    <span className="lbl">Which buy</span>
                    <select className="select" value={quickBatch.id} onChange={(e) => setQuickFor(e.target.value)}>
                      {batches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {buyLabel(b)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <CheckInForm
                  key={quickBatch.id}
                  batch={quickBatch}
                  onSave={actions.addCheckin}
                  onCancel={() => setQuickFor(null)}
                  onFullReview={() => {
                    setQuickFor(null);
                    onOpenReview(quickBatch);
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {(shownPhotoItems.length > 0 || photoTargetBatch) && (
        <section className="lib-photos-sec">
          <div className="lib-h lib-h-row">
            <span>
              Photos{" "}
              <small>
                {shownPhotoItems.length > 0
                  ? scoped
                    ? `${shownPhotoItems.length} on ${buyLabel(scoped)}`
                    : batches.length > 1
                      ? `${shownPhotoItems.length} across your buys · click to zoom`
                      : `${shownPhotoItems.length} ${shownPhotoItems.length === 1 ? "photo" : "photos"} · click to zoom`
                  : ""}
              </small>
            </span>
            {photoTargetBatch && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={uploadingPhotos}
                onClick={() => photoInputRef.current?.click()}
              >
                {uploadingPhotos ? "Saving…" : "+ Add photo"}
              </button>
            )}
          </div>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            multiple
            style={{ display: "none" }}
            onChange={(e) => handleStrainPhotoPicked(e.target.files)}
          />
          {shownPhotoItems.length > 0 ? (
            <div className="lib-photos">
              {shownPhotoItems.map((item, idx) => (
                <button
                  key={`${item.batch.id}-${item.slide.filename}`}
                  type="button"
                  className="lib-photo-card"
                  onClick={() =>
                    setViewer({
                      slides: shownPhotoItems.map((x) => x.slide),
                      index: idx,
                    })
                  }
                  aria-label={`View photo ${idx + 1} of ${shownPhotoItems.length} for ${s.strain.name}`}
                >
                  <span className="lib-photo-frame">
                    <PhotoThumb
                      filename={item.slide.filename}
                      alt={s.strain.name}
                      style={{ width: "100%", height: "100%", display: "block" }}
                    />
                  </span>
                  {!scoped && batches.length > 1 && (
                    <span className="lib-photo-cap num">
                      {shortDate(item.batch.purchase_date) || item.batch.grower || "Buy"}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <p className="lib-fine">
              No photos on {scoped ? "this buy" : "this strain"} yet. Tap <b>+ Add photo</b> to attach a bud or label shot.
            </p>
          )}
        </section>
      )}

      <div className="lib-cols">
        <section>
          <h3 className="lib-h">
            Scores
            <small>
              {scoped
                ? batchRefLabel(scoped)
                : entryCount > 1
                  ? latestRated && batchNumber(latestRated)
                    ? `${batchNumber(latestRated)} next to your average`
                    : "latest buy next to your average"
                  : scoreBatch
                    ? batchRefLabel(scoreBatch)
                    : ""}
            </small>
          </h3>
          {scoreEntry || rv ? (
            <div className="lib-scoregrid">
              <div className="lib-scorehead">
                <span />
                <span>{scoped ? "This buy" : "Latest"}</span>
                <span>Average</span>
              </div>
              {scores.map(([label, v, mean]) => {
                const d = v != null && mean != null ? v - mean : 0;
                return (
                  <div className="lib-scorerow" key={label}>
                    <span>{label}</span>
                    <span className="num latest">
                      {v != null ? v.toFixed(1) : "—"}
                      {d >= 0.15 && <i className="up" aria-label="above your average"> ▲</i>}
                      {d <= -0.15 && <i className="down" aria-label="below your average"> ▼</i>}
                    </span>
                    <span className="num muted">{mean != null ? mean.toFixed(1) : "—"}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="lib-fine">
              {scoped ? "This buy isn't rated yet." : "Rate a buy or add a quick check-in to start scoring this strain."}
            </p>
          )}
        </section>

        <section>
          <h3 className="lib-h">
            Terpenes
            <small>
              {terpRows.length > 0
                ? scoped
                  ? `${batchRefLabel(scoped)} label`
                  : spread
                    ? `averaged across ${labelled.length} buys`
                    : labelled[0]
                      ? `${batchRefLabel(labelled[0])} label`
                      : "from the label"
                : ""}
            </small>
          </h3>
          {terpRows.length ? (
            <>
              <div className="tbars">
                {terpRows.map((r) => (
                  <div className="tbar" key={r.name} style={{ "--terp": terpColorVar(r.name) } as CSSProperties}>
                    <span className="tbar-name">
                      <i className="terp-dot" aria-hidden="true" />
                      {r.name}
                    </span>
                    <span className="tbar-track">
                      {r.pct > 0 && (
                        <span className="tbar-fill" style={{ width: `${(r.pct / terpScale) * 100}%` }} />
                      )}
                      {r.hasRange && (
                        <>
                          <span
                            className="tbar-range"
                            style={{
                              left: `${(r.lo / terpScale) * 100}%`,
                              width: `${((r.hi - r.lo) / terpScale) * 100}%`,
                            }}
                          />
                          <span className="tbar-avg" style={{ left: `${(r.mean / terpScale) * 100}%` }} />
                        </>
                      )}
                    </span>
                    <span className="tbar-pct num">{r.pct > 0 ? `${r.pct.toFixed(2)}%` : "dominant, no %"}</span>
                  </div>
                ))}
              </div>
              {hasAnyRange && (
                <div className="tbar-legend lib-fine">
                  <span>
                    <i className="k-fill" />
                    {scoped ? "this buy" : "strain average"}
                  </span>
                  <span>
                    <i className="k-range" />
                    low to high
                  </span>
                  <span>
                    <i className="k-avg" />
                    average
                  </span>
                </div>
              )}
            </>
          ) : (
            <p className="lib-fine">
              {scoped && labelled.length ? "No terpenes on this buy's label." : "No terpene data logged yet."}
            </p>
          )}
        </section>
      </div>

      {spread && (
        <section>
          <h3 className="lib-h">
            Terpenes by buy <small>one clock per label · click for the breakdown</small>
          </h3>
          <div className="lib-clocks">
            {labelled.map((b) => (
              <figure key={b.id} className={scope === b.id ? "on" : ""}>
                <TerpFingerprint
                  terpenes={b.terpenes}
                  size={88}
                  detail={{
                    title: s.strain.name,
                    subtitle: buyLabel(b),
                    strainId: s.strain.id,
                    batchId: b.id,
                    totalTerpsPct: b.total_terps_pct,
                  }}
                />
                <figcaption>
                  <b>{shortDate(b.purchase_date)}</b>
                  <span className="muted num">
                    {b.total_terps_pct != null ? `${b.total_terps_pct.toFixed(2)}% total` : b.grower || " "}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section>
        <h3 className="lib-h">
          Tasting &amp; aroma
          <small>{scoped ? buyLabel(scoped) : entryCount ? "every dated entry, newest first" : ""}</small>
        </h3>
        {shown.every((b) => entriesOf(b).length === 0) ? (
          <p className="lib-fine">
            {scoped ? "Nothing noted on this buy yet." : "No tasting notes yet."} Add a quick check-in above, or rate a
            buy in History.
          </p>
        ) : (
          shown
            .filter((b) => entriesOf(b).length > 0)
            .map((b) => (
              <div key={b.id} className="tn-buy">
                {!scoped && batches.length > 1 && (
                  <div className="tn-buyhead">
                    <span>{buyLabel(b)} buy</span>
                    <span className="muted">
                      {entriesOf(b).length} {entriesOf(b).length === 1 ? "entry" : "entries"}
                    </span>
                  </div>
                )}
                {entriesOf(b).map((e) => (
                  <TastingEntryRow
                    key={e.id}
                    entry={e}
                    onEdit={e.kind === "review" ? () => onOpenReview(b) : undefined}
                    onDelete={
                      e.kind !== "review"
                        ? () => {
                            if (window.confirm(e.kind === "nose" ? "Delete this first-nose entry?" : "Delete this check-in?")) actions.deleteCheckin(e.id).catch(() => {});
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
            ))
        )}
      </section>

      <section className="lib-own">
        <h3 className="lib-h">Your notes</h3>
        <NotesLog
          notes={s.notes_log}
          onAdd={(body) => actions.addNote(s.strain.id, body)}
          onUpdate={actions.updateNote}
          onDelete={actions.deleteNote}
          placeholder="What to remember about this strain: where it was best, what to pair it with, what to skip."
        />
      </section>

      <section>
        <h3 className="lib-h">History</h3>
        <div className="table-wrap">
          <table className="hist-table">
            <thead>
              <tr>
                <th className="h-date">Bought</th>
                <th>Grower</th>
                <th className="h-form">Form</th>
                <th className="h-n h-thc">THC</th>
                <th className="h-n h-paid">Paid</th>
                <th className="h-n">Rating</th>
                <th className="h-act" aria-label="Review" />
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <HistoryRows
                  key={b.id}
                  batch={b}
                  currency={currency}
                  onOpenReview={onOpenReview}
                  onZoomPhotos={openBatchPhotos}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {viewer && (
        <PhotoViewer
          slides={viewer.slides}
          initialIndex={viewer.index}
          onClose={() => setViewer(null)}
        />
      )}
    </article>
  );
}

function TagLine({ label, tags }: { label: string; tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <>
      <span className="tn-label">{label}</span>
      <span className="tn-tags">
        {tags.map((t) => (
          <span className="tn-tag" key={t}>
            {t}
          </span>
        ))}
      </span>
    </>
  );
}

function GroupedTagLine({ label, tags }: { label: string; tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <>
      <span className="tn-label">{label}</span>
      <GroupedTagPills tags={tags} />
    </>
  );
}

/** One dated entry with its own aroma, taste, effects and downsides. */
function TastingEntryRow({
  entry: e,
  onEdit,
  onDelete,
}: {
  entry: TastingEntry;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="tn-entry">
      <div className="tn-head">
        <b>{shortDate(e.date)}</b>
        <span className="tn-kind">
          {e.kind === "checkin" ? "Quick check-in" : e.kind === "nose" ? "First nose" : "Full review"}
        </span>
        {e.trend && <span className="muted">{TREND_LABELS[e.trend]}</span>}
        {e.overall != null && <span className="tn-score num">{e.overall.toFixed(1)}</span>}
        {onEdit && (
          <button type="button" className="btn btn-sm" onClick={onEdit}>
            Edit
          </button>
        )}
        {onDelete && (
          <button type="button" className="btn btn-sm" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
      {e.note && <q>{e.note}</q>}
      <div className="tn-grid">
        <GroupedTagLine label="Aroma" tags={e.aromas} />
        <GroupedTagLine label="Taste" tags={e.tastes} />
        <TagLine label="Effects" tags={e.effects} />
        <TagLine label="Downsides" tags={e.negatives} />
      </div>
    </div>
  );
}

function HistoryRows({
  batch: b,
  currency,
  onOpenReview,
  onZoomPhotos,
}: {
  batch: Batch;
  currency: string;
  onOpenReview: (batch: Batch) => void;
  onZoomPhotos: (batch: Batch, index?: number) => void;
}) {
  const r = b.review;
  const hasNote = b.notes_log.length > 0;
  return (
    <>
      <tr className={hasNote ? "has-note" : ""}>
        <td className="h-date">
          {shortDate(b.purchase_date)}
          {b.harvest_date && (
            <div className="t-sub">
              {DATE_KIND_LABELS[b.date_kind]} {shortDate(b.harvest_date)}
            </div>
          )}
        </td>
        <td>
          <div className="t-strain-cell">
            {b.photos[0] && (
              <button
                type="button"
                className="jar-photo t-photo"
                onClick={() => onZoomPhotos(b, 0)}
                aria-label={`View ${b.photos.length} ${b.photos.length === 1 ? "photo" : "photos"} from this buy`}
              >
                <PhotoThumb
                  filename={b.photos[0]}
                  alt={b.strain_name}
                  style={{ width: "100%", height: "100%", display: "block" }}
                />
                {b.photos.length > 1 && <span className="num">+{b.photos.length - 1}</span>}
              </button>
            )}
            <div className="t-strain-text">
              <div className="t-name">{b.grower || "Unknown grower"}</div>
              {b.dispensary && <div className="t-sub">{b.dispensary}</div>}
            </div>
          </div>
        </td>
        <td className="h-form">
          {b.category === "concentrate" && b.concentrate_kind
            ? formatConcentrateKind(b.concentrate_kind)
            : b.category === "cart" && b.concentrate_kind
              ? `${formatConcentrateKind(b.concentrate_kind)} Cart`
              : b.category === "edible" && b.ingestible_kind
                ? formatIngestibleKind(b.ingestible_kind)
                : CATEGORY_LABELS[b.category]}
          {b.product_name && b.product_name.toLowerCase() !== b.strain_name.toLowerCase() && (
            <div className="t-sub">{b.product_name}</div>
          )}
        </td>
        <td className="h-n h-thc num">
          {b.thc_pct != null
            ? `${b.thc_pct.toFixed(1)}%`
            : b.category === "edible" && b.unit === "mg" && b.initial_amount > 0
              ? `${Math.round(b.initial_amount)} mg`
              : "—"}
        </td>
        <td className="h-n h-paid num">{formatMoney(b.price, currency)}</td>
        <td className="h-n num">{r ? r.overall_rating.toFixed(1) : "—"}</td>
        <td className="h-act">
          <button type="button" className="btn btn-sm" onClick={() => onOpenReview(b)}>
            {r ? "Edit" : "Rate"}
          </button>
        </td>
      </tr>
      {b.notes_log.length > 0 && (
        <tr className="hist-note hist-jarnotes">
          <td colSpan={7}>
            <span className="hist-tags">Jar notes</span>
            <ul>
              {b.notes_log.map((n) => (
                <li key={n.id}>
                  <time className="num" dateTime={n.created_at}>
                    {noteStamp(n.created_at)}
                  </time>{" "}
                  {n.body}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
