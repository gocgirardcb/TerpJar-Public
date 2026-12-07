import { useEffect, useRef } from "react";
import type { Batch, StashPools } from "../types/domain";
import { batchTitle, formatAmount } from "../types/domain";

export type NavTab = "dashboard" | "stash" | "strains" | "terpenes" | "analytics" | "settings";

const NAV_ITEMS: { id: NavTab; label: string; short: string }[] = [
  { id: "dashboard", label: "Today", short: "Today" },
  { id: "stash", label: "Jars", short: "Jars" },
  { id: "strains", label: "Library", short: "Library" },
  { id: "terpenes", label: "Terpenes", short: "Terps" },
  { id: "analytics", label: "Insights", short: "Insights" },
  { id: "settings", label: "Settings", short: "Settings" },
];

interface ShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onHoverTab?: (tab: NavTab) => void;
  onHoverNewBatch?: () => void;
  resolvedMode: "light" | "dark";
  onToggleMode: () => void;
  onOpenNewBatch: () => void;
  pinnedBatch: Batch | null;
  pools: StashPools;
  hotkey: string;
  isDesktop: boolean;
  tailscaleEnabled: boolean;
  children: React.ReactNode;
}

function isTypingTarget(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export function Shell({
  activeTab,
  onSelectTab,
  onHoverTab,
  onHoverNewBatch,
  resolvedMode,
  onToggleMode,
  onOpenNewBatch,
  pinnedBatch,
  pools,
  hotkey,
  isDesktop,
  tailscaleEnabled,
  children,
}: ShellProps) {
  const mainViewportRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mainViewportRef.current?.scrollTo({ top: 0 });
  }, [activeTab]);

  // Number keys 1-6 jump between sections (shown next to each nav item).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector(".modal-backdrop, .menu-list")) return;
      const idx = Number(e.key) - 1;
      if (Number.isInteger(idx) && idx >= 0 && idx < NAV_ITEMS.length) {
        onSelectTab(NAV_ITEMS[idx].id);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSelectTab]);

  const flower = pools.flower;
  const conc = pools.concentrate;
  const hasFlower = flower.remaining_amount > 0 || flower.active_batch_count > 0;
  const hasConc = conc.remaining_amount > 0 || conc.active_batch_count > 0;

  return (
    <div className="app-shell">
      <aside className="rail" aria-label="Primary navigation">
        <div className="rail-brand">
          <b>TerpJar</b>
          <small>{isDesktop ? "Connoisseur journal" : "Remote · Tailscale"}</small>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={onOpenNewBatch}
          onMouseEnter={onHoverNewBatch}
          onFocus={onHoverNewBatch}
        >
          Log a new buy
        </button>

        <nav className="rail-nav">
          {NAV_ITEMS.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={activeTab === item.id ? "on" : ""}
              aria-current={activeTab === item.id ? "page" : undefined}
              onClick={() => onSelectTab(item.id)}
              onMouseEnter={() => onHoverTab?.(item.id)}
              onFocus={() => onHoverTab?.(item.id)}
            >
              {item.label}
              <span className="k">{i + 1}</span>
            </button>
          ))}
        </nav>

        <div className="rail-foot">
          {hasFlower && (
            <>
              <div className="lbl">Flower stash</div>
              <div className="row">
                <span>
                  {flower.active_batch_count} {flower.active_batch_count === 1 ? "jar" : "jars"}
                </span>
                <span className="num">{flower.remaining_amount.toFixed(2)} g</span>
              </div>
            </>
          )}
          {hasConc && (
            <div className="row">
              <span>Concentrate</span>
              <span className="num">{conc.remaining_amount.toFixed(2)} g</span>
            </div>
          )}
          {!hasFlower && !hasConc && pinnedBatch && (
            <div className="row">
              <span>{batchTitle(pinnedBatch)}</span>
              <span className="num">
                {formatAmount(pinnedBatch.remaining_amount, pinnedBatch.unit, pinnedBatch.pieces_remaining)}
              </span>
            </div>
          )}
          {isDesktop && hotkey && (
            <div className="row">
              <span>Hotkey</span>
              <span className="num">{hotkey}</span>
            </div>
          )}
          {isDesktop && tailscaleEnabled && (
            <div className="row">
              <span>Phone</span>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "0 6px", border: 0 }}
                onClick={() => onSelectTab("settings")}
              >
                Tailscale on
              </button>
            </div>
          )}
          <div className="rail-mode">
            <button type="button" className="btn btn-sm" onClick={onToggleMode}>
              {resolvedMode === "dark" ? "Light mode" : "Dark mode"}
            </button>
          </div>
        </div>
      </aside>

      <main ref={mainViewportRef} className="main-viewport">
        <div className="main-container">{children}</div>
      </main>

      <nav
        className="mobile-dock"
        aria-label="Sections"
        style={{ gridTemplateColumns: `repeat(${NAV_ITEMS.length + 1}, minmax(0, 1fr))` }}
      >
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activeTab === item.id ? "on" : ""}
            aria-current={activeTab === item.id ? "page" : undefined}
            style={{ minHeight: 44 }}
            onClick={() => onSelectTab(item.id)}
            onTouchStart={() => onHoverTab?.(item.id)}
          >
            {item.short}
          </button>
        ))}
        <button
          type="button"
          className="mobile-dock-mode"
          onClick={onToggleMode}
          aria-label={resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={resolvedMode === "dark" ? "Light mode" : "Dark mode"}
          style={{
            minHeight: 44,
            minWidth: 44,
            display: "inline-flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 2,
            borderLeft: "1px solid var(--line-soft)",
            fontSize: 10.5,
            lineHeight: 1.1,
          }}
        >
          {resolvedMode === "dark" ? (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          )}
          <span>{resolvedMode === "dark" ? "Light" : "Dark"}</span>
        </button>
      </nav>
    </div>
  );
}
