import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type {
  AddCheckInInput,
  AppSettings,
  Batch,
  CheckIn,
  StrainReviewInput,
  StrainSummary,
  StrainType,
  UpdateCheckInInput,
} from "../types/domain";
import {
  CATEGORY_LABELS,
  DATE_KIND_LABELS,
  REBUY_TIER_LABELS,
  conditionTagsForCategory,
  formatConcentrateKind,
  formatIngestibleKind,
  formatMethodLabel,
  formatMoney,
  formatStrainTypeLabel,
  isConditionTag,
} from "../types/domain";
import { TerpFingerprint, terpColorVar } from "../components/TerpFingerprint";
import { PhotoThumb } from "../components/PhotoThumb";
import { PhotoViewer, type PhotoSlide } from "../components/PhotoViewer";
import { jarClock, strainClock, type ClockModel } from "../clock";
import { entriesOf, journalOfStrain, type JournalEntry } from "../tasting";
import { CheckInForm, TREND_LABELS } from "../components/CheckInForm";
import { FlavorDrawer, GroupedTagPills } from "../components/FlavorDrawer";
import { MoreMenu, shortDate, useAccessionNumbers, useSlashToFocus, type MenuItem } from "../components/JarParts";
import { noteStamp } from "../components/NotesLog";
import type { ReviewDialogMode } from "../components/ReviewModal";
import { MergeStrainModal, RenameStrainModal, StrainReviewModal } from "../components/StrainDialogs";
import { similarStrains } from "../strainMatch";
import { usePrefs } from "../prefs";

const NAME_COLLATOR = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

export interface StrainActions {
  rename: (summary: StrainSummary, name: string) => Promise<void>;
  merge: (source: StrainSummary, targetId: string) => Promise<void>;
  remove: (summary: StrainSummary) => Promise<void>;
  /** Saves your own review of the strain; null removes it. */
  saveReview: (summary: StrainSummary, review: StrainReviewInput | null) => Promise<void>;
  addNote: (strainId: string, body: string) => Promise<void>;
  addJarNote: (batchId: string, body: string) => Promise<void>;
  updateNote: (
    noteId: string,
    body: string,
    target?: { strain_id: string } | { batch_id: string },
  ) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;
  addCheckin: (input: AddCheckInInput) => Promise<void>;
  updateCheckin: (checkinId: string, input: UpdateCheckInInput) => Promise<void>;
  deleteCheckin: (checkinId: string) => Promise<void>;
  deleteReview: (reviewId: string) => Promise<void>;
  updateBatchCondition: (batch: Batch, budFlaws: string[]) => Promise<void>;
}

interface StrainsViewProps {
  strains: StrainSummary[];
  batches: Batch[];
  currency: string;
  settings?: AppSettings;
  onOpenReview: (
    batch: Batch,
    opts?: { reviewId?: string; createNew?: boolean; mode?: ReviewDialogMode; editingCheckin?: CheckIn },
  ) => void;
  onAddPhotos: (batch: Batch, files: FileList | File[]) => Promise<void>;
  onRemovePhoto: (batchId: string, filename: string) => Promise<boolean>;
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
  settings,
  onOpenReview,
  onAddPhotos,
  onRemovePhoto,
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
  const strainClocks = useMemo(
    () => new Map(strains.map((s) => [s.strain.id, strainClock(s.batches)])),
    [strains],
  );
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

  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of strains) {
      map.set(
        s.strain.id,
        [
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
          .toLowerCase(),
      );
    }
    return map;
  }, [strains]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      strains
        .filter((s) => {
          if (typeFilter !== "all" && s.strain.strain_type !== typeFilter) return false;
          if (buyAgainOnly && !s.rebuy) return false;
          if (q && !(searchIndex.get(s.strain.id) ?? "").includes(q)) return false;
          return true;
        })
        .sort((a, b) => {
          const byName = NAME_COLLATOR.compare(a.strain.name, b.strain.name);
          if (sort === "rating") return (b.avg_rating ?? -1) - (a.avg_rating ?? -1) || byName;
          if (sort === "recent") return lastBought(b).localeCompare(lastBought(a)) || byName;
          if (sort === "most") return b.batch_count - a.batch_count || b.total_hits - a.total_hits || byName;
          return byName;
        }),
    [strains, typeFilter, buyAgainOnly, q, searchIndex, sort],
  );

  const current = filtered.find((s) => s.strain.id === selectedId) ?? filtered[0] ?? null;

  function openStrain(id: string) {
    setSelectedId(id);
    setPageOpen(true);
    // When the page replaces the index (narrow window, phone), start it at the top
    if (singleColumn()) document.querySelector(".main-viewport")?.scrollTo({ top: 0 });
  }

  const { totalBuys, totalSpent, rebuyCount } = useMemo(
    () => ({
      totalBuys: strains.reduce((n, s) => n + s.batch_count, 0),
      totalSpent: strains.reduce((n, s) => n + s.total_spent, 0),
      rebuyCount: strains.filter((s) => s.rebuy).length,
    }),
    [strains],
  );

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
                    <TerpFingerprint model={strainClocks.get(s.strain.id)} size={30} />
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
              clockModel={strainClocks.get(current.strain.id) ?? strainClock(current.batches)}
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
              onRemovePhoto={onRemovePhoto}
              strains={strains}
              settings={settings}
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
  clockModel: ClockModel;
  currency: string;
  strains: StrainSummary[];
  settings?: AppSettings;
  actions: StrainActions;
  onBack: () => void;
  onOpenReview: (
    batch: Batch,
    opts?: { reviewId?: string; createNew?: boolean; mode?: ReviewDialogMode; editingCheckin?: CheckIn },
  ) => void;
  onAddPhotos: (batch: Batch, files: FileList | File[]) => Promise<void>;
  onRemovePhoto: (batchId: string, filename: string) => Promise<boolean>;
  onRename: () => void;
  /** Opens your own review of the strain. */
  onReview: () => void;
  /** Opens the merge dialog, optionally with a target already picked. */
  onMerge: (targetId?: string) => void;
}

function StrainPage({
  summary,
  accession,
  clockModel,
  currency,
  strains,
  settings,
  actions,
  onBack,
  onOpenReview,
  onAddPhotos,
  onRemovePhoto,
  onRename,
  onReview,
  onMerge,
}: StrainPageProps) {
  const s = summary;
  const lookalike = useMemo(
    () => similarStrains(s.strain.name, strains, s.strain.id)[0] ?? null,
    [s.strain.name, strains, s.strain.id],
  );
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
  const batches = useMemo(
    () =>
      [...s.batches].sort(
        (a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.created_at.localeCompare(a.created_at),
      ),
    [s.batches],
  );
  const reviews = batches.flatMap((b) => (b.reviews?.length ? b.reviews : b.review ? [b.review] : []));
  const last = lastBought(s);
  const batchNumber = (b: Batch) => b.batch_code.trim() || accession.get(b.id) || "";
  const buyLabel = (b: Batch) => [shortDate(b.purchase_date), b.grower].filter(Boolean).join(" · ");
  const batchRefLabel = (b: Batch) => [batchNumber(b), b.grower].filter(Boolean).join(" · ");

  // "All buys", or one buy: drives scores, terpenes and tasting notes together
  const [scope, setScope] = useState<string>("all");
  const scoped = scope === "all" ? null : batches.find((b) => b.id === scope) ?? null;
  const effectiveScope = scoped ? scope : "all";
  const shown = scoped ? [scoped] : batches;

  const entriesByBatch = useMemo(() => new Map(batches.map((b) => [b.id, entriesOf(b)])), [batches]);
  const entryCount = useMemo(
    () => batches.reduce((n, b) => n + (entriesByBatch.get(b.id)?.length ?? 0), 0),
    [batches, entriesByBatch],
  );
  // The newest entry on the most recent buy that has any
  // First-impression entries carry no score, so they don't count as "rated"
  const scored = (b: Batch) => (entriesByBatch.get(b.id) ?? []).filter((e) => e.overall != null);
  const latestRated = batches.find((b) => scored(b).length > 0) ?? null;
  const latestOverall = latestRated ? scored(latestRated)[0].overall : null;

  /** One number per batch: its review, or the average of its rated seshes. */
  const batchScore = (b: Batch): number | null => {
    if (b.review) return b.review.overall_rating;
    const rated = b.checkins.filter((c) => c.overall_rating > 0);
    return rated.length ? rated.reduce((sum, c) => sum + c.overall_rating, 0) / rated.length : null;
  };
  const ratedBatches = batches.filter((b) => batchScore(b) != null);
  /** A batch's downsides, with what was wrong with the batch/hardware itself listed first. */
  const flawsByBatch = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const b of batches) {
      const bRevs = b.reviews?.length ? b.reviews : b.review ? [b.review] : [];
      const all = [...new Set([...(b.bud_flaws ?? []), ...bRevs.flatMap((r) => r.negatives)])];
      map.set(b.id, [...all.filter((n) => isConditionTag(n)), ...all.filter((n) => !isConditionTag(n))]);
    }
    return map;
  }, [batches]);

  const scoreBatch = scoped ?? batches.find((b) => b.review) ?? null;
  const scoreEntry = scoped ? scored(scoped)[0] ?? null : latestRated ? scored(latestRated)[0] : null;
  const rv = scoreBatch?.review ?? null;
  const pos = (v: number | null | undefined) => (v != null && v > 0 ? v : null);
  const avgPos = (vals: number[]) => avg(vals.filter((v) => v > 0));
  const scores: [string, number | null, number | null][] = [
    ["Overall", scoreEntry?.overall ?? null, s.batch_avg_rating],
    ["Flavour", pos(rv?.flavor_score), avgPos(reviews.map((r) => r.flavor_score))],
    ["Potency", pos(rv?.potency_score), avgPos(reviews.map((r) => r.potency_score))],
    ["Smoothness", pos(rv?.smoothness_score), avgPos(reviews.map((r) => r.smoothness_score))],
    ["Burn", pos(rv?.burn_score), avgPos(reviews.map((r) => r.burn_score ?? 0))],
    ["Bag appeal", pos(rv?.bag_appeal_score), avgPos(reviews.map((r) => r.bag_appeal_score))],
    ["Value", pos(rv?.value_score), avgPos(reviews.map((r) => r.value_score))],
  ];

  // Terpenes: scoped buy or strain average next to the measured range across buys
  const labelled = useMemo(() => batches.filter((b) => b.terpenes.length > 0), [batches]);
  const activeClock = scoped ? jarClock(scoped.terpenes) : clockModel;
  const batchClocks = useMemo(() => labelled.map((b) => jarClock(b.terpenes)), [labelled]);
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
    .sort((a, b) => Number(b.pct > 0) - Number(a.pct > 0) || b.pct - a.pct || NAME_COLLATOR.compare(a.name, b.name))
    .slice(0, 6);
  const terpScale = Math.max(0.1, ...terpRows.map((r) => r.hi)) * 1.08;
  const hasAnyRange = terpRows.some((r) => r.hasRange);
  const spread = labelled.length > 1;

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
        batchId: b.id,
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
        batchId: b.id,
      })),
      index: startIndex,
    });
  }

  async function handleDeleteSlide(slide: PhotoSlide): Promise<boolean> {
    if (!slide.batchId) return false;
    const ok = await onRemovePhoto(slide.batchId, slide.filename);
    if (ok) {
      setViewer((v) => {
        if (!v) return v;
        const slides = v.slides.filter((x) => !(x.batchId === slide.batchId && x.filename === slide.filename));
        return slides.length > 0 ? { ...v, slides } : null;
      });
    }
    return ok;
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
          model={clockModel}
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
            {s.strain.review?.rebuy_tier && s.strain.review.rebuy_tier in REBUY_TIER_LABELS ? (
              <span
                className={`badge ${s.strain.review.rebuy_tier === "staple" || s.strain.review.rebuy_tier === "rebuy" ? "badge-accent" : ""}`}
              >
                {REBUY_TIER_LABELS[s.strain.review.rebuy_tier as keyof typeof REBUY_TIER_LABELS].label}
              </span>
            ) : (
              <>
                {s.rebuy && <span className="badge badge-accent">Would buy again</span>}
                {s.strain.review && !s.strain.review.would_buy_again && <span className="badge">Wouldn't rebuy</span>}
              </>
            )}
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

      <section
        className={`lib-verdict ${s.strain.review ? "lib-verdict-reviewed" : "lib-verdict-open"}`}
        aria-label="Strain review"
      >
        {s.strain.review ? (
          <>
            <div className="lib-verdict-head">
              <span className="lbl">Your strain review</span>
              <button type="button" className="btn btn-sm" onClick={onReview}>
                Edit strain review
              </button>
            </div>
            {((s.strain.review.time_of_day?.length ?? 0) > 0 ||
              (s.strain.review.aromas?.length ?? 0) > 0 ||
              (s.strain.review.flavors?.length ?? 0) > 0 ||
              s.strain.review.effects.length > 0 ||
              s.strain.review.negatives.length > 0) && (
              <div className="tn-grid lib-verdict-grid">
                {(s.strain.review.time_of_day?.length ?? 0) > 0 && (
                  <>
                    <span className="tn-label">Best time</span>
                    <span className="tn-tags">
                      {s.strain.review.time_of_day!.map((tod) => (
                        <span key={tod} className="tn-tag tn-tag-ink">
                          {tod}
                        </span>
                      ))}
                    </span>
                  </>
                )}
                {(s.strain.review.aromas?.length ?? 0) > 0 && (
                  <GroupedTagLine label="Signature aroma" tags={s.strain.review.aromas!} />
                )}
                {(s.strain.review.flavors?.length ?? 0) > 0 && (
                  <GroupedTagLine label="Signature taste" tags={s.strain.review.flavors!} />
                )}
                {s.strain.review.effects.length > 0 && (
                  <TagLine label="Effects" tags={s.strain.review.effects} />
                )}
                {s.strain.review.negatives.length > 0 && (
                  <>
                    <span className="tn-label">Downsides</span>
                    <span className="tn-tags">
                      {s.strain.review.negatives.map((e) => (
                        <span key={e} className="tn-tag tn-tag-danger">
                          {e}
                        </span>
                      ))}
                    </span>
                  </>
                )}
              </div>
            )}
            {s.strain.review.notes && <p className="lib-verdict-notes">{s.strain.review.notes}</p>}
            {!s.strain.review.notes &&
              s.strain.review.effects.length === 0 &&
              s.strain.review.negatives.length === 0 &&
              (s.strain.review.aromas?.length ?? 0) === 0 &&
              (s.strain.review.flavors?.length ?? 0) === 0 &&
              (s.strain.review.time_of_day?.length ?? 0) === 0 && (
                <p className="lib-fine">A score only. Add time of day, palate, effects or notes whenever you like.</p>
              )}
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
              const low = n != null && s.avg_rating != null && n <= s.avg_rating - 3; // 1.5 on the old 1-5 scale
              const bNum = batchNumber(b);
              const batchFlaws = flawsByBatch.get(b.id) ?? [];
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
                      {batchFlaws.length ? ` · ${batchFlaws.slice(0, 3).join(", ").toLowerCase()}` : ""}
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

      {batches.length > 1 && (
        <div className="lib-scope">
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
                      {d >= 0.3 && <i className="up" aria-label="above your average"> ▲</i>}
                      {d <= -0.3 && <i className="down" aria-label="below your average"> ▼</i>}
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

      <JournalLogSection
        strain={s}
        batches={batches}
        scoped={scoped}
        buyLabel={buyLabel}
        settings={settings}
        actions={actions}
        onOpenReview={onOpenReview}
      />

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
                  onOpenReview={(target) => onOpenReview(target, { mode: "batch" })}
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
          onDelete={handleDeleteSlide}
        />
      )}
    </article>
  );
}

type JournalFilter = "all" | "review" | "sesh" | "nose" | "notes";

function JournalLogSection({
  strain,
  batches,
  scoped,
  buyLabel,
  settings,
  actions,
  onOpenReview,
}: {
  strain: StrainSummary;
  batches: Batch[];
  scoped: Batch | null;
  buyLabel: (b: Batch) => string;
  settings?: AppSettings;
  actions: StrainActions;
  onOpenReview: (
    batch: Batch,
    opts?: { reviewId?: string; createNew?: boolean; mode?: ReviewDialogMode; editingCheckin?: CheckIn },
  ) => void;
}) {
  const [filter, setFilter] = useState<JournalFilter>("all");
  const [composer, setComposer] = useState<"none" | "sesh" | "nose" | "note">("none");

  const defaultBatch = scoped ?? batches[0] ?? null;
  const [noseBatchId, setNoseBatchId] = useState<string>(defaultBatch?.id ?? "");
  const [noseAromas, setNoseAromas] = useState<string[]>([]);
  const [noseFlaws, setNoseFlaws] = useState<string[]>([]);
  const [noseNote, setNoseNote] = useState("");
  const [noseBusy, setNoseBusy] = useState(false);

  const [noteBody, setNoteBody] = useState("");
  const [noteTarget, setNoteTarget] = useState<string>(() => (scoped ? scoped.id : "strain"));
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    setNoteTarget(scoped ? scoped.id : "strain");
    if (scoped) setNoseBatchId(scoped.id);
  }, [scoped]);

  const entries = useMemo(
    () => journalOfStrain(strain, scoped?.id ?? null),
    [strain, scoped],
  );

  const counts = useMemo(() => {
    let review = 0;
    let sesh = 0;
    let nose = 0;
    let notes = 0;
    for (const e of entries) {
      if (e.kind === "review") review += 1;
      else if (e.kind === "sesh") sesh += 1;
      else if (e.kind === "nose") nose += 1;
      else notes += 1;
    }
    return { all: entries.length, review, sesh, nose, notes };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    if (filter === "all") return entries;
    if (filter === "notes") return entries.filter((e) => e.kind === "strain_note" || e.kind === "jar_note");
    return entries.filter((e) => e.kind === filter);
  }, [entries, filter]);

  const targetNoseBatch = batches.find((b) => b.id === noseBatchId) ?? defaultBatch;
  const canAddFirstImpression =
    targetNoseBatch != null && !entries.some((e) => e.kind === "nose" && e.batch?.id === targetNoseBatch.id);

  function openFirstImpressionComposer() {
    if (!targetNoseBatch) return;
    setNoseAromas([]);
    setNoseFlaws([...targetNoseBatch.bud_flaws]);
    setNoseNote("");
    setComposer((c) => (c === "nose" ? "none" : "nose"));
  }

  async function submitNewFirstImpression() {
    if (!targetNoseBatch || noseBusy || !canAddFirstImpression) return;
    setNoseBusy(true);
    try {
      const flawsChanged =
        JSON.stringify([...noseFlaws].sort()) !== JSON.stringify([...targetNoseBatch.bud_flaws].sort());
      if (flawsChanged) {
        await actions.updateBatchCondition(targetNoseBatch, noseFlaws);
      }
      await actions.addCheckin({
        batch_id: targetNoseBatch.id,
        entry_kind: "nose",
        overall_rating: 0,
        trend: "",
        aromas: noseAromas,
        tastes: [],
        note: noseNote.trim(),
      });
      setComposer("none");
    } finally {
      setNoseBusy(false);
    }
  }

  async function submitNewNote() {
    const clean = noteBody.trim();
    if (!clean || noteBusy) return;
    setNoteBusy(true);
    try {
      if (noteTarget === "strain") {
        await actions.addNote(strain.strain.id, clean);
      } else {
        await actions.addJarNote(noteTarget, clean);
      }
      setNoteBody("");
      setComposer("none");
    } finally {
      setNoteBusy(false);
    }
  }

  const targetReviewBatch = scoped ?? batches[0] ?? null;

  return (
    <section className="jlog-sec">
      <div className="jlog-head">
        <div className="lib-h" style={{ margin: 0 }}>
          Journal &amp; tasting log{" "}
          <small>{scoped ? buyLabel(scoped) : counts.all ? "every review, sesh, first impression & note" : ""}</small>
        </div>
        <div className="jlog-actions">
          {defaultBatch && (
            <button
              type="button"
              className={`btn btn-sm ${composer === "sesh" ? "btn-primary" : ""}`}
              onClick={() => setComposer((c) => (c === "sesh" ? "none" : "sesh"))}
            >
              + Live sesh
            </button>
          )}
          {targetReviewBatch && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onOpenReview(targetReviewBatch, {
                  mode: "batch",
                  createNew: Boolean(targetReviewBatch.review),
                })
              }
            >
              + Batch review
            </button>
          )}
          {canAddFirstImpression && (
            <button
              type="button"
              className={`btn btn-sm ${composer === "nose" ? "btn-primary" : ""}`}
              onClick={openFirstImpressionComposer}
            >
              + First impression
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${composer === "note" ? "btn-primary" : ""}`}
            onClick={() => setComposer((c) => (c === "note" ? "none" : "note"))}
          >
            + Note
          </button>
        </div>
      </div>

      {composer === "sesh" && defaultBatch && (
        <div className="jlog-composer">
          <CheckInForm
            key={`inline-sesh-${defaultBatch.id}`}
            batch={defaultBatch}
            batches={batches}
            settings={settings}
            onSave={actions.addCheckin}
            onCancel={() => setComposer("none")}
            onFullReview={() => {
              setComposer("none");
              onOpenReview(defaultBatch, { mode: "batch", createNew: Boolean(defaultBatch.review) });
            }}
          />
        </div>
      )}

      {composer === "nose" && targetNoseBatch && (
        <div
          className="jlog-composer"
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              if (noseAromas.length > 0 || noseFlaws.length > 0 || noseNote.trim().length > 0) {
                void submitNewFirstImpression();
              }
            }
          }}
        >
          <div className="jlog-comp-head">
            <b>Log first impression</b>
            {batches.length > 1 && (
              <select
                className="select"
                value={targetNoseBatch.id}
                onChange={(e) => {
                  // The condition tags shown belong to the jar; carry the new jar's own,
                  // or saving would overwrite them with the previous jar's.
                  const next = batches.find((b) => b.id === e.target.value);
                  setNoseBatchId(e.target.value);
                  if (next) setNoseFlaws([...next.bud_flaws]);
                }}
              >
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {buyLabel(b)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <span className="fld-label">Aroma · on crack of jar</span>
          <FlavorDrawer selected={noseAromas} onChange={setNoseAromas} terpenes={targetNoseBatch.terpenes} />
          {conditionTagsForCategory(targetNoseBatch.category, settings).length > 0 && (
            <div style={{ marginTop: 10 }}>
              <span className="fld-label">Condition on arrival</span>
              <div className="chips">
                {conditionTagsForCategory(targetNoseBatch.category, settings).map((tag) => {
                  const on = noseFlaws.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={on}
                      className={`chip ${on ? "selected-danger" : ""}`}
                      onClick={() =>
                        setNoseFlaws(on ? noseFlaws.filter((x) => x !== tag) : [...noseFlaws, tag])
                      }
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <input
            type="text"
            className="input"
            maxLength={300}
            style={{ marginTop: 10 }}
            placeholder="First-impression note on opening the jar…"
            value={noseNote}
            onChange={(e) => setNoseNote(e.target.value)}
          />
          <div className="ci-foot">
            <button type="button" className="btn btn-sm" onClick={() => setComposer("none")}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={noseBusy || (noseAromas.length === 0 && noseFlaws.length === 0 && !noseNote.trim())}
              onClick={() => void submitNewFirstImpression()}
            >
              {noseBusy ? "Saving…" : "Save first impression"}
            </button>
          </div>
        </div>
      )}

      {composer === "note" && (
        <div className="jlog-composer">
          <div className="jlog-comp-head">
            <b>Add dated note</b>
            {batches.length > 0 && (
              <select
                className="select"
                aria-label="Note scope"
                value={noteTarget}
                onChange={(e) => setNoteTarget(e.target.value)}
              >
                <option value="strain">Whole strain ({strain.strain.name})</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    Jar: {buyLabel(b)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <textarea
            className="textarea"
            rows={2}
            maxLength={4000}
            placeholder="Where this works best, cure change, pairing, or reminder…"
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void submitNewNote();
              }
            }}
          />
          <div className="ci-foot">
            <button type="button" className="btn btn-sm" onClick={() => setComposer("none")}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={noteBusy || !noteBody.trim()}
              onClick={() => void submitNewNote()}
            >
              {noteBusy ? "Saving…" : "Save note"}
            </button>
          </div>
        </div>
      )}

      {entries.length > 0 && (
        <div className="jlog-filters" role="tablist" aria-label="Filter journal entries">
          {(
            [
              ["all", "All", counts.all],
              ["review", "Batch reviews", counts.review],
              ["sesh", "Live sesh", counts.sesh],
              ["nose", "First impressions", counts.nose],
              ["notes", "Notes", counts.notes],
            ] as [JournalFilter, string, number][]
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={`jlog-filter-pill ${filter === key ? "active" : ""}`}
              onClick={() => setFilter(key)}
            >
              {label}
              <span className="num">{count}</span>
            </button>
          ))}
        </div>
      )}

      {filteredEntries.length === 0 ? (
        <p className="lib-fine">
          {entries.length === 0
            ? "No tasting entries or notes yet. Log a Live sesh, Batch review, First impression, or Note above."
            : "No entries match this filter."}
        </p>
      ) : (
        <div className="jlog-list">
          {filteredEntries.map((entry) => (
            <JournalEntryRow
              key={`${entry.kind}-${entry.id}`}
              entry={entry}
              strain={strain}
              batches={batches}
              showBuy={!scoped && batches.length > 1}
              buyLabel={buyLabel}
              settings={settings}
              actions={actions}
              onOpenReview={onOpenReview}
            />
          ))}
        </div>
      )}
    </section>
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

function JournalEntryRow({
  entry,
  strain,
  batches,
  showBuy,
  buyLabel,
  settings,
  actions,
  onOpenReview,
}: {
  entry: JournalEntry;
  strain: StrainSummary;
  batches: Batch[];
  showBuy: boolean;
  buyLabel: (b: Batch) => string;
  settings?: AppSettings;
  actions: StrainActions;
  onOpenReview: (
    batch: Batch,
    opts?: { reviewId?: string; createNew?: boolean; mode?: ReviewDialogMode; editingCheckin?: CheckIn },
  ) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Note inline edit state
  const [noteDraft, setNoteDraft] = useState(entry.note?.body ?? "");
  const [noteScope, setNoteScope] = useState<string>(entry.note?.batch_id ?? "strain");

  // First-impression inline edit state
  const [noseAromas, setNoseAromas] = useState<string[]>(entry.tasting?.aromas ?? []);
  const [noseFlaws, setNoseFlaws] = useState<string[]>(entry.batch?.bud_flaws ?? entry.tasting?.budFlaws ?? []);
  const [noseNote, setNoseNote] = useState(entry.tasting?.note ?? "");

  useEffect(() => {
    // Every live sync hands down a fresh `entry` object. While this row is being
    // edited that must not snap the unsaved text back to the stored value.
    if (editing) return;
    setNoteDraft(entry.note?.body ?? "");
    setNoteScope(entry.note?.batch_id ?? "strain");
    setNoseAromas(entry.tasting?.aromas ?? []);
    setNoseFlaws(entry.batch?.bud_flaws ?? entry.tasting?.budFlaws ?? []);
    setNoseNote(entry.tasting?.note ?? "");
  }, [entry, editing]);

  async function handleDelete() {
    if (busy) return;
    setBusy(true);
    try {
      if (entry.kind === "review") {
        await actions.deleteReview(entry.id);
      } else if (entry.kind === "sesh") {
        await actions.deleteCheckin(entry.id);
      } else if (entry.kind === "nose") {
        if (!entry.tasting?.synthetic) {
          await actions.deleteCheckin(entry.id);
        }
        if (entry.batch && entry.batch.bud_flaws.length > 0) {
          await actions.updateBatchCondition(entry.batch, []);
        }
      } else {
        await actions.deleteNote(entry.id);
      }
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  async function saveNoteEdit() {
    const clean = noteDraft.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const target =
        noteScope === "strain" ? { strain_id: strain.strain.id } : { batch_id: noteScope };
      await actions.updateNote(entry.id, clean, target);
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  async function saveFirstImpressionEdit() {
    if (!entry.batch || busy) return;
    setBusy(true);
    try {
      const prevFlaws = entry.batch.bud_flaws;
      const flawsChanged =
        JSON.stringify([...noseFlaws].sort()) !== JSON.stringify([...prevFlaws].sort());
      if (flawsChanged) {
        await actions.updateBatchCondition(entry.batch, noseFlaws);
      }
      if (entry.tasting?.synthetic) {
        if (noseAromas.length > 0 || noseNote.trim().length > 0) {
          await actions.addCheckin({
            batch_id: entry.batch.id,
            entry_kind: "nose",
            overall_rating: 0,
            trend: "",
            aromas: noseAromas,
            tastes: [],
            note: noseNote.trim(),
          });
        }
      } else {
        await actions.updateCheckin(entry.id, {
          entry_kind: "nose",
          overall_rating: 0,
          aromas: noseAromas,
          note: noseNote.trim(),
        });
      }
      setEditing(false);
    } finally {
      setBusy(false);
    }
  }

  const rawCheckin =
    entry.kind === "sesh"
      ? entry.batch?.checkins.find((c) => c.id === entry.id) ?? null
      : null;

  const kindLabel =
    entry.kind === "review"
      ? "Batch review"
      : entry.kind === "sesh"
        ? "Live sesh"
        : entry.kind === "nose"
          ? "First impression"
          : entry.kind === "jar_note"
            ? "Jar note"
            : "Strain note";

  if (editing && entry.kind === "sesh" && rawCheckin && entry.batch) {
    return (
      <div className="tn-entry tn-entry-edit">
        <CheckInForm
          batch={entry.batch}
          batches={batches}
          settings={settings}
          existingCheckin={rawCheckin}
          onSave={actions.addCheckin}
          onUpdate={actions.updateCheckin}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  if (editing && entry.kind === "nose" && entry.batch) {
    const condTags = conditionTagsForCategory(entry.batch.category, settings);
    return (
      <div
        className="tn-entry tn-entry-edit"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            void saveFirstImpressionEdit();
          }
        }}
      >
        <div className="tn-head">
          <b>{shortDate(entry.date)}</b>
          <span className="tn-kind">Edit first impression</span>
        </div>
        <span className="fld-label">Aroma · on crack of jar</span>
        <FlavorDrawer selected={noseAromas} onChange={setNoseAromas} terpenes={entry.batch.terpenes} />
        {condTags.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <span className="fld-label">Condition on arrival</span>
            <div className="chips">
              {condTags.map((tag) => {
                const on = noseFlaws.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={on}
                    className={`chip ${on ? "selected-danger" : ""}`}
                    onClick={() =>
                      setNoseFlaws(on ? noseFlaws.filter((x) => x !== tag) : [...noseFlaws, tag])
                    }
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <input
          type="text"
          className="input"
          maxLength={300}
          style={{ marginTop: 10 }}
          placeholder="First-impression note…"
          value={noseNote}
          onChange={(e) => setNoseNote(e.target.value)}
        />
        <div className="ci-foot">
          <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy}
            onClick={() => void saveFirstImpressionEdit()}
          >
            {busy ? "Saving…" : "Save first impression"}
          </button>
        </div>
      </div>
    );
  }

  if (editing && (entry.kind === "strain_note" || entry.kind === "jar_note")) {
    return (
      <div className="tn-entry tn-entry-edit">
        <div className="tn-head">
          <b>{noteStamp(entry.date)}</b>
          <span className="tn-kind">Edit note</span>
          {batches.length > 0 && (
            <select
              className="select"
              aria-label="Note scope"
              value={noteScope}
              onChange={(e) => setNoteScope(e.target.value)}
            >
              <option value="strain">Whole strain ({strain.strain.name})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  Jar: {buyLabel(b)}
                </option>
              ))}
            </select>
          )}
        </div>
        <textarea
          className="textarea"
          rows={2}
          maxLength={4000}
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void saveNoteEdit();
            }
          }}
        />
        <div className="ci-foot">
          <button type="button" className="btn btn-sm" onClick={() => setEditing(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || !noteDraft.trim()}
            onClick={() => void saveNoteEdit()}
          >
            {busy ? "Saving…" : "Save note"}
          </button>
        </div>
      </div>
    );
  }

  const t = entry.tasting;
  const subScores = t?.scores
    ? ([
        ["Flavour", t.scores.flavor],
        ["Potency", t.scores.potency],
        ["Smoothness", t.scores.smoothness],
        ["Burn", t.scores.burn],
        ["Bag appeal", t.scores.bag_appeal],
        ["Value", t.scores.value],
      ] as [string, number][]).filter(([, v]) => v > 0)
    : [];

  return (
    <div className="tn-entry">
      <div className="tn-head">
        <b>{entry.kind === "strain_note" || entry.kind === "jar_note" ? noteStamp(entry.date) : shortDate(entry.date)}</b>
        <span className={`tn-kind tn-kind-${entry.kind}`}>{kindLabel}</span>
        {t?.label && <span className="badge">{t.label}</span>}
        {t?.mixSummary ? (
          <span className="badge badge-accent">{t.mixSummary}</span>
        ) : (
          entry.batch &&
          (showBuy || entry.kind === "jar_note") && (
            <span className="muted">{buyLabel(entry.batch)}</span>
          )
        )}
        {t?.method && <span className="badge">{formatMethodLabel(t.method)}</span>}
        {t?.setupNote && <span className="muted">{t.setupNote}</span>}
        {t?.trend && <span className="muted">{TREND_LABELS[t.trend]}</span>}
        {t?.overall != null && <span className="tn-score num">{t.overall.toFixed(1)}</span>}
        {t?.wouldBuyAgain != null && (
          <span className={`badge ${t.wouldBuyAgain ? "badge-accent" : ""}`}>
            {t.wouldBuyAgain ? "Rebuy" : "Pass"}
          </span>
        )}
        <span className="tn-head-actions">
          {confirmDelete ? (
            <span className="tn-confirm">
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
              <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => void handleDelete()}>
                {busy ? "…" : "Delete"}
              </button>
            </span>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (entry.kind === "review" && entry.batch) {
                    onOpenReview(entry.batch, { mode: "batch", reviewId: entry.id });
                  } else {
                    setEditing(true);
                  }
                }}
              >
                Edit
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete(true)}>
                Delete
              </button>
            </>
          )}
        </span>
      </div>

      {subScores.length > 0 && (
        <div className="tn-scores num">
          {subScores.map(([lbl, val]) => (
            <span key={lbl}>
              {lbl} <b>{val.toFixed(1)}</b>
            </span>
          ))}
        </div>
      )}

      {entry.note?.body && <q>{entry.note.body}</q>}
      {t?.note && <q>{t.note}</q>}

      {t?.moments && t.moments.length > 0 && (
        <div className="tn-moments">
          {t.moments.map((m, i) => (
            <span key={`${m.time}-${i}`} className="tn-moment-chip">
              {m.time && <b className="num">{m.time}</b>} {m.text}
            </span>
          ))}
        </div>
      )}

      {t && (
        <div className="tn-grid">
          <GroupedTagLine label="Aroma" tags={t.aromas} />
          <GroupedTagLine label="Taste" tags={t.tastes} />
          <TagLine label="Effects" tags={t.effects} />
          <TagLine label="Condition" tags={t.budFlaws ?? []} />
          <TagLine label="Downsides" tags={t.negatives} />
        </div>
      )}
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
  const revCount = b.reviews?.length ?? (r ? 1 : 0);
  return (
    <tr>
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
      <td className="h-n num">
        {r ? (revCount > 1 ? `${r.overall_rating.toFixed(1)} (${revCount})` : r.overall_rating.toFixed(1)) : "—"}
      </td>
      <td className="h-act">
        <button type="button" className="btn btn-sm" onClick={() => onOpenReview(b)}>
          {revCount > 1 ? "Reviews" : r ? "Edit" : "Rate"}
        </button>
      </td>
    </tr>
  );
}
