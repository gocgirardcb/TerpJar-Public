import { useEffect, useState } from "react";
import { api } from "../api/client";
import { t, tx } from "../i18n";

interface PairingGateProps {
  tailscaleUser: string | null;
  onPaired: () => void;
}

function formatCodeInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

export function PairingGate({ tailscaleUser, onPaired }: PairingGateProps) {
  const [code, setCode] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-detect `#pair=123456` (preferred fragment) or legacy `?pair=` from scanned QR code
  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const searchParams = new URLSearchParams(window.location.search);
    const qrCode = hashParams.get("pair") || searchParams.get("pair");
    if (qrCode) {
      const formatted = formatCodeInput(qrCode);
      setCode(formatted);
      // Clean sensitive single-use code out of URL bar immediately
      window.history.replaceState({}, document.title, window.location.pathname);
      if (formatted.length === 6) {
        setBusy(true);
        api
          .pairDevice(formatted)
          .then(() => onPaired())
          .catch((e) => setError(e instanceof Error ? e.message : t("Pairing failed.")))
          .finally(() => setBusy(false));
      }
    }
  }, [onPaired]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) {
      setError(t("Enter the 6-digit pairing code from your PC."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.pairDevice(code, label.trim() || undefined);
      onPaired();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Pairing failed."));
    } finally {
      setBusy(false);
    }
  }

  const ready = code.length === 6;

  return (
    <main className="gate">
      <div className="gate-card">
        <div className="gate-brand">
          <img src="./icon.svg" alt="" width={28} height={28} />
          <span>TerpJar</span>
          <span className="gate-kicker">{t("Phone access")}</span>
        </div>

        <h1>{t("Pair this phone")}</h1>
        <p className="gate-lede">
          {t("Your stash lives on your computer. Pairing lets this phone read and log to it over Tailscale.")}
        </p>

        <ol className="gate-steps">
          <li>
            {tx("On the computer, open {where}.", {
              where: (
                <b>
                  {t("Settings")} → {t("Phone access")}
                </b>
              ),
            })}
          </li>
          <li>
            {tx("Choose {button}, or scan its QR code with this phone's camera.", {
              button: <b>{t("Show pairing code")}</b>,
            })}
          </li>
          <li>{t("Type the 6-digit code below. It works once and expires after five minutes.")}</li>
        </ol>

        <form onSubmit={handleSubmit} className="gate-form" noValidate>
          <label className="fld-label" htmlFor="pair-code">
            {t("Pairing code")}
          </label>
          <input
            id="pair-code"
            className="input gate-code"
            placeholder="123456"
            value={code}
            onChange={(e) => {
              setCode(formatCodeInput(e.target.value));
              setError(null);
            }}
            autoComplete="one-time-code"
            autoCorrect="off"
            spellCheck={false}
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
          />

          <label className="fld-label" htmlFor="pair-label">
            {t("Name this device")} <span className="fld-hint">{t("optional")}</span>
          </label>
          <input
            id="pair-label"
            className="input"
            placeholder={t("e.g. Pixel 9, kitchen iPad")}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={50}
          />

          {error && (
            <p className="gate-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="btn btn-primary gate-submit" disabled={busy || !ready}>
            {busy ? t("Checking the code…") : t("Pair this phone")}
          </button>
        </form>

        {tailscaleUser && (
          <p className="gate-foot">
            {tx("Connected through Tailscale as {user}", { user: <b>{tailscaleUser}</b> })}
          </p>
        )}
      </div>
    </main>
  );
}
