import { useState } from "react";
import type { CalibrationResult } from "../types/domain";
import { formatMethodLabel } from "../types/domain";
import { Dialog } from "./Dialog";

interface CalibrateModalProps {
  result: CalibrationResult;
  onClose: () => void;
  onApply: (method: string, newDose: number) => Promise<void>;
}

export function CalibrateModal({ result, onClose, onApply }: CalibrateModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const methodName = formatMethodLabel(result.primary_method);
  const measured = result.computed_avg_dose;
  const previous = result.previous_default_dose;
  const change = measured != null && previous > 0 ? Math.round(((measured - previous) / previous) * 100) : null;

  async function handleApply() {
    if (measured == null) return;
    setBusy(true);
    setError(null);
    try {
      await onApply(result.primary_method, measured);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the default.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker="Jar finished"
      title={result.strain_name}
      subtitle="Marked empty. Here is what it says about your real dose."
      onClose={onClose}
      footer={
        <>
          {error && (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          )}
          <button type="button" className={`btn ${measured == null ? "btn-primary" : ""}`} onClick={onClose}>
            {measured == null ? "Done" : "Keep current default"}
          </button>
          {measured != null && (
            <button type="button" className="btn btn-primary" onClick={handleApply} disabled={busy}>
              {busy ? "Updating…" : `Use ${measured} ${result.unit}`}
            </button>
          )}
        </>
      }
    >
      <dl className="calib">
        <div>
          <dt>Logged</dt>
          <dd className="num">{result.total_hits}</dd>
          <span>
            {result.total_hits === 1 ? "hit" : "hits"} from {result.initial_amount} {result.unit}
          </span>
        </div>
        <div>
          <dt>Default</dt>
          <dd className="num">
            {previous}
            <small>{result.unit}</small>
          </dd>
          <span>what you assumed a hit</span>
        </div>
        <div className="calib-new">
          <dt>Measured</dt>
          <dd className="num">
            {measured ?? "—"}
            {measured != null && <small>{result.unit}</small>}
          </dd>
          <span className="num">
            {measured == null
              ? "no hits logged"
              : change == null
                ? "first baseline"
                : change === 0
                  ? "spot on"
                  : `${change > 0 ? "+" : "−"}${Math.abs(change)}% vs default`}
          </span>
        </div>
      </dl>

      {measured != null ? (
        <p className="dlg-prose">
          Your average <b>{methodName.toLowerCase()}</b> from this jar was{" "}
          <b className="num">
            {measured} {result.unit}
          </b>
          . Using it as the default makes stash estimates and the runway forecast closer to how you actually smoke.
        </p>
      ) : (
        <p className="dlg-prose">No hits were logged against this jar, so your default doses stay as they are.</p>
      )}
    </Dialog>
  );
}
