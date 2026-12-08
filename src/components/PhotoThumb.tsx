import { useState } from "react";
import { api, getPhotoUrl } from "../api/client";
import { t } from "../i18n";

interface PhotoThumbProps {
  filename: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  onClick?: () => void;
  eager?: boolean;
  variant?: "thumb" | "full";
}

export function PhotoThumb({
  filename,
  alt = t("Bud photo"),
  className,
  style,
  onClick,
  eager = false,
  variant = "thumb",
}: PhotoThumbProps) {
  const [fallbackState, setFallbackState] = useState<{
    key: string;
    src: string | null;
    failed: boolean;
  } | null>(null);

  const key = `${variant}:${filename}`;
  const activeFallback = fallbackState?.key === key ? fallbackState : null;
  const primarySrc = getPhotoUrl(filename, variant);
  const src = activeFallback ? activeFallback.src : primarySrc;

  function handleError() {
    if (!activeFallback && api.isDesktop() && filename) {
      // If a stale tray Electron process without terpjar-photo:// is still running, fall back once via IPC
      setFallbackState({ key, src: null, failed: false });
      api
        .getPhotoDataUrl(filename)
        .then((dataUrl) => {
          setFallbackState({ key, src: dataUrl, failed: false });
        })
        .catch(() => {
          setFallbackState({ key, src: null, failed: true });
        });
      return;
    }
    setFallbackState({ key, src: null, failed: true });
  }

  if (!src || activeFallback?.failed) {
    return (
      <div
        className={className}
        style={{
          background: "var(--fill)",
          border: "1px solid var(--line)",
          ...style,
        }}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      style={{ objectFit: "cover", ...style }}
      onClick={onClick}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      onError={handleError}
    />
  );
}
