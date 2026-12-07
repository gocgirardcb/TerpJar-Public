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

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast-item" data-kind={t.kind}>
          <span className="toast-icon" aria-hidden="true">
            {t.kind === "success" && <CheckCircle2 size={15} />}
            {t.kind === "error" && <AlertCircle size={15} />}
            {t.kind === "info" && <Info size={15} />}
          </span>
          <span className="toast-text">{t.text}</span>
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
            className="toast-close"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
