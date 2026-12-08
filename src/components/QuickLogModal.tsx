import { useMemo, useState } from "react";
import type {
  AppSettings,
  Batch,
  BatchCategory,
  HitMethod,
  IngestibleKind,
  LogHitInput,
  StashPools,
} from "../types/domain";
import {
  CATEGORY_LABELS,
  DEFAULT_BUY_DEFAULTS,
  DEFAULT_INGESTIBLE_KINDS,
  batchTitle,
  defaultMethodForCategory,
  cartKindLabel,
  methodForCartType,
  formatAmount,
  formatConcentrateKind,
  formatIngestibleKind,
  formatMethodLabel,
  hasConcentrateKind,
  methodsForCategory,
  normalizeIngestibleKind,
  unitForMethod,
} from "../types/domain";
import { t, tn } from "../i18n";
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

function methodForIngestibleBatch(batch: Batch | null, available: HitMethod[], fallback: HitMethod): HitMethod {
  if (!batch) return fallback;
  if (batch.ingestible_kind === "drink" && available.includes("drink")) return "drink";
  const normalized = normalizeIngestibleKind(batch.ingestible_kind);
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
    case "drink":
    case "edible":
      return "edible";
    default:
      return "";
  }
}

function defaultSourceForCategory(cat: BatchCategory, activeBatches: Batch[]): string {
  if (cat === "flower") return POOL_FLOWER;
  if (cat === "concentrate") return POOL_CONCENTRATE;
  const first = activeBatches.find((b) => b.category === cat);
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

  const initialSource = initialBatch?.id ?? defaultSourceForCategory(resolvedInitialCat, activeBatches);
  const initialPicked =
    activeBatches.find((b) => b.category === resolvedInitialCat && b.id === initialSource) ?? null;

  const [category, setCategory] = useState<BatchCategory>(resolvedInitialCat);
  const [source, setSource] = useState<string>(initialSource);
  const [method, setMethod] = useState<HitMethod>(() => {
    const avail = methodsForCategory(resolvedInitialCat, settings);
    const defM = defaultMethodForCategory(resolvedInitialCat, settings);
    if (resolvedInitialCat === "concentrate" && initialPicked?.concentrate_kind === "hash" && avail.includes("hash")) {
      return "hash";
    }
    if (resolvedInitialCat === "edible") {
      return methodForIngestibleBatch(initialPicked, avail, defM);
    }
    if (resolvedInitialCat === "cart") {
      return methodForCartType(initialPicked?.cart_type, avail, defM);
    }
    return defM;
  });
  const [count, setCount] = useState(1);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categoryBatches = activeBatches.filter((b) => b.category === category);

  const isUntaggedPool =
    source === POOL_FLOWER ||
    source === POOL_CONCENTRATE ||
    source === UNTAGGED_CART ||
    source === UNTAGGED_EDIBLE;
  const selectedBatch = !isUntaggedPool ? categoryBatches.find((b) => b.id === source) || null : null;

  function handleSelectCategory(nextCat: BatchCategory) {
    setCategory(nextCat);
    const nextSource = defaultSourceForCategory(nextCat, activeBatches);
    setSource(nextSource);
    const picked = activeBatches.find((b) => b.category === nextCat && b.id === nextSource) ?? null;
    const avail = methodsForCategory(nextCat, settings);
    const defM = defaultMethodForCategory(nextCat, settings);
    if (nextCat === "concentrate" && picked?.concentrate_kind === "hash" && avail.includes("hash")) {
      setMethod("hash");
    } else if (nextCat === "edible") {
      setMethod(methodForIngestibleBatch(picked, avail, defM));
    } else {
      setMethod(defM);
    }
    setCustomAmount("");
  }

  function handleSelectSource(val: string) {
    setSource(val);
    const picked = categoryBatches.find((b) => b.id === val) ?? null;
    const avail = methodsForCategory(category, settings);
    const defM = defaultMethodForCategory(category, settings);
    if (category === "concentrate") {
      if (picked?.concentrate_kind === "hash" && avail.includes("hash")) {
        setMethod("hash");
      } else if (method === "hash") {
        setMethod(defM);
      }
    } else if (category === "edible" && picked) {
      setMethod(methodForIngestibleBatch(picked, avail, defM));
    } else if (category === "cart" && picked?.cart_type) {
      setMethod(methodForCartType(picked.cart_type, avail, defM));
    }
    setCustomAmount("");
  }

  function handleSelectMethod(m: HitMethod) {
    setMethod(m);
  }

  const availableMethods = methodsForCategory(category, settings);
  // A cart's type already says how it is hit, so there is nothing to ask
  const cartTypeOfSource = category === "cart" ? selectedBatch?.cart_type || "" : "";
  const pickedMethod = availableMethods.includes(method) ? method : defaultMethodForCategory(category, settings);
  const effectiveMethod = cartTypeOfSource
    ? methodForCartType(cartTypeOfSource, availableMethods, pickedMethod)
    : pickedMethod;
  const askHow = !cartTypeOfSource;

  const effectiveConcKind = hasConcentrateKind(category) ? selectedBatch?.concentrate_kind || "" : "";
  const effectiveIngKind =
    category === "edible"
      ? (selectedBatch?.ingestible_kind ? normalizeIngestibleKind(selectedBatch.ingestible_kind) : "") ||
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
        ? settings.default_doses.rso ?? 0.05
        : settings.default_doses.tincture ?? 1
      : category === "edible" && activeUnit === "mg"
        ? settings.default_doses[unitForMethod(effectiveMethod, settings) === "mg" ? effectiveMethod : "edible"] ??
          settings.default_doses.edible ??
          10
        : settings.default_doses[doseMethod] ?? 0.2;
  const estimatedTotal = estimatedUnitDose * count;
  const digits = activeUnit === "mg" ? 0 : estimatedUnitDose < 0.05 ? 3 : 2;

  const poolMeta = (cat: "flower" | "concentrate") => {
    const n = activeBatches.filter((b) => b.category === cat).length;
    const rem = pools[cat].remaining_amount;
    if (n === 0 && rem <= 0) return t("no jars open");
    const jarPart = n > 0 ? tn(n, "mixed from {n} jar", "mixed from {n} jars") : t("stash pool");
    return rem > 0 ? `${jarPart} · ${t("{amount} left", { amount: `${rem.toFixed(2)} g` })}` : jarPart;
  };

  function itemMeta(b: Batch): string {
    const parts: string[] = [];
    if (b.product_name && b.strain_name && b.product_name.toLowerCase() !== b.strain_name.toLowerCase()) {
      parts.push(b.strain_name);
    }
    if (b.category === "cart") {
      // The type stands in for the method picker, so say it here
      if (cartKindLabel(b)) parts.push(cartKindLabel(b));
    } else if (hasConcentrateKind(b.category) && b.concentrate_kind) {
      parts.push(formatConcentrateKind(b.concentrate_kind));
    } else if (b.category === "edible" && b.ingestible_kind) {
      parts.push(formatIngestibleKind(b.ingestible_kind));
    }
    if (b.grower) parts.push(b.grower);
    if (b.category === "flower" || b.category === "concentrate") {
      parts.push(t("in stash"));
    } else {
      parts.push(t("{amount} left", { amount: formatAmount(b.remaining_amount, b.unit, b.pieces_remaining) }));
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
      setError(err instanceof Error ? err.message : t("Could not log the session."));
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

  const untaggedIngLabel = effectiveIngKind
    ? t("Untagged {kind}", {
        kind: formatIngestibleKind(effectiveIngKind).toLowerCase(),
        Kind: formatIngestibleKind(effectiveIngKind),
      })
    : t("Untagged ingestible");

  return (
    <Dialog
      size="sm"
      kicker={t("Log##noun")}
      title={t("Custom sesh")}
      subtitle={t("Pick what you're having, how you're consuming it, and how much.")}
      onSubmit={handleSubmit}
      isDirty={() => count !== 1 || customAmount.trim() !== "" || note.trim() !== ""}
      dirtyMessage={t("Discard this sesh?")}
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
            {t("Cancel")}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? t("Logging…") : count > 1 ? t("Log {n}×", { n: count }) : t("Log it")}
          </button>
        </>
      }
    >
      <DlgSection n="01" title={t("From##source")}>
        <div className="segmented" role="group" aria-label={t("Format")} style={{ width: "100%", marginBottom: 10 }}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`segmented-btn ${category === cat ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => handleSelectCategory(cat)}
            >
              {t(CATEGORY_LABELS[cat])}
            </button>
          ))}
        </div>

        <div className="src-list" role="radiogroup" aria-label={t("Source")}>
          {category === "flower" && (
            <>
              <span className="src-group">{t("Flower stash")}</span>
              {sourceOption(POOL_FLOWER, t("Flower stash (mix)"), poolMeta("flower"))}
              {categoryBatches.length > 0 && <span className="src-group">{t("Active flower jars")}</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
            </>
          )}

          {category === "concentrate" && (
            <>
              <span className="src-group">{t("Concentrate stash")}</span>
              {sourceOption(POOL_CONCENTRATE, t("Concentrate stash (mix)"), poolMeta("concentrate"))}
              {categoryBatches.length > 0 && <span className="src-group">{t("Active concentrates")}</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
            </>
          )}

          {category === "cart" && (
            <>
              {categoryBatches.length > 0 && <span className="src-group">{t("Active vape carts")}</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
              {categoryBatches.length > 0 && <span className="src-group">{t("Other")}</span>}
              {sourceOption(
                UNTAGGED_CART,
                t("Untagged vape cart"),
                categoryBatches.length === 0 ? t("no carts in stash") : t("not from a tracked cart"),
              )}
            </>
          )}

          {category === "edible" && (
            <>
              {categoryBatches.length > 0 && <span className="src-group">{t("Active ingestibles")}</span>}
              {categoryBatches.map((b) => sourceOption(b.id, batchTitle(b), itemMeta(b)))}
              {categoryBatches.length > 0 && <span className="src-group">{t("Other")}</span>}
              {sourceOption(
                UNTAGGED_EDIBLE,
                untaggedIngLabel,
                categoryBatches.length === 0 ? t("no items in stash") : t("not from a tracked item"),
              )}
            </>
          )}
        </div>
      </DlgSection>

      {askHow && (
      <DlgSection n="02" title={t("How")}>
        <div className="chips" role="radiogroup" aria-label={t("Method of consumption")}>
          {availableMethods.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={effectiveMethod === m}
              className={`chip ${effectiveMethod === m ? "selected" : ""}`}
              onClick={() => handleSelectMethod(m)}
            >
              {t(formatMethodLabel(m))}
            </button>
          ))}
        </div>
      </DlgSection>
      )}

      <DlgSection n={askHow ? "03" : "02"} title={t("How much")}>
        <div className="fgrid">
          <Field
            label={
              isEdiblePieces
                ? normalizeIngestibleKind(selectedBatch?.ingestible_kind) === "capsule"
                  ? t("Capsules")
                  : selectedBatch?.ingestible_kind === "drink" || effectiveMethod === "drink"
                    ? t("Cans / bottles")
                    : t("Pieces")
                : category === "edible"
                  ? effectiveIngKind === "capsule" || effectiveMethod === "capsules"
                    ? t("Capsules")
                    : effectiveMethod === "drink"
                      ? t("Drinks / servings")
                      : t("Servings")
                  : t("Hits")
            }
          >
            <div className="stepper">
              <button
                type="button"
                onClick={() => setCount((c) => Math.max(1, c - 1))}
                disabled={count <= 1}
                aria-label={t("One fewer")}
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
                aria-label={isEdiblePieces ? t("Pieces") : t("Hits")}
                value={count}
                onChange={(e) => setCount(Math.min(50, Math.max(1, parseInt(e.target.value, 10) || 1)))}
              />
              <button
                type="button"
                onClick={() => setCount((c) => Math.min(50, c + 1))}
                disabled={count >= 50}
                aria-label={t("One more")}
              >
                +
              </button>
            </div>
          </Field>
          <Field label={t("Exact amount")} hint={t("optional")} htmlFor="ql-amt">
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
          <Field label={t("Note")} hint={t("optional")} htmlFor="ql-note" wide>
            <input
              id="ql-note"
              className="input"
              placeholder={
                category === "concentrate"
                  ? t("e.g. Cold-cure rosin dab, temple ball hash…")
                  : category === "edible"
                    ? t("e.g. Half gummy before dinner, 0.05 mL RSO…")
                    : category === "cart"
                      ? t("e.g. Two quick puffs on walk…")
                      : t("e.g. Mixed bowl, GMO and Blue Dream")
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
