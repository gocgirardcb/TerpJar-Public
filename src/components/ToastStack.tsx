import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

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

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-item glass-chrome">
          {t.kind === "success" && (
            <CheckCircle2 size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
          )}
          {t.kind === "error" && (
            <AlertCircle size={16} style={{ color: "var(--danger)", flexShrink: 0 }} />
          )}
          {t.kind === "info" && (
            <Info size={16} style={{ color: "var(--ink-secondary)", flexShrink: 0 }} />
          )}
          <span style={{ flex: 1, lineHeight: 1.35 }}>{t.text}</span>
          {t.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                t.action!.run();
                onDismiss(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            style={{
              border: "none",
              background: "transparent",
              color: "var(--ink-tertiary)",
              cursor: "pointer",
              padding: 2,
              display: "grid",
            }}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
