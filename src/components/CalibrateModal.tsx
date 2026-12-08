import { useState } from "react";
import type { AppSettings, CalibrationResult } from "../types/domain";
import { formatMethodLabel, unitForMethod } from "../types/domain";
import { Dialog } from "./Dialog";
import { t, tn, tx } from "../i18n";

interface CalibrateModalProps {
  result: CalibrationResult;
  onClose: () => void;
  onApply: (method: string, newDose: number, unit: string) => Promise<void>;
  settings?: AppSettings | null;
}

export function CalibrateModal({ result, onClose, onApply, settings }: CalibrateModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const methodName = formatMethodLabel(result.primary_method);
  const measured = result.computed_avg_dose;
  const previous = result.previous_default_dose;
  // A method's default dose has one fixed unit. A jar measured in another unit (a tincture
  // bought in mg, logged with the mL "tincture" method) cannot be compared or applied.
  const methodUnit = unitForMethod(result.primary_method, settings);
  const sameUnit = methodUnit === result.unit;
  const change =
    sameUnit && measured != null && previous > 0 ? Math.round(((measured - previous) / previous) * 100) : null;

  async function handleApply() {
    if (measured == null) return;
    setBusy(true);
    setError(null);
    try {
      await onApply(result.primary_method, measured, result.unit);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not update the default."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      size="sm"
      kicker={t("Jar finished")}
      title={result.strain_name}
      subtitle={t("Marked empty. Here is what it says about your real dose.")}
      onClose={onClose}
      footer={
        <>
          {error && (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          )}
          <button
            type="button"
            className={`btn ${measured == null || !sameUnit ? "btn-primary" : ""}`}
            onClick={onClose}
          >
            {measured == null || !sameUnit ? t("Done") : t("Keep current default")}
          </button>
          {measured != null && sameUnit && (
            <button type="button" className="btn btn-primary" onClick={handleApply} disabled={busy}>
              {busy ? t("Updating…") : t("Use {amount} {unit}", { amount: measured, unit: result.unit })}
            </button>
          )}
        </>
      }
    >
      <dl className="calib">
        <div>
          <dt>{t("Logged")}</dt>
          <dd className="num">{result.total_hits}</dd>
          <span>
            {tn(result.total_hits, "hit from {amount} {unit}", "hits from {amount} {unit}", {
              amount: result.initial_amount,
              unit: result.unit,
            })}
          </span>
        </div>
        <div>
          <dt>{t("Default")}</dt>
          <dd className="num">
            {previous}
            <small>{methodUnit}</small>
          </dd>
          <span>{t("what you assumed a hit")}</span>
        </div>
        <div className="calib-new">
          <dt>{t("Measured")}</dt>
          <dd className="num">
            {measured ?? "—"}
            {measured != null && <small>{result.unit}</small>}
          </dd>
          <span className="num">
            {measured == null
              ? t("no hits logged")
              : !sameUnit
                ? t("different unit")
                : change == null
                  ? t("first baseline")
                : change === 0
                  ? t("spot on")
                  : t("{change}% vs default", { change: `${change > 0 ? "+" : "−"}${Math.abs(change)}` })}
          </span>
        </div>
      </dl>

      {measured != null ? (
        <p className="dlg-prose">
          {tx("Your average {method} from this jar was {amount}.", {
            method: <b>{methodName.toLowerCase()}</b>,
            amount: (
              <b className="num">
                {measured} {result.unit}
              </b>
            ),
          })}{" "}
          {sameUnit
            ? t(
                "Using it as the default makes stash estimates and the runway forecast closer to how you actually smoke.",
              )
            : t(
                "The {method} default is set in {unit}, so this figure can't replace it. Change it by hand in Settings if you want to.",
                { method: methodName.toLowerCase(), unit: methodUnit },
              )}
        </p>
      ) : (
        <p className="dlg-prose">{t("No hits were logged against this jar, so your default doses stay as they are.")}</p>
      )}
    </Dialog>
  );
}
