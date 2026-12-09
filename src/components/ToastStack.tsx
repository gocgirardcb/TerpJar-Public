import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";
import { AlertCircle, CheckCircle2, Info, X } from "./Icons";

export interface ToastMessage {
  id: string;
  kind: "success" | "error" | "info";
  text: string;
  /** One follow-up the toast offers, such as "Rate the strain". */
  action?: { label: string; run: () => void };
}

interface ToastStackProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

function ToastItem({ toast, onDismiss }: { toast: ToastMessage; onDismiss: (id: string) => void }) {
  const [held, setHeld] = useState(false);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  // A toast that offers something stays long enough to be read and clicked
  const life = toast.action ? 9000 : 3800;

  // The clock stops while the pointer or keyboard focus is on the toast
  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dismissRef.current(toast.id), life);
    return () => window.clearTimeout(timer);
  }, [held, life, toast.id]);

  return (
    <div
      className="toast-item"
      data-kind={toast.kind}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
    >
      <span className="toast-icon" aria-hidden="true">
        {toast.kind === "success" && <CheckCircle2 size={15} />}
        {toast.kind === "error" && <AlertCircle size={15} />}
        {toast.kind === "info" && <Info size={15} />}
      </span>
      <span className="toast-text">{toast.text}</span>
      {toast.action && (
        <button
          type="button"
          className="toast-action"
          onClick={() => {
            toast.action!.run();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        className="toast-close"
        onClick={() => onDismiss(toast.id)}
        aria-label={t("Dismiss notification")}
      >
        <X size={14} />
      </button>
    </div>
  );
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
