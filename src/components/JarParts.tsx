import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Batch, TerpeneEntry } from "../types/domain";
import { formatStrainTypeLabel } from "../types/domain";
import { formatDate } from "../prefs";
import { t, tx } from "../i18n";

/**
 * A date in the chosen style. A plain "YYYY-MM-DD" is read at noon so time zones never
 * shift the day; a full timestamp is shown as the local day it happened on (its first ten
 * characters are the UTC day, which is tomorrow for an evening entry west of Greenwich).
 */
export function shortDate(iso: string) {
  if (!iso) return "";
  const d = iso.length > 10 ? new Date(iso) : new Date(`${iso}T12:00:00`);
  return Number.isNaN(d.getTime()) ? iso : formatDate(d);
}

/** "/" jumps to a search field, like most catalogue tools. */
export function useSlashToFocus(ref: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      const typing = el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);
      if (
        e.key === "/" &&
        !typing &&
        !document.querySelector(".modal-backdrop, .menu-list")
      ) {
        e.preventDefault();
        ref.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ref]);
}

/** Stable catalogue numbers (TJ-0001...) in the order each buy was logged. */
export function useAccessionNumbers(batches: Batch[]) {
  return useMemo(() => {
    // Tie-break on id so buys logged in the same instant keep a fixed number
    const sorted = [...batches].sort(
      (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
    );
    const map = new Map<string, string>();
    sorted.forEach((b, i) => map.set(b.id, `TJ-${String(i + 1).padStart(4, "0")}`));
    return map;
  }, [batches]);
}

/** Top terpenes as plain name / % rows (Ledger adds dotted leaders via CSS). */
export function TopTerps({ terpenes, limit = 3 }: { terpenes: TerpeneEntry[]; limit?: number }) {
  const { shown, rest, restTitle } = useMemo(() => {
    if (terpenes.length === 0 || limit <= 0) {
      return { shown: [] as TerpeneEntry[], rest: 0, restTitle: "" };
    }
    const measured = terpenes.filter((e) => e.pct > 0).sort((x, y) => y.pct - x.pct);
    const named = terpenes.filter((e) => !(e.pct > 0));
    const sorted = [...measured, ...named];
    const sliced = sorted.slice(0, limit);
    return {
      shown: sliced,
      rest: sorted.length - sliced.length,
      restTitle: sorted.slice(limit).map((e) => t(e.name)).join(", "),
    };
  }, [terpenes, limit]);
  if (shown.length === 0) return null;
  return (
    <div className="terps">
      {shown.map((e) => (
        <div className="terp" key={e.name}>
          <span>{t(e.name)}</span>
          {e.pct > 0 && (
            <>
              <span className="lead" />
              <span className="p">{`${e.pct.toFixed(2)}%`}</span>
            </>
          )}
        </div>
      ))}
      {rest > 0 && (
        <div className="terp terp-more" title={restTitle}>
          {t("+{n} more", { n: rest })}
        </div>
      )}
    </div>
  );
}

export function fmtDoseMg(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** "27.4% THC · 2.9% terps · Indica" (or edible mg dose) as one line of label text. */
export function PotencyLine({ batch, showCbg = false }: { batch: Batch; showCbg?: boolean }) {
  const b = batch;
  const edibleMg = b.category === "edible" && b.unit === "mg" && b.initial_amount > 0;
  const perPiece = edibleMg && b.pieces_total && b.pieces_total > 0 ? b.initial_amount / b.pieces_total : null;
  const hasAny =
    edibleMg ||
    b.thc_pct != null ||
    (b.cbd_pct != null && b.cbd_pct > 0) ||
    (showCbg && b.cbg_pct != null && b.cbg_pct > 0) ||
    b.total_terps_pct != null ||
    b.strain_type != null;
  if (!hasAny) return null;

  return (
    <div className="pot">
      {edibleMg && (
        <>
          {perPiece != null && (
            <span>{tx("{dose}/pc", { dose: <b>{fmtDoseMg(perPiece)} mg</b> })}</span>
          )}
          <span>{tx("{dose} total", { dose: <b>{fmtDoseMg(b.initial_amount)} mg</b> })}</span>
        </>
      )}
      {b.thc_pct != null && (
        <span>
          <b>{b.thc_pct.toFixed(1)}%</b> THC
        </span>
      )}
      {b.cbd_pct != null && b.cbd_pct > 0 && (
        <span>
          <b>{b.cbd_pct.toFixed(1)}%</b> CBD
        </span>
      )}
      {showCbg && b.cbg_pct != null && b.cbg_pct > 0 && (
        <span>
          <b>{b.cbg_pct.toFixed(1)}%</b> CBG
        </span>
      )}
      {b.total_terps_pct != null && (
        <span>{tx("{pct} terps", { pct: <b>{b.total_terps_pct.toFixed(1)}%</b> })}</span>
      )}
      {b.strain_type && (
        <span className={`badge badge-${b.strain_type}`}>{formatStrainTypeLabel(b.strain_type, b.sativa_pct)}</span>
      )}
    </div>
  );
}

export interface MenuItem {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  hint?: string;
}

/** Small overflow menu: renders in a body portal so table cells never clip it; closes on outside click, Escape, scroll, or selection. */
export function MoreMenu({ items, label = t("More") }: { items: MenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({ visibility: "hidden" });
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const updatePosition = () => {
      const btn = btnRef.current;
      const list = listRef.current;
      if (!btn) return;
      const zoom = parseFloat(document.documentElement.style.zoom || "1") || 1;
      const rect = btn.getBoundingClientRect();
      const vw = window.innerWidth / zoom;
      const vh = window.innerHeight / zoom;
      const rRight = rect.right / zoom;
      const rLeft = rect.left / zoom;
      const rTop = rect.top / zoom;
      const rBottom = rect.bottom / zoom;
      const listH = list ? list.offsetHeight : 210;
      const listW = list ? list.offsetWidth : 200;

      const spaceBelow = vh - rBottom - 12;
      const spaceAbove = rTop - 12;
      const placeAbove = spaceBelow < listH && spaceAbove > spaceBelow;
      const right = Math.max(8, Math.min(vw - listW - 8, vw - rRight));
      const leftFallback = rLeft < 8 ? 8 : undefined;

      setPos({
        position: "fixed",
        zIndex: 80,
        ...(leftFallback !== undefined ? { left: leftFallback, right: "auto" } : { right, left: "auto" }),
        ...(placeAbove
          ? { bottom: Math.max(8, vh - rTop + 6), top: "auto" }
          : { top: Math.max(8, rBottom + 6), bottom: "auto" }),
        visibility: "visible",
      });
    };
    updatePosition();
    const raf = window.requestAnimationFrame(() => {
      const first = listRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)');
      first?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;

    const startScroll = new Map<EventTarget, { x: number; y: number }>();
    startScroll.set(document, { x: window.scrollX, y: window.scrollY });
    startScroll.set(window, { x: window.scrollX, y: window.scrollY });
    let ancestor: HTMLElement | null = wrapRef.current;
    while (ancestor) {
      startScroll.set(ancestor, { x: ancestor.scrollLeft, y: ancestor.scrollTop });
      ancestor = ancestor.parentElement;
    }

    function closeWithFocusIfInside() {
      const inside = Boolean(listRef.current?.contains(document.activeElement));
      setOpen(false);
      if (inside) {
        btnRef.current?.focus({ preventScroll: true });
      }
    }

    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (wrapRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        btnRef.current?.focus({ preventScroll: true });
        return;
      }
      if (e.key === "Tab") {
        if (listRef.current?.contains(document.activeElement)) {
          btnRef.current?.focus({ preventScroll: true });
        }
        setOpen(false);
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      const menuItems = listRef.current
        ? [...listRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')]
        : [];
      if (menuItems.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      const idx = menuItems.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;
      if (e.key === "ArrowDown") {
        nextIdx = idx < 0 ? 0 : (idx + 1) % menuItems.length;
      } else if (e.key === "ArrowUp") {
        nextIdx = idx < 0 ? menuItems.length - 1 : (idx - 1 + menuItems.length) % menuItems.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = menuItems.length - 1;
      }
      menuItems[nextIdx]?.focus({ preventScroll: true });
    }

    function onScroll(e: Event) {
      const target = e.target;
      if (!target) return;
      if (target instanceof Node && listRef.current?.contains(target)) return;
      const base = startScroll.get(target);
      if (!base) return;
      const x =
        target === document || target === window
          ? window.scrollX
          : target instanceof HTMLElement
            ? target.scrollLeft
            : 0;
      const y =
        target === document || target === window
          ? window.scrollY
          : target instanceof HTMLElement
            ? target.scrollTop
            : 0;
      if (Math.abs(x - base.x) >= 8 || Math.abs(y - base.y) >= 8) {
        closeWithFocusIfInside();
      }
    }

    function onResize() {
      closeWithFocusIfInside();
    }

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <div className="menu" ref={wrapRef}>
      <button
        ref={btnRef}
        type="button"
        className="btn btn-sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {label}
      </button>
      {open &&
        createPortal(
          <div ref={listRef} className="menu-list menu-list-portal" role="menu" style={pos}>
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                className={it.danger ? "danger" : ""}
                title={it.hint}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  btnRef.current?.focus({ preventScroll: true });
                  it.onSelect();
                }}
              >
                {it.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
