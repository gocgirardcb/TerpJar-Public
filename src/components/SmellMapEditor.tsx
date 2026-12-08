import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from "react";
import type { SaveSmellWordInput, SmellWord } from "../types/domain";
import { BUILTIN_SMELL_ANGLES, CLOCK_TERPENES } from "../types/domain";
import { t } from "../i18n";
import { Dialog } from "./Dialog";
import { polar, terpColorVar } from "./TerpFingerprint";

interface SmellMapEditorProps {
  smellWords: SmellWord[];
  onClose: () => void;
  onSave: (input: SaveSmellWordInput) => Promise<void>;
  onRemove: (name: string) => Promise<void>;
  onResetAll: () => Promise<void>;
}

interface WordItem {
  name: string;
  angle: number | null;
  custom: boolean;
  moved: boolean;
}

// Read at render time: the clock spokes can be rearranged
const positionOptions = (): { value: string; label: string; angle: number | null }[] => [
  ...Array.from({ length: 12 }, (_, i) => {
    const next = CLOCK_TERPENES[(i + 1) % 12];
    const deg = i * 30;
    return [
      { value: String(deg), label: t("At {terp}", { terp: t(CLOCK_TERPENES[i]) }), angle: deg },
      { value: String(deg + 15), label: t("Between {a} and {b}", { a: t(CLOCK_TERPENES[i]), b: t(next) }), angle: deg + 15 },
    ];
  }).flat(),
  { value: "", label: t("Off the clock"), angle: null },
];

// Dial viewBox geometry: ~300px rim diameter inside a generous stage so chips outside never clip
const DIAL_W = 580;
const DIAL_H = 490;
const CX = DIAL_W / 2;
const CY = DIAL_H / 2;
const R_RIM = 148;
const R_DOT = 136;
const R_CHIP_BASE = 178;
const R_CHIP_STEP = 28;

const BUILTIN_NAMES = Object.keys(BUILTIN_SMELL_ANGLES);
const BUILTIN_KEYS = new Set(BUILTIN_NAMES.map((k) => k.toLowerCase()));

interface DragState {
  name: string;
  pointerId: number;
  startX: number;
  startY: number;
  origAngle: number | null;
  targetAngle: number | null;
  moved: boolean;
}

export function SmellMapEditor({ smellWords, onClose, onSave, onRemove, onResetAll }: SmellMapEditorProps) {
  const [optimistic, setOptimistic] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const [newWord, setNewWord] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ from: string; value: string } | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  const smapRef = useRef<HTMLDivElement>(null);
  const dialRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef(new Map<string, HTMLButtonElement>());
  const saveSeq = useRef(new Map<string, number>());

  const words = useMemo<WordItem[]>(() => {
    const overrides = new Map<string, SmellWord>();
    for (const w of smellWords) overrides.set(w.name.toLowerCase(), w);

    const out: WordItem[] = BUILTIN_NAMES.map((name) => {
      const def = BUILTIN_SMELL_ANGLES[name];
      const ov = overrides.get(name.toLowerCase());
      const stored = ov ? ov.angle : def;
      const angle = Object.prototype.hasOwnProperty.call(optimistic, name) ? optimistic[name] : stored;
      return {
        name,
        angle,
        custom: false,
        moved: angle !== def,
      };
    });

    for (const w of smellWords) {
      if (BUILTIN_KEYS.has(w.name.toLowerCase())) continue;
      const angle = Object.prototype.hasOwnProperty.call(optimistic, w.name) ? optimistic[w.name] : w.angle;
      out.push({
        name: w.name,
        angle,
        custom: true,
        moved: false,
      });
    }
    return out;
  }, [smellWords, optimistic]);

  const hasMovedBuiltins = words.some((w) => !w.custom && w.moved);

  function slotList(list: WordItem[]): { item: WordItem; angle: number; slotIndex: number }[] {
    const byAngle = new Map<number, WordItem[]>();
    for (const item of list) {
      const a = drag && drag.moved && drag.name === item.name ? drag.targetAngle : item.angle;
      if (a == null) continue;
      const group = byAngle.get(a) ?? [];
      group.push(item);
      byAngle.set(a, group);
    }
    const placed: { item: WordItem; angle: number; slotIndex: number }[] = [];
    for (const [angle, group] of byAngle) {
      group.forEach((item, slotIndex) => placed.push({ item, angle, slotIndex }));
    }
    return placed;
  }

  const placedChips = slotList(words);
  const trayChips = words.filter((w) => {
    const effectiveAngle = drag && drag.moved && drag.name === w.name ? drag.targetAngle : w.angle;
    return effectiveAngle === null;
  });

  function isPointInTray(x: number, y: number): boolean {
    const r = trayRef.current?.getBoundingClientRect();
    if (!r) return false;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  function pointerToAngle(x: number, y: number): number | null {
    if (isPointInTray(x, y)) return null;
    const r = dialRef.current?.getBoundingClientRect();
    if (!r || r.width === 0) return null;
    const dcx = r.left + r.width / 2;
    const dcy = r.top + r.height / 2;
    let deg = (Math.atan2(y - dcy, x - dcx) * 180) / Math.PI + 90;
    deg = ((deg % 360) + 360) % 360;
    return (Math.round(deg / 15) * 15) % 360;
  }

  async function saveAngle(name: string, nextAngle: number | null, refocusChip = false) {
    const seq = (saveSeq.current.get(name) ?? 0) + 1;
    saveSeq.current.set(name, seq);
    setOptimistic((prev) => ({ ...prev, [name]: nextAngle }));
    try {
      await onSave({ name, original_name: name, angle: nextAngle });
      if (refocusChip) {
        window.requestAnimationFrame(() => chipRefs.current.get(name)?.focus());
      }
    } catch {
      // Error toast is surfaced by caller
    } finally {
      if (saveSeq.current.get(name) === seq) {
        setOptimistic((prev) => {
          if (!Object.prototype.hasOwnProperty.call(prev, name)) return prev;
          const copy = { ...prev };
          delete copy[name];
          return copy;
        });
      }
    }
  }

  function onChipPointerDown(w: WordItem, e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || busy) return;
    smapRef.current?.setPointerCapture(e.pointerId);
    setDrag({
      name: w.name,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origAngle: w.angle,
      targetAngle: w.angle,
      moved: false,
    });
  }

  function onSmapPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
    if (!drag.moved && dist < 4) return;
    const nextTarget = pointerToAngle(e.clientX, e.clientY);
    if (!drag.moved || drag.targetAngle !== nextTarget) {
      setDrag({ ...drag, moved: true, targetAngle: nextTarget });
    }
  }

  function onSmapPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (smapRef.current?.hasPointerCapture(e.pointerId)) {
      smapRef.current.releasePointerCapture(e.pointerId);
    }
    const { name, moved, origAngle, targetAngle } = drag;
    setDrag(null);
    if (moved && targetAngle !== origAngle) {
      void saveAngle(name, targetAngle, true);
    }
  }

  function onSmapPointerCancel(e: PointerEvent<HTMLDivElement>) {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (smapRef.current?.hasPointerCapture(e.pointerId)) {
      smapRef.current.releasePointerCapture(e.pointerId);
    }
    setDrag(null);
  }

  function onChipKeyDown(w: WordItem, e: KeyboardEvent<HTMLButtonElement>) {
    if (busy) return;
    if (w.angle !== null) {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        void saveAngle(w.name, (w.angle - 15 + 360) % 360);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        void saveAngle(w.name, (w.angle + 15) % 360);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        void saveAngle(w.name, null, true);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      void saveAngle(w.name, BUILTIN_SMELL_ANGLES[w.name] ?? 0, true);
    }
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = newWord.trim();
    if (!trimmed || busy) return;
    if (trimmed.length > 30) {
      setAddError(t("Use 30 characters or fewer."));
      return;
    }
    if (trimmed.includes(":")) {
      setAddError(t("A family name can't contain a colon. Add sub-notes from the aroma picker."));
      return;
    }
    if (trimmed.toLowerCase() === "diesel") {
      setAddError(t("{sub} is already a sub-note under {family}.", { sub: "Diesel", family: t("Gassy") }));
      return;
    }
    if (words.some((w) => w.name.toLowerCase() === trimmed.toLowerCase())) {
      setAddError(t("{word} is already on the map.", { word: trimmed }));
      return;
    }
    setBusy(true);
    setAddError(null);
    try {
      await onSave({ name: trimmed, angle: null });
      setNewWord("");
    } catch (err) {
      setAddError(err instanceof Error && err.message ? err.message : t("Couldn't add word."));
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameSubmit(w: WordItem, e: FormEvent) {
    e.preventDefault();
    if (!renaming || renaming.from !== w.name || busy) return;
    const trimmed = renaming.value.trim();
    if (!trimmed) {
      setRenameError(t("Enter a word."));
      return;
    }
    if (trimmed.length > 30) {
      setRenameError(t("Use 30 characters or fewer."));
      return;
    }
    if (trimmed.includes(":")) {
      setRenameError(t("A family name can't contain a colon."));
      return;
    }
    if (trimmed.toLowerCase() === "diesel") {
      setRenameError(t("{sub} is already a sub-note under {family}.", { sub: "Diesel", family: t("Gassy") }));
      return;
    }
    if (
      trimmed.toLowerCase() !== w.name.toLowerCase() &&
      words.some((other) => other.name.toLowerCase() === trimmed.toLowerCase())
    ) {
      setRenameError(t("{word} already exists.", { word: trimmed }));
      return;
    }
    if (trimmed === w.name) {
      setRenaming(null);
      setRenameError(null);
      return;
    }
    setBusy(true);
    setRenameError(null);
    try {
      await onSave({ name: trimmed, original_name: w.name, angle: w.angle });
      setRenaming(null);
    } catch (err) {
      setRenameError(err instanceof Error && err.message ? err.message : t("Couldn't rename word."));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(name: string) {
    if (busy) return;
    if (
      !window.confirm(
        t('Delete "{word}"? Existing tasting notes will keep the word, and it will leave the pickers.', { word: name }),
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await onRemove(name);
      if (renaming?.from === name) setRenaming(null);
    } catch {
      // Error toast is surfaced by caller
    } finally {
      setBusy(false);
    }
  }

  async function handleResetOne(name: string) {
    if (busy) return;
    setBusy(true);
    try {
      await onRemove(name);
    } catch {
      // Error toast is surfaced by caller
    } finally {
      setBusy(false);
    }
  }

  async function handleResetAll() {
    if (busy || !hasMovedBuiltins) return;
    if (!window.confirm(t("Reset all built-in aroma words to their default slots? Your custom words will stay."))) {
      return;
    }
    setBusy(true);
    try {
      await onResetAll();
    } catch {
      // Error toast is surfaced by caller
    } finally {
      setBusy(false);
    }
  }

  const draggingOverTray = Boolean(drag?.moved && drag.targetAngle === null);
  const draggingOverAngle = drag?.moved && drag.targetAngle != null ? drag.targetAngle : null;

  return (
    <Dialog
      size="lg"
      kicker={t("Your nose")}
      title={t("Smell map")}
      subtitle={t(
        "Place where each aroma word sits relative to the twelve terpenes. Moving a word updates every nose ring right away.",
      )}
      onClose={onClose}
      footer={
        <>
          <span className="dlg-foot-note">
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy || !hasMovedBuiltins}
              onClick={() => void handleResetAll()}
            >
              {t("Reset all to defaults")}
            </button>
          </span>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            {t("Done")}
          </button>
        </>
      }
    >
      <div
        className="smap"
        ref={smapRef}
        onPointerMove={onSmapPointerMove}
        onPointerUp={onSmapPointerUp}
        onPointerCancel={onSmapPointerCancel}
      >
        <div className="smap-dial-wrap">
          <div className="smap-dial-stage" ref={dialRef}>
            <svg className="smap-svg" viewBox={`0 0 ${DIAL_W} ${DIAL_H}`} aria-hidden="true">
              <circle cx={CX} cy={CY} r={R_RIM} fill="none" stroke="var(--line)" strokeWidth={1.5} />
              {Array.from({ length: 24 }, (_, idx) => {
                const deg = idx * 15;
                const major = idx % 2 === 0;
                const highlight = draggingOverAngle === deg;
                const [x0, y0] = polar(CX, CY, deg, R_RIM - (major ? 7 : 4));
                const [x1, y1] = polar(CX, CY, deg, R_RIM + (highlight ? 8 : major ? 3 : 1));
                return (
                  <line
                    key={deg}
                    x1={x0}
                    y1={y0}
                    x2={x1}
                    y2={y1}
                    stroke={highlight ? "var(--accent)" : major ? "var(--ink)" : "var(--muted)"}
                    strokeWidth={highlight ? 3 : major ? 1.5 : 1}
                  />
                );
              })}

              {CLOCK_TERPENES.map((name, i) => {
                const deg = i * 30;
                const [dx, dy] = polar(CX, CY, deg, R_DOT);
                const side = Math.sin((deg * Math.PI) / 180);
                const up = Math.cos((deg * Math.PI) / 180);
                // Center labels in top/bottom wedges and anchor inward horizontally on left/right
                const textR = Math.abs(side) < 0.6 ? 118 : 126;
                const [tx, ty] = polar(CX, CY, deg, textR);
                const anchor = Math.abs(side) < 0.6 ? "middle" : side > 0 ? "end" : "start";
                const nudgeY = up > 0.92 ? 3 : up < -0.92 ? -3 : 0;
                return (
                  <g key={name}>
                    <circle cx={dx} cy={dy} r={4} fill={terpColorVar(name)} />
                    <text
                      className="smap-terp-lbl"
                      x={tx}
                      y={ty + nudgeY}
                      textAnchor={anchor}
                      dominantBaseline="middle"
                    >
                      {t(name)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {placedChips.map(({ item, angle, slotIndex }) => {
              const [cx, cy] = polar(CX, CY, angle, R_CHIP_BASE + slotIndex * R_CHIP_STEP);
              const isDragging = drag?.moved && drag.name === item.name;
              return (
                <button
                  key={item.name}
                  ref={(el) => {
                    if (el) chipRefs.current.set(item.name, el);
                    else chipRefs.current.delete(item.name);
                  }}
                  type="button"
                  className={`smap-chip ${item.custom ? "is-custom" : ""} ${item.moved ? "is-moved" : ""} ${isDragging ? "is-dragging" : ""}`}
                  style={{ left: `${(cx / DIAL_W) * 100}%`, top: `${(cy / DIAL_H) * 100}%` }}
                  aria-label={t("{word} at {angle} degrees. Arrow keys move 15 degrees, Delete puts off the clock.", {
                    word: t(item.name),
                    angle,
                  })}
                  onPointerDown={(e) => onChipPointerDown(item, e)}
                  onKeyDown={(e) => onChipKeyDown(item, e)}
                >
                  {t(item.name)}
                </button>
              );
            })}
          </div>
          <p className="lib-fine smap-hint">
            {t(
              "Drag a word to any of the 24 rim slots or into the tray below. Focused chips move 15° with Left/Right and leave the clock with Delete.",
            )}
          </p>
        </div>

        <div ref={trayRef} className={`smap-tray ${draggingOverTray ? "is-drop-target" : ""}`}>
          <div className="smap-tray-head">
            <b>{t("Off the clock")}</b>
            <span>{t("No terpene home. Gas, diesel and funk mostly come from sulfur compounds, not terpenes.")}</span>
          </div>
          <div className="smap-tray-chips">
            {trayChips.length === 0 ? (
              <span className="lib-fine">{t("Nothing off the clock right now.")}</span>
            ) : (
              trayChips.map((item) => (
                <button
                  key={item.name}
                  ref={(el) => {
                    if (el) chipRefs.current.set(item.name, el);
                    else chipRefs.current.delete(item.name);
                  }}
                  type="button"
                  className={`smap-chip is-tray ${item.custom ? "is-custom" : ""} ${item.moved ? "is-moved" : ""}`}
                  aria-label={t("{word}, off the clock. Press Enter to put on the clock.", { word: t(item.name) })}
                  onPointerDown={(e) => onChipPointerDown(item, e)}
                  onKeyDown={(e) => onChipKeyDown(item, e)}
                >
                  {t(item.name)}
                </button>
              ))
            )}
          </div>
        </div>

        <form className="smap-add" onSubmit={(e) => void handleAdd(e)}>
          <label htmlFor="smap-new-word" className="sr-only">
            {t("Add an aroma word")}
          </label>
          <input
            id="smap-new-word"
            type="text"
            className="input"
            maxLength={30}
            value={newWord}
            placeholder={t("Add an aroma word (starts off the clock)…")}
            onChange={(e) => {
              setNewWord(e.target.value);
              if (addError) setAddError(null);
            }}
          />
          <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !newWord.trim()}>
            {t("Add")}
          </button>
          {addError && (
            <span className="tedit-clash smap-add-err" role="alert">
              {addError}
            </span>
          )}
        </form>

        <ul className="smap-list">
          {words.map((w) => {
            const isRenaming = renaming?.from === w.name;
            return (
              <li key={w.name} className="smap-row">
                <div className="smap-row-name">
                  {isRenaming ? (
                    <form className="smap-rename" onSubmit={(e) => void handleRenameSubmit(w, e)}>
                      <input
                        type="text"
                        className="input smap-rename-in"
                        maxLength={30}
                        autoFocus
                        value={renaming.value}
                        aria-label={t("Rename {word}", { word: w.name })}
                        onChange={(e) => {
                          setRenaming({ from: w.name, value: e.target.value });
                          if (renameError) setRenameError(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            setRenaming(null);
                            setRenameError(null);
                          }
                        }}
                      />
                      <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
                        {t("Save")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setRenaming(null);
                          setRenameError(null);
                        }}
                      >
                        {t("Cancel")}
                      </button>
                      {renameError && (
                        <span className="tedit-clash" role="alert">
                          {renameError}
                        </span>
                      )}
                    </form>
                  ) : (
                    <>
                      <b>{t(w.name)}</b>
                      {w.custom && <span className="tcard-tag yours">{t("yours")}</span>}
                      {!w.custom && w.moved && <span className="tcard-tag">{t("moved")}</span>}
                    </>
                  )}
                </div>

                <div className="smap-row-ctrl">
                  <select
                    className="select smap-select"
                    aria-label={t("Position for {word}", { word: t(w.name) })}
                    value={w.angle === null ? "" : String(w.angle)}
                    disabled={busy}
                    onChange={(e) => {
                      const val = e.target.value === "" ? null : Number(e.target.value);
                      void saveAngle(w.name, val);
                    }}
                  >
                    {positionOptions().map((opt) => (
                      <option key={opt.value || "off"} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {!w.custom && w.moved && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busy}
                      onClick={() => void handleResetOne(w.name)}
                    >
                      {t("Reset")}
                    </button>
                  )}

                  {w.custom && !isRenaming && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => {
                          setRenaming({ from: w.name, value: w.name });
                          setRenameError(null);
                        }}
                      >
                        {t("Rename")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={busy}
                        onClick={() => void handleDelete(w.name)}
                      >
                        {t("Delete")}
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}
