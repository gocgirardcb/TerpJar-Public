import { useMemo, useRef, useState } from "react";
import type { Batch, BatchCategory, BatchStatus } from "../types/domain";
import {
  cartKindLabel,
  CATEGORY_LABELS,
  CONDITION_SECTION_COPY,
  DATE_KIND_LABELS,
  batchSubtitle,
  batchTitle,
  formatAmount,
  formatConcentrateKind,
  formatIngestibleKind,
  formatMoney,
  formatStrainTypeLabel,
  hasConcentrateKind,
  isPooledCategory,
} from "../types/domain";
import { PhotoThumb } from "../components/PhotoThumb";
import { PhotoViewer, type PhotoSlide } from "../components/PhotoViewer";
import { GroupedTagPills } from "../components/FlavorDrawer";
import { TerpFingerprint } from "../components/TerpFingerprint";
import { entriesOf } from "../tasting";
import {
  MoreMenu,
  PotencyLine,
  TopTerps,
  shortDate,
  useAccessionNumbers,
  useSlashToFocus,
  type MenuItem,
} from "../components/JarParts";
import { noteStamp } from "../components/NotesLog";
import type { ReviewDialogMode } from "../components/ReviewModal";
import { usePrefs, type Prefs } from "../prefs";
import { t, tn, tx } from "../i18n";

interface StashViewProps {
  batches: Batch[];
  currency: string;
  onPrefs: (patch: Partial<Prefs>) => void;
  onOpenNewBatch: () => void;
  onEditBatch: (batch: Batch) => void;
  onDeleteBatch: (batchId: string) => Promise<void>;
  onPinBatch: (batchId: string) => Promise<void>;
  onQuickHit: (batchId: string) => Promise<void>;
  onOpenReview: (batch: Batch, opts?: { mode?: ReviewDialogMode; createNew?: boolean }) => void;
  onOpenNotes: (batch: Batch) => void;
  onMarkEmpty: (batchId: string) => Promise<void>;
  onAddPhotos: (batch: Batch, files: FileList | File[]) => Promise<void>;
  onRemovePhoto: (batchId: string, filename: string) => Promise<boolean>;
  /** Each strain's Library score, shown beside the batch's own review. */
  strainScores: Map<string, StrainScore>;
  onOpenStrain: (strainId: string) => void;
  onLoadSample?: () => void;
}

export interface StrainScore {
  score: number | null;
  own: boolean;
}

type StatusFilter = Exclude<BatchStatus, "archived"> | "all";

const CATEGORY_ORDER: BatchCategory[] = ["flower", "concentrate", "cart", "edible"];
const GROUP_TITLES: Record<BatchCategory, string> = {
  flower: t("Flower"),
  concentrate: t("Concentrate"),
  cart: t("Carts"),
  edible: t("Ingestibles"),
};
const STATUS_LABELS: Record<StatusFilter, string> = {
  active: t("Active##filter"),
  empty: t("Finished##filter"),
  all: t("All"),
};

export function StashView({
  batches,
  currency,
  onPrefs,
  onOpenNewBatch,
  onEditBatch,
  onDeleteBatch,
  onPinBatch,
  onQuickHit,
  onOpenReview,
  onOpenNotes,
  onMarkEmpty,
  onAddPhotos,
  onRemovePhoto,
  strainScores,
  onOpenStrain,
  onLoadSample,
}: StashViewProps) {
  const [catFilter, setCatFilter] = useState<BatchCategory | "all">("all");
  const prefs = usePrefs();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(prefs.jarsDefaultStatus);
  const [query, setQuery] = useState("");
  const view = prefs.jarsView;
  const [viewer, setViewer] = useState<{ slides: PhotoSlide[]; index: number } | null>(null);
  const [uploadingBatchId, setUploadingBatchId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement>(null);
  const quickPhotoTargetRef = useRef<Batch | null>(null);
  const accession = useAccessionNumbers(batches);

  function openBatchPhotos(b: Batch, startIndex = 0) {
    if (b.photos.length === 0) return;
    const subtitle = [
      accession.get(b.id),
      b.grower,
      b.purchase_date ? t("Bought {date}", { date: shortDate(b.purchase_date) }) : "",
      t(CATEGORY_LABELS[b.category]),
    ]
      .filter(Boolean)
      .join(" · ");
    setViewer({
      slides: b.photos.map((filename) => ({
        filename,
        title: batchTitle(b),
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

  function promptAddPhotos(b: Batch) {
    quickPhotoTargetRef.current = b;
    quickPhotoInputRef.current?.click();
  }

  async function handleQuickPhotoPicked(files: FileList | null) {
    const target = quickPhotoTargetRef.current;
    quickPhotoTargetRef.current = null;
    if (!target || !files || files.length === 0) return;
    setUploadingBatchId(target.id);
    try {
      await onAddPhotos(target, files);
    } finally {
      setUploadingBatchId(null);
      if (quickPhotoInputRef.current) quickPhotoInputRef.current.value = "";
    }
  }

  useSlashToFocus(searchRef);

  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of batches) {
      // Tags and terpene names are stored in English; index what is shown too, so either finds the jar
      const entryTags = entriesOf(b)
        .flatMap((e) => {
          const tags = [...e.aromas, ...e.tastes, ...e.effects, ...e.negatives];
          return [...tags, ...tags.map((tag) => t(tag)), e.note];
        })
        .join(" ");
      const kindText =
        b.category === "cart"
          ? cartKindLabel(b)
          : hasConcentrateKind(b.category) && b.concentrate_kind
            ? formatConcentrateKind(b.concentrate_kind)
          : b.category === "edible" && b.ingestible_kind
            ? formatIngestibleKind(b.ingestible_kind)
            : "";
      const hay = `${b.product_name} ${b.strain_name} ${kindText} ${b.grower} ${b.dispensary} ${b.lineage} ${b.batch_code} ${b.bud_flaws.flatMap((flaw) => [flaw, t(flaw)]).join(" ")} ${b.terpenes
        .flatMap((terp) => [terp.name, t(terp.name)])
        .join(" ")} ${entryTags} ${b.notes_log.map((n) => n.body).join(" ")} ${accession.get(b.id) ?? ""}`.toLowerCase();
      map.set(b.id, hay);
    }
    return map;
  }, [batches, accession]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      batches.filter((b) => {
        if (catFilter !== "all" && b.category !== catFilter) return false;
        if (statusFilter === "active" && b.status !== "active") return false;
        if (statusFilter === "empty" && b.status === "active") return false;
        if (q && !(searchIndex.get(b.id) ?? "").includes(q)) return false;
        return true;
      }),
    [batches, catFilter, statusFilter, q, searchIndex],
  );

  const groups = useMemo(
    () =>
      CATEGORY_ORDER.map((cat) => ({
        cat,
        items: filtered.filter((b) => b.category === cat),
      })).filter((g) => g.items.length > 0),
    [filtered],
  );

  const active = useMemo(() => batches.filter((b) => b.status === "active"), [batches]);
  const activeSpend = useMemo(() => active.reduce((s, b) => s + b.price, 0), [active]);

  function menuFor(b: Batch): MenuItem[] {
    const pooled = isPooledCategory(b.category);
    const items: MenuItem[] = [];
    if (b.status === "active" && !pooled && !b.is_pinned) {
      items.push({ label: t("Pin as active item"), onSelect: () => onPinBatch(b.id) });
    }
    if (b.status === "active") {
      items.push({
        label: pooled ? t("Mark finished") : t("Empty & calibrate dose"),
        hint: pooled
          ? t("Retires the jar without subtracting it from the total stash again")
          : t("Marks it empty and offers to recalibrate the default dose"),
        onSelect: () => onMarkEmpty(b.id),
      });
    }
    items.push({
      label: b.photos.length ? t("Add photos ({n})…", { n: b.photos.length }) : t("Add photos…"),
      onSelect: () => promptAddPhotos(b),
    });
    items.push({
      label: t("Live sesh review…"),
      onSelect: () => onOpenReview(b, { mode: "sesh" }),
    });
    items.push({
      label: b.review ? t("Add dated batch review…") : t("Batch review…"),
      onSelect: () => onOpenReview(b, { mode: "batch", createNew: Boolean(b.review) }),
    });
    items.push({
      label: b.notes_log.length ? t("Notes ({n})…", { n: b.notes_log.length }) : t("Add note…"),
      onSelect: () => onOpenNotes(b),
    });
    items.push({ label: t("Edit details"), onSelect: () => onEditBatch(b) });
    items.push({
      label: t("Delete…"),
      danger: true,
      onSelect: () => {
        if (
          window.confirm(
            t(
              "Delete {name} from your jars? Logged sessions stay in your history as Mix / Stash. This can't be undone.",
              { name: batchTitle(b) },
            ),
          )
        ) {
          onDeleteBatch(b.id);
        }
      },
    });
    return items;
  }

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">{t("Jars")}</h1>
          <p className="page-subtitle num">
            {tn(active.length, "{n} active##one", "{n} active##many")} ·{" "}
            {t("{amount} on the shelf", { amount: formatMoney(activeSpend, currency) })} ·{" "}
            {tn(batches.length, "{n} logged in total##one", "{n} logged in total##many")}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onOpenNewBatch}>
          {t("New buy")}
        </button>
      </header>

      <div className="toolbar">
        <label className="search">
          <span className="sr-only">{t("Search jars")}</span>
          <input
            ref={searchRef}
            className="input"
            type="search"
            placeholder={t("Search strain, grower, terpene, tasting note…")}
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

        <div className="segmented" role="group" aria-label={t("Format")}>
          {(["all", ...CATEGORY_ORDER] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={`segmented-btn ${catFilter === c ? "active" : ""}`}
              onClick={() => setCatFilter(c)}
            >
              {c === "all" ? t("All") : t(CATEGORY_LABELS[c])}
            </button>
          ))}
        </div>

        <div className="segmented" role="group" aria-label={t("Status")}>
          {(["active", "empty", "all"] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`segmented-btn ${statusFilter === s ? "active" : ""}`}
              onClick={() => setStatusFilter(s)}
            >
              {STATUS_LABELS[s]}
            </button>
          ))}
        </div>

        <div className="segmented toolbar-end" role="group" aria-label={t("Layout")}>
          {(["cards", "list"] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`segmented-btn ${view === v ? "active" : ""}`}
              onClick={() => onPrefs({ jarsView: v })}
            >
              {v === "cards" ? t("Cards") : t("List")}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="empty-state">
          {batches.length === 0 ? (
            <>
              <p>{t("No jars yet. Log your first buy to start the shelf, or load the sample pack to explore.")}</p>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                <button type="button" className="btn btn-primary" onClick={onOpenNewBatch}>
                  {t("New buy")}
                </button>
                {onLoadSample && (
                  <button type="button" className="btn" onClick={onLoadSample}>
                    {t("Load sample data…")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <p>{q ? t("Nothing matches “{query}”.", { query: query.trim() }) : t("Nothing matches these filters.")}</p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setQuery("");
                  setCatFilter("all");
                  setStatusFilter("all");
                }}
              >
                {t("Clear filters")}
              </button>
            </>
          )}
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.cat} className="jar-group" aria-label={GROUP_TITLES[g.cat]}>
            <div className="group-h">
              <h2>{GROUP_TITLES[g.cat]}</h2>
              <span className="lbl num">
                {tn(g.items.length, "{n} item", "{n} items")} ·{" "}
                {isPooledCategory(g.cat) ? t("counted in the total stash") : t("tracked per item")}
              </span>
            </div>

            {view === "cards" ? (
              <div className="jars">
                {g.items.map((b) => (
                  <JarCard
                    key={b.id}
                    batch={b}
                    acc={accession.get(b.id) ?? ""}
                    currency={currency}
                    menu={menuFor(b)}
                    uploading={uploadingBatchId === b.id}
                    onQuickHit={onQuickHit}
                    onOpenReview={onOpenReview}
                    onOpenNotes={onOpenNotes}
                    onAddPhotos={promptAddPhotos}
                    onZoom={openBatchPhotos}
                    strainScore={b.strain_id ? (strainScores.get(b.strain_id) ?? null) : null}
                    onOpenStrain={onOpenStrain}
                  />
                ))}
              </div>
            ) : (
              <JarTable
                items={g.items}
                accession={accession}
                currency={currency}
                showPhotos={prefs.jarPhotos}
                menuFor={menuFor}
                onQuickHit={onQuickHit}
                onOpenReview={onOpenReview}
                onZoom={openBatchPhotos}
              />
            )}
          </section>
        ))
      )}

      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        style={{ display: "none" }}
        onChange={(e) => handleQuickPhotoPicked(e.target.files)}
      />

      {viewer && (
        <PhotoViewer
          slides={viewer.slides}
          initialIndex={viewer.index}
          onClose={() => setViewer(null)}
          onDelete={handleDeleteSlide}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

interface JarCardProps {
  batch: Batch;
  acc: string;
  currency: string;
  menu: MenuItem[];
  uploading: boolean;
  onQuickHit: (batchId: string) => Promise<void>;
  onOpenReview: (batch: Batch, opts?: { mode?: ReviewDialogMode; createNew?: boolean }) => void;
  onOpenNotes: (batch: Batch) => void;
  onAddPhotos: (batch: Batch) => void;
  onZoom: (batch: Batch, index?: number) => void;
  strainScore: StrainScore | null;
  onOpenStrain: (strainId: string) => void;
}

function JarCard({
  batch: b,
  acc,
  currency,
  menu,
  uploading,
  onQuickHit,
  onOpenReview,
  onOpenNotes,
  onAddPhotos,
  onZoom,
  strainScore,
  onOpenStrain,
}: JarCardProps) {
  const prefs = usePrefs();
  const pooled = isPooledCategory(b.category);
  const finished = b.status !== "active";
  const pct = b.initial_amount > 0 ? Math.max(0, Math.min(100, (b.remaining_amount / b.initial_amount) * 100)) : 0;
  const unitCost = b.initial_amount > 0 ? b.price / b.initial_amount : 0;
  const where = [b.grower, b.dispensary].filter(Boolean).join(" · ");
  const latestNote = b.notes_log[0];
  const title = batchTitle(b);
  const entries = useMemo(() => entriesOf(b), [b]);
  const jarTags = useMemo(() => {
    if (entries.length === 0) return [];
    const latest = entries[0];
    return [...new Set([...latest.aromas, ...latest.tastes])];
  }, [entries]);

  return (
    <article className={`jar jar-full ${finished ? "finished" : ""} ${!pooled && b.is_pinned ? "tagged" : ""}`}>
      <div className="row1">
        {prefs.jarPhotos && b.photos[0] && (
          <button
            type="button"
            className="jar-photo"
            onClick={() => onZoom(b, 0)}
            aria-label={tn(b.photos.length, "View {n} photo of {title}", "View {n} photos of {title}", { title })}
          >
            <PhotoThumb filename={b.photos[0]} alt={title} style={{ width: "100%", height: "100%", display: "block" }} />
            {b.photos.length > 1 && <span className="num">+{b.photos.length - 1}</span>}
          </button>
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3>{title}</h3>
          <div className="lin">{batchSubtitle(b)}</div>
        </div>
        {b.terpenes.length > 0 && (
          <TerpFingerprint
            terpenes={b.terpenes}
            detail={{
              title,
              subtitle: [
                acc,
                b.product_name && b.strain_name ? b.strain_name : "",
                b.grower,
                t(CATEGORY_LABELS[b.category]),
              ]
                .filter(Boolean)
                .join(" · "),
              totalTerpsPct: b.total_terps_pct,
              strainId: b.strain_id ?? undefined,
              batchId: b.id,
            }}
          />
        )}
      </div>

      <div className="jar-state">
        {finished && <span className="stamp">{b.status === "archived" ? t("Archived") : t("Finished")}</span>}
        {!finished && !pooled && b.is_pinned && <span className="stamp on">{t("Pinned")}</span>}
        {b.review && (
          <span className="rating" title={t("Your review of this batch")}>
            <span className="lbl">{t("Batch")}</span> <b className="num">{b.review.overall_rating.toFixed(1)}</b>/10
            {(b.reviews?.length ?? 1) > 1 ? ` · ${tn(b.reviews!.length, "{n} review", "{n} reviews")}` : ""}
            {b.review.would_buy_again ? ` · ${t("would buy again")}` : ""}
          </span>
        )}
        {b.bud_flaws.length > 0 && (
          <span className="rating rating-flaws" title={t(CONDITION_SECTION_COPY[b.category].cardTitle)}>
            {b.bud_flaws
              .map((flaw) => t(flaw))
              .join(", ")
              .toLowerCase()}
          </span>
        )}
        {b.strain_id && strainScore?.score != null ? (
          <button
            type="button"
            className="rating rating-strain"
            title={
              strainScore.own
                ? t("Your review of the strain. Open it in Library.")
                : t("Average of this strain's batches. Open it in Library.")
            }
            onClick={() => onOpenStrain(b.strain_id!)}
          >
            <span className="lbl">{t("Strain")}</span> <b className="num">{strainScore.score.toFixed(1)}</b>
            {strainScore.own ? "" : ` ${t("avg")}`}
          </button>
        ) : (
          b.strain_id &&
          b.product_name &&
          b.strain_name && (
            <button
              type="button"
              className="rating rating-strain"
              title={t("Open this strain in Library.")}
              onClick={() => onOpenStrain(b.strain_id!)}
            >
              <span className="lbl">{t("Strain")}</span> {b.strain_name}
            </button>
          )
        )}
      </div>

      <PotencyLine batch={b} showCbg />
      <TopTerps terpenes={b.terpenes} limit={prefs.jarTerpCount} />
      {jarTags.length > 0 && (
        <div className="jar-tags">
          <GroupedTagPills tags={jarTags} />
        </div>
      )}

      <dl className="facts">
        <dt>{t("Paid")}</dt>
        <dd className="num">
          {formatMoney(b.price, currency)}
          {unitCost > 0 && (
            <span className="muted">
              {" · "}
              {b.unit === "mg"
                ? `${formatMoney(unitCost * 10, currency)}/10mg`
                : `${formatMoney(unitCost, currency)}/${b.unit}`}
            </span>
          )}
        </dd>
        {where && (
          <>
            <dt>{t("From##source")}</dt>
            <dd>{where}</dd>
          </>
        )}
        {(b.purchase_date || b.harvest_date) && (
          <>
            <dt>{t("Dates")}</dt>
            <dd className="num">
              {b.purchase_date && t("Bought {date}", { date: shortDate(b.purchase_date) })}
              {b.purchase_date && b.harvest_date && " · "}
              {b.harvest_date && (
                <>
                  {t(DATE_KIND_LABELS[b.date_kind])} {shortDate(b.harvest_date)}
                </>
              )}
            </dd>
          </>
        )}
      </dl>

      {latestNote && (
        <button type="button" className="jar-note" onClick={() => onOpenNotes(b)} title={t("Open this jar's notes")}>
          <q>{latestNote.body}</q>
          <span className="jar-note-meta num">
            {noteStamp(latestNote.created_at)}
            {b.notes_log.length > 1 ? ` · ${tn(b.notes_log.length - 1, "{n} more##one", "{n} more##many")}` : ""}
          </span>
        </button>
      )}

      {pooled ? (
        <div className="amount num">
          <span>{tx("{amount} buy", { amount: <b>{formatAmount(b.initial_amount, b.unit)}</b> })}</span>
          <span className="muted">{tn(b.hit_count, "{n} tagged hit", "{n} tagged hits")}</span>
        </div>
      ) : (
        <div>
          <div className="amount num">
            <span>
              {tx("{amount} left", { amount: <b>{formatAmount(b.remaining_amount, b.unit, b.pieces_remaining)}</b> })}
            </span>
            <span className="muted">{tn(b.hit_count, "{n} hit", "{n} hits")}</span>
          </div>
          <div className="meter-track" style={{ marginTop: 6 }}>
            <div className={`meter-fill ${pct < 20 ? "low" : ""}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      <div className="foot">
        <span className="acc">{acc}</span>
        <span className="jar-actions">
          {!finished && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onQuickHit(b.id)}
              title={pooled ? t("Log 1 hit tagged with this jar (deducts from the total stash)") : t("Log 1 hit")}
            >
              +1
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => onOpenReview(b, { mode: "batch" })}>
            {(b.reviews?.length ?? 0) > 1
              ? t("Reviews ({n})", { n: b.reviews!.length })
              : b.review
                ? t("Review")
                : t("Rate")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onOpenNotes(b)}
            aria-label={
              b.notes_log.length
                ? t("Notes on this jar ({n})", { n: b.notes_log.length })
                : t("Add a note to this jar")
            }
          >
            {b.notes_log.length ? t("Notes {n}", { n: b.notes_log.length }) : t("+ Note")}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAddPhotos(b)}
            disabled={uploading}
            aria-label={t("Add photos to {title}", { title })}
          >
            {uploading ? t("Saving…") : t("+ Photo")}
          </button>
          <MoreMenu items={menu} />
        </span>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */

interface JarTableProps {
  items: Batch[];
  accession: Map<string, string>;
  currency: string;
  showPhotos: boolean;
  menuFor: (b: Batch) => MenuItem[];
  onQuickHit: (batchId: string) => Promise<void>;
  onOpenReview: (batch: Batch, opts?: { mode?: ReviewDialogMode; createNew?: boolean }) => void;
  onZoom: (batch: Batch, index?: number) => void;
}

function JarTable({ items, accession, currency, showPhotos, menuFor, onQuickHit, onOpenReview, onZoom }: JarTableProps) {
  return (
    <div className="table-wrap">
      <table className="jar-table">
        <thead>
          <tr>
            <th className="c-acc">{t("No.")}</th>
            <th>{t("Item / Strain")}</th>
            <th className="c-type">{t("Type")}</th>
            <th className="c-n c-thc">THC</th>
            <th className="c-n c-terps">{t("Terps")}</th>
            <th className="c-grower">{t("Grower")}</th>
            <th className="c-n c-amt">{t("Amount")}</th>
            <th className="c-n c-price">{t("Paid")}</th>
            <th className="c-n c-rate">{t("Rating")}</th>
            <th className="c-act" aria-label={t("Actions")} />
          </tr>
        </thead>
        <tbody>
          {items.map((b) => {
            const pooled = isPooledCategory(b.category);
            const finished = b.status !== "active";
            const title = batchTitle(b);
            const sub =
              b.product_name || b.lineage || b.ingestible_kind || b.concentrate_kind
                ? batchSubtitle(b)
                : "";
            return (
              <tr key={b.id} className={finished ? "finished" : ""}>
                <td className="c-acc num">{accession.get(b.id)}</td>
                <td>
                  <div className="t-strain-cell">
                    {showPhotos && b.photos[0] && (
                      <button
                        type="button"
                        className="jar-photo t-photo"
                        onClick={() => onZoom(b, 0)}
                        aria-label={tn(b.photos.length, "View {n} photo of {title}", "View {n} photos of {title}", { title })}
                      >
                        <PhotoThumb filename={b.photos[0]} alt={title} style={{ width: "100%", height: "100%", display: "block" }} />
                        {b.photos.length > 1 && <span className="num">+{b.photos.length - 1}</span>}
                      </button>
                    )}
                    <div className="t-strain-text">
                      <div className="t-name">{title}</div>
                      {sub && <div className="t-sub">{sub}</div>}
                    </div>
                  </div>
                </td>
                <td className="c-type">
                  {b.strain_type ? (
                    <span className={`badge badge-${b.strain_type}`}>
                      {formatStrainTypeLabel(b.strain_type, b.sativa_pct)}
                    </span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td className="c-n c-thc num">
                  {b.thc_pct != null
                    ? `${b.thc_pct.toFixed(1)}%`
                    : b.category === "edible" && b.unit === "mg" && b.initial_amount > 0
                      ? `${Math.round(b.initial_amount)} mg`
                      : "—"}
                </td>
                <td className="c-n c-terps num">{b.total_terps_pct != null ? `${b.total_terps_pct.toFixed(1)}%` : "—"}</td>
                <td className="c-grower">{b.grower || "—"}</td>
                <td className="c-n c-amt num">
                  {pooled ? formatAmount(b.initial_amount, b.unit) : formatAmount(b.remaining_amount, b.unit, b.pieces_remaining)}
                  {finished && <div className="t-sub">{b.status === "archived" ? t("archived") : t("finished")}</div>}
                </td>
                <td className="c-n c-price num">{formatMoney(b.price, currency)}</td>
                <td className="c-n c-rate num">
                  {b.review
                    ? (b.reviews?.length ?? 1) > 1
                      ? `${b.review.overall_rating.toFixed(1)} (${b.reviews!.length})`
                      : b.review.overall_rating.toFixed(1)
                    : "—"}
                </td>
                <td className="c-act">
                  <span className="jar-actions">
                    {!finished && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => onQuickHit(b.id)}>
                        +1
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm t-rate"
                      onClick={() => onOpenReview(b, { mode: "batch" })}
                    >
                      {(b.reviews?.length ?? 0) > 1 ? t("Reviews") : b.review ? t("Review") : t("Rate")}
                    </button>
                    <MoreMenu items={menuFor(b)} label="…" />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
