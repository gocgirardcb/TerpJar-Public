import { useMemo, useState } from "react";
import type {
  AppSettings,
  Batch,
  BatchCategory,
  ConcentrateKind,
  HitMethod,
  IngestibleKind,
  LogHitInput,
  StashPools,
} from "../types/domain";
import {
  CATEGORY_LABELS,
  DEFAULT_BUY_DEFAULTS,
  DEFAULT_CONCENTRATE_KINDS,
  DEFAULT_INGESTIBLE_KINDS,
  batchTitle,
  defaultMethodForCategory,
  formatAmount,
  formatConcentrateKind,
  formatIngestibleKind,
  formatMethodLabel,
  hasConcentrateKind,
  methodsForCategory,
  normalizeIngestibleKind,
  unitForMethod,
} from "../types/domain";
import { Dialog, DlgSection, Field } from "./Dialog";

interface QuickLogModalProps {
  batches: Batch[];
  pools: StashPools;
  settings: AppSettings;
  initialBatchId?: string | null;
  initialCategory?: BatchCategory;
  onClose: () => void;
  onSubmit: (input: LogHitInput) => Promise<void>;
}

const POOL_FLOWER = "pool:flower";
const POOL_CONCENTRATE = "pool:concentrate";
const UNTAGGED_CART = "untagged:cart";
const UNTAGGED_EDIBLE = "untagged:edible";

const CATEGORIES: BatchCategory[] = ["flower", "concentrate", "cart", "edible"];

function methodForIngestibleKind(kind: IngestibleKind, available: HitMethod[], fallback: HitMethod): HitMethod {
  const normalized = normalizeIngestibleKind(kind);
  const candidate: HitMethod | null =
    normalized === "capsule"
      ? "capsules"
      : normalized === "tincture"
        ? "tincture"
        : normalized === "rso"
          ? "rso"
          : normalized === "edible"
            ? "edible"
            : null;
  if (candidate && available.includes(candidate)) return candidate;
  return fallback;
}

function ingestibleKindFromMethod(method: HitMethod): IngestibleKind {
  switch (method) {
    case "capsules":
      return "capsule";
    case "tincture":
      return "tincture";
    case "rso":
      return "rso";
    case "edible":
      return "edible";
    default:
      return "";
  }
}

function defaultSourceForCategory(cat: BatchCategory, activeBatches: Batch[], subKind = ""): string {
  if (cat === "flower") return POOL_FLOWER;
  if (cat === "concentrate") return POOL_CONCENTRATE;
  const first = activeBatches.find((b) => {
    if (b.category !== cat) return false;
    if (cat === "edible" && subKind) {
      return normalizeIngestibleKind(b.ingestible_kind) === subKind;
    }
    return true;
  });
  if (first) return first.id;
  return cat === "cart" ? UNTAGGED_CART : UNTAGGED_EDIBLE;
}

export function QuickLogModal({
  batches,
  pools,
  settings,
  initialBatchId,
  initialCategory,
  onClose,
  onSubmit,
}: QuickLogModalProps) {
  const activeBatches = batches.filter((b) => b.status === "active");
  const initialBatch = initialBatchId ? activeBatches.find((b) => b.id === initialBatchId) || null : null;
  const buyDefaults = settings.buy_defaults ?? DEFAULT_BUY_DEFAULTS;

  const concentrateKinds = useMemo(
    () => (settings.concentrate_kinds?.length ? settings.concentrate_kinds : [...DEFAULT_CONCENTRATE_KINDS]),
    [settings.concentrate_kinds],
  );
  const ingestibleKinds = useMemo(
    () => (settings.ingestible_kinds?.length ? settings.ingestible_kinds : [...DEFAULT_INGESTIBLE_KINDS]),
    [settings.ingestible_kinds],
  );

  const resolvedInitialCat: BatchCategory =
    initialBatch?.category ??
    initialCategory ??
    (pools.flower.remaining_amount > 0 || activeBatches.some((b) => b.category === "flower")
      ? "flower"
      : pools.concentrate.remaining_amount > 0 || activeBatches.some((b) => b.category === "concentrate")
        ? "concentrate"
        : activeBatches[0]?.category ?? "flower");

  const [category, setCategory] = useState<BatchCategory>(resolvedInitialCat);
  const [concentrateKind, setConcentrateKind] = useState<ConcentrateKind>(() =>
    initialBatch && hasConcentrateKind(initialBatch.category) ? initialBatch.concentrate_kind : "",
  );
  const [ingestibleKind, setIngestibleKind] = useState<IngestibleKind>(() =>
    initialBatch?.category === "edible"
      ? normalizeIngestibleKind(initialBatch.ingestible_kind)
      : resolvedInitialCat === "edible"
        ? ingestibleKinds[0]?.id ?? "edible"
        : "",
  );
  const [source, setSource] = useState<string>(
    initialBatch?.id ??
      defaultSourceForCategory(
        resolvedInitialCat,
        activeBatches,
        resolvedInitialCat === "edible" ? (ingestibleKinds[0]?.id ?? "edible") : "",
      ),
  );
  const [method, setMethod] = useState<HitMethod>(() => {
    const defM = defaultMethodForCategory(resolvedInitialCat, settings);
    if (resolvedInitialCat === "edible") {
      const avail = methodsForCategory("edible", settings);
      const startKind = initialBatch
        ? normalizeIngestibleKind(initialBatch.ingestible_kind)
        : (ingestibleKinds[0]?.id ?? "edible");
      return methodForIngestibleKind(startKind, avail, defM);
    }
    return defM;
  });
  const [count, setCount] = useState(1);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allCategoryBatches = activeBatches.filter((b) => b.category === category);
  const categoryBatches = allCategoryBatches.filter((b) => {
    if (hasConcentrateKind(category) && concentrateKind) {
      return b.concentrate_kind === concentrateKind;
    }
    if (category === "edible" && ingestibleKind) {
      return normalizeIngestibleKind(b.ingestible_kind) === ingestibleKind;
    }
    return true;
  });

  const isUntaggedPool =
    source === POOL_FLOWER ||
    source === POOL_CONCENTRATE ||
    source === UNTAGGED_CART ||
    source === UNTAGGED_EDIBLE;
  const selectedBatch = !isUntaggedPool ? allCategoryBatches.find((b) => b.id === source) || null : null;

  function handleSelectCategory(nextCat: BatchCategory) {
    setCategory(nextCat);
    const nextIngKind = nextCat === "edible" ? (ingestibleKinds[0]?.id ?? "edible") : "";
    setConcentrateKind("");
    setIngestibleKind(nextIngKind);
    setSource(defaultSourceForCategory(nextCat, activeBatches, nextIngKind));
    const avail = methodsForCategory(nextCat, settings);
    const defM = defaultMethodForCategory(nextCat, settings);
    setMethod(nextCat === "edible" ? methodForIngestibleKind(nextIngKind, avail, defM) : defM);
    setCustomAmount("");
  }

  function handleSelectConcentrateKind(clicked: ConcentrateKind) {
    const next = concentrateKind === clicked ? "" : clicked;
    setConcentrateKind(next);
    if (category === "concentrate") {
      if (next && selectedBatch && selectedBatch.concentrate_kind !== next) {
        setSource(POOL_CONCENTRATE);
      }
      if (next === "hash") {
        const avail = methodsForCategory("concentrate", settings);
        if (avail.includes("hash")) setMethod("hash");
      } else if (method === "hash") {
        setMethod(defaultMethodForCategory("concentrate", settings));
      }
    } else if (category === "cart") {
      if (next && selectedBatch && selectedBatch.concentrate_kind !== next) {
        const match = allCategoryBatches.find((b) => b.concentrate_kind === next);
        setSource(match ? match.id : UNTAGGED_CART);
      } else if (!selectedBatch && next) {
        const match = allCategoryBatches.find((b) => b.concentrate_kind === next);
        if (match) setSource(match.id);
      }
    }
  }

  function handleSelectIngestibleKind(clicked: IngestibleKind) {
    const next = ingestibleKind === clicked ? "" : clicked;
    setIngestibleKind(next);
    const avail = methodsForCategory("edible", settings);
    const defM = defaultMethodForCategory("edible", settings);
    if (next) {
      setMethod(methodForIngestibleKind(next, avail, defM));
    }
    if (selectedBatch && next && normalizeIngestibleKind(selectedBatch.ingestible_kind) !== next) {
      setSource(defaultSourceForCategory("edible", activeBatches, next));
    } else if (!selectedBatch && next) {
      const match = allCategoryBatches.find((b) => normalizeIngestibleKind(b.ingestible_kind) === next);
      if (match) setSource(match.id);
    }
    setCustomAmount("");
  }

  function handleSelectSource(val: string) {
    setSource(val);
    const picked = allCategoryBatches.find((b) => b.id === val);
    if (picked) {
      if (hasConcentrateKind(category) && picked.concentrate_kind) {
        setConcentrateKind(picked.concentrate_kind);
      } else if (category === "edible" && picked.ingestible_kind) {
        const norm = normalizeIngestibleKind(picked.ingestible_kind);
        setIngestibleKind(norm);
        const avail = methodsForCategory("edible", settings);
        setMethod(methodForIngestibleKind(norm, avail, defaultMethodForCategory("edible", settings)));
      }
    }
  }

  function handleSelectMethod(m: HitMethod) {
    setMethod(m);
    if (category === "edible") {
      const mapped = ingestibleKindFromMethod(m);
      if (mapped && ingestibleKinds.some((k) => k.id === mapped)) {
        setIngestibleKind(mapped);
        if (selectedBatch && normalizeIngestibleKind(selectedBatch.ingestible_kind) !== mapped) {
          setSource(defaultSourceForCategory("edible", activeBatches, mapped));
        }
      }
    }
  }

  const availableMethods = methodsForCategory(category, settings);
  const effectiveMethod = availableMethods.includes(method)
    ? method
    : defaultMethodForCategory(category, settings);

  const effectiveConcKind =
    hasConcentrateKind(category) ? selectedBatch?.concentrate_kind || concentrateKind : "";
  const effectiveIngKind =
    category === "edible"
      ? (selectedBatch?.ingestible_kind ? normalizeIngestibleKind(selectedBatch.ingestible_kind) : "") ||
        ingestibleKind ||
        ingestibleKindFromMethod(effectiveMethod)
      : "";

  const selectedIngDef =
    category === "edible" && effectiveIngKind
      ? ingestibleKinds.find((k) => k.id === effectiveIngKind)
      : undefined;
  const isUntaggedNonPieceIng =
    !selectedBatch &&
    category === "edible" &&
    Boolean(
      selectedIngDef
        ? selectedIngDef.non_piece
        : effectiveIngKind === "tincture" || effectiveIngKind === "oil" || effectiveIngKind === "rso",
    );

  const activeUnit =
    selectedBatch?.unit ??
    (category === "cart"
      ? "mL"
      : category === "edible"
        ? isUntaggedNonPieceIng && buyDefaults.non_piece_edible_unit === "mL"
          ? "mL"
          : "mg"
        : unitForMethod(effectiveMethod, settings) === "mL" &&
            category !== "flower" &&
            category !== "concentrate"
          ? "mL"
          : "g");

  const isEdiblePieces =
    selectedBatch?.category === "edible" &&
    !!selectedBatch.pieces_total &&
    selectedBatch.pieces_total > 0;
  const isEdibleMl =
    category === "edible" && activeUnit === "mL" && !isEdiblePieces;

  const canonicalFallback: HitMethod =
    category === "concentrate"
      ? "dab"
      : category === "cart"
        ? "cart"
        : category === "edible"
          ? "edible"
          : "bong";
  const prefFallback = defaultMethodForCategory(category, settings);
  const doseMethod: HitMethod =
    unitForMethod(effectiveMethod, settings) === activeUnit
      ? effectiveMethod
      : unitForMethod(prefFallback, settings) === activeUnit
        ? prefFallback
        : canonicalFallback;

  const estimatedUnitDose = isEdiblePieces
    ? selectedBatch!.initial_amount / selectedBatch!.pieces_total!
    : isEdibleMl
      ? effectiveIngKind === "rso" || effectiveMethod === "rso"
        ? 0.05
        : 1
      : category === "edible" && activeUnit === "mg"
        ? settings.default_doses.edible ?? 10
        : settings.default_doses[doseMethod] ?? 0.2;
  const estimatedTotal = estimatedUnitDose * count;
  const digits = activeUnit === "mg" ? 0 : estimatedUnitDose < 0.05 ? 3 : 2;

  const poolMeta = (cat: "flower" | "concentrate") => {
    const n = activeBatches.filter((b) => b.category === cat).length;
    const rem = pools[cat].remaining_amount;
    if (n === 0 && rem <= 0) return "no jars open";
    const jarPart = n > 0 ? `mixed from ${n} ${n === 1 ? "jar" : "jars"}` : "stash pool";
    return rem > 0 ? `${jarPart} · ${rem.toFixed(2)} g left` : jarPart;
  };

  function itemMeta(b: Batch): string {
    const parts: string[] = [];
    if (b.product_name && b.strain_name && b.product_name.toLowerCase() !== b.strain_name.toLowerCase()) {
      parts.push(b.strain_name);
    }
    if (hasConcentrateKind(b.category) && b.concentrate_kind) {
      parts.push(formatConcentrateKind(b.concentrate_kind));
    } else if (b.category === "edible" && b.ingestible_kind) {
      parts.push(formatIngestibleKind(b.ingestible_kind));
    }
    if (b.grower) parts.push(b.grower);
    if (b.category === "flower" || b.category === "concentrate") {
      parts.push("in stash");
    } else {
      parts.push(`${formatAmount(b.remaining_amount, b.unit, b.pieces_remaining)} left`);
    }
    return parts.filter(Boolean).join(" · ");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const parsedAmt = customAmount.trim() !== "" ? parseFloat(customAmount) : null;
      await onSubmit({
        batch_id: selectedBatch ? selectedBatch.id : null,
        category,
        concentrate_kind: hasConcentrateKind(category) ? effectiveConcKind || null : null,
        ingestible_kind: category === "edible" ? effectiveIngKind || null : null,
        method: effectiveMethod,
        count,
        amount: parsedAmt !== null && !Number.isNaN(parsedAmt) ? parsedAmt : null,
        note: note.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log the session.");
    } finally {
      setBusy(false);
    }
  }

  const sourceOption = (value: string, title: string, meta: string) => (
    <label className={`src ${source === value ? "on" : ""}`} key={value}>
      <input
        type="radio"
        name="ql-source"
        value={value}
        checked={source === value}
        onChange={() => handleSelectSource(value)}
      />
      <span className="src-title">{title}</span>
      <span className="src-meta num">{meta}</span>
    </label>
  );

  const untaggedCartLabel = effectiveConcKind
    ? `Untagged ${formatConcentrateKind(effectiveConcKind).toLowerCase()} cart`
    : "Untagged vape cart";
  const untaggedIngLabel = effectiveIngKind
    ? `Untagged ${formatIngestibleKind(effectiveIngKind).toLowerCase()}`
    : "Untagged ingestible";

  return (
    <Dialog
      size="sm"
      kicker="Custom log"
      title="Log a session"
      subtitle="Pick a format and sub-type to filter your stash and methods, then log one or more hits."
      onSubmit={handleSubmit}
      isDirty={() => count !== 1 || customAmount.trim() !== "" || note.trim() !== ""}
      dirtyMessage="Discard this log?"
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">
              {customAmount.trim()
                ? `${customAmount} ${activeUnit}`
                : `≈ ${estimatedTotal.toFixed(digits)} ${activeUnit}`}
              {hasConcentrateKind(category) && effectiveConcKind
                ? ` · ${formatConcentrateKind(effectiveConcKind)}`
                : category === "edible" && effectiveIngKind
                  ? ` · ${formatIngestibleKind(effectiveIngKind)}`
                  : ""}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Logging…" : count > 1 ? `Log ${count}×` : "Log it"}
          </button>
        </>
      }
    >
      <DlgSection n="01" title="From">
        <div className="segmented" role="group" aria-label="Format" style={{ width: "100%", marginBottom: 10 }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`segmented-btn ${category === cat ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => handleSelectCategory(cat)}
            >
              {CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {hasConcentrateKind(category) && concentrateKinds.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <span className="fld-label" style={{ display: "block", marginBottom: 5 }}>
              Concentrate type
            </span>
            <div className="chips" role="group" aria-label="Concentrate type">
              <button
                type="button"
                aria-pressed={concentrateKind === ""}
                className={`chip ${concentrateKind === "" ? "selected" : ""}`}
                onClick={() => setConcentrateKind("")}
              >
                All
              </button>
              {concentrateKinds.map((k) => {
                const on = concentrateKind === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    aria-pressed={on}
                    className={`chip ${on ? "selected" : ""}`}
                    onClick={() => handleSelectConcentrateKind(k.id)}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {category === "edible" && ingestibleKinds.length > 0 && (
          <div style={{ marginBottom: 10 }}>
            <span className="fld-label" style={{ display: "block", marginBottom: 5 }}>
              Sub-category
            </span>
            <div className="chips" role="group" aria-label="Ingestible sub-category">
              <button
                type="button"
                aria-pressed={ingestibleKind === ""}
                className={`chip ${ingestibleKind === "" ? "selected" : ""}`}
                onClick={() => handleSelectIngestibleKind("")}
              >
                All
              </button>
              {ingestibleKinds.map((k) => {
                const on = ingestibleKind === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    aria-pressed={on}
                    className={`chip ${on ? "selected" : ""}`}
                    onClick={() => handleSelectIngestibleKind(k.id)}
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="src-list" role="radiogroup" aria-label="Source">
          {category === "flower" && (
            <>
              <span className="src-group">Flower stash</span>
              {sourceOption(POOL_FLOWER, "Flower stash (mix)", poolMeta("flower"))}
              {categoryBatches.length > 0 && <span className="src-group">Active flower jars</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
            </>
          )}

          {category === "concentrate" && (
            <>
              <span className="src-group">Concentrate stash</span>
              {sourceOption(
                POOL_CONCENTRATE,
                concentrateKind
                  ? `Concentrate stash · ${formatConcentrateKind(concentrateKind)}`
                  : "Concentrate stash (mix)",
                poolMeta("concentrate"),
              )}
              {categoryBatches.length > 0 && <span className="src-group">Active concentrates</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
            </>
          )}

          {category === "cart" && (
            <>
              {categoryBatches.length > 0 && <span className="src-group">Active vape carts</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
              {categoryBatches.length > 0 && <span className="src-group">Other</span>}
              {sourceOption(
                UNTAGGED_CART,
                untaggedCartLabel,
                categoryBatches.length === 0 ? "no matching carts in stash" : "not from a tracked cart",
              )}
            </>
          )}

          {category === "edible" && (
            <>
              {categoryBatches.length > 0 && <span className="src-group">Active ingestibles</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
              {categoryBatches.length > 0 && <span className="src-group">Other</span>}
              {sourceOption(
                UNTAGGED_EDIBLE,
                untaggedIngLabel,
                categoryBatches.length === 0 ? "no matching items in stash" : "not from a tracked item",
              )}
            </>
          )}
        </div>
      </DlgSection>

      <DlgSection n="02" title="How">
        <div className="chips" role="radiogroup" aria-label="Method">
          {availableMethods.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={effectiveMethod === m}
              className={`chip ${effectiveMethod === m ? "selected" : ""}`}
              onClick={() => handleSelectMethod(m)}
            >
              {formatMethodLabel(m)}
            </button>
          ))}
        </div>
      </DlgSection>

      <DlgSection n="03" title="How much">
        <div className="fgrid">
          <Field
            label={
              isEdiblePieces
                ? normalizeIngestibleKind(selectedBatch?.ingestible_kind) === "capsule"
                  ? "Capsules"
                  : selectedBatch?.ingestible_kind === "drink"
                    ? "Cans / bottles"
                    : "Pieces"
                : category === "edible"
                  ? effectiveIngKind === "capsule"
                    ? "Capsules"
                    : "Servings"
                  : "Hits"
            }
          >
            <div className="stepper">
              <button
                type="button"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                disabled={count <= 1}
                aria-label="One fewer"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={50}
                step={1}
                inputMode="numeric"
                className="num"
                aria-label={isEdiblePieces ? "Pieces" : "Hits"}
                value={count}
                onChange={(e) => setCount(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              />
              <button
                type="button"
                onClick={() => setCount((c) => Math.min(50, c + 1))}
                disabled={count >= 50}
                aria-label="One more"
              >
                +
              </button>
            </div>
          </Field>
          <Field label="Exact amount" hint="optional" htmlFor="ql-amt">
            <span className="affix">
              <input
                id="ql-amt"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                className="input num"
                placeholder={estimatedTotal.toFixed(digits)}
                value={customAmount}
                onChange={(e) => setCustomAmount(e.target.value)}
              />
              <span className="affix-unit">{activeUnit}</span>
            </span>
          </Field>
          <Field label="Note" hint="optional" htmlFor="ql-note" wide>
            <input
              id="ql-note"
              className="input"
              placeholder={
                category === "concentrate"
                  ? "e.g. Cold-cure rosin dab, temple ball hash…"
                  : category === "edible"
                    ? "e.g. Half gummy before dinner, 0.05 mL RSO…"
                    : category === "cart"
                      ? "e.g. Two quick puffs on walk…"
                      : "e.g. Mixed bowl, GMO and Blue Dream"
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </div>
      </DlgSection>
    </Dialog>
  );
}
