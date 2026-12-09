import { createContext, useContext, useMemo } from "react";
import type { TerpeneEntry } from "../types/domain";
import { BUILTIN_CLOCK_TERPENES, CLOCK_FAMILIES, CORE_TERPENES, TERPENE_INFO, canonicalTerpeneName, familyColor } from "../types/domain";
import { NAMED_LEN, jarClock, type ClockModel, type Spoke } from "../clock";
import type { NoseMark } from "../nose";
import { usePrefs } from "../prefs";
import { t } from "../i18n";

// Every terpene with a --terp-<name> colour in the stylesheet
const COLOURED = new Set<string>([...CORE_TERPENES, ...BUILTIN_CLOCK_TERPENES, "Valencene", "Guaiol", "Eucalyptol"]);

/** Whether a terpene has a colour of its own rather than its smell family's. */
export function hasOwnTerpColor(name: string): boolean {
  return COLOURED.has(canonicalTerpeneName(name));
}

/**
 * CSS colour for a terpene: its own where the app has one, its smell family's
 * for the rest, and a neutral for one the app has no notes on.
 */
export function terpColorVar(name: string, colorOn?: boolean): string {
  const off =
    colorOn !== undefined
      ? !colorOn
      : typeof document !== "undefined" && document.documentElement.getAttribute("data-fp-color") === "off";
  if (off) {
    return "var(--terp-other)";
  }
  const key = canonicalTerpeneName(name);
  if (COLOURED.has(key)) return `var(--terp-${key.toLowerCase()})`;
  return familyColor(TERPENE_INFO[key]?.family);
}

/** Cartesian coordinates at angle `deg` (clockwise from 12 o'clock) and radius `r`. */
export function polar(cx: number, cy: number, deg: number, r: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
}

/** An arc of a circle as an SVG path, angles in degrees clockwise from 12 o'clock. */
export function arcPath(cx: number, cy: number, r: number, fromDeg: number, toDeg: number): string {
  const [x0, y0] = polar(cx, cy, fromDeg, r);
  const [x1, y1] = polar(cx, cy, toDeg, r);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)}A${r} ${r} 0 ${toDeg - fromDeg > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
}

/** Shared dial geometry for a given dial diameter. */
export function clockGeometry(size: number, opts?: { hasInnerRing?: boolean }) {
  const r1 = size / 2 - 1.5;
  const coreR = Math.max(3.5, size * 0.1);
  const r0 = coreR + (opts?.hasInnerRing ? Math.max(9, size * 0.055) : Math.max(1.5, size * 0.035));
  const innerRingR = (coreR + r0) / 2;
  const ringR = r0 + (r1 - r0) * NAMED_LEN;
  const sw = size < 36 ? 1.75 : size < 60 ? 2.25 : size < 140 ? 3 : 5;
  return { r1, coreR, r0, innerRingR, ringR, sw };
}

export interface ClockCoreSlicesProps {
  core: ClockModel["core"];
  cx: number;
  cy: number;
  coreR: number;
  sliceStroke?: number;
  colorOn?: boolean;
  /** The clock's spokes, to tell a terpene with a percentage from one only named as dominant. */
  spokes?: Spoke[];
}

/**
 * Tooltip for one centre slice. Slices come largest first, so a measured terpene gets
 * its rank. One the label only names as dominant, with no percentage, has no rank to give.
 */
function sliceTip(name: string, rank: number, named: boolean): string {
  const vars = { name: t(name) };
  if (named) return t("Dominant terpene: {name}", vars);
  return rank === 0 ? t("Top terpene: {name}", vars) : rank === 1 ? t("2nd terpene: {name}", vars) : t("3rd terpene: {name}", vars);
}

/** Pie-slice centre shared by TerpFingerprint and the Terpenes library dial. */
export function ClockCoreSlices({
  core,
  cx,
  cy,
  coreR,
  sliceStroke = 1,
  colorOn,
  spokes,
}: ClockCoreSlicesProps) {
  const { fingerprintColor } = usePrefs();
  const useColor = colorOn ?? fingerprintColor;
  const tip = (name: string, rank: number) =>
    sliceTip(name, rank, spokes?.some((s) => s.name === name && s.kind === "named") ?? false);

  if (core.length === 0) {
    return <circle cx={cx} cy={cy} r={coreR} fill="none" stroke="var(--line)" />;
  }
  if (core.length === 1) {
    return (
      <circle className="fp-core" cx={cx} cy={cy} r={coreR} fill={terpColorVar(core[0].name, useColor)}>
        <title>{tip(core[0].name, 0)}</title>
      </circle>
    );
  }

  const tot = core.reduce((a, c) => a + c.w, 0);
  let from = 0;
  return (
    <>
      {core.map((c, rank) => {
        const rawSweep = tot > 0 ? (c.w / tot) * 360 : 0;
        if (rawSweep >= 359.8) {
          from += rawSweep;
          return (
            <circle
              key={c.name}
              className="fp-core"
              cx={cx}
              cy={cy}
              r={coreR}
              fill={terpColorVar(c.name, useColor)}
            >
              <title>{tip(c.name, rank)}</title>
            </circle>
          );
        }
        const to = from + rawSweep;
        const [x0, y0] = polar(cx, cy, from, coreR);
        const [x1, y1] = polar(cx, cy, to, coreR);
        const large = to - from > 180 ? 1 : 0;
        const d = `M${cx} ${cy}L${x0.toFixed(2)} ${y0.toFixed(2)}A${coreR} ${coreR} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z`;
        from = to;
        return (
          <path
            key={c.name}
            className="fp-core"
            d={d}
            fill={terpColorVar(c.name, useColor)}
            stroke="var(--bg)"
            strokeWidth={sliceStroke}
          >
            <title>{tip(c.name, rank)}</title>
          </path>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */

/** What the detail popup needs to know about the fingerprint that was clicked. */
export interface FingerprintDetail {
  title: string;
  subtitle?: string;
  terpenes: TerpeneEntry[];
  model?: ClockModel;
  weight?: boolean;
  totalTerpsPct?: number | null;
  strainId?: string;
  /** The one jar this fingerprint belongs to; absent on a strain average or roll-up. */
  batchId?: string;
  /** Library page averages, so the popup can say so. */
  averagedOver?: number;
}

/** Set by App: opens the fingerprint detail popup. Absent means the glyph isn't clickable. */
export const FingerprintContext = createContext<((detail: FingerprintDetail) => void) | null>(null);

interface TerpFingerprintProps {
  terpenes?: TerpeneEntry[];
  model?: ClockModel;
  size?: number;
  /** Spoke names and percentages around the rim, plus smell-family arcs. */
  labels?: boolean;
  /** Roll-ups: spoke thickness scales by how many members list each terpene. */
  weight?: boolean;
  /** Aroma marks around the rim or around the centre. */
  nose?: NoseMark[];
  /** Makes the glyph a button that opens the detail popup. */
  detail?: Omit<FingerprintDetail, "terpenes">;
}

function oxfordList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return t("{list} and {last}", { list: items.slice(0, -1).join(", "), last: items[items.length - 1] });
}

function dialAriaLabel(model: ClockModel, nose?: NoseMark[]): string {
  const lit = [...model.spokes, ...model.off].filter((s) => s.kind !== "none");
  let base: string;
  if (lit.length === 0) {
    base = t("No terpene data");
  } else if (!model.total && lit.every((s) => s.kind === "named")) {
    base = t("Terpene clock: {list} named as dominant, no percentages", { list: oxfordList(lit.map((s) => t(s.name))) });
  } else {
    const parts = lit.map((s) =>
      s.kind === "measured"
        ? t("{name} {pct}%", { name: t(s.name), pct: (s.pct ?? 0).toFixed(2) })
        : t("{name} (dominant, no %)", { name: t(s.name) }),
    );
    base = t("Terpene clock: {list}", { list: parts.join(", ") });
  }
  if (nose && nose.length > 0) {
    base = t("{summary}. You noted: {words}", { summary: base, words: nose.map((m) => t(m.word)).join(", ") });
  }
  return base;
}

function spokeSubline(sp: Spoke, total?: number): string {
  if (sp.kind === "none") return "—";
  if (total) {
    const share = t("{count} of {total}", { count: sp.over ?? 0, total });
    return `${sp.kind === "measured" ? t("avg {pct}%", { pct: (sp.pct ?? 0).toFixed(2) }) : t("no %")} · ${share}`;
  }
  return sp.kind === "measured" ? `${(sp.pct ?? 0).toFixed(2)}%` : t("dominant, no %");
}

export function TerpFingerprint({
  terpenes = [],
  model,
  size = 44,
  labels = false,
  weight = false,
  nose,
  detail,
}: TerpFingerprintProps) {
  const open = useContext(FingerprintContext);
  const { fingerprintColor } = usePrefs();
  const m = useMemo(() => model ?? jarClock(terpenes), [model, terpenes]);

  const onClockNose = (nose ?? []).filter((n): n is NoseMark & { angle: number } => typeof n.angle === "number");
  const offClockNose = (nose ?? []).filter((n) => n.angle === null);
  const hasInnerRing = offClockNose.length > 0;
  const hasOuterNose = onClockNose.length > 0;

  const padX = labels ? (size >= 160 ? 128 : 148) : 0;
  const padY = labels ? 56 : 0;
  const w = size + padX * 2;
  const h = size + padY * 2;
  const cx = w / 2;
  const cy = h / 2;
  const { r1, coreR, r0, innerRingR, ringR, sw } = clockGeometry(size, { hasInnerRing });

  const noseByDeg = new Map<number, string[]>();
  for (const n of onClockNose) {
    const list = noseByDeg.get(n.angle) ?? [];
    list.push(n.word);
    noseByDeg.set(n.angle, list);
  }

  const label = dialAriaLabel(m, nose);
  const sliceStroke = size < 60 ? 0.5 : 1;

  const svg = (
    <svg
      className={`fp${labels ? " fp-labeled" : ""}${size >= 160 ? " fp-lg" : ""}`}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={label}
    >
      <circle cx={cx} cy={cy} r={r1} fill="none" stroke="var(--line)" />
      {size >= 80 && (
        <circle cx={cx} cy={cy} r={ringR} fill="none" stroke="var(--line)" strokeDasharray="2 4" />
      )}
      {labels &&
        CLOCK_FAMILIES.map((f) => (
          <path
            key={f.from}
            d={arcPath(cx, cy, r1 + 5, f.from * 30 - 10, f.to * 30 + 10)}
            fill="none"
            stroke={f.color}
            strokeWidth={3}
          >
            <title>{t(f.label)}</title>
          </path>
        ))}

      {m.spokes.map((sp, i) => {
        const deg = i * 30;
        const [x0, y0] = polar(cx, cy, deg, r0);
        const on = sp.kind !== "none";
        const color = terpColorVar(sp.name, fingerprintColor);
        const k = weight && m.total && on ? sw * (0.45 + 1.1 * ((sp.over ?? 0) / m.total)) : sw;
        const labelR = r1 + (hasOuterNose ? 22 : 18);
        const [lx, ly] = labels ? polar(cx, cy, deg, labelR) : [0, 0];
        const side = Math.sin((deg * Math.PI) / 180);
        const up = Math.cos((deg * Math.PI) / 180);
        const anchor = Math.abs(side) < 0.3 ? "middle" : side > 0 ? "start" : "end";
        const dy = up > 0.9 ? -10 : up < -0.9 ? 12 : 0;

        let spokeEl: React.ReactNode = null;
        if (!on) {
          if (size >= 80) {
            const [x1, y1] = polar(cx, cy, deg, r0 + 4);
            spokeEl = <line x1={x0} y1={y0} x2={x1} y2={y1} stroke="var(--line)" strokeWidth={1} />;
          }
        } else if (sp.kind === "measured") {
          const [x1, y1] = polar(cx, cy, deg, r0 + (r1 - r0) * sp.len);
          spokeEl = <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={color} strokeWidth={k} strokeLinecap="butt" />;
        } else {
          const [x1, y1] = polar(cx, cy, deg, ringR);
          spokeEl = (
            <line
              x1={x0}
              y1={y0}
              x2={x1}
              y2={y1}
              stroke={color}
              strokeWidth={Math.max(1.25, k * 0.45)}
              strokeLinecap="round"
            />
          );
        }

        return (
          <g key={sp.name}>
            {spokeEl}
            {labels && (
              <text
                className={`fp-label ${on ? "on" : ""}`}
                x={lx}
                y={ly + dy}
                textAnchor={anchor}
                dominantBaseline="middle"
              >
                <tspan x={lx} dy="-0.45em">
                  {t(sp.name)}
                </tspan>
                <tspan className="fp-label-pct" x={lx} dy="1.15em">
                  {spokeSubline(sp, m.total)}
                </tspan>
              </text>
            )}
          </g>
        );
      })}

      {[...noseByDeg.entries()].map(([deg, words]) => (
        <path
          key={deg}
          d={arcPath(cx, cy, r1 + 11.5, deg - 9, deg + 9)}
          fill="none"
          stroke="var(--ink)"
          strokeWidth={4}
        >
          <title>{words.map((w) => t(w)).join(", ")}</title>
        </path>
      ))}
      {hasInnerRing && (
        <circle cx={cx} cy={cy} r={innerRingR} fill="none" stroke="var(--ink)" strokeWidth={2.5}>
          <title>{offClockNose.map((n) => t(n.word)).join(", ")}</title>
        </circle>
      )}

      <ClockCoreSlices
        core={m.core}
        cx={cx}
        cy={cy}
        coreR={coreR}
        sliceStroke={sliceStroke}
        colorOn={fingerprintColor}
        spokes={[...m.spokes, ...m.off]}
      />
    </svg>
  );

  if (!detail || !open) return svg;

  return (
    <button
      type="button"
      className="fp-btn"
      aria-label={t("Terpene fingerprint for {name}: open the breakdown", { name: detail.title })}
      title={t("Open the terpene breakdown")}
      onClick={(e) => {
        // Cards underneath have their own click (tagging a jar on Today)
        e.stopPropagation();
        open({
          ...detail,
          terpenes,
          model: detail.model ?? model,
          weight: detail.weight ?? weight,
        });
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") e.stopPropagation();
      }}
    >
      {svg}
    </button>
  );
}
