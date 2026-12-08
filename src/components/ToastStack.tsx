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

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div key={toast.id} className="toast-item" data-kind={toast.kind}>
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
      ))}
    </div>
  );
}
