import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  AppSettings,
  BatchCategory,
  BatchUnit,
  BuiltinHitMethod,
  HitMethod,
  PairedDevice,
  PairingTicket,
  StrainType,
  TailscaleStatus,
} from "../types/domain";
import {
  BUILTIN_METHOD_LABELS,
  CATEGORY_LABELS,
  CONDITION_SECTION_COPY,
  DEFAULT_BUY_DEFAULTS,
  DEFAULT_CONCENTRATE_KINDS,
  DEFAULT_CONDITION_TAGS_BY_CATEGORY,
  DEFAULT_INGESTIBLE_KINDS,
  DEFAULT_METHODS_BY_CATEGORY,
  allowedMethodsForCategory,
  conditionTagsForCategory,
  formatMethodLabel,
  methodsForCategory,
  slugifyTaxonomyId,
} from "../types/domain";
import { THEME_FAMILIES, type ThemeFamily } from "../theme";
import { api } from "../api/client";
import {
  ACCENT_PREF_KEY,
  ACCENTS,
  APP_VERSION,
  clockTime,
  formatDate,
  type Accent,
  type Clock,
  type DateStyle,
  type Density,
  type LibrarySort,
  type Motion,
  type Prefs,
  type StartPool,
  type TextSize,
} from "../prefs";

interface SettingsViewProps {
  settings: AppSettings;
  isDesktop: boolean;
  themeFamily: ThemeFamily;
  onThemeFamily: (next: ThemeFamily) => void;
  prefs: Prefs;
  onPrefs: (patch: Partial<Prefs>) => void;
  onResetPrefs: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", text: string) => void;
  onImported: () => Promise<void>;
  onRemoteLogout?: () => Promise<void>;
}

const BUILTIN_DOSE_METHODS: { key: BuiltinHitMethod; unit: string; hint: string }[] = [
  { key: "bong", unit: "g", hint: "One packed bowl" },
  { key: "joint", unit: "g", hint: "One rolled joint" },
  { key: "blunt", unit: "g", hint: "One blunt / wrap" },
  { key: "pipe", unit: "g", hint: "One pipe bowl" },
  { key: "dry_herb_vape", unit: "g", hint: "One herb chamber" },
  { key: "dab", unit: "g", hint: "One rig / e-rig dab" },
  { key: "dab_pen", unit: "g", hint: "One pen / straw load" },
  { key: "hash", unit: "g", hint: "One hash pipe / kettle" },
  { key: "conc_vape", unit: "g", hint: "One concentrate pad" },
  { key: "cart", unit: "mL", hint: "One 510 / pod pull" },
  { key: "disposable", unit: "mL", hint: "One disposable pull" },
  { key: "cart_bubbler", unit: "mL", hint: "One adapter pull" },
  { key: "edible", unit: "mg", hint: "One chew / serving" },
  { key: "drink", unit: "mg", hint: "One drink / serving" },
  { key: "capsules", unit: "mg", hint: "One capsule / softgel" },
  { key: "tincture", unit: "mL", hint: "One sublingual dropper" },
  { key: "rso", unit: "mL", hint: "One RSO syringe dose" },
];

const ALL_CATEGORIES: BatchCategory[] = ["flower", "concentrate", "cart", "edible"];

const SECTIONS = [
  { id: "set-appearance", label: "Appearance" },
  { id: "set-formats", label: "Dates & numbers" },
  { id: "set-today", label: "Today" },
  { id: "set-jars", label: "Jars & Library" },
  { id: "set-buying", label: "New buy & sub-types" },
  { id: "set-logging", label: "Logging & doses" },
  { id: "set-phone", label: "Phone access" },
  { id: "set-data", label: "Data & backup" },
  { id: "set-about", label: "About & shortcuts" },
];

const SAMPLE_DATE = new Date(2026, 11, 2, 21, 42);

/** Electron accelerator text ("Ctrl+Shift+B") from a key press, or null for a bare modifier. */
function acceleratorFrom(e: KeyboardEvent): string | null {
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("Ctrl");
  if (e.altKey) parts.push("Alt");
  if (e.shiftKey) parts.push("Shift");
  if (e.metaKey) parts.push("Super");
  const k = e.key;
  if (["Control", "Alt", "Shift", "Meta", "OS"].includes(k)) return null;
  let key = "";
  if (/^[a-z0-9]$/i.test(k)) key = k.toUpperCase();
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(k)) key = k;
  else if (k === " ") key = "Space";
  else if (["Home", "End", "PageUp", "PageDown", "Insert", "Delete", "Tab"].includes(k)) key = k;
  else if (k.startsWith("Arrow")) key = k.slice(5);
  else if ("`-=[]\\;',./".includes(k)) key = k;
  if (!key) return null;
  // A global shortcut needs a modifier unless it's a function key
  if (parts.length === 0 && !/^F\d+$/.test(key)) return null;
  return [...parts, key].join("+");
}

/* ---------- small building blocks ---------- */

function Section({
  id,
  title,
  scope,
  intro,
  children,
}: {
  id: string;
  title: string;
  scope: "device" | "synced" | "mixed";
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="set-sec" id={id} aria-labelledby={`${id}-h`}>
      <div className="set-sec-h">
        <h2 id={`${id}-h`}>{title}</h2>
        <span className="set-scope">
          {scope === "device" ? "This device" : scope === "synced" ? "Synced to every device" : "Mixed"}
        </span>
      </div>
      {intro && <p className="set-intro">{intro}</p>}
      <div className="set-rows">{children}</div>
    </section>
  );
}

function Row({
  title,
  desc,
  synced,
  htmlFor,
  stack,
  children,
}: {
  title: string;
  desc?: ReactNode;
  synced?: boolean;
  htmlFor?: string;
  stack?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`set-row ${stack ? "stack" : ""}`}>
      <div className="set-row-text">
        {htmlFor ? (
          <label className="set-row-title" htmlFor={htmlFor}>
            {title}
          </label>
        ) : (
          <span className="set-row-title">{title}</span>
        )}
        {synced && <span className="set-tag">Synced</span>}
        {desc && <span className="set-row-desc">{desc}</span>}
      </div>
      <div className="set-row-control">{children}</div>
    </div>
  );
}

function Seg<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; title?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          className={`segmented-btn ${value === o.value ? "active" : ""}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? "on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-knob" />
      <span className="switch-text">{checked ? "On" : "Off"}</span>
    </button>
  );
}

/* ---------- the screen ---------- */

function dosesToDrafts(d: Record<string, number>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) out[k] = String(v);
  return out;
}

export function SettingsView({
  settings,
  isDesktop,
  themeFamily,
  onThemeFamily,
  prefs,
  onPrefs,
  onResetPrefs,
  onSaveSettings,
  onNotify,
  onImported,
  onRemoteLogout,
}: SettingsViewProps) {
  // Synced text fields wait for Save; switches and choices save straight away
  const [doseDrafts, setDoseDrafts] = useState<Record<string, string>>(() => dosesToDrafts(settings.default_doses));
  const [hotkey, setHotkey] = useState(settings.hotkey);
  const [lockUser, setLockUser] = useState(settings.tailscale_allowed_user ?? "");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [activeSection, setActiveSection] = useState(SECTIONS[0].id);

  // Taxonomy & custom-method inline add drafts
  const [newConcLabel, setNewConcLabel] = useState("");
  const [newIngLabel, setNewIngLabel] = useState("");
  const [newIngNonPiece, setNewIngNonPiece] = useState(false);
  const [condCat, setCondCat] = useState<BatchCategory>("flower");
  const [newCondTag, setNewCondTag] = useState("");
  const [newMethodLabel, setNewMethodLabel] = useState("");
  const [newMethodUnit, setNewMethodUnit] = useState<BatchUnit>("g");
  const [newMethodDose, setNewMethodDose] = useState("0.15");
  const [newMethodCat, setNewMethodCat] = useState<BatchCategory>("flower");
  const [sampleBusy, setSampleBusy] = useState(false);

  const customMethods = settings.custom_methods ?? [];
  const concentrateKinds = settings.concentrate_kinds ?? [...DEFAULT_CONCENTRATE_KINDS];
  const ingestibleKinds = settings.ingestible_kinds ?? [...DEFAULT_INGESTIBLE_KINDS];
  const buyDefaults = settings.buy_defaults ?? DEFAULT_BUY_DEFAULTS;
  const conditionCategories = buyDefaults.condition_categories ?? ALL_CATEGORIES;
  const currentCondTags = conditionTagsForCategory(condCat, settings);
  const condTagsModified = ALL_CATEGORIES.some(
    (c) =>
      JSON.stringify(conditionTagsForCategory(c, settings)) !==
      JSON.stringify(DEFAULT_CONDITION_TAGS_BY_CATEGORY[c]),
  );

  const allDoseMethods: { key: HitMethod; label: string; unit: string; hint: string }[] = [
    ...BUILTIN_DOSE_METHODS.map((m) => ({
      key: m.key,
      label: BUILTIN_METHOD_LABELS[m.key],
      unit: m.unit,
      hint: m.hint,
    })),
    ...customMethods.map((cm) => ({
      key: cm.id,
      label: cm.label,
      unit: cm.unit,
      hint: "Custom method",
    })),
  ];

  // Keyed on the values, not the object: every live sync delivers a new settings object,
  // and that alone must not wipe doses that are being typed.
  const dosesKey = JSON.stringify(settings.default_doses);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDoseDrafts(dosesToDrafts(settings.default_doses)), [dosesKey]);
  // The newest settings we know of, including a save still in flight, so two quick
  // toggles build on each other instead of the second overwriting the first.
  const latestSettings = useRef(settings);
  useEffect(() => {
    latestSettings.current = settings;
  }, [settings]);
  useEffect(() => setHotkey(settings.hotkey), [settings.hotkey]);
  useEffect(() => setLockUser(settings.tailscale_allowed_user ?? ""), [settings.tailscale_allowed_user]);

  useEffect(() => {
    const root = document.querySelector(".main-viewport");
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    if (els.length === 0) return;

    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target.id);
          else visible.delete(entry.target.id);
        }
        const firstVisible = SECTIONS.find((s) => visible.has(s.id));
        if (firstVisible) {
          setActiveSection(firstVisible.id);
          return;
        }
        const rootTop = root ? root.getBoundingClientRect().top : 0;
        let current = SECTIONS[0].id;
        for (const el of els) {
          if (el.getBoundingClientRect().top - rootTop <= 80) current = el.id;
        }
        setActiveSection(current);
      },
      { root, rootMargin: "-10% 0px -65% 0px", threshold: 0 },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, []);

  const dosesDirty = allDoseMethods.some(({ key }) => {
    const raw = (doseDrafts[key] ?? "").trim();
    if (raw === "") return false;
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed) || parsed <= 0) return false;
    return parsed !== (settings.default_doses[key] ?? 0);
  });
  const hotkeyDirty = hotkey.trim() !== settings.hotkey;
  const lockDirty = (lockUser.trim() || null) !== (settings.tailscale_allowed_user ?? null);
  const dirtyParts = [dosesDirty && "doses", hotkeyDirty && "hotkey", lockDirty && "account lock"].filter(
    Boolean,
  ) as string[];

  // Desktop-only admin state
  const [dataDir, setDataDir] = useState("");
  const [tsStatus, setTsStatus] = useState<TailscaleStatus | null>(null);
  const [tsBusy, setTsBusy] = useState(false);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [ticket, setTicket] = useState<PairingTicket | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  async function refreshDesktopAdmin() {
    if (!isDesktop) return;
    // Each answer stands alone: a Tailscale hiccup must not hide the data folder
    const [dir, status, devs] = await Promise.allSettled([
      api.getDataDir(),
      api.tailscaleStatus(),
      api.listPairedDevices(),
    ]);
    if (dir.status === "fulfilled") setDataDir(dir.value);
    if (status.status === "fulfilled") setTsStatus(status.value);
    if (devs.status === "fulfilled") setDevices(devs.value);
  }

  useEffect(() => {
    refreshDesktopAdmin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop]);

  // Countdown for the 2-minute pairing code
  useEffect(() => {
    if (!ticket) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((new Date(ticket.expires_at).getTime() - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0) {
        setTicket(null);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [ticket]);

  // Record a hotkey: the next key combination becomes the shortcut
  useEffect(() => {
    if (!recording) return;
    function onKey(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecording(false);
        return;
      }
      const acc = acceleratorFrom(e);
      if (acc) {
        setHotkey(acc);
        setRecording(false);
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording]);

  async function saveNow(patch: Partial<AppSettings>, message?: string) {
    try {
      const next = { ...latestSettings.current, ...patch };
      latestSettings.current = next;
      await onSaveSettings(next);
      if (message) onNotify("success", message);
    } catch (e) {
      latestSettings.current = settings;
      onNotify("error", e instanceof Error ? e.message : "Couldn't save that setting.");
    }
  }

  async function saveDrafts() {
    setSaving(true);
    try {
      const nextDoses: Record<string, number> = { ...settings.default_doses };
      for (const { key } of allDoseMethods) {
        const raw = (doseDrafts[key] ?? "").trim();
        if (!raw) continue;
        const parsed = parseFloat(raw);
        if (!Number.isNaN(parsed) && parsed > 0) nextDoses[key] = parsed;
      }
      const nextCustomMethods = customMethods.map((cm) =>
        nextDoses[cm.id] != null ? { ...cm, default_dose: nextDoses[cm.id] } : cm,
      );
      await onSaveSettings({
        ...settings,
        // An emptied dose box keeps the old amount rather than logging hits of nothing
        default_doses: nextDoses,
        custom_methods: nextCustomMethods,
        hotkey: hotkey.trim(),
        tailscale_allowed_user: lockUser.trim() || null,
      });
      setDoseDrafts(dosesToDrafts(nextDoses));
      onNotify("success", "Settings saved.");
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  function saveBuyDefaults(patch: Partial<typeof buyDefaults>) {
    void saveNow({
      buy_defaults: {
        ...buyDefaults,
        ...patch,
      },
    });
  }

  function handleAddConcentrateKind() {
    const label = newConcLabel.trim();
    if (!label) return;
    const id = slugifyTaxonomyId(label);
    if (!id) {
      onNotify("error", "Enter letters or numbers for the sub-type name.");
      return;
    }
    if (concentrateKinds.some((k) => k.id === id || k.label.toLowerCase() === label.toLowerCase())) {
      onNotify("error", `${label} is already in your concentrate sub-types.`);
      return;
    }
    setNewConcLabel("");
    void saveNow({ concentrate_kinds: [...concentrateKinds, { id, label }] }, `Added ${label}.`);
  }

  function handleRemoveConcentrateKind(id: string) {
    void saveNow({ concentrate_kinds: concentrateKinds.filter((k) => k.id !== id) });
  }

  function handleAddIngestibleKind() {
    const label = newIngLabel.trim();
    if (!label) return;
    const id = slugifyTaxonomyId(label);
    if (!id) {
      onNotify("error", "Enter letters or numbers for the ingestible form.");
      return;
    }
    if (ingestibleKinds.some((k) => k.id === id || k.label.toLowerCase() === label.toLowerCase())) {
      onNotify("error", `${label} is already in your ingestible forms.`);
      return;
    }
    setNewIngLabel("");
    void saveNow(
      { ingestible_kinds: [...ingestibleKinds, { id, label, non_piece: newIngNonPiece }] },
      `Added ${label}.`,
    );
  }

  function handleRemoveIngestibleKind(id: string) {
    void saveNow({ ingestible_kinds: ingestibleKinds.filter((k) => k.id !== id) });
  }

  function handleAddConditionTag() {
    const label = newCondTag.trim();
    if (!label) return;
    if (currentCondTags.some((t) => t.toLowerCase() === label.toLowerCase())) {
      onNotify("error", `${label} is already in ${CATEGORY_LABELS[condCat]} condition tags.`);
      return;
    }
    const nextMap: Record<BatchCategory, string[]> = {
      flower: [...conditionTagsForCategory("flower", settings)],
      concentrate: [...conditionTagsForCategory("concentrate", settings)],
      cart: [...conditionTagsForCategory("cart", settings)],
      edible: [...conditionTagsForCategory("edible", settings)],
      [condCat]: [...currentCondTags, label],
    };
    setNewCondTag("");
    void saveNow({ condition_tags_by_category: nextMap }, `Added "${label}" to ${CATEGORY_LABELS[condCat]}.`);
  }

  function handleRemoveConditionTag(tag: string) {
    const nextMap: Record<BatchCategory, string[]> = {
      flower: [...conditionTagsForCategory("flower", settings)],
      concentrate: [...conditionTagsForCategory("concentrate", settings)],
      cart: [...conditionTagsForCategory("cart", settings)],
      edible: [...conditionTagsForCategory("edible", settings)],
      [condCat]: currentCondTags.filter((t) => t !== tag),
    };
    void saveNow({ condition_tags_by_category: nextMap });
  }

  function handleResetConditionTags() {
    void saveNow(
      {
        condition_tags_by_category: {
          flower: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.flower],
          concentrate: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.concentrate],
          cart: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.cart],
          edible: [...DEFAULT_CONDITION_TAGS_BY_CATEGORY.edible],
        },
      },
      "Condition tags reset to defaults.",
    );
  }

  function handleToggleMethodForCategory(cat: BatchCategory, methodId: HitMethod) {
    const cur = methodsForCategory(cat, settings);
    const exists = cur.includes(methodId);
    if (exists && cur.length <= 1) {
      onNotify("info", `Keep at least one method enabled for ${CATEGORY_LABELS[cat]}.`);
      return;
    }
    const nextList = exists ? cur.filter((m) => m !== methodId) : [...cur, methodId];
    void saveNow({
      methods_by_category: {
        flower: methodsForCategory("flower", settings),
        concentrate: methodsForCategory("concentrate", settings),
        cart: methodsForCategory("cart", settings),
        edible: methodsForCategory("edible", settings),
        [cat]: nextList,
      },
    });
  }

  function handleAddCustomMethod() {
    const label = newMethodLabel.trim();
    if (!label) return;
    const baseSlug = slugifyTaxonomyId(label);
    const id = baseSlug in BUILTIN_METHOD_LABELS ? `custom_${baseSlug}`.slice(0, 36) : baseSlug;
    if (!id) {
      onNotify("error", "Enter letters or numbers for the method name.");
      return;
    }
    if (
      customMethods.some((m) => m.id === id || m.label.toLowerCase() === label.toLowerCase()) ||
      Object.values(BUILTIN_METHOD_LABELS).some((l) => l.toLowerCase() === label.toLowerCase())
    ) {
      onNotify("error", `There is already a method called ${label}.`);
      return;
    }
    const parsedDose = parseFloat(newMethodDose);
    const dose =
      !Number.isNaN(parsedDose) && parsedDose > 0
        ? parsedDose
        : newMethodUnit === "mg"
          ? 10
          : newMethodUnit === "mL"
            ? 0.01
            : 0.15;
    const nextCustom = [
      ...customMethods,
      { id, label, unit: newMethodUnit, default_dose: dose, category: newMethodCat },
    ];
    const nextDoses = { ...settings.default_doses, [id]: dose };
    const nextMbc = {
      flower: methodsForCategory("flower", settings),
      concentrate: methodsForCategory("concentrate", settings),
      cart: methodsForCategory("cart", settings),
      edible: methodsForCategory("edible", settings),
    };
    if (!nextMbc[newMethodCat].includes(id)) {
      nextMbc[newMethodCat] = [...nextMbc[newMethodCat], id];
    }
    setNewMethodLabel("");
    void saveNow(
      {
        custom_methods: nextCustom,
        default_doses: nextDoses,
        methods_by_category: nextMbc,
      },
      `Added ${label} to ${CATEGORY_LABELS[newMethodCat]}.`,
    );
  }

  function handleRemoveCustomMethod(id: string) {
    const nextCustom = customMethods.filter((m) => m.id !== id);
    const nextDoses = { ...settings.default_doses };
    delete nextDoses[id];
    const nextMbc = {
      flower: methodsForCategory("flower", settings).filter((m) => m !== id),
      concentrate: methodsForCategory("concentrate", settings).filter((m) => m !== id),
      cart: methodsForCategory("cart", settings).filter((m) => m !== id),
      edible: methodsForCategory("edible", settings).filter((m) => m !== id),
    };
    void saveNow({
      custom_methods: nextCustom,
      default_doses: nextDoses,
      methods_by_category: nextMbc,
    });
  }

  function discardDrafts() {
    setDoseDrafts(dosesToDrafts(settings.default_doses));
    setHotkey(settings.hotkey);
    setLockUser(settings.tailscale_allowed_user ?? "");
  }

  async function handleToggleTailscale(nextEnabled: boolean) {
    setTsBusy(true);
    try {
      const status = await api.setTailscaleEnabled(nextEnabled);
      setTsStatus(status);
      if (!nextEnabled) {
        setTicket(null);
      }
      await onImported();
      onNotify(
        "success",
        nextEnabled
          ? "TerpJar's own private address is open."
          : "TerpJar's own private address is closed.",
      );
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Failed to toggle Tailscale access.");
    } finally {
      setTsBusy(false);
    }
  }

  async function handleGenerateTicket() {
    try {
      const t = await api.createPairingTicket();
      setTicket(t);
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Could not generate a pairing code.");
    }
  }

  async function handleRevokeDevice(id: string) {
    try {
      await api.revokeDevice(id);
      await refreshDesktopAdmin();
      onNotify("info", "Device signed out.");
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Revoke failed.");
    }
  }

  async function handleRevokeAll() {
    if (
      !window.confirm(
        `Sign out all ${devices.length} devices? Each one signs in again through the Hub, or with a new pairing code.`,
      )
    )
      return;
    try {
      await api.revokeAllDevices();
      await refreshDesktopAdmin();
      onNotify("info", "All devices signed out.");
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Revoke failed.");
    }
  }

  async function handleExport(kind: "json" | "csv") {
    try {
      const content = kind === "json" ? await api.exportJson() : await api.exportCsv();
      const blob = new Blob([content], { type: kind === "json" ? "application/json" : "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const now = new Date();
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      a.download = `terpjar-backup-${localDate}.${kind}`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify("success", `Exported ${kind.toUpperCase()} backup.`);
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : "Export failed.");
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const msg = await api.importJson(text);
      await onImported();
      onNotify("success", msg);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Import failed.");
    } finally {
      e.target.value = "";
    }
  }

  async function handleLoadSampleData() {
    if (
      !window.confirm(
        "Load the TerpJar sample data pack? This imports sample strains, flower jars, rosin, vape carts, ingestibles, reviews, and sessions so you can test every feature.",
      )
    ) {
      return;
    }
    setSampleBusy(true);
    try {
      const msg = await api.loadSampleData();
      await onImported();
      onNotify("success", `Sample data loaded (${msg.replace(/^Imported\s+/i, "")})`);
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not load sample data.");
    } finally {
      setSampleBusy(false);
    }
  }

  async function handleClearAllData() {
    if (
      !window.confirm(
        "Clear every jar, strain, review, check-in, note, and logged session on this PC? Your settings and paired devices stay intact. This cannot be undone.",
      )
    ) {
      return;
    }
    setSampleBusy(true);
    try {
      await api.clearAllData();
      await onImported();
      onNotify("info", "All stash and session data cleared.");
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : "Could not clear data.");
    } finally {
      setSampleBusy(false);
    }
  }

  async function copyText(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      onNotify("error", "Couldn't copy that. Select it and copy by hand.");
    }
  }

  function jumpTo(id: string) {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: prefs.motion === "reduce" ? "auto" : "smooth", block: "start" });
  }

  const accentKey = ACCENT_PREF_KEY[themeFamily];
  const accent = prefs[accentKey];
  const tsState = !tsStatus
    ? "Checking…"
    : !tsStatus.installed
      ? "Not installed"
      : tsStatus.running
        ? "Connected"
        : tsStatus.backend_state === "NeedsLogin"
          ? "Signed out"
          : tsStatus.backend_state === "Unavailable"
            ? "Not responding"
            : "Stopped";
  const tsReady = Boolean(tsStatus?.installed && tsStatus.running);
  const hubManaged = Boolean(tsStatus?.hub_managed);
  const hubRunning = Boolean(tsStatus?.hub_running);
  // The Hub opens and closes TerpJar's address itself, so the switch here only applies without it
  const directOpen = Boolean(tsStatus?.serve_active);
  const canPair = directOpen || (settings.tailscale_enabled && !hubManaged);

  return (
    <>
      <header className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">
            Display choices apply right away on this device. Synced settings are shared by every device.
          </p>
        </div>
      </header>

      <div className="set">
        <nav className="set-nav" aria-label="Settings sections">
          {SECTIONS.map((s) => {
            const on = activeSection === s.id;
            return (
              <button
                key={s.id}
                type="button"
                className={on ? "on" : undefined}
                aria-current={on ? "location" : undefined}
                style={on ? { color: "var(--accent)", fontWeight: 600 } : undefined}
                onClick={() => jumpTo(s.id)}
              >
                {s.label}
              </button>
            );
          })}
        </nav>

        <div className="set-body">
          {/* ---------------- Appearance ---------------- */}
          <Section id="set-appearance" title="Appearance" scope="mixed">
            <Row title="Theme" desc={THEME_FAMILIES.find((t) => t.id === themeFamily)?.note}>
              <Seg
                label="Theme"
                value={themeFamily}
                onChange={onThemeFamily}
                options={THEME_FAMILIES.map((t) => ({ value: t.id, label: t.label }))}
              />
            </Row>
            <Row title="Mode" desc="System follows Windows or your phone's light/dark setting." synced>
              <Seg
                label="Mode"
                value={settings.theme}
                onChange={(v) => saveNow({ theme: v })}
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "system", label: "System" },
                ]}
              />
            </Row>
            <Row title="Accent" desc="Buttons, highlights and charts. Each theme remembers its own.">
              <div className="swatches" role="radiogroup" aria-label="Accent colour">
                {ACCENTS[themeFamily].map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    role="radio"
                    aria-checked={accent === a.id}
                    className={`swatch ${accent === a.id ? "on" : ""}`}
                    onClick={() => onPrefs({ [accentKey]: a.id as Accent })}
                  >
                    <span className="swatch-chip" style={{ background: a.light }} />
                    <span className="swatch-chip dark" style={{ background: a.dark }} />
                    {a.label}
                  </button>
                ))}
              </div>
            </Row>
            <Row title="Text size" desc="Scales the whole interface. Useful on a phone or a 4K screen.">
              <Seg<TextSize>
                label="Text size"
                value={prefs.textSize}
                onChange={(v) => onPrefs({ textSize: v })}
                options={[
                  { value: 90, label: "90%" },
                  { value: 100, label: "100%" },
                  { value: 110, label: "110%" },
                  { value: 120, label: "120%" },
                ]}
              />
            </Row>
            <Row title="Density" desc="Compact tightens spacing and table rows so more fits on screen.">
              <Seg<Density>
                label="Density"
                value={prefs.density}
                onChange={(v) => onPrefs({ density: v })}
                options={[
                  { value: "comfortable", label: "Comfortable" },
                  { value: "compact", label: "Compact" },
                ]}
              />
            </Row>
            <Row title="Motion" desc="Reduce turns off transitions; Full keeps them even if the system asks for less.">
              <Seg<Motion>
                label="Motion"
                value={prefs.motion}
                onChange={(v) => onPrefs({ motion: v })}
                options={[
                  { value: "system", label: "System" },
                  { value: "reduce", label: "Reduce" },
                  { value: "full", label: "Full" },
                ]}
              />
            </Row>
            <Row
              title="Terpene fingerprints"
              desc="The small clock drawn from each jar's terpene profile. Click one to see the full breakdown."
            >
              <Switch
                label="Terpene fingerprints"
                checked={prefs.fingerprints}
                onChange={(v) => onPrefs({ fingerprints: v })}
              />
            </Row>
            {prefs.fingerprints && (
              <Row
                title="Fingerprint colours"
                desc="Each spoke in its terpene's colour: citrus yellow for limonene, lavender for linalool and so on. Off draws them in one ink."
              >
                <Switch
                  label="Fingerprint colours"
                  checked={prefs.fingerprintColor}
                  onChange={(v) => onPrefs({ fingerprintColor: v })}
                />
              </Row>
            )}
          </Section>

          {/* ---------------- Dates & numbers ---------------- */}
          <Section id="set-formats" title="Dates & numbers" scope="mixed">
            <Row title="Currency" desc="Used for prices, spend and cost per hit." synced>
              <Seg
                label="Currency"
                value={settings.currency_symbol}
                onChange={(v) => saveNow({ currency_symbol: v })}
                options={[
                  { value: "$", label: "$", title: "Dollar (USD, CAD, AUD)" },
                  { value: "€", label: "€", title: "Euro" },
                  { value: "£", label: "£", title: "Pound" },
                ]}
              />
            </Row>
            <Row title="Date style" desc={`Shown on jars, the library and history: ${formatDate(SAMPLE_DATE)}`}>
              <Seg<DateStyle>
                label="Date style"
                value={prefs.dateStyle}
                onChange={(v) => onPrefs({ dateStyle: v })}
                options={[
                  { value: "short", label: "Dec 2, 2026" },
                  { value: "dayfirst", label: "2 Dec 2026" },
                  { value: "iso", label: "2026-12-02" },
                ]}
              />
            </Row>
            <Row title="Clock" desc={`Session times and the rhythm chart: ${clockTime(SAMPLE_DATE)}`}>
              <Seg<Clock>
                label="Clock"
                value={prefs.clock}
                onChange={(v) => onPrefs({ clock: v })}
                options={[
                  { value: "24h", label: "24-hour" },
                  { value: "12h", label: "12-hour" },
                ]}
              />
            </Row>
            <Row title="Week starts on" desc="Sets the first row of the weekday rhythm in Insights.">
              <Seg
                label="Week starts on"
                value={prefs.weekStart}
                onChange={(v) => onPrefs({ weekStart: v })}
                options={[
                  { value: "mon", label: "Monday" },
                  { value: "sun", label: "Sunday" },
                ]}
              />
            </Row>
          </Section>

          {/* ---------------- Today ---------------- */}
          <Section id="set-today" title="Today" scope="device" intro="Choose what the logging screen shows. The stash and the rip button always stay.">
            <Row title="Open on" desc="Which stash mode Today shows first. Automatic picks the one you have.">
              <Seg<StartPool>
                label="Open Today on"
                value={prefs.todayStartPool}
                onChange={(v) => onPrefs({ todayStartPool: v })}
                options={[
                  { value: "auto", label: "Automatic" },
                  { value: "flower", label: "Flower" },
                  { value: "concentrate", label: "Dab" },
                  { value: "mix", label: "Mix" },
                ]}
              />
            </Row>
            <Row title="Pace strip" desc="Today, 7-day pace, weekly burn and days until dry.">
              <Switch label="Pace strip" checked={prefs.todayStats} onChange={(v) => onPrefs({ todayStats: v })} />
            </Row>
            <Row title="Active rotation" desc="Jar labels you can click to tag the next rip.">
              <Switch label="Active rotation" checked={prefs.todayJars} onChange={(v) => onPrefs({ todayJars: v })} />
            </Row>
            <Row title="14-day chart" desc="Daily sessions over the last two weeks.">
              <Switch label="14-day chart" checked={prefs.todayChart} onChange={(v) => onPrefs({ todayChart: v })} />
            </Row>
            <Row title="Sessions listed" desc="How many recent sessions the timeline shows.">
              <Seg
                label="Sessions listed"
                value={prefs.timelineCount}
                onChange={(v) => onPrefs({ timelineCount: v })}
                options={[5, 9, 15, 25].map((n) => ({ value: n, label: String(n) }))}
              />
            </Row>
          </Section>

          {/* ---------------- Jars & Library ---------------- */}
          <Section id="set-jars" title="Jars & Library" scope="device">
            <Row title="Jars open on" desc="The status filter Jars starts with.">
              <Seg
                label="Jars open on"
                value={prefs.jarsDefaultStatus}
                onChange={(v) => onPrefs({ jarsDefaultStatus: v })}
                options={[
                  { value: "active", label: "Active" },
                  { value: "all", label: "All jars" },
                ]}
              />
            </Row>
            <Row title="Jars layout" desc="Labelled cards or a ruled list. Also changes when you switch it on Jars.">
              <Seg
                label="Jars layout"
                value={prefs.jarsView}
                onChange={(v) => onPrefs({ jarsView: v })}
                options={[
                  { value: "cards", label: "Cards" },
                  { value: "list", label: "List" },
                ]}
              />
            </Row>
            <Row title="Terpenes per card" desc="On jar cards in Today and Jars. The rest collapse into “+N more”.">
              <Seg
                label="Terpenes per card"
                value={prefs.jarTerpCount}
                onChange={(v) => onPrefs({ jarTerpCount: v })}
                options={[
                  { value: 0, label: "None" },
                  { value: 3, label: "3" },
                  { value: 5, label: "5" },
                  { value: 99, label: "All" },
                ]}
              />
            </Row>
            <Row title="Photos on cards" desc="Shows the first photo of each buy on its card.">
              <Switch label="Photos on cards" checked={prefs.jarPhotos} onChange={(v) => onPrefs({ jarPhotos: v })} />
            </Row>
            <Row title="Library sort" desc="How the strain index is ordered when you open Library.">
              <Seg<LibrarySort>
                label="Library sort"
                value={prefs.librarySort}
                onChange={(v) => onPrefs({ librarySort: v })}
                options={[
                  { value: "az", label: "A–Z" },
                  { value: "rating", label: "Top rated" },
                  { value: "recent", label: "Recent" },
                  { value: "most", label: "Most bought" },
                ]}
              />
            </Row>
            <Row
              title="Compact pre-picked tags in check-ins"
              desc="Starts your previous entry's aroma and taste families folded as summary pills in Quick Check-in; click any pill to expand its sub-notes."
            >
              <Switch
                label="Compact pre-picked tags in check-ins"
                checked={prefs.checkinSmartFold}
                onChange={(v) => onPrefs({ checkinSmartFold: v })}
              />
            </Row>
          </Section>

          {/* ---------------- New buy & sub-types ---------------- */}
          <Section
            id="set-buying"
            title="New buy & sub-types"
            scope="synced"
            intro="Tweak how New buy, Rate/Review, and Custom sesh handle strains, sub-types, and condition tags across formats."
          >
            <Row title="New buy opens on" desc="Which format tab is selected first when logging a new buy.">
              <Seg<BatchCategory>
                label="New buy opens on"
                value={buyDefaults.default_category}
                onChange={(v) => saveBuyDefaults({ default_category: v })}
                options={ALL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
              />
            </Row>

            <Row
              title="Strain is optional on"
              desc="Formats selected here ask for a product name instead of requiring a strain, keeping strainless buys out of your Library."
            >
              <div className="chips" role="group" aria-label="Formats where strain is optional">
                {(["edible", "concentrate", "cart", "flower"] as BatchCategory[]).map((cat) => {
                  const on = buyDefaults.strainless_categories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={on}
                      className={`chip ${on ? "selected" : ""}`}
                      onClick={() => {
                        const next = on
                          ? buyDefaults.strainless_categories.filter((c) => c !== cat)
                          : [...buyDefaults.strainless_categories, cat];
                        saveBuyDefaults({ strainless_categories: next });
                      }}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  );
                })}
              </div>
            </Row>

            <Row
              title="Strain & terpene panel"
              desc="Whether the Strain-specific / full-spectrum fields start tucked away or open on optional-strain buys."
            >
              <Seg<"collapsed" | "expanded">
                label="Strain & terpene panel"
                value={buyDefaults.expand_full_spectrum ? "expanded" : "collapsed"}
                onChange={(v) => saveBuyDefaults({ expand_full_spectrum: v === "expanded" })}
                options={[
                  { value: "collapsed", label: "Tucked away" },
                  { value: "expanded", label: "Open by default" },
                ]}
              />
            </Row>

            <Row
              title="Default type on strainless buys"
              desc="Initial type badge when adding an ingestible, cart, or other strainless item."
            >
              <Seg<"none" | StrainType>
                label="Default type on strainless buys"
                value={buyDefaults.strainless_default_type ?? "none"}
                onChange={(v) => saveBuyDefaults({ strainless_default_type: v === "none" ? null : v })}
                options={[
                  { value: "none", label: "No type" },
                  { value: "indica", label: "Indica" },
                  { value: "hybrid", label: "Hybrid" },
                  { value: "sativa", label: "Sativa" },
                  { value: "cbd", label: "CBD" },
                ]}
              />
            </Row>

            <Row
              title="Default unit for tinctures & RSO"
              desc="Starting unit when selecting Tincture, RSO, or any liquid ingestible sub-category without pieces."
            >
              <Seg<"mL" | "mg">
                label="Default unit for tinctures & RSO"
                value={buyDefaults.non_piece_edible_unit}
                onChange={(v) => saveBuyDefaults({ non_piece_edible_unit: v })}
                options={[
                  { value: "mL", label: "mL (volume)" },
                  { value: "mg", label: "mg (cannabinoids)" },
                ]}
              />
            </Row>

            <Row
              title="First nose on ingestibles"
              desc="Off hides the opening-aroma section when logging ingestibles. Condition tags have their own per-format setting below."
            >
              <Switch
                label="First nose on ingestibles"
                checked={buyDefaults.show_flower_sections_on_edible}
                onChange={(v) => saveBuyDefaults({ show_flower_sections_on_edible: v })}
              />
            </Row>

            <Row
              title="Condition section in New buy"
              desc="Show batch or hardware condition tags (dryness, sulfur, clogged cart, stale pack…) when logging a buy in these formats."
            >
              <div className="chips" role="group" aria-label="Formats showing condition section in New buy">
                {ALL_CATEGORIES.map((cat) => {
                  const on = conditionCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={on}
                      className={`chip ${on ? "selected" : ""}`}
                      onClick={() => {
                        const next = on
                          ? conditionCategories.filter((c) => c !== cat)
                          : [...conditionCategories, cat];
                        saveBuyDefaults({ condition_categories: next });
                      }}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  );
                })}
              </div>
            </Row>

            <Row
              title="Concentrate & cart sub-types"
              desc="Sub-type chips (Live Rosin, Live Resin, Distillate…) shown under Concentrate and Vape Cart in New buy, Today Mix, and on jar labels."
              stack
            >
              <div className="set-stack-body">
                <div className="chips">
                  {concentrateKinds.map((k) => (
                    <span key={k.id} className="set-tax-chip">
                      <span>{k.label}</span>
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={`Remove ${k.label}`}
                        onClick={() => handleRemoveConcentrateKind(k.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="set-add-row">
                  <input
                    className="input"
                    placeholder="Add sub-type, e.g. Bubble Hash, Cold Cure…"
                    aria-label="New concentrate sub-type"
                    value={newConcLabel}
                    onChange={(e) => setNewConcLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddConcentrateKind();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newConcLabel.trim()}
                    onClick={handleAddConcentrateKind}
                  >
                    Add
                  </button>
                  {JSON.stringify(concentrateKinds) !== JSON.stringify(DEFAULT_CONCENTRATE_KINDS) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        saveNow(
                          { concentrate_kinds: DEFAULT_CONCENTRATE_KINDS.map((k) => ({ ...k })) },
                          "Concentrate sub-types reset.",
                        )
                      }
                    >
                      Reset defaults
                    </button>
                  )}
                </div>
              </div>
            </Row>

            <Row
              title="Ingestible sub-categories"
              desc="Sub-category chips shown under Ingestible in New buy and on item labels (Edible, Capsule, Tincture, RSO). Sub-categories marked “no pieces” skip the piece count and offer mL / mg."
              stack
            >
              <div className="set-stack-body">
                <div className="chips">
                  {ingestibleKinds.map((k) => (
                    <span key={k.id} className="set-tax-chip">
                      <span>{k.label}</span>
                      {k.non_piece && <small>· no pieces</small>}
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={`Remove ${k.label}`}
                        onClick={() => handleRemoveIngestibleKind(k.id)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="set-add-row">
                  <input
                    className="input"
                    placeholder="Add form, e.g. Syrup, Sublingual Strip…"
                    aria-label="New ingestible form"
                    value={newIngLabel}
                    onChange={(e) => setNewIngLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddIngestibleKind();
                      }
                    }}
                  />
                  <Seg<"pieces" | "liquid">
                    label="New ingestible form counting mode"
                    value={newIngNonPiece ? "liquid" : "pieces"}
                    onChange={(v) => setNewIngNonPiece(v === "liquid")}
                    options={[
                      { value: "pieces", label: "Counted pieces" },
                      { value: "liquid", label: "Liquid · no pieces" },
                    ]}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newIngLabel.trim()}
                    onClick={handleAddIngestibleKind}
                  >
                    Add
                  </button>
                  {JSON.stringify(ingestibleKinds) !== JSON.stringify(DEFAULT_INGESTIBLE_KINDS) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        saveNow(
                          { ingestible_kinds: DEFAULT_INGESTIBLE_KINDS.map((k) => ({ ...k })) },
                          "Ingestible forms reset.",
                        )
                      }
                    >
                      Reset defaults
                    </button>
                  )}
                </div>
              </div>
            </Row>

            <Row
              title="Condition & downside tags by format"
              desc="Flaw chips offered in New buy and Rate/Review for each format — bud cure issues for Flower, purge/texture issues for Concentrate, hardware/oil issues for Vape Cart, and package/batch issues for Ingestible."
              stack
            >
              <div className="set-stack-body">
                <div className="set-add-row">
                  <Seg<BatchCategory>
                    label="Format to edit condition tags for"
                    value={condCat}
                    onChange={setCondCat}
                    options={ALL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
                  />
                  <span className="set-muted">
                    Section: <b>{CONDITION_SECTION_COPY[condCat].buyTitle}</b>
                  </span>
                </div>
                <div className="chips">
                  {currentCondTags.map((tag) => (
                    <span key={tag} className="set-tax-chip">
                      <span>{tag}</span>
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={`Remove ${tag} from ${CATEGORY_LABELS[condCat]}`}
                        onClick={() => handleRemoveConditionTag(tag)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {currentCondTags.length === 0 && (
                    <span className="set-muted">No condition tags configured for {CATEGORY_LABELS[condCat]}.</span>
                  )}
                </div>
                <div className="set-add-row">
                  <input
                    className="input"
                    placeholder={
                      condCat === "concentrate"
                        ? "Add flaw, e.g. Sugared Up, CRC Taste…"
                        : condCat === "cart"
                          ? "Add flaw, e.g. Weak Battery, Spitback…"
                          : condCat === "edible"
                            ? "Add flaw, e.g. Chalky, Bloomed Chocolate…"
                            : "Add flaw, e.g. Foxtailed,Bleached…"
                    }
                    aria-label={`New ${CATEGORY_LABELS[condCat]} condition tag`}
                    value={newCondTag}
                    onChange={(e) => setNewCondTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddConditionTag();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newCondTag.trim()}
                    onClick={handleAddConditionTag}
                  >
                    Add
                  </button>
                  {condTagsModified && (
                    <button type="button" className="btn btn-sm" onClick={handleResetConditionTags}>
                      Reset defaults
                    </button>
                  )}
                </div>
              </div>
            </Row>
          </Section>

          {/* ---------------- Logging & doses ---------------- */}
          <Section
            id="set-logging"
            title="Logging & doses"
            scope="synced"
            intro="Choose your methods of consumption for each format, add custom gear or methods, and set default per-session amounts."
          >
            <Row
              title="Methods of consumption"
              desc="Select how you consume each format. Enabled methods appear in Custom sesh, and the first active chip is used as that format's default."
              stack
            >
              <div className="set-stack-body">
                <div className="set-method-matrix">
                  {ALL_CATEGORIES.map((cat) => {
                    const enabled = methodsForCategory(cat, settings);
                    const allowed = allowedMethodsForCategory(cat, settings);
                    return (
                      <div className="set-method-cat" key={cat}>
                        <span className="set-method-cat-lbl">{CATEGORY_LABELS[cat]}</span>
                        <div className="chips" role="group" aria-label={`Methods of consumption for ${CATEGORY_LABELS[cat]}`}>
                          {allowed.map((mKey) => {
                            const on = enabled.includes(mKey);
                            return (
                              <button
                                key={mKey}
                                type="button"
                                aria-pressed={on}
                                className={`chip ${on ? "selected" : ""}`}
                                onClick={() => handleToggleMethodForCategory(cat, mKey)}
                              >
                                {formatMethodLabel(mKey)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {JSON.stringify(settings.methods_by_category) !==
                  JSON.stringify(DEFAULT_METHODS_BY_CATEGORY) && (
                  <div className="set-add-row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        saveNow(
                          {
                            methods_by_category: {
                              flower: [...DEFAULT_METHODS_BY_CATEGORY.flower],
                              concentrate: [...DEFAULT_METHODS_BY_CATEGORY.concentrate],
                              cart: [...DEFAULT_METHODS_BY_CATEGORY.cart],
                              edible: [...DEFAULT_METHODS_BY_CATEGORY.edible],
                            },
                          },
                          "Methods of consumption reset to defaults.",
                        )
                      }
                    >
                      Reset to defaults
                    </button>
                  </div>
                )}
              </div>
            </Row>

            <Row
              title="Custom methods"
              desc="Add your own gear or methods (e.g. Ball Vape, Chillum, Gravity Bong, Nano Drops) with their format, unit, and default amount."
              stack
            >
              <div className="set-stack-body">
                {customMethods.length > 0 && (
                  <div className="chips">
                    {customMethods.map((cm) => (
                      <span key={cm.id} className="set-tax-chip">
                        <span>{formatMethodLabel(cm.id)}</span>
                        <small className="num">
                          {cm.category ? `${CATEGORY_LABELS[cm.category]} · ` : ""}
                          {settings.default_doses[cm.id] ?? cm.default_dose} {cm.unit}
                        </small>
                        <button
                          type="button"
                          className="set-tax-x"
                          aria-label={`Remove ${cm.label}`}
                          onClick={() => handleRemoveCustomMethod(cm.id)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="set-add-row">
                  <input
                    className="input"
                    placeholder="Method name, e.g. Ball Vape"
                    aria-label="Custom method name"
                    value={newMethodLabel}
                    onChange={(e) => setNewMethodLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomMethod();
                      }
                    }}
                  />
                  <Seg<BatchCategory>
                    label="Format for custom method"
                    value={newMethodCat}
                    onChange={(c) => {
                      setNewMethodCat(c);
                      const nextUnit: BatchUnit =
                        c === "cart" ? "mL" : c === "edible" ? "mg" : "g";
                      setNewMethodUnit(nextUnit);
                      setNewMethodDose(
                        c === "cart"
                          ? "0.005"
                          : c === "edible"
                            ? "10"
                            : c === "concentrate"
                              ? "0.05"
                              : "0.15",
                      );
                    }}
                    options={ALL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
                  />
                  <Seg<BatchUnit>
                    label="Custom method unit"
                    value={newMethodUnit}
                    onChange={(u) => {
                      setNewMethodUnit(u);
                      setNewMethodDose(u === "mg" ? "10" : u === "mL" ? "0.01" : "0.15");
                    }}
                    options={[
                      { value: "g", label: "g" },
                      { value: "mg", label: "mg" },
                      { value: "mL", label: "mL" },
                    ]}
                  />
                  <input
                    type="number"
                    step="any"
                    min="0"
                    inputMode="decimal"
                    className="input num set-dose-in"
                    aria-label="Custom method default dose"
                    placeholder="Dose"
                    value={newMethodDose}
                    onChange={(e) => setNewMethodDose(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newMethodLabel.trim()}
                    onClick={handleAddCustomMethod}
                  >
                    Add method
                  </button>
                </div>
              </div>
            </Row>

            <Row
              title="Default log amounts"
              desc="Amount deducted per 1× session when you tap +1, press the global hotkey, or log in Custom sesh."
              stack
            >
              <div className="set-stack-body">
                <div className="dose-grid">
                  {allDoseMethods.map(({ key, label, unit, hint }) => (
                    <label key={key} className="dose">
                      <span className="dose-name">{label}</span>
                      <span className="dose-hint">{hint}</span>
                      <span className="dose-input">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          inputMode="decimal"
                          className="input num"
                          value={doseDrafts[key] ?? ""}
                          placeholder={String(settings.default_doses[key] ?? "")}
                          onChange={(e) => setDoseDrafts({ ...doseDrafts, [key]: e.target.value })}
                        />
                        <span className="dose-unit">{unit}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </Row>

            {isDesktop && (
              <>
                <Row
                  title="Global hotkey"
                  desc="Logs one hit from anywhere in Windows, even when TerpJar is in the tray."
                  htmlFor="set-hotkey"
                >
                  <div className="hotkey">
                    <input
                      id="set-hotkey"
                      className="input num"
                      value={recording ? "Press a key combination…" : hotkey}
                      readOnly={recording}
                      onChange={(e) => setHotkey(e.target.value)}
                      placeholder="Ctrl+Shift+B"
                      spellCheck={false}
                    />
                    <button type="button" className={`btn btn-sm ${recording ? "btn-primary" : ""}`} onClick={() => setRecording((r) => !r)}>
                      {recording ? "Cancel" : "Record"}
                    </button>
                  </div>
                </Row>
                <Row title="Hotkey confirmation" desc="A brief Windows notification after hotkey and tray logs. Turn off for silent fullscreen gaming.">
                  <Switch
                    label="Hotkey confirmation"
                    checked={settings.toast_on_hotkey}
                    onChange={(v) => saveNow({ toast_on_hotkey: v })}
                  />
                </Row>
              </>
            )}
          </Section>

          {/* ---------------- Phone access ---------------- */}
          {isDesktop ? (
            <Section
              id="set-phone"
              title="Phone access"
              scope="synced"
              intro={
                <>
                  TerpJar listens only on <code>127.0.0.1</code>, never your Wi-Fi. Your phone reaches it over
                  Tailscale: through the App Hub, which signs it in for you, or straight to TerpJar's own private
                  address with a one-time code.
                </>
              }
            >
              <Row
                title="Tailscale"
                desc={
                  <span className="num">
                    {tsState}
                    {tsStatus?.tailscale_ip ? ` · ${tsStatus.tailscale_ip}` : ""}
                    {tsStatus?.self_user_login ? ` · ${tsStatus.self_user_login}` : ""}
                    {!tsReady && tsStatus?.error ? ` · ${tsStatus.error}` : ""}
                  </span>
                }
              >
                <button type="button" className="btn btn-sm" onClick={refreshDesktopAdmin}>
                  Refresh
                </button>
              </Row>
              <Row
                title="App Hub"
                desc={
                  !tsStatus
                    ? "Checking…"
                    : hubRunning
                      ? `${hubManaged ? "Running, and it started TerpJar." : "Running."} On your phone, open the Hub and tap TerpJar. A phone paired with the Hub gets in without a code.${
                          tsStatus.hub_serve_active ? "" : " The Hub's phone address is closed right now; open it from the Hub."
                        }`
                      : hubManaged
                        ? "The Hub started TerpJar but isn't answering now."
                        : "Not running. Start the Tailscale App Hub to reach every app from one address with one sign-in."
                }
              >
                {hubRunning && tsStatus?.hub_url ? (
                  <div className="set-actions">
                    <code className="set-code">{tsStatus.hub_url}</code>
                    <button type="button" className="btn btn-sm" onClick={() => copyText(tsStatus.hub_url!, "hub")}>
                      {copied === "hub" ? "Copied" : "Copy"}
                    </button>
                  </div>
                ) : (
                  <span className="set-muted">{hubRunning ? "Turn on MagicDNS and HTTPS in Tailscale" : "Off"}</span>
                )}
              </Row>
              <Row
                title="Direct address"
                desc={
                  <>
                    {hubManaged
                      ? "The Hub opens this address when a phone asks for TerpJar and closes it afterwards."
                      : "TerpJar's own address, for reaching it without the Hub. It stays open while this is on."}
                    {tsStatus?.port_conflict ? " Another app is already using this port." : ""}{" "}
                    <span className="num">Local server: 127.0.0.1:{tsStatus?.local_port ?? "…"}</span>
                  </>
                }
              >
                <div className="set-actions">
                  {directOpen && tsStatus?.serve_url ? (
                    <>
                      <code className="set-code">{tsStatus.serve_url}</code>
                      <button type="button" className="btn btn-sm" onClick={() => copyText(tsStatus.serve_url!, "url")}>
                        {copied === "url" ? "Copied" : "Copy"}
                      </button>
                    </>
                  ) : (
                    <span className="set-muted">
                      {tsStatus?.direct_url
                        ? `${tsStatus.direct_url} (closed)`
                        : tsReady
                          ? "Turn on MagicDNS and HTTPS in Tailscale"
                          : "Closed"}
                    </span>
                  )}
                  {!hubManaged && (
                    <button
                      type="button"
                      className={`btn btn-sm ${settings.tailscale_enabled ? "btn-danger" : "btn-primary"}`}
                      disabled={tsBusy || (!tsReady && !settings.tailscale_enabled)}
                      onClick={() => handleToggleTailscale(!settings.tailscale_enabled)}
                    >
                      {tsBusy ? "Updating…" : settings.tailscale_enabled ? "Turn off" : "Turn on"}
                    </button>
                  )}
                </div>
              </Row>
              <Row
                title="Account lock"
                desc="Only this Tailscale login can open TerpJar, through the Hub or directly. Left empty, it is this PC's own login."
                htmlFor="set-lock"
              >
                <input
                  id="set-lock"
                  className="input"
                  placeholder={tsStatus?.self_user_login || "you@example.com"}
                  value={lockUser}
                  onChange={(e) => setLockUser(e.target.value)}
                  spellCheck={false}
                />
              </Row>

              {canPair && (
                <div className="pair">
                  <div className="pair-h">
                    <div>
                      <span className="set-row-title">Pair a phone directly</span>
                      <span className="set-row-desc">
                        {hubRunning
                          ? "Only needed without the Hub. Scan the code with the phone's camera, or open the direct address and type it."
                          : "Scan the code with the phone's camera, or open the direct address and type the code."}
                      </span>
                    </div>
                    <button type="button" className="btn btn-sm btn-primary" onClick={handleGenerateTicket}>
                      {ticket ? "New code" : "Show pairing code"}
                    </button>
                  </div>
                  {ticket && (
                    <div className="pair-body">
                      {ticket.qr_data_url && (
                        <img className="pair-qr" src={ticket.qr_data_url} alt="QR code to pair a phone" />
                      )}
                      <div className="pair-code">
                        <span className="lbl">One-time code</span>
                        <span className="pair-code-n num">{ticket.code}</span>
                        <div className="set-actions">
                          <button type="button" className="btn btn-sm" onClick={() => copyText(ticket.code, "code")}>
                            {copied === "code" ? "Copied" : "Copy code"}
                          </button>
                          <span className="pair-exp num">
                            Expires in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="devices">
                <div className="devices-h">
                  <span className="set-row-title">
                    Signed-in devices <span className="num set-muted">({devices.length})</span>
                  </span>
                  {devices.length > 1 && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={handleRevokeAll}>
                      Sign out all
                    </button>
                  )}
                </div>
                {devices.length === 0 ? (
                  <p className="set-muted">No phone has signed in yet.</p>
                ) : (
                  devices.map((d) => (
                    <div className="device" key={d.id}>
                      <div>
                        <div className="t-name">{d.label}</div>
                        <div className="t-sub">
                          {d.tailscale_user ? `${d.tailscale_user} · ` : ""}last active{" "}
                          {formatDate(new Date(d.last_seen_at))} {clockTime(new Date(d.last_seen_at))}
                        </div>
                      </div>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => handleRevokeDevice(d.id)}>
                        Sign out
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Section>
          ) : (
            <Section
              id="set-phone"
              title="Phone access"
              scope="synced"
              intro="You're connected privately to your PC through Tailscale. Host security settings can only be changed on the PC."
            >
              {onRemoteLogout && (
                <Row title="This phone" desc="Signs this phone out. Come back through the Hub, or with a new pairing code.">
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      if (window.confirm("Sign this phone out of TerpJar?")) onRemoteLogout();
                    }}
                  >
                    Sign out this phone
                  </button>
                </Row>
              )}
            </Section>
          )}

          {/* ---------------- Data & backup ---------------- */}
          <Section id="set-data" title="Data & backup" scope="mixed">
            {isDesktop && (
              <>
                <Row title="Data folder" desc="Your database and photos live here, on this PC only.">
                  <div className="set-actions">
                    <code className="set-code">{dataDir || "…"}</code>
                    {dataDir && (
                      <button type="button" className="btn btn-sm" onClick={() => copyText(dataDir, "dir")}>
                        {copied === "dir" ? "Copied" : "Copy path"}
                      </button>
                    )}
                  </div>
                </Row>
                <Row title="Back up" desc="A JSON file with every buy, hit, review and setting, or a CSV of hits for spreadsheets.">
                  <div className="set-actions">
                    <button type="button" className="btn btn-sm" onClick={() => handleExport("json")}>
                      Export JSON
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => handleExport("csv")}>
                      Export hits CSV
                    </button>
                  </div>
                </Row>
                <Row title="Restore" desc="Imports a TerpJar JSON backup into this PC.">
                  <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
                    Import JSON…
                  </button>
                  <input
                    ref={importRef}
                    type="file"
                    accept="application/json"
                    style={{ display: "none" }}
                    onChange={handleImportFile}
                  />
                </Row>
                <Row
                  title="Sample data pack"
                  desc="Loads a full demo set of strains, flower jars, concentrates, vape carts, ingestibles, reviews, and sessions so you can test every feature."
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={sampleBusy}
                    onClick={handleLoadSampleData}
                  >
                    {sampleBusy ? "Working…" : "Load sample data…"}
                  </button>
                </Row>
                <Row
                  title="Clear stash & history"
                  desc="Wipes all jars, strains, reviews, notes, and logged sessions on this PC (handy after testing sample data). Settings and paired devices stay intact."
                >
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={sampleBusy}
                    onClick={handleClearAllData}
                  >
                    Clear all data…
                  </button>
                </Row>
              </>
            )}
            <Row title="Display preferences" desc="Puts theme, accent, text size and every other choice on this device back to the defaults. Your data isn't touched.">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (window.confirm("Reset display preferences on this device?")) onResetPrefs();
                }}
              >
                Reset this device
              </button>
            </Row>
          </Section>

          {/* ---------------- About ---------------- */}
          <Section id="set-about" title="About & shortcuts" scope="device">
            <Row title="Version" desc="Your data stays in the data folder on the PC, across updates.">
              <span className="num">TerpJar {APP_VERSION}</span>
            </Row>
            <dl className="keys">
              {[
                ["1 – 6", "Switch screens: Today, Jars, Library, Terpenes, Insights, Settings"],
                ["/", "Search on Jars and Library"],
                ["Esc", "Clear a search or close a dialog"],
                ["Ctrl + Enter", "Save dialogs and submit journal notes or first impressions in Library"],
                ...(isDesktop && settings.hotkey
                  ? [[settings.hotkey, "Log one hit from anywhere (global hotkey)"]]
                  : []),
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>
                    <span className="kbd">{k}</span>
                  </dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </Section>
        </div>
      </div>

      {dirtyParts.length > 0 && (
        <div className="savebar" role="status">
          <span>Unsaved changes to {dirtyParts.join(", ")}</span>
          <div className="set-actions">
            <button type="button" className="btn btn-sm" onClick={discardDrafts} disabled={saving}>
              Discard
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={saveDrafts} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
