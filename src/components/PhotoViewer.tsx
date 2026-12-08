import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Trash2, X } from "./Icons";
import { getPhotoUrl } from "../api/client";
import { PhotoThumb } from "./PhotoThumb";
import { t } from "../i18n";

export interface PhotoSlide {
  filename: string;
  title: string;
  subtitle?: string;
  /** Jar this photo belongs to. Needed for the viewer's Delete action. */
  batchId?: string;
}

interface PhotoViewerProps {
  slides: PhotoSlide[];
  initialIndex?: number;
  onClose: () => void;
  /** When set, slides carrying a batchId get a Delete action. Resolves true once the photo is gone. */
  onDelete?: (slide: PhotoSlide) => Promise<boolean>;
}

export function PhotoViewer({ slides, initialIndex = 0, onClose, onDelete }: PhotoViewerProps) {
  const safeInitial = Math.max(0, Math.min(slides.length - 1, initialIndex));
  const [index, setIndex] = useState(safeInitial);
  const sheetRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const downOnBackdrop = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Filename awaiting a second "Delete" press; tied to the slide so swiping away disarms it.
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const confirmForRef = useRef(confirmFor);
  confirmForRef.current = confirmFor;

  const count = slides.length;
  const activeIndex = count > 0 ? Math.min(index, count - 1) : 0;
  const current = slides[activeIndex];
  const canDelete = Boolean(onDelete && current?.batchId);
  const confirming = canDelete && confirmFor === current?.filename;

  async function handleDelete() {
    if (!onDelete || !current || deleting) return;
    setDeleting(true);
    try {
      await onDelete(current);
    } finally {
      setDeleting(false);
      setConfirmFor(null);
    }
  }

  function prev() {
    if (count <= 1) return;
    setIndex((i) => (i - 1 + count) % count);
  }

  function next() {
    if (count <= 1) return;
    setIndex((i) => (i + 1) % count);
  }

  // Warm neighbor full-size photos in cache so swiping or pressing arrows feels instant
  useEffect(() => {
    if (count <= 1) return;
    const neighbors = [
      slides[(activeIndex - 1 + count) % count],
      slides[(activeIndex + 1) % count],
    ];
    for (const slide of neighbors) {
      const url = slide ? getPhotoUrl(slide.filename, "full") : null;
      if (!url) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = url;
    }
  }, [activeIndex, count, slides]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;
    sheet?.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        if (confirmForRef.current) setConfirmFor(null);
        else onCloseRef.current();
      } else if (e.key === "ArrowLeft" && count > 1) {
        e.preventDefault();
        setIndex((i) => (i - 1 + count) % count);
      } else if (e.key === "ArrowRight" && count > 1) {
        e.preventDefault();
        setIndex((i) => (i + 1) % count);
      } else if (e.key === "Tab" && sheet) {
        const items = [...sheet.querySelectorAll<HTMLElement>("button:not([disabled])")].filter(
          (el) => el.offsetParent !== null,
        );
        if (items.length === 0) return;
        const firstEl = items[0];
        const lastEl = items[items.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, [count]);

  if (!current) return null;

  return (
    <div
      className="modal-backdrop lightbox-backdrop"
      onMouseDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onMouseUp={(e) => {
        if (downOnBackdrop.current && e.target === e.currentTarget) onClose();
        downOnBackdrop.current = false;
      }}
    >
      <div
        ref={sheetRef}
        className="lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={t("Photo viewer: {title}", { title: current.title })}
        tabIndex={-1}
      >
        <header className="lightbox-head">
          <div className="lightbox-meta">
            <b>{current.title}</b>
            {current.subtitle && <span className="lightbox-sub">{current.subtitle}</span>}
          </div>
          <div className="lightbox-head-end">
            {count > 1 && (
              <span className="lightbox-count num">
                {t("{n} of {count}", { n: activeIndex + 1, count })}
              </span>
            )}
            {canDelete &&
              (confirming ? (
                <span className="lightbox-confirm">
                  <span className="lightbox-confirm-q">{t("Delete this photo?")}</span>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={deleting}
                    onClick={() => void handleDelete()}
                  >
                    {deleting ? t("Deleting…") : t("Delete")}
                  </button>
                  {/* Keep goes last so it lands under the pointer: a stray double-click cancels, never deletes. */}
                  <button type="button" className="btn btn-sm" disabled={deleting} onClick={() => setConfirmFor(null)}>
                    {t("Keep")}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => setConfirmFor(current.filename)}
                  aria-label={t("Delete this photo")}
                >
                  <Trash2 size={14} />
                  {t("Delete")}
                </button>
              ))}
            <button type="button" className="dlg-close" onClick={onClose} aria-label={t("Close photo viewer")}>
              <X size={16} />
            </button>
          </div>
        </header>

        <div
          className="lightbox-stage"
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(e) => {
            const start = touchStart.current;
            touchStart.current = null;
            const touch = e.changedTouches[0];
            if (!start || !touch || count <= 1) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              if (dx < 0) next();
              else prev();
            }
          }}
        >
          {count > 1 && (
            <button
              type="button"
              className="lightbox-nav lightbox-prev"
              onClick={prev}
              aria-label={t("Previous photo")}
            >
              <ChevronLeft size={20} />
            </button>
          )}

          <PhotoThumb
            key={current.filename}
            filename={current.filename}
            alt={current.subtitle ? `${current.title} — ${current.subtitle}` : current.title}
            className="lightbox-img"
            style={{ objectFit: "contain" }}
            variant="full"
            eager
          />

          {count > 1 && (
            <button
              type="button"
              className="lightbox-nav lightbox-next"
              onClick={next}
              aria-label={t("Next photo")}
            >
              <ChevronRight size={20} />
            </button>
          )}
        </div>

        {count > 1 && (
          <div className="lightbox-strip" role="tablist" aria-label={t("Choose photo")}>
            {slides.map((s, idx) => (
              <button
                key={`${s.filename}-${idx}`}
                type="button"
                role="tab"
                aria-selected={idx === activeIndex}
                aria-label={t("Photo {n} of {count}", { n: idx + 1, count })}
                className={`lightbox-dot-thumb ${idx === activeIndex ? "on" : ""}`}
                onClick={() => setIndex(idx)}
              >
                <PhotoThumb
                  filename={s.filename}
                  alt=""
                  style={{ width: "100%", height: "100%", display: "block" }}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
