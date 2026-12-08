import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { t } from "../i18n";

interface DialogProps {
  title: ReactNode;
  kicker?: ReactNode;
  subtitle?: ReactNode;
  size?: "sm" | "md" | "lg";
  /** Optional right-hand column on wide screens (e.g. a live preview). */
  aside?: ReactNode;
  footer?: ReactNode;
  /** Renders the body and footer inside a form; Ctrl/Cmd+Enter submits it. */
  onSubmit?: (e: FormEvent) => void;
  /** Return true when there are edits worth confirming before closing. */
  isDirty?: () => boolean;
  dirtyMessage?: string;
  onClose: () => void;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const openDialogStack: symbol[] = [];
const stackListeners = new Set<() => void>();

/**
 * One frame for every dialog: Escape and backdrop close (asking first when
 * there are edits), focus stays inside while open and returns afterwards.
 */
export function Dialog({
  title,
  kicker,
  subtitle,
  size = "md",
  aside,
  footer,
  onSubmit,
  isDirty,
  dirtyMessage = t("Discard your changes?"),
  onClose,
  children,
}: DialogProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const downOnBackdrop = useRef(false);
  const idRef = useRef<symbol | null>(null);
  if (idRef.current === null) idRef.current = Symbol("dialog");
  const [stackIndex, setStackIndex] = useState(() => openDialogStack.length);

  // Keep the latest callbacks without re-running the focus effect
  const closeRef = useRef<() => void>(() => {});
  closeRef.current = () => {
    if (isDirty?.() && !window.confirm(dirtyMessage)) return;
    onClose();
  };

  useEffect(() => {
    const id = idRef.current!;
    openDialogStack.push(id);
    const syncIndex = () => {
      const idx = openDialogStack.indexOf(id);
      if (idx !== -1) setStackIndex(idx);
    };
    stackListeners.add(syncIndex);
    for (const listener of stackListeners) listener();

    const previous = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;
    // First field if there is one, otherwise the sheet itself
    const first = sheet?.querySelector<HTMLElement>(
      ".dlg-body input:not([disabled]):not([type=hidden]), .dlg-body select:not([disabled]), .dlg-body textarea:not([disabled])",
    );
    (first ?? sheet)?.focus({ preventScroll: true });

    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented) return;
      if (openDialogStack[openDialogStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && formRef.current) {
        e.preventDefault();
        formRef.current.requestSubmit();
        return;
      }
      if (e.key === "Tab" && sheet) {
        const items = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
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
      stackListeners.delete(syncIndex);
      const idx = openDialogStack.indexOf(id);
      if (idx !== -1) openDialogStack.splice(idx, 1);
      for (const listener of stackListeners) listener();
      window.removeEventListener("keydown", onKey);
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  const head = (
    <header className="dlg-head">
      <div className="dlg-titles">
        {kicker && <div className="dlg-kicker">{kicker}</div>}
        <h2 id={titleId}>{title}</h2>
        {subtitle && <p className="dlg-sub">{subtitle}</p>}
      </div>
      <button type="button" className="dlg-close" onClick={() => closeRef.current()} aria-label={t("Close")}>
        <span aria-hidden="true">×</span>
      </button>
    </header>
  );

  const content = (
    <>
      <div className={`dlg-main ${aside ? "has-aside" : ""}`}>
        <div className="dlg-body">{children}</div>
        {aside && <aside className="dlg-aside">{aside}</aside>}
      </div>
      {footer && <footer className="dlg-foot">{footer}</footer>}
    </>
  );

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 60 + stackIndex * 10 }}
      onMouseDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onMouseUp={(e) => {
        // Only a click that starts and ends on the backdrop closes (not a text drag)
        if (downOnBackdrop.current && e.target === e.currentTarget) closeRef.current();
        downOnBackdrop.current = false;
      }}
    >
      <div
        ref={sheetRef}
        className={`dlg dlg-${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {head}
        {onSubmit ? (
          <form ref={formRef} className="dlg-form" onSubmit={onSubmit} noValidate>
            {content}
          </form>
        ) : (
          content
        )}
      </div>
    </div>
  );
}

/** A numbered form section: "01 Strain". */
export function DlgSection({
  n,
  title,
  action,
  children,
}: {
  n?: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="dlg-sec">
      <div className="dlg-sec-h">
        <h3>
          {n && <span className="dlg-n num">{n}</span>}
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  wide,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  htmlFor?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`fld ${wide ? "wide" : ""}`}>
      <label className="fld-label" htmlFor={htmlFor}>
        {label}
        {hint && <span className="fld-hint">{hint}</span>}
      </label>
      {children}
    </div>
  );
}
