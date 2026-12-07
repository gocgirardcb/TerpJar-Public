import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type {
  AddCheckInInput,
  AppSettings,
  Batch,
  BatchCategory,
  BatchStatus,
  BatchUnit,
  ConcentrateKind,
  CreateBatchInput,
  DateKind,
  IngestibleKind,
  StrainSummary,
  StrainType,
  TerpeneEntry,
  UpdateBatchInput,
} from "../types/domain";
import {
  CATEGORY_LABELS,
  CLOCK_TERPENES,
  COMMON_TERPENES,
  CONDITION_SECTION_COPY,
  DATE_KIND_LABELS,
  DEFAULT_BUY_DEFAULTS,
  DEFAULT_CONCENTRATE_KINDS,
  DEFAULT_INGESTIBLE_KINDS,
  batchSubtitle,
  batchTitle,
  canonicalTerpeneName,
  conditionTagsForCategory,
  formatConcentrateKind,
  formatIngestibleKind,
  formatStrainTypeLabel,
  hasConcentrateKind,
  isPooledCategory,
  serializeTagSelection,
} from "../types/domain";
import { similarStrains } from "../strainMatch";
import { forecastJar } from "../nose";
import { useNoseBatches } from "../noseContext";
import { terpColorVar } from "./TerpFingerprint";
import { MAX_BATCH_PHOTOS, uploadPhotoFiles } from "../photoUpload";
import { PhotoThumb } from "./PhotoThumb";
import { Dialog, DlgSection, Field } from "./Dialog";
import { FlavorDrawer, GroupedTagPills } from "./FlavorDrawer";
import { TerpFingerprint } from "./TerpFingerprint";
import { TopTerps, fmtDoseMg, shortDate } from "./JarParts";
import { usePrefs, type Prefs, type TerpEntryMode } from "../prefs";

export type FirstNoseInput = Omit<AddCheckInInput, "batch_id">;
export interface FirstNoseEdit {
  existingId?: string | null;
  data: FirstNoseInput | null;
}

interface BatchModalProps {
  existingBatch?: Batch | null;
  strains: StrainSummary[];
  currency: string;
  settings?: AppSettings;
  onPrefs?: (patch: Partial<Prefs>) => void;
  onClose: () => void;
  onCreate: (input: CreateBatchInput, firstNose?: FirstNoseInput | null) => Promise<void>;
  onUpdate: (input: UpdateBatchInput, firstNose?: FirstNoseEdit) => Promise<void>;
}

interface SizePreset {
  label: string;
  amount: number;
  pieces?: number;
}

const CATEGORY_DEFAULTS: Record<
  Exclude<BatchCategory, "edible">,
  { unit: BatchUnit; presets: SizePreset[] }
> = {
  flower: {
    unit: "g",
    presets: [
      { label: "3.5g (⅛)", amount: 3.5 },
      { label: "7g (¼)", amount: 7 },
      { label: "14g (½)", amount: 14 },
      { label: "28g (oz)", amount: 28 },
    ],
  },
  concentrate: {
    unit: "g",
    presets: [
      { label: "0.5g", amount: 0.5 },
      { label: "1g", amount: 1 },
      { label: "2g", amount: 2 },
      { label: "3.5g", amount: 3.5 },
    ],
  },
  cart: {
    unit: "mL",
    presets: [
      { label: "0.5 mL", amount: 0.5 },
      { label: "1.0 mL", amount: 1 },
      { label: "2.0 mL", amount: 2 },
    ],
  },
};

function ediblePresetsFor(kind: IngestibleKind, unit: BatchUnit, nonPiece = false): SizePreset[] {
  if (kind === "tincture" || kind === "oil" || (nonPiece && kind !== "rso")) {
    return unit === "mL"
      ? [
          { label: "15 mL", amount: 15 },
          { label: "30 mL", amount: 30 },
          { label: "60 mL", amount: 60 },
        ]
      : [
          { label: "100mg", amount: 100 },
          { label: "300mg", amount: 300 },
          { label: "600mg", amount: 600 },
          { label: "900mg", amount: 900 },
        ];
  }
  if (kind === "rso") {
    return unit === "mL"
      ? [
          { label: "0.5 mL", amount: 0.5 },
          { label: "1.0 mL", amount: 1 },
          { label: "2.0 mL", amount: 2 },
        ]
      : [
          { label: "500mg", amount: 500 },
          { label: "700mg", amount: 700 },
          { label: "1000mg", amount: 1000 },
        ];
  }
  if (kind === "capsule" || kind === "capsules") {
    return [
      { label: "50mg · 10 caps", amount: 50, pieces: 10 },
      { label: "100mg · 10 caps", amount: 100, pieces: 10 },
      { label: "300mg · 30 caps", amount: 300, pieces: 30 },
      { label: "500mg · 50 caps", amount: 500, pieces: 50 },
    ];
  }
  if (kind === "drink") {
    return [
      { label: "2.5mg · 1 can", amount: 2.5, pieces: 1 },
      { label: "5mg · 1 can", amount: 5, pieces: 1 },
      { label: "10mg · 1 can", amount: 10, pieces: 1 },
      { label: "40mg · 4 pack", amount: 40, pieces: 4 },
    ];
  }
  return [
    { label: "100mg · 10 pcs", amount: 100, pieces: 10 },
    { label: "200mg · 20 pcs", amount: 200, pieces: 20 },
    { label: "50mg · 10 pcs", amount: 50, pieces: 10 },
    { label: "10mg · 2 pcs", amount: 10, pieces: 2 },
  ];
}

function productPlaceholderFor(kind: IngestibleKind): string {
  switch (kind) {
    case "tincture":
    case "oil":
      return "e.g. Reign Drops 30:0 Tincture";
    case "capsule":
    case "capsules":
      return "e.g. Balanced 1:1 Softgels";
    case "drink":
      return "e.g. Blood Orange Sparkling Tonic";
    case "rso":
      return "e.g. Full-Spectrum RSO Syringe";
    case "chocolate":
      return "e.g. Sea Salt Milk Chocolate Bar";
    default:
      return "e.g. Sour Cherry Gummies";
  }
}

function piecesLabelFor(kind: IngestibleKind): string {
  if (kind === "capsule" || kind === "capsules") return "Capsules";
  if (kind === "drink") return "Cans or bottles";
  return "Pieces";
}

export function BatchModal({
  existingBatch,
  strains,
  currency,
  settings,
  onPrefs,
  onClose,
  onCreate,
  onUpdate,
}: BatchModalProps) {
  const isEdit = Boolean(existingBatch);
  const prefs = usePrefs();
  const buyDefaults = settings?.buy_defaults ?? DEFAULT_BUY_DEFAULTS;
  const concentrateKinds = useMemo(() => {
    const base = [...(settings?.concentrate_kinds ?? DEFAULT_CONCENTRATE_KINDS)];
    if (
      existingBatch?.concentrate_kind &&
      !base.some((k) => k.id === existingBatch.concentrate_kind)
    ) {
      base.push({
        id: existingBatch.concentrate_kind,
        label: formatConcentrateKind(existingBatch.concentrate_kind),
      });
    }
    return base;
  }, [settings?.concentrate_kinds, existingBatch?.concentrate_kind]);

  const ingestibleKinds = useMemo(() => {
    const base = [...(settings?.ingestible_kinds ?? DEFAULT_INGESTIBLE_KINDS)];
    if (
      existingBatch?.ingestible_kind &&
      !base.some((k) => k.id === existingBatch.ingestible_kind)
    ) {
      base.push({
        id: existingBatch.ingestible_kind,
        label: formatIngestibleKind(existingBatch.ingestible_kind),
        non_piece: existingBatch.unit === "mL" && !existingBatch.pieces_total,
      });
    }
    return base;
  }, [
    settings?.ingestible_kinds,
    existingBatch?.ingestible_kind,
    existingBatch?.unit,
    existingBatch?.pieces_total,
  ]);

  const nowDate = new Date();
  const today = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`;

  const initialCat: BatchCategory = existingBatch?.category ?? buyDefaults.default_category;
  const initialStrainOptional =
    buyDefaults.strainless_categories.includes(initialCat) ||
    Boolean(existingBatch && !existingBatch.strain_id);

  const [category, setCategory] = useState<BatchCategory>(initialCat);
  const [concentrateKind, setConcentrateKind] = useState<ConcentrateKind>(
    existingBatch?.concentrate_kind ?? "",
  );
  const [ingestibleKind, setIngestibleKind] = useState<IngestibleKind>(
    existingBatch?.ingestible_kind ?? "",
  );
  const [productName, setProductName] = useState(() => {
    if (!existingBatch) return "";
    if (existingBatch.category === "edible" || !existingBatch.strain_id) {
      return existingBatch.product_name || existingBatch.strain_name;
    }
    return existingBatch.product_name;
  });
  const [strainName, setStrainName] = useState(existingBatch?.strain_name ?? "");
  const [hasStrainOrTerps, setHasStrainOrTerps] = useState(() => {
    if (existingBatch) {
      return Boolean(
        existingBatch.strain_id ||
          (existingBatch.category === "edible" &&
            (existingBatch.terpenes.length > 0 ||
              existingBatch.thc_pct != null ||
              existingBatch.cbd_pct != null ||
              existingBatch.cbg_pct != null ||
              existingBatch.total_terps_pct != null)),
      );
    }
    return Boolean(buyDefaults.expand_full_spectrum);
  });
  const [strainType, setStrainType] = useState<StrainType | null>(() => {
    if (existingBatch) return existingBatch.strain_type;
    return initialStrainOptional ? buyDefaults.strainless_default_type : "hybrid";
  });
  const [sativaPct, setSativaPct] = useState<number>(existingBatch?.sativa_pct ?? 50);
  const [lineage, setLineage] = useState(existingBatch?.lineage ?? "");
  const [unit, setUnit] = useState<BatchUnit>(() => {
    if (existingBatch) return existingBatch.unit;
    if (initialCat === "edible") return "mg";
    return CATEGORY_DEFAULTS[initialCat].unit;
  });
  const [initialAmount, setInitialAmount] = useState(() => {
    if (existingBatch) return String(existingBatch.initial_amount);
    if (initialCat === "edible") return String(ediblePresetsFor("", "mg")[0].amount);
    return String(CATEGORY_DEFAULTS[initialCat].presets[0].amount);
  });
  const [remainingAmount, setRemainingAmount] = useState(() => {
    if (existingBatch) return String(existingBatch.remaining_amount);
    if (initialCat === "edible") return String(ediblePresetsFor("", "mg")[0].amount);
    return String(CATEGORY_DEFAULTS[initialCat].presets[0].amount);
  });
  const [piecesTotal, setPiecesTotal] = useState(() => {
    if (existingBatch) return existingBatch.pieces_total != null ? String(existingBatch.pieces_total) : "";
    if (initialCat === "edible") {
      const p = ediblePresetsFor("", "mg")[0].pieces;
      return p ? String(p) : "";
    }
    return "";
  });
  const [piecesRemaining, setPiecesRemaining] = useState(() => {
    if (existingBatch) return existingBatch.pieces_remaining != null ? String(existingBatch.pieces_remaining) : "";
    if (initialCat === "edible") {
      const p = ediblePresetsFor("", "mg")[0].pieces;
      return p ? String(p) : "";
    }
    return "";
  });
  const [price, setPrice] = useState(existingBatch ? String(existingBatch.price) : "");
  const [grower, setGrower] = useState(existingBatch?.grower ?? "");
  const [dispensary, setDispensary] = useState(existingBatch?.dispensary ?? "");
  const [purchaseDate, setPurchaseDate] = useState(existingBatch?.purchase_date ?? today);
  const [harvestDate, setHarvestDate] = useState(existingBatch?.harvest_date ?? "");
  const [dateKind, setDateKind] = useState<DateKind>(existingBatch?.date_kind ?? "packaged");
  // The name the person already said "it's new" to, so the hint stays away for that name
  const [newNameConfirmed, setNewNameConfirmed] = useState("");
  const [batchCode, setBatchCode] = useState(existingBatch?.batch_code ?? "");
  const [thcPct, setThcPct] = useState(
    existingBatch?.thc_pct != null ? String(existingBatch.thc_pct) : "",
  );
  const [cbdPct, setCbdPct] = useState(
    existingBatch?.cbd_pct != null ? String(existingBatch.cbd_pct) : "",
  );
  const [cbgPct, setCbgPct] = useState(
    existingBatch?.cbg_pct != null ? String(existingBatch.cbg_pct) : "",
  );
  const [totalTerpsPct, setTotalTerpsPct] = useState(
    existingBatch?.total_terps_pct != null ? String(existingBatch.total_terps_pct) : "",
  );
  const [terpenes, setTerpenes] = useState<TerpeneEntry[]>(
    existingBatch?.terpenes ?? [],
  );
  const [terpPctDrafts, setTerpPctDrafts] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const t of existingBatch?.terpenes ?? []) {
      if (t.pct > 0) initial[t.name] = String(t.pct);
    }
    return initial;
  });
  const [terpMode, setTerpMode] = useState<TerpEntryMode>(() =>
    isEdit ? ((existingBatch?.terpenes ?? []).some((t) => t.pct > 0) ? "pct" : "dominant") : prefs.terpEntryMode,
  );
  const clockSet = new Set<string>(CLOCK_TERPENES);
  const commonSet = new Set<string>(COMMON_TERPENES);
  // Open "More" straight away when the jar already uses a non-clock built-in terpene
  const [showAllTerpenes, setShowAllTerpenes] = useState(() =>
    (existingBatch?.terpenes ?? []).some((t) => !clockSet.has(t.name) && commonSet.has(t.name)),
  );
  // Everything outside the twelve clock positions, including user-added terpenes
  const moreTerpenes = COMMON_TERPENES.filter((n) => !clockSet.has(n));
  const [customTerpName, setCustomTerpName] = useState("");
  const [customTerpPct, setCustomTerpPct] = useState("");
  const [photos, setPhotos] = useState<string[]>(existingBatch?.photos ?? []);
  const sessionUploadsRef = useRef<Set<string>>(new Set());
  const committedPhotosRef = useRef<Set<string>>(new Set(existingBatch?.photos ?? []));
  const [pinActive, setPinActive] = useState(!isEdit);
  const [status, setStatus] = useState<BatchStatus>(existingBatch?.status ?? "active");
  // Optional first impression on opening the jar; taste and scores wait for the review
  const existingNose =
    existingBatch?.checkins.find((c) => (c.entry_kind ? c.entry_kind === "nose" : c.overall_rating <= 0)) ??
    null;
  const [budFlaws, setBudFlaws] = useState<string[]>(existingBatch?.bud_flaws ?? []);
  const [firstAromas, setFirstAromas] = useState<string[]>(existingNose?.aromas ?? []);
  const [firstNote, setFirstNote] = useState(existingNose?.note ?? "");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const allBatches = useNoseBatches();

  const isEdible = category === "edible";
  const isConcentrate = category === "concentrate";
  const usesConcentrateKind = hasConcentrateKind(category);
  const isStrainOptional =
    buyDefaults.strainless_categories.includes(category) ||
    Boolean(isEdit && existingBatch && !existingBatch.strain_id && existingBatch.category === category);
  const selectedIngestibleDef = ingestibleKinds.find((k) => k.id === ingestibleKind);
  const isNonPieceIngestible =
    isEdible &&
    Boolean(
      selectedIngestibleDef
        ? selectedIngestibleDef.non_piece
        : ingestibleKind === "tincture" || ingestibleKind === "oil" || ingestibleKind === "rso",
    );
  const showPiecesField = isEdible && !isNonPieceIngestible;
  const showLabAndTerps = !isEdible || hasStrainOrTerps;
  const showFirstNose = !isEdible || buyDefaults.show_flower_sections_on_edible;
  const conditionCategories =
    buyDefaults.condition_categories ?? DEFAULT_BUY_DEFAULTS.condition_categories ?? [
      "flower",
      "concentrate",
      "cart",
      "edible",
    ];
  const showConditionSection = conditionCategories.includes(category) || (isEdit && budFlaws.length > 0);
  const conditionTags = useMemo(() => {
    const base = [...conditionTagsForCategory(category, settings)];
    for (const f of budFlaws) {
      if (!base.includes(f)) base.push(f);
    }
    return base;
  }, [category, settings, budFlaws]);

  // Previous product-named buys in this category for quick autocomplete
  const pastCategoryProducts = useMemo(() => {
    const map = new Map<string, Batch>();
    for (const b of allBatches) {
      if (b.category !== category) continue;
      const name = (b.product_name || (!b.strain_id ? b.strain_name : "")).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, b);
    }
    return [...map.values()];
  }, [allBatches, category]);

  const rawEffectiveTerpenes: TerpeneEntry[] =
    terpMode === "dominant" ? terpenes.map((t) => ({ name: t.name, pct: 0 })) : terpenes;
  const effectiveTerpenes: TerpeneEntry[] = showLabAndTerps ? rawEffectiveTerpenes : [];

  // Only which terpenes are listed matters here, so the raw list does as well as the dominant-only one
  const forecast = useMemo(
    () => forecastJar(allBatches, showLabAndTerps ? terpenes : []),
    [allBatches, terpenes, showLabAndTerps],
  );
  const forecastTags = useMemo(
    () => serializeTagSelection(Object.fromEntries(forecast.groups.map((g) => [g.family, g.subs]))),
    [forecast],
  );

  function handleTerpModeChange(next: TerpEntryMode) {
    setTerpMode(next);
    onPrefs?.({ terpEntryMode: next });
    if (next === "pct") {
      setTerpenes((prev) =>
        prev.map((t) => {
          const raw = terpPctDrafts[t.name];
          const parsed = raw !== undefined ? parseFloat(raw) : NaN;
          const restored =
            raw !== undefined && raw.trim() !== "" && !Number.isNaN(parsed)
              ? Math.max(0, Math.min(100, parsed))
              : t.pct;
          return { ...t, pct: restored };
        }),
      );
    }
  }

  // Clean up any uncommitted photos uploaded during this modal session when unmounting
  useEffect(() => {
    const uploads = sessionUploadsRef.current;
    const committed = committedPhotosRef.current;
    return () => {
      for (const fn of uploads) {
        if (!committed.has(fn)) {
          void api.deletePhoto(fn).catch(() => {});
        }
      }
    };
  }, []);

  function handleCategoryChange(next: BatchCategory) {
    const prevCat = category;
    const prevUnit = unit;
    setCategory(next);
    const nextStrainOptional = buyDefaults.strainless_categories.includes(next);

    if (next === "edible") {
      const curIngDef = ingestibleKinds.find((k) => k.id === ingestibleKind);
      const nonPiece = Boolean(
        curIngDef
          ? curIngDef.non_piece
          : ingestibleKind === "tincture" || ingestibleKind === "oil" || ingestibleKind === "rso",
      );
      const nextUnit: BatchUnit =
        isEdit && prevUnit === "mL"
          ? "mL"
          : nonPiece
            ? buyDefaults.non_piece_edible_unit
            : "mg";
      setUnit(nextUnit);
      const presets = ediblePresetsFor(ingestibleKind, nextUnit, nonPiece);
      if (!isEdit || prevCat !== "edible") {
        const first = presets[0];
        setInitialAmount(String(first.amount));
        setRemainingAmount(String(first.amount));
        setPiecesTotal(first.pieces ? String(first.pieces) : "");
        setPiecesRemaining(first.pieces ? String(first.pieces) : "");
      }
      if (!isEdit) {
        setDateKind("packaged");
      }
    } else {
      const def = CATEGORY_DEFAULTS[next];
      setUnit(def.unit);
      if (!isEdit || def.unit !== prevUnit) {
        const first = def.presets[0];
        setInitialAmount(String(first.amount));
        setRemainingAmount(String(first.amount));
      }
      setPiecesTotal("");
      setPiecesRemaining("");
    }

    if (!isEdit) {
      if (prevCat !== next) {
        const allowedFlaws = new Set(conditionTagsForCategory(next, settings));
        setBudFlaws((prev) => prev.filter((f) => allowedFlaws.has(f)));
      }
      if (nextStrainOptional) {
        if (!productName.trim() && strainName.trim() && !hasStrainOrTerps) {
          setProductName(strainName.trim());
          setStrainName("");
        }
        if (!strainName.trim()) {
          setStrainType(buyDefaults.strainless_default_type);
        }
      } else {
        if (strainType === null) setStrainType("hybrid");
        if (!strainName.trim() && productName.trim()) {
          setStrainName(productName.trim());
        }
      }
    } else if (!nextStrainOptional && strainType === null) {
      setStrainType("hybrid");
    }
  }

  function handleIngestibleKindChange(clicked: IngestibleKind) {
    const next: IngestibleKind = ingestibleKind === clicked ? "" : clicked;
    setIngestibleKind(next);
    const def = ingestibleKinds.find((k) => k.id === next);
    const nonPiece = Boolean(
      def ? def.non_piece : next === "tincture" || next === "oil" || next === "rso",
    );
    const nextUnit: BatchUnit = nonPiece
      ? isEdit && (unit === "mL" || unit === "mg")
        ? unit
        : buyDefaults.non_piece_edible_unit
      : "mg";
    if (unit !== nextUnit) setUnit(nextUnit);

    if (nonPiece) {
      setPiecesTotal("");
      setPiecesRemaining("");
    }
    if (!isEdit) {
      const first = ediblePresetsFor(next, nextUnit, nonPiece)[0];
      if (first) {
        setInitialAmount(String(first.amount));
        setRemainingAmount(String(first.amount));
        setPiecesTotal(first.pieces ? String(first.pieces) : "");
        setPiecesRemaining(first.pieces ? String(first.pieces) : "");
      }
    }
  }

  function handleEdibleUnitChange(nextUnit: "mg" | "mL") {
    if (unit === nextUnit) return;
    setUnit(nextUnit);
    if (!isEdit) {
      const first = ediblePresetsFor(ingestibleKind, nextUnit, isNonPieceIngestible)[0];
      if (first) {
        setInitialAmount(String(first.amount));
        setRemainingAmount(String(first.amount));
      }
    }
  }

  function handleProductNameChange(val: string) {
    setProductName(val);
    if (isEdit) return;
    const match = pastCategoryProducts.find(
      (b) => (b.product_name || b.strain_name).trim().toLowerCase() === val.trim().toLowerCase(),
    );
    if (match) {
      if (!grower.trim() && match.grower) setGrower(match.grower);
      if (isEdible && !ingestibleKind && match.ingestible_kind) setIngestibleKind(match.ingestible_kind);
      if (usesConcentrateKind && !concentrateKind && match.concentrate_kind) setConcentrateKind(match.concentrate_kind);
      setStrainType(match.strain_type);
      if (match.sativa_pct != null) setSativaPct(match.sativa_pct);
      if (match.strain_id && match.strain_name) {
        setHasStrainOrTerps(true);
        setStrainName(match.strain_name);
        if (match.lineage) setLineage(match.lineage);
      }
    }
  }

  function handleStrainNameChange(val: string) {
    setStrainName(val);
    const trimmed = val.trim();
    if (trimmed && strainType === null) {
      setStrainType("hybrid");
    }
    const match = strains.find(
      (s) => s.strain.name.toLowerCase() === trimmed.toLowerCase(),
    );
    if (match) {
      setStrainType(match.strain.strain_type);
      if (match.strain.sativa_pct != null) setSativaPct(match.strain.sativa_pct);
      if (match.strain.lineage) setLineage(match.strain.lineage);
    }
  }

  function handleToggleHasStrain(checked: boolean) {
    setHasStrainOrTerps(checked);
    if (!checked) {
      // Detaching a strain-linked buy keeps productName intact
      if (isEdit && !productName.trim() && strainName.trim()) {
        setProductName(strainName.trim());
      }
    } else if (strainName.trim() && strainType === null) {
      setStrainType("hybrid");
    }
  }

  function togglePresetTerpene(name: string) {
    const exists = terpenes.some((t) => t.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      setTerpenes((prev) => prev.filter((t) => t.name.toLowerCase() !== name.toLowerCase()));
      setTerpPctDrafts((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    } else {
      const raw = terpPctDrafts[name];
      const parsed = raw !== undefined ? parseFloat(raw) : NaN;
      const pctVal =
        terpMode === "pct" && raw !== undefined && raw.trim() !== "" && !Number.isNaN(parsed)
          ? Math.max(0, Math.min(100, parsed))
          : 0;
      setTerpenes((prev) => [...prev, { name, pct: pctVal }]);
    }
  }

  function updateTerpenePct(name: string, raw: string) {
    setTerpPctDrafts((prev) => ({ ...prev, [name]: raw }));
    const parsed = parseFloat(raw);
    const pct = raw.trim() === "" || Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(100, parsed));
    setTerpenes((prev) => prev.map((t) => (t.name === name ? { ...t, pct } : t)));
  }

  function removeTerpene(name: string) {
    setTerpenes((prev) => prev.filter((x) => x.name !== name));
    setTerpPctDrafts((prev) => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  function addCustomTerpene() {
    // "beta-pinene" typed by hand joins the Pinene chip instead of making a second entry
    const name = canonicalTerpeneName(customTerpName);
    if (!name) return;
    const pct = terpMode === "pct" ? parseFloat(customTerpPct) : 0;
    const cleanPct = Number.isNaN(pct) ? 0 : Math.max(0, Math.min(100, pct));
    setTerpenes((prev) => [
      ...prev.filter((t) => t.name.toLowerCase() !== name.toLowerCase()),
      { name, pct: cleanPct },
    ]);
    if (cleanPct > 0) {
      setTerpPctDrafts((prev) => ({ ...prev, [name]: String(cleanPct) }));
    }
    setCustomTerpName("");
    setCustomTerpPct("");
  }

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const saved = await uploadPhotoFiles(fileList, photos.length);
      if (saved.length > 0) {
        for (const fn of saved) sessionUploadsRef.current.add(fn);
        setPhotos((prev) => [...prev, ...saved].slice(0, MAX_BATCH_PHOTOS));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Photo upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const effectiveStrainName = isStrainOptional
    ? (hasStrainOrTerps ? strainName.trim() : "")
    : strainName.trim();
  const effectiveLineage = effectiveStrainName ? lineage.trim() : "";
  const strainRequiresType = Boolean(effectiveStrainName);
  const effectiveStrainType: StrainType | null = strainRequiresType
    ? (strainType ?? "hybrid")
    : isStrainOptional
      ? strainType
      : (strainType ?? "hybrid");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Ctrl/Cmd+Enter can submit again while the first save is still in flight
    if (busy) return;
    if (isStrainOptional) {
      if (!productName.trim() && !effectiveStrainName) {
        setError("Please enter a product name.");
        return;
      }
    } else if (!strainName.trim()) {
      setError("Please enter a strain name.");
      return;
    }

    const initAmt = parseFloat(initialAmount);
    if (Number.isNaN(initAmt) || initAmt <= 0) {
      setError("Please enter a valid quantity.");
      return;
    }

    const optNum = (s: string) => {
      const n = parseFloat(s);
      return s.trim() === "" || Number.isNaN(n) ? null : n;
    };
    const optInt = (s: string) => {
      const n = parseInt(s, 10);
      return s.trim() === "" || Number.isNaN(n) ? null : n;
    };

    let finalTerpenes = effectiveTerpenes;
    if (showLabAndTerps && customTerpName.trim()) {
      const extraName = canonicalTerpeneName(customTerpName);
      if (extraName) {
        const extraPctRaw = terpMode === "pct" ? parseFloat(customTerpPct) : 0;
        const extraPct = Number.isNaN(extraPctRaw) ? 0 : Math.max(0, Math.min(100, extraPctRaw));
        finalTerpenes = [
          ...finalTerpenes.filter((t) => t.name.toLowerCase() !== extraName.toLowerCase()),
          { name: extraName, pct: terpMode === "dominant" ? 0 : extraPct },
        ];
      }
    }

    const finalProductName = isStrainOptional ? productName.trim() : "";
    const finalIngestibleKind: IngestibleKind = isEdible ? ingestibleKind : "";
    const finalConcentrateKind: ConcentrateKind = usesConcentrateKind ? concentrateKind : "";
    const finalThcPct = showLabAndTerps ? optNum(thcPct) : null;
    const finalCbdPct = showLabAndTerps ? optNum(cbdPct) : null;
    const finalCbgPct = showLabAndTerps ? optNum(cbgPct) : null;
    const finalTotalTerpsPct = showLabAndTerps ? optNum(totalTerpsPct) : null;
    const finalBudFlaws = showConditionSection ? budFlaws : [];

    setBusy(true);
    setError(null);
    try {
      if (isEdit && existingBatch) {
        const remAmt = parseFloat(remainingAmount);
        const safeRem = Number.isNaN(remAmt)
          ? Math.min(initAmt, existingBatch.remaining_amount)
          : Math.min(initAmt, Math.max(0, remAmt));
        const pTotal = showPiecesField ? optInt(piecesTotal) : null;
        const pRemRaw = showPiecesField ? optInt(piecesRemaining) : null;
        const pRem = pTotal != null && pRemRaw != null ? Math.min(pTotal, Math.max(0, pRemRaw)) : pRemRaw;
        const hasFirstNose =
          showFirstNose &&
          (firstAromas.length > 0 || firstNote.trim().length > 0 || finalBudFlaws.length > 0);
        const firstNoseData: FirstNoseInput | null = hasFirstNose
          ? {
              entry_kind: "nose",
              overall_rating: 0,
              trend: "",
              aromas: firstAromas,
              tastes: [],
              note: firstNote.trim(),
            }
          : null;
        await onUpdate(
          {
            id: existingBatch.id,
            product_name: finalProductName,
            strain_name: effectiveStrainName,
            strain_type: effectiveStrainType,
            sativa_pct: effectiveStrainType === "hybrid" ? sativaPct : null,
            lineage: effectiveLineage,
            category,
            ingestible_kind: finalIngestibleKind,
            concentrate_kind: finalConcentrateKind,
            grower: grower.trim(),
            dispensary: dispensary.trim(),
            purchase_date: purchaseDate,
            harvest_date: harvestDate,
            date_kind: dateKind,
            batch_code: batchCode.trim(),
            initial_amount: initAmt,
            remaining_amount: safeRem,
            unit,
            pieces_total: pTotal,
            pieces_remaining: pRem,
            price: parseFloat(price) || 0,
            thc_pct: finalThcPct,
            cbd_pct: finalCbdPct,
            cbg_pct: finalCbgPct,
            total_terps_pct: finalTotalTerpsPct,
            terpenes: finalTerpenes,
            status,
            photos,
            bud_flaws: finalBudFlaws,
          },
          showFirstNose
            ? { existingId: existingNose?.id ?? null, data: firstNoseData }
            : undefined,
        );
      } else {
        // First impression: aroma, condition, and a note on opening the jar. Taste and scores wait for review.
        const hasFirstNose =
          showFirstNose &&
          (firstAromas.length > 0 || firstNote.trim().length > 0 || finalBudFlaws.length > 0);
        const firstNose: FirstNoseInput | null = hasFirstNose
          ? {
              entry_kind: "nose",
              overall_rating: 0,
              trend: "",
              aromas: firstAromas,
              tastes: [],
              note: firstNote.trim(),
            }
          : null;
        await onCreate(
          {
            product_name: finalProductName,
            strain_name: effectiveStrainName,
            strain_type: effectiveStrainType,
            sativa_pct: effectiveStrainType === "hybrid" ? sativaPct : null,
            lineage: effectiveLineage,
            category,
            ingestible_kind: finalIngestibleKind,
            concentrate_kind: finalConcentrateKind,
            grower: grower.trim(),
            dispensary: dispensary.trim(),
            purchase_date: purchaseDate,
            harvest_date: harvestDate,
            date_kind: dateKind,
            batch_code: batchCode.trim(),
            initial_amount: initAmt,
            unit,
            pieces_total: showPiecesField ? optInt(piecesTotal) : null,
            price: parseFloat(price) || 0,
            thc_pct: finalThcPct,
            cbd_pct: finalCbdPct,
            cbg_pct: finalCbgPct,
            total_terps_pct: finalTotalTerpsPct,
            terpenes: finalTerpenes,
            photos,
            bud_flaws: finalBudFlaws,
            pin_active: pinActive,
          },
          firstNose,
        );
      }
      committedPhotosRef.current = new Set(photos);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save batch.");
    } finally {
      setBusy(false);
    }
  }

  const parsedPrice = parseFloat(price);
  const parsedAmt = parseFloat(initialAmount);
  const parsedPieces = parseInt(piecesTotal, 10);
  const perPieceMg =
    showPiecesField &&
    unit === "mg" &&
    !Number.isNaN(parsedAmt) &&
    parsedAmt > 0 &&
    !Number.isNaN(parsedPieces) &&
    parsedPieces > 0
      ? parsedAmt / parsedPieces
      : null;

  const unitCost =
    !Number.isNaN(parsedPrice) && !Number.isNaN(parsedAmt) && parsedAmt > 0
      ? parsedPrice / parsedAmt
      : null;

  const priceHint =
    unitCost != null
      ? unit === "mg"
        ? `${currency}${(unitCost * 10).toFixed(2)} per 10 mg`
        : `${currency}${unitCost.toFixed(2)} per ${unit}`
      : undefined;

  // Anything typed worth asking about before the dialog closes
  const snapshot = JSON.stringify([
    productName, strainName, hasStrainOrTerps, strainType, sativaPct, lineage, category, ingestibleKind,
    concentrateKind, unit, initialAmount, remainingAmount, piecesTotal, piecesRemaining, price, grower, dispensary,
    purchaseDate, harvestDate, dateKind, batchCode, thcPct, cbdPct, cbgPct, totalTerpsPct,
    effectiveTerpenes, customTerpName, photos, budFlaws, pinActive, status, firstAromas, firstNote,
  ]);
  const initialSnapshot = useRef(snapshot);

  const known = effectiveStrainName
    ? strains.find((s) => s.strain.name.toLowerCase() === effectiveStrainName.toLowerCase())
    : undefined;
  const pooled = isPooledCategory(category);
  const lookalike = useMemo(
    () =>
      effectiveStrainName && effectiveStrainName !== newNameConfirmed
        ? similarStrains(effectiveStrainName, strains)[0] ?? null
        : null,
    [effectiveStrainName, newNameConfirmed, strains],
  );
  const typeLabel = formatStrainTypeLabel(
    effectiveStrainType,
    effectiveStrainType === "hybrid" ? sativaPct : null,
  );
  const pct = (s: string) => {
    const n = parseFloat(s);
    return s.trim() === "" || Number.isNaN(n) ? null : n;
  };
  const listedTerpSum = useMemo(
    () => Math.round(terpenes.reduce((sum, t) => sum + (t.pct > 0 ? t.pct : 0), 0) * 100) / 100,
    [terpenes],
  );
  const parsedTotalTerps = pct(totalTerpsPct);
  const terpSumDiffers =
    listedTerpSum > 0 && (parsedTotalTerps == null || Math.abs(parsedTotalTerps - listedTerpSum) >= 0.005);
  const terpSumExceedsTotal = parsedTotalTerps != null && listedTerpSum > parsedTotalTerps + 0.005;

  const currentPresets = isEdible
    ? ediblePresetsFor(ingestibleKind, unit, isNonPieceIngestible)
    : CATEGORY_DEFAULTS[category].presets;

  const previewTitle = isStrainOptional
    ? productName.trim() || effectiveStrainName || "Product name"
    : strainName.trim() || "Strain name";
  const previewSub = batchSubtitle({
    product_name: isStrainOptional ? productName.trim() : "",
    strain_name: effectiveStrainName,
    lineage: effectiveLineage,
    category,
    ingestible_kind: isEdible ? ingestibleKind : "",
    concentrate_kind: usesConcentrateKind ? concentrateKind : "",
  });

  const hasPotencyLine =
    (isEdible && unit === "mg" && !Number.isNaN(parsedAmt) && parsedAmt > 0) ||
    (showLabAndTerps &&
      (pct(thcPct) != null || (pct(cbdPct) != null && pct(cbdPct)! > 0) || pct(totalTerpsPct) != null)) ||
    Boolean(effectiveStrainType);

  const preview = (
    <div className="label-preview" aria-label="Jar label preview">
      <span className="lbl">Label preview</span>
      <div className="jar lp-jar">
        <div className="row1">
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3>{previewTitle}</h3>
            <div className="lin">{previewSub}</div>
          </div>
          {effectiveTerpenes.length > 0 && <TerpFingerprint terpenes={effectiveTerpenes} size={40} />}
        </div>
        {hasPotencyLine && (
          <div className="pot">
            {isEdible && unit === "mg" && !Number.isNaN(parsedAmt) && parsedAmt > 0 && (
              <>
                {perPieceMg != null && (
                  <span>
                    <b>{fmtDoseMg(perPieceMg)} mg</b>/pc
                  </span>
                )}
                <span>
                  <b>{fmtDoseMg(parsedAmt)} mg</b> total
                </span>
              </>
            )}
            {showLabAndTerps && pct(thcPct) != null && (
              <span>
                <b>{pct(thcPct)!.toFixed(1)}%</b> THC
              </span>
            )}
            {showLabAndTerps && pct(cbdPct) != null && pct(cbdPct)! > 0 && (
              <span>
                <b>{pct(cbdPct)!.toFixed(1)}%</b> CBD
              </span>
            )}
            {showLabAndTerps && pct(totalTerpsPct) != null && (
              <span>
                <b>{pct(totalTerpsPct)!.toFixed(1)}%</b> terps
              </span>
            )}
            {effectiveStrainType && (
              <span className={`badge badge-${effectiveStrainType}`}>{typeLabel}</span>
            )}
          </div>
        )}
        <TopTerps terpenes={effectiveTerpenes} />
        {showFirstNose && firstAromas.length > 0 && (
          <div className="lp-tags">
            <GroupedTagPills tags={firstAromas} />
          </div>
        )}
        <dl className="facts">
          <dt>Size</dt>
          <dd className="num">
            {Number.isNaN(parsedAmt) ? "—" : `${parsedAmt} ${unit}`}
            {showPiecesField && piecesTotal ? ` · ${piecesTotal} pcs` : ""}
          </dd>
          <dt>Paid</dt>
          <dd className="num">
            {Number.isNaN(parsedPrice) ? "—" : `${currency}${parsedPrice.toFixed(2)}`}
            {unitCost != null && (
              <span className="muted">
                {" · "}
                {unit === "mg"
                  ? `${currency}${(unitCost * 10).toFixed(2)}/10mg`
                  : `${currency}${unitCost.toFixed(2)}/${unit}`}
              </span>
            )}
          </dd>
          {(grower.trim() || dispensary.trim()) && (
            <>
              <dt>From</dt>
              <dd>{[grower.trim(), dispensary.trim()].filter(Boolean).join(" · ")}</dd>
            </>
          )}
          {harvestDate && (
            <>
              <dt>{DATE_KIND_LABELS[dateKind]}</dt>
              <dd className="num">{shortDate(harvestDate)}</dd>
            </>
          )}
        </dl>
      </div>
      {forecastTags.length > 0 && (
        <div className="lp-forecast">
          <span className="lbl">{forecast.personal ? "Your nose expects" : "Textbook nose"}</span>
          <GroupedTagPills tags={forecastTags} />
        </div>
      )}
      {known && !isEdit && (
        <p className="lp-note">
          Already in your library: {known.batch_count} {known.batch_count === 1 ? "buy" : "buys"}
          {known.avg_rating != null ? `, rated ${known.avg_rating.toFixed(1)}` : ""}. Type and lineage were filled in from it.
        </p>
      )}
      {isStrainOptional && !effectiveStrainName && (
        <p className="lp-note">
          Stays in Jars and Insights only — won't add a strain entry to your Library.
        </p>
      )}
      <p className="lp-note lp-kbd">Ctrl+Enter saves from anywhere in the form.</p>
    </div>
  );

  let secNum = 0;
  const nextSec = () => String(++secNum).padStart(2, "0");

  const strainInputBlock = (optional: boolean) => (
    <>
      <Field
        label="Strain name"
        hint={optional ? "optional · links to Library" : "required"}
        htmlFor="bm-name"
      >
        <input
          id="bm-name"
          className="input"
          list="strain-suggestions"
          placeholder="e.g. Permanent Marker"
          value={strainName}
          onChange={(e) => handleStrainNameChange(e.target.value)}
          autoComplete="off"
        />
        <datalist id="strain-suggestions">
          {strains.map((s) => (
            <option key={s.strain.id} value={s.strain.name} />
          ))}
        </datalist>
        {lookalike && (
          <p className="fld-suggest" role="status">
            Did you mean <b>{lookalike.strain.name}</b>? It's already in your library
            {lookalike.batch_count > 0
              ? ` (${lookalike.batch_count} ${lookalike.batch_count === 1 ? "buy" : "buys"})`
              : ""}
            .
            <span className="fld-suggest-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => handleStrainNameChange(lookalike.strain.name)}
              >
                Use {lookalike.strain.name}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setNewNameConfirmed(effectiveStrainName)}>
                No, it's a new strain
              </button>
            </span>
          </p>
        )}
      </Field>
      <Field label="Lineage" hint={optional ? "optional" : undefined} htmlFor="bm-lineage">
        <input
          id="bm-lineage"
          className="input"
          placeholder="e.g. Biscotti × Jealousy"
          value={lineage}
          onChange={(e) => setLineage(e.target.value)}
        />
      </Field>
    </>
  );

  const typePickerBlock = (allowNone: boolean) => (
    <>
      <Field label="Type" wide>
        <div className="segmented seg-fill" role="radiogroup" aria-label="Strain type">
          {allowNone && (
            <button
              type="button"
              role="radio"
              aria-checked={effectiveStrainType === null}
              className={`segmented-btn ${effectiveStrainType === null ? "active" : ""}`}
              onClick={() => setStrainType(null)}
            >
              No type
            </button>
          )}
          {(["indica", "hybrid", "sativa", "cbd"] as StrainType[]).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={effectiveStrainType === t}
              className={`segmented-btn ${effectiveStrainType === t ? "active" : ""}`}
              onClick={() => setStrainType(t)}
            >
              {t === "cbd" ? "CBD" : t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </Field>
      {effectiveStrainType === "hybrid" && (
        <div className="fld wide hybrid">
          <div className="hybrid-scale num">
            <span style={{ color: "var(--indica)" }}>Indica {100 - sativaPct}%</span>
            <span className="hybrid-mid">
              {sativaPct === 50 ? "Balanced" : sativaPct < 50 ? "Indica-leaning" : "Sativa-leaning"}
            </span>
            <span style={{ color: "var(--sativa)" }}>Sativa {sativaPct}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={sativaPct}
            onChange={(e) => setSativaPct(Number(e.target.value))}
            className="hybrid-slider"
            aria-label="Indica to sativa balance"
          />
        </div>
      )}
    </>
  );

  return (
    <Dialog
      size="lg"
      kicker={isEdit ? "Edit buy" : "New buy"}
      title={isEdit && existingBatch ? batchTitle(existingBatch) : "Log a buy"}
      subtitle={
        isStrainOptional
          ? "Only the product name and amount are required. Link a strain only when it's strain-specific or full-spectrum."
          : "Only the strain and the amount are required. Everything else makes the label and the insights better."
      }
      aside={preview}
      onSubmit={handleSubmit}
      isDirty={() => snapshot !== initialSnapshot.current}
      dirtyMessage={isEdit ? "Discard your edits to this buy?" : "Discard this buy?"}
      onClose={onClose}
      footer={
        <>
          {error ? (
            <span className="dlg-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="dlg-foot-note">
              {isEdit
                ? effectiveStrainName
                  ? "Type & lineage belong to the strain; item details apply to this buy."
                  : "Applies to this item only."
                : pooled
                  ? "Adds to your total stash."
                  : "Tracked on its own."}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || uploading}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Add to stash"}
          </button>
        </>
      }
    >
      <DlgSection n={nextSec()} title="Format & amount">
        <div className="fgrid">
          <Field label="Format" wide>
            <div className="segmented seg-fill" role="radiogroup" aria-label="Format">
              {(["flower", "concentrate", "cart", "edible"] as BatchCategory[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={category === c}
                  className={`segmented-btn ${category === c ? "active" : ""}`}
                  onClick={() => handleCategoryChange(c)}
                >
                  {CATEGORY_LABELS[c]}
                </button>
              ))}
            </div>
          </Field>

          {usesConcentrateKind && concentrateKinds.length > 0 && (
            <div className="fld wide">
              <span className="fld-label">Concentrate type</span>
              <div className="chips" role="group" aria-label="Concentrate type">
                {concentrateKinds.map((k) => {
                  const on = concentrateKind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      aria-pressed={on}
                      className={`chip ${on ? "selected" : ""}`}
                      onClick={() => setConcentrateKind(on ? "" : k.id)}
                    >
                      {k.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {isEdible && ingestibleKinds.length > 0 && (
            <div className="fld wide">
              <span className="fld-label">Sub-category</span>
              <div className="chips" role="group" aria-label="Ingestible sub-category">
                {ingestibleKinds.map((k) => {
                  const on = ingestibleKind === k.id;
                  return (
                    <button
                      key={k.id}
                      type="button"
                      aria-pressed={on}
                      className={`chip ${on ? "selected" : ""}`}
                      onClick={() => handleIngestibleKindChange(k.id)}
                    >
                      {k.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="fld wide">
            <span className="fld-label">Common sizes</span>
            <div className="chips">
              {currentPresets.map((p) => {
                const on =
                  parseFloat(initialAmount) === p.amount &&
                  (!p.pieces || piecesTotal === String(p.pieces));
                return (
                  <button
                    key={p.label}
                    type="button"
                    className={`chip ${on ? "selected" : ""}`}
                    onClick={() => {
                      setInitialAmount(String(p.amount));
                      if (!isEdit) setRemainingAmount(String(p.amount));
                      else if (parseFloat(remainingAmount) > p.amount) setRemainingAmount(String(p.amount));
                      if (p.pieces) {
                        setPiecesTotal(String(p.pieces));
                        if (!isEdit) setPiecesRemaining(String(p.pieces));
                        else if (parseInt(piecesRemaining, 10) > p.pieces) setPiecesRemaining(String(p.pieces));
                      } else if (isEdible) {
                        setPiecesTotal("");
                        setPiecesRemaining("");
                      }
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isNonPieceIngestible ? (
            <div className="fld">
              <div className="fld-label fld-label-row">
                <label htmlFor="bm-amount">{unit === "mg" ? "Total THC / cannabinoids" : "Bottle or syringe volume"}</label>
                <div className="segmented seg-xs" role="radiogroup" aria-label="Ingestible unit">
                  {(["mg", "mL"] as const).map((u) => (
                    <button
                      key={u}
                      type="button"
                      role="radio"
                      aria-checked={unit === u}
                      className={`segmented-btn ${unit === u ? "active" : ""}`}
                      onClick={() => handleEdibleUnitChange(u)}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
              <span className="affix">
                <input
                  id="bm-amount"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  className="input num"
                  value={initialAmount}
                  onChange={(e) => setInitialAmount(e.target.value)}
                />
                <span className="affix-unit">{unit}</span>
              </span>
            </div>
          ) : (
            <Field label={isEdible ? "Total mg" : "Amount"} hint="required" htmlFor="bm-amount">
              <span className="affix">
                <input
                  id="bm-amount"
                  type="number"
                  step="any"
                  min="0"
                  inputMode="decimal"
                  className="input num"
                  value={initialAmount}
                  onChange={(e) => setInitialAmount(e.target.value)}
                />
                <span className="affix-unit">{unit}</span>
              </span>
            </Field>
          )}

          {showPiecesField && (
            <Field
              label={piecesLabelFor(ingestibleKind)}
              hint={perPieceMg != null ? `${fmtDoseMg(perPieceMg)} mg each` : "optional"}
              htmlFor="bm-pieces"
            >
              <input
                id="bm-pieces"
                type="number"
                min="1"
                inputMode="numeric"
                className="input num"
                placeholder="10"
                value={piecesTotal}
                onChange={(e) => setPiecesTotal(e.target.value)}
              />
            </Field>
          )}

          <Field
            label="Price"
            hint={priceHint}
            htmlFor="bm-price"
          >
            <span className="affix affix-pre">
              <span className="affix-unit">{currency}</span>
              <input
                id="bm-price"
                type="number"
                step="0.01"
                min="0"
                inputMode="decimal"
                className="input num"
                placeholder={isEdible ? "18.00" : "45.00"}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />
            </span>
          </Field>
        </div>
      </DlgSection>

      {isStrainOptional ? (
        <DlgSection n={nextSec()} title="Product & type">
          <div className="fgrid">
            <Field label="Product name" hint="required" htmlFor="bm-product" wide>
              <input
                id="bm-product"
                className="input"
                list="product-name-suggestions"
                placeholder={
                  isEdible
                    ? productPlaceholderFor(ingestibleKind)
                    : isConcentrate
                      ? "e.g. Temple Ball Hash, CBN Isolate…"
                      : category === "cart"
                        ? "e.g. Pineapple Distillate 510…"
                        : "e.g. House Blend Pre-Rolls…"
                }
                value={productName}
                onChange={(e) => handleProductNameChange(e.target.value)}
                autoComplete="off"
              />
              {pastCategoryProducts.length > 0 && (
                <datalist id="product-name-suggestions">
                  {pastCategoryProducts.map((b) => {
                    const name = b.product_name || b.strain_name;
                    return <option key={b.id} value={name} />;
                  })}
                </datalist>
              )}
            </Field>

            {typePickerBlock(!strainRequiresType)}

            <label className="check check-inline">
              <input
                type="checkbox"
                checked={hasStrainOrTerps}
                onChange={(e) => handleToggleHasStrain(e.target.checked)}
              />
              <span>
                <b>Strain-specific or full-spectrum</b>
                <small>
                  {isEdible
                    ? "Add a strain (links to your Library), lineage, or lab terpenes — e.g. hash rosin gummies or RSO."
                    : "Link this buy to a strain in your Library and record its lineage."}
                </small>
              </span>
            </label>

            {hasStrainOrTerps && strainInputBlock(true)}
          </div>
        </DlgSection>
      ) : (
        <DlgSection n={nextSec()} title="Strain">
          <div className="fgrid">
            {strainInputBlock(false)}
            {typePickerBlock(false)}
          </div>
        </DlgSection>
      )}

      <DlgSection n={nextSec()} title="Where it's from">
        <div className="fgrid">
          <Field label={isEdible ? "Brand or producer" : "Grower or brand"} htmlFor="bm-grower">
            <input
              id="bm-grower"
              className="input"
              placeholder={isEdible ? "e.g. Wana" : "e.g. Northline"}
              value={grower}
              onChange={(e) => setGrower(e.target.value)}
            />
          </Field>
          <Field label="Dispensary" htmlFor="bm-disp">
            <input
              id="bm-disp"
              className="input"
              placeholder="e.g. Corner Store"
              value={dispensary}
              onChange={(e) => setDispensary(e.target.value)}
            />
          </Field>
          <Field label="Bought" htmlFor="bm-bought">
            <input
              id="bm-bought"
              type="date"
              className="input num"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </Field>
          {isEdible && dateKind === "packaged" ? (
            <Field label="Packaged on" htmlFor="bm-harvest">
              <input
                id="bm-harvest"
                type="date"
                className="input num"
                value={harvestDate}
                onChange={(e) => setHarvestDate(e.target.value)}
              />
            </Field>
          ) : (
            <div className="fld">
              <div className="fld-label fld-label-row">
                <label htmlFor="bm-harvest">{DATE_KIND_LABELS[dateKind]} on</label>
                <div className="segmented seg-xs" role="radiogroup" aria-label="Which date is on the label">
                  {(["packaged", "harvest"] as DateKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      role="radio"
                      aria-checked={dateKind === k}
                      className={`segmented-btn ${dateKind === k ? "active" : ""}`}
                      onClick={() => setDateKind(k)}
                    >
                      {DATE_KIND_LABELS[k]}
                    </button>
                  ))}
                </div>
              </div>
              <input
                id="bm-harvest"
                type="date"
                className="input num"
                value={harvestDate}
                onChange={(e) => setHarvestDate(e.target.value)}
              />
            </div>
          )}
          <Field label="Batch or lot code" htmlFor="bm-code">
            <input
              id="bm-code"
              className="input num"
              placeholder="e.g. B-2604-GM"
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value)}
            />
          </Field>
        </div>
      </DlgSection>

      {showLabAndTerps && (
        <DlgSection n={nextSec()} title="Lab results">
          <div className="fgrid fgrid-4">
            {(
              [
                ["THC", thcPct, setThcPct, "26.4", 100],
                ["CBD", cbdPct, setCbdPct, "0.1", 100],
                ["CBG", cbgPct, setCbgPct, "0.8", 100],
                ["Total terps", totalTerpsPct, setTotalTerpsPct, "3.2", 30],
              ] as [string, string, (v: string) => void, string, number][]
            ).map(([label, value, set, ph, max]) => (
              <Field key={label} label={label} htmlFor={`bm-${label}`}>
                <span className="affix">
                  <input
                    id={`bm-${label}`}
                    type="number"
                    step="0.01"
                    min="0"
                    max={max}
                    inputMode="decimal"
                    className="input num"
                    placeholder={ph}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  />
                  <span className="affix-unit">%</span>
                </span>
              </Field>
            ))}
          </div>
        </DlgSection>
      )}

      {showLabAndTerps && (
        <DlgSection
          n={nextSec()}
          title="Terpenes"
          action={
            <button
              type="button"
              className="btn btn-sm"
              aria-expanded={showAllTerpenes}
              onClick={() => setShowAllTerpenes((v) => !v)}
            >
              {showAllTerpenes ? "Fewer" : `More (${moreTerpenes.length})`}
            </button>
          }
        >
          <div className="fld" style={{ marginBottom: 12 }}>
            <span className="fld-label">The label gives</span>
            <div className="segmented" role="group" aria-label="The label gives">
              <button
                type="button"
                className={`segmented-btn ${terpMode === "dominant" ? "active" : ""}`}
                aria-pressed={terpMode === "dominant"}
                onClick={() => handleTerpModeChange("dominant")}
              >
                Dominant terpenes only
              </button>
              <button
                type="button"
                className={`segmented-btn ${terpMode === "pct" ? "active" : ""}`}
                aria-pressed={terpMode === "pct"}
                onClick={() => handleTerpModeChange("pct")}
              >
                Percentages
              </button>
            </div>
          </div>
          <p className="fld-hint terp-hint">The twelve clock terpenes. Pick what the label lists.</p>
          <div className="chips">
            {CLOCK_TERPENES.map((name) => {
              const on = terpenes.some((t) => t.name.toLowerCase() === name.toLowerCase());
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  className={`chip chip-terp ${on ? "selected" : ""}`}
                  style={{ "--terp": terpColorVar(name) } as React.CSSProperties}
                  onClick={() => togglePresetTerpene(name)}
                >
                  <i className="terp-dot" aria-hidden="true" />
                  {name}
                </button>
              );
            })}
          </div>
          {showAllTerpenes && (
            <div className="chips chips-more">
              {moreTerpenes.map((name) => {
                const on = terpenes.some((t) => t.name.toLowerCase() === name.toLowerCase());
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    className={`chip chip-terp ${on ? "selected" : ""}`}
                    style={{ "--terp": terpColorVar(name) } as React.CSSProperties}
                    onClick={() => togglePresetTerpene(name)}
                  >
                    <i className="terp-dot" aria-hidden="true" />
                    {name}
                  </button>
                );
              })}
            </div>
          )}
          {(() => {
            const customSelected = terpenes.filter(
              (t) => !COMMON_TERPENES.some((c) => c.toLowerCase() === t.name.toLowerCase()),
            );
            return (
              customSelected.length > 0 && (
                <div className="chips chips-more">
                  {customSelected.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      aria-pressed="true"
                      className="chip chip-terp selected"
                      style={{ "--terp": terpColorVar(t.name) } as React.CSSProperties}
                      onClick={() => removeTerpene(t.name)}
                      title={`Remove ${t.name}`}
                    >
                      <i className="terp-dot" aria-hidden="true" />
                      {t.name} ×
                    </button>
                  ))}
                </div>
              )
            );
          })()}

          {terpMode === "pct" && terpenes.length > 0 && (
            <div className="terp-edit">
              {terpenes.map((t) => (
                <div className="terp-edit-row" key={t.name}>
                  <span className="terp-edit-name">
                    <i className="terp-dot" aria-hidden="true" style={{ "--terp": terpColorVar(t.name) } as React.CSSProperties} />
                    {t.name}
                  </span>
                  <span className="lead" />
                  <span className="affix">
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      inputMode="decimal"
                      placeholder="—"
                      aria-label={`${t.name} percentage`}
                      className="input num"
                      value={terpPctDrafts[t.name] ?? (t.pct > 0 ? String(t.pct) : "")}
                      onChange={(e) => updateTerpenePct(t.name, e.target.value)}
                    />
                    <span className="affix-unit">%</span>
                  </span>
                  <button
                    type="button"
                    className="row-x"
                    onClick={() => removeTerpene(t.name)}
                    aria-label={`Remove ${t.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
              <div className="terp-sum-bar">
                <span className="terp-sum-val num">
                  Sum: <b>{listedTerpSum.toFixed(2)}%</b>
                </span>
                {terpSumExceedsTotal && parsedTotalTerps != null && (
                  <span className="terp-sum-warn" role="status">
                    Listed terpenes exceed total terps ({parsedTotalTerps.toFixed(2)}%)
                  </span>
                )}
                {terpSumDiffers && (
                  <button
                    type="button"
                    className="linkish terp-sum-btn"
                    onClick={() => setTotalTerpsPct(listedTerpSum.toFixed(2))}
                  >
                    Set as total
                  </button>
                )}
              </div>
            </div>
          )}

          <div className={`terp-add ${terpMode === "dominant" ? "terp-add-dom" : ""}`}>
            <input
              className="input"
              value={customTerpName}
              onChange={(e) => setCustomTerpName(e.target.value)}
              placeholder="Another terpene, e.g. Sabinene"
              aria-label="Custom terpene name"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  addCustomTerpene();
                }
              }}
            />
            {terpMode === "pct" && (
              <span className="affix">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  className="input num"
                  placeholder="0.45"
                  aria-label="Custom terpene percentage"
                  value={customTerpPct}
                  onChange={(e) => setCustomTerpPct(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
                      e.preventDefault();
                      addCustomTerpene();
                    }
                  }}
                />
                <span className="affix-unit">%</span>
              </span>
            )}
            <button type="button" className="btn" onClick={addCustomTerpene} disabled={!customTerpName.trim()}>
              Add
            </button>
          </div>
        </DlgSection>
      )}

      {showFirstNose && (
        <DlgSection n={nextSec()} title="First impression">
          <p className="fld-hint">
            Optional — log how it smells and looks right on opening. Taste and scores come later when you review it.
          </p>
          <div className="fld-head-row">
            <span className="fld-label">
              {category === "cart" ? "Aroma · off the tip" : isEdible ? "Aroma" : "Aroma · out of the jar"}
            </span>
            {firstAromas.length > 0 && (
              <button type="button" className="linkish fld-act" onClick={() => setFirstAromas([])}>
                Clear
              </button>
            )}
          </div>
          <FlavorDrawer selected={firstAromas} onChange={setFirstAromas} terpenes={terpenes} />

          <Field label="First-impression note" hint="optional" htmlFor="bm-first-note">
            <input
              id="bm-first-note"
              className="input"
              maxLength={300}
              placeholder={
                isConcentrate
                  ? "Wet badder sheen, loud papaya and gas right off the lid…"
                  : category === "cart"
                    ? "Clean live-rosin citrus aroma right out of the tube…"
                    : isEdible
                      ? "Bright sour cherry aroma on opening the pack…"
                      : "Sticky cure, loud blood-orange and diesel right off the seal…"
              }
              value={firstNote}
              onChange={(e) => setFirstNote(e.target.value)}
            />
          </Field>
        </DlgSection>
      )}

      {showConditionSection && conditionTags.length > 0 && (
        <DlgSection n={nextSec()} title={CONDITION_SECTION_COPY[category].buyTitle}>
          <p className="fld-hint">{CONDITION_SECTION_COPY[category].buyHint}</p>
          <div className="chips">
            {conditionTags.map((tag) => {
              const on = budFlaws.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={on}
                  className={`chip ${on ? "selected-danger" : ""}`}
                  onClick={() => setBudFlaws(on ? budFlaws.filter((x) => x !== tag) : [...budFlaws, tag])}
                >
                  {tag}
                </button>
              );
            })}
          </div>
        </DlgSection>
      )}

      <DlgSection
        n={nextSec()}
        title="Photos"
        action={
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? "Saving…" : "Add photos"}
          </button>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          style={{ display: "none" }}
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div
          className={`drop ${photos.length ? "has" : ""}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFiles(e.dataTransfer.files);
          }}
        >
          {photos.map((fn) => (
            <div className="thumb" key={fn}>
              <PhotoThumb filename={fn} style={{ width: "100%", height: "100%", display: "block" }} />
              <button
                type="button"
                className="row-x"
                onClick={() => {
                  setPhotos((prev) => prev.filter((p) => p !== fn));
                  if (sessionUploadsRef.current.has(fn) && !committedPhotosRef.current.has(fn)) {
                    sessionUploadsRef.current.delete(fn);
                    void api.deletePhoto(fn).catch(() => {});
                  }
                }}
                aria-label="Remove photo"
              >
                ×
              </button>
            </div>
          ))}
          <button type="button" className="drop-hint" onClick={() => fileRef.current?.click()}>
            {photos.length
              ? "Add more"
              : isEdible
                ? "Drop package or label photos here, or click to browse"
                : "Drop bud or lab-label photos here, or click to browse"}
            <small>PNG, JPG or WebP</small>
          </button>
        </div>
      </DlgSection>

      {isEdit ? (
        <DlgSection n={nextSec()} title="Status">
          <div className="fgrid">
            <Field label="Status" wide>
              <div className="segmented seg-fill" role="radiogroup" aria-label="Status">
                {(
                  [
                    ["active", "Active"],
                    ["empty", "Finished"],
                    ["archived", "Archived"],
                  ] as [BatchStatus, string][]
                ).map(([v, l]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={status === v}
                    className={`segmented-btn ${status === v ? "active" : ""}`}
                    onClick={() => setStatus(v)}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </Field>
            {!pooled && (
              <Field label="Remaining" htmlFor="bm-rem">
                <span className="affix">
                  <input
                    id="bm-rem"
                    type="number"
                    step="any"
                    min="0"
                    inputMode="decimal"
                    className="input num"
                    value={remainingAmount}
                    onChange={(e) => setRemainingAmount(e.target.value)}
                  />
                  <span className="affix-unit">{unit}</span>
                </span>
              </Field>
            )}
            {showPiecesField && (
              <Field label={`${piecesLabelFor(ingestibleKind)} left`} htmlFor="bm-pcs-left">
                <input
                  id="bm-pcs-left"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  className="input num"
                  value={piecesRemaining}
                  onChange={(e) => setPiecesRemaining(e.target.value)}
                />
              </Field>
            )}
          </div>
        </DlgSection>
      ) : (
        !pooled && (
          <label className="check">
            <input type="checkbox" checked={pinActive} onChange={(e) => setPinActive(e.target.checked)} />
            <span>
              <b>Make it my active item</b>
              <small>The rip button and the hotkey log to it until you pick another.</small>
            </span>
          </label>
        )
      )}
    </Dialog>
  );
}
