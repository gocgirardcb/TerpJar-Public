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
import {
  LANGUAGES,
  getLang,
  loadLangPref,
  resolveLang,
  saveLangPref,
  t,
  tx,
  type LangPref,
} from "../i18n";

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
  { key: "bong", unit: "g", hint: t("One packed bowl") },
  { key: "joint", unit: "g", hint: t("One rolled joint") },
  { key: "blunt", unit: "g", hint: t("One blunt / wrap") },
  { key: "pipe", unit: "g", hint: t("One pipe bowl") },
  { key: "dry_herb_vape", unit: "g", hint: t("One herb chamber") },
  { key: "dab", unit: "g", hint: t("One rig / e-rig dab") },
  { key: "dab_pen", unit: "g", hint: t("One pen / straw load") },
  { key: "hash", unit: "g", hint: t("One hash pipe / kettle") },
  { key: "conc_vape", unit: "g", hint: t("One concentrate pad") },
  { key: "cart", unit: "mL", hint: t("One 510 cartridge pull") },
  { key: "disposable", unit: "mL", hint: t("One AIO pull") },
  { key: "cart_bubbler", unit: "mL", hint: t("One adapter pull") },
  { key: "edible", unit: "mg", hint: t("One chew / serving") },
  { key: "drink", unit: "mg", hint: t("One drink / serving") },
  { key: "capsules", unit: "mg", hint: t("One capsule / softgel") },
  { key: "tincture", unit: "mL", hint: t("One sublingual dropper") },
  { key: "rso", unit: "mL", hint: t("One RSO syringe dose") },
];

const ALL_CATEGORIES: BatchCategory[] = ["flower", "concentrate", "cart", "edible"];

const SECTIONS = [
  { id: "set-appearance", label: t("Appearance") },
  { id: "set-formats", label: t("Dates & numbers") },
  { id: "set-today", label: t("Today") },
  { id: "set-jars", label: t("Jars & Library") },
  { id: "set-buying", label: t("New buy & sub-types") },
  { id: "set-logging", label: t("Logging & doses") },
  { id: "set-phone", label: t("Phone access") },
  { id: "set-data", label: t("Data & backup") },
  { id: "set-about", label: t("About & shortcuts") },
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
          {scope === "device" ? t("This device") : scope === "synced" ? t("Synced to every device") : t("Mixed")}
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
        {synced && <span className="set-tag">{t("Synced")}</span>}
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
      <span className="switch-text">{checked ? t("On") : t("Off")}</span>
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
  // The language is fixed for the life of the page, so a change that alters it reloads
  const [langPref, setLangPref] = useState<LangPref>(loadLangPref);

  function changeLang(next: LangPref) {
    saveLangPref(next);
    setLangPref(next);
    if (resolveLang(next) !== getLang()) window.location.reload();
  }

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
      label: t(BUILTIN_METHOD_LABELS[m.key]),
      unit: m.unit,
      hint: m.hint,
    })),
    ...customMethods.map((cm) => ({
      key: cm.id,
      label: cm.label,
      unit: cm.unit,
      hint: t("Custom method"),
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
  const dirtyParts = [
    dosesDirty && t("doses"),
    hotkeyDirty && t("hotkey"),
    lockDirty && t("account lock"),
  ].filter(Boolean) as string[];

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
      onNotify("error", e instanceof Error ? e.message : t("Couldn't save that setting."));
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
      onNotify("success", t("Settings saved."));
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Failed to save settings."));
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
      onNotify("error", t("Enter letters or numbers for the sub-type name."));
      return;
    }
    if (concentrateKinds.some((k) => k.id === id || k.label.toLowerCase() === label.toLowerCase())) {
      onNotify("error", t("{label} is already in your concentrate sub-types.", { label }));
      return;
    }
    setNewConcLabel("");
    void saveNow({ concentrate_kinds: [...concentrateKinds, { id, label }] }, t("Added {label}.", { label }));
  }

  function handleRemoveConcentrateKind(id: string) {
    void saveNow({ concentrate_kinds: concentrateKinds.filter((k) => k.id !== id) });
  }

  function handleAddIngestibleKind() {
    const label = newIngLabel.trim();
    if (!label) return;
    const id = slugifyTaxonomyId(label);
    if (!id) {
      onNotify("error", t("Enter letters or numbers for the ingestible form."));
      return;
    }
    if (ingestibleKinds.some((k) => k.id === id || k.label.toLowerCase() === label.toLowerCase())) {
      onNotify("error", t("{label} is already in your ingestible forms.", { label }));
      return;
    }
    setNewIngLabel("");
    void saveNow(
      { ingestible_kinds: [...ingestibleKinds, { id, label, non_piece: newIngNonPiece }] },
      t("Added {label}.", { label }),
    );
  }

  function handleRemoveIngestibleKind(id: string) {
    void saveNow({ ingestible_kinds: ingestibleKinds.filter((k) => k.id !== id) });
  }

  function handleAddConditionTag() {
    const label = newCondTag.trim();
    if (!label) return;
    if (currentCondTags.some((tag) => tag.toLowerCase() === label.toLowerCase())) {
      onNotify(
        "error",
        t("{label} is already in {category} condition tags.", { label, category: t(CATEGORY_LABELS[condCat]) }),
      );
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
    void saveNow(
      { condition_tags_by_category: nextMap },
      t('Added "{label}" to {category}.', { label, category: t(CATEGORY_LABELS[condCat]) }),
    );
  }

  function handleRemoveConditionTag(tag: string) {
    const nextMap: Record<BatchCategory, string[]> = {
      flower: [...conditionTagsForCategory("flower", settings)],
      concentrate: [...conditionTagsForCategory("concentrate", settings)],
      cart: [...conditionTagsForCategory("cart", settings)],
      edible: [...conditionTagsForCategory("edible", settings)],
      [condCat]: currentCondTags.filter((other) => other !== tag),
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
      t("Condition tags reset to defaults."),
    );
  }

  function handleToggleMethodForCategory(cat: BatchCategory, methodId: HitMethod) {
    const cur = methodsForCategory(cat, settings);
    const exists = cur.includes(methodId);
    if (exists && cur.length <= 1) {
      onNotify("info", t("Keep at least one method enabled for {category}.", { category: t(CATEGORY_LABELS[cat]) }));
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
      onNotify("error", t("Enter letters or numbers for the method name."));
      return;
    }
    if (
      customMethods.some((m) => m.id === id || m.label.toLowerCase() === label.toLowerCase()) ||
      Object.values(BUILTIN_METHOD_LABELS).some((l) => l.toLowerCase() === label.toLowerCase())
    ) {
      onNotify("error", t("There is already a method called {label}.", { label }));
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
      t("Added {label} to {category}.", { label, category: t(CATEGORY_LABELS[newMethodCat]) }),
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
          ? t("TerpJar's own private address is open.")
          : t("TerpJar's own private address is closed."),
      );
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Failed to toggle Tailscale access."));
    } finally {
      setTsBusy(false);
    }
  }

  async function handleGenerateTicket() {
    try {
      setTicket(await api.createPairingTicket());
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Could not generate a pairing code."));
    }
  }

  async function handleRevokeDevice(id: string) {
    try {
      await api.revokeDevice(id);
      await refreshDesktopAdmin();
      onNotify("info", t("Device signed out."));
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Revoke failed."));
    }
  }

  async function handleRevokeAll() {
    if (
      !window.confirm(
        t("Sign out all {n} devices? Each one signs in again through the Hub, or with a new pairing code.", {
          n: devices.length,
        }),
      )
    )
      return;
    try {
      await api.revokeAllDevices();
      await refreshDesktopAdmin();
      onNotify("info", t("All devices signed out."));
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Revoke failed."));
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
      onNotify("success", t("Exported {kind} backup.", { kind: kind.toUpperCase() }));
    } catch (e) {
      onNotify("error", e instanceof Error ? e.message : t("Export failed."));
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
      onNotify("error", err instanceof Error ? err.message : t("Import failed."));
    } finally {
      e.target.value = "";
    }
  }

  async function handleLoadSampleData() {
    if (
      !window.confirm(
        t(
          "Load the TerpJar sample data pack? This imports sample strains, flower jars, rosin, vape carts, ingestibles, reviews, and sessions so you can test every feature.",
        ),
      )
    ) {
      return;
    }
    setSampleBusy(true);
    try {
      const msg = await api.loadSampleData();
      await onImported();
      onNotify("success", t("Sample data loaded ({details})", { details: msg.replace(/^Imported\s+/i, "") }));
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : t("Could not load sample data."));
    } finally {
      setSampleBusy(false);
    }
  }

  async function handleClearAllData() {
    if (
      !window.confirm(
        t(
          "Clear every jar, strain, review, check-in, note, and logged session on this PC? Your settings and paired devices stay intact. This cannot be undone.",
        ),
      )
    ) {
      return;
    }
    setSampleBusy(true);
    try {
      await api.clearAllData();
      await onImported();
      onNotify("info", t("All stash and session data cleared."));
    } catch (err) {
      onNotify("error", err instanceof Error ? err.message : t("Could not clear data."));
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
      onNotify("error", t("Couldn't copy that. Select it and copy by hand."));
    }
  }

  function jumpTo(id: string) {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: prefs.motion === "reduce" ? "auto" : "smooth", block: "start" });
  }

  const accentKey = ACCENT_PREF_KEY[themeFamily];
  const accent = prefs[accentKey];
  const tsState = !tsStatus
    ? t("Checking…")
    : !tsStatus.installed
      ? t("Not installed")
      : tsStatus.running
        ? t("Connected")
        : tsStatus.backend_state === "NeedsLogin"
          ? t("Signed out")
          : tsStatus.backend_state === "Unavailable"
            ? t("Not responding")
            : t("Stopped");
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
          <h1 className="page-title">{t("Settings")}</h1>
          <p className="page-subtitle">
            {t("Display choices apply right away on this device. Synced settings are shared by every device.")}
          </p>
        </div>
      </header>

      <div className="set">
        <nav className="set-nav" aria-label={t("Settings sections")}>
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
          <Section id="set-appearance" title={t("Appearance")} scope="mixed">
            <Row
              title={t("Language")}
              desc={t("The language TerpJar uses on this device. System follows your device's language.")}
            >
              <Seg<LangPref>
                label={t("Language")}
                value={langPref}
                onChange={changeLang}
                // Each language keeps its own name; only "System" is translated
                options={LANGUAGES.map((l) => ({ value: l.id, label: l.id === "system" ? t("System") : l.label }))}
              />
            </Row>
            <Row title={t("Theme")} desc={t(THEME_FAMILIES.find((f) => f.id === themeFamily)?.note ?? "")}>
              <Seg
                label={t("Theme")}
                value={themeFamily}
                onChange={onThemeFamily}
                options={THEME_FAMILIES.map((f) => ({ value: f.id, label: t(f.label) }))}
              />
            </Row>
            <Row title={t("Mode")} desc={t("System follows Windows or your phone's light/dark setting.")} synced>
              <Seg
                label={t("Mode")}
                value={settings.theme}
                onChange={(v) => saveNow({ theme: v })}
                options={[
                  { value: "light", label: t("Light") },
                  { value: "dark", label: t("Dark") },
                  { value: "system", label: t("System") },
                ]}
              />
            </Row>
            <Row title={t("Accent")} desc={t("Buttons, highlights and charts. Each theme remembers its own.")}>
              <div className="swatches" role="radiogroup" aria-label={t("Accent colour")}>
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
                    {t(a.label)}
                  </button>
                ))}
              </div>
            </Row>
            <Row title={t("Text size")} desc={t("Scales the whole interface. Useful on a phone or a 4K screen.")}>
              <Seg<TextSize>
                label={t("Text size")}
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
            <Row title={t("Density")} desc={t("Compact tightens spacing and table rows so more fits on screen.")}>
              <Seg<Density>
                label={t("Density")}
                value={prefs.density}
                onChange={(v) => onPrefs({ density: v })}
                options={[
                  { value: "comfortable", label: t("Comfortable") },
                  { value: "compact", label: t("Compact") },
                ]}
              />
            </Row>
            <Row title={t("Motion")} desc={t("Reduce turns off transitions; Full keeps them even if the system asks for less.")}>
              <Seg<Motion>
                label={t("Motion")}
                value={prefs.motion}
                onChange={(v) => onPrefs({ motion: v })}
                options={[
                  { value: "system", label: t("System") },
                  { value: "reduce", label: t("Reduce") },
                  { value: "full", label: t("Full") },
                ]}
              />
            </Row>
            <Row
              title={t("Terpene fingerprints")}
              desc={t("The small clock drawn from each jar's terpene profile. Click one to see the full breakdown.")}
            >
              <Switch
                label={t("Terpene fingerprints")}
                checked={prefs.fingerprints}
                onChange={(v) => onPrefs({ fingerprints: v })}
              />
            </Row>
            {prefs.fingerprints && (
              <Row
                title={t("Fingerprint colours")}
                desc={t("Each spoke in its terpene's colour: citrus yellow for limonene, lavender for linalool and so on. Off draws them in one ink.")}
              >
                <Switch
                  label={t("Fingerprint colours")}
                  checked={prefs.fingerprintColor}
                  onChange={(v) => onPrefs({ fingerprintColor: v })}
                />
              </Row>
            )}
          </Section>

          {/* ---------------- Dates & numbers ---------------- */}
          <Section id="set-formats" title={t("Dates & numbers")} scope="mixed">
            <Row title={t("Currency")} desc={t("Used for prices, spend and cost per hit.")} synced>
              <Seg
                label={t("Currency")}
                value={settings.currency_symbol}
                onChange={(v) => saveNow({ currency_symbol: v })}
                options={[
                  { value: "$", label: "$", title: t("Dollar (USD, CAD, AUD)") },
                  { value: "€", label: "€", title: t("Euro") },
                  { value: "£", label: "£", title: t("Pound") },
                ]}
              />
            </Row>
            <Row title={t("Date style")} desc={t("Shown on jars, the library and history: {example}", { example: formatDate(SAMPLE_DATE) })}>
              <Seg<DateStyle>
                label={t("Date style")}
                value={prefs.dateStyle}
                onChange={(v) => onPrefs({ dateStyle: v })}
                options={[
                  { value: "short", label: t("Dec 2, 2026") },
                  { value: "dayfirst", label: t("2 Dec 2026") },
                  { value: "iso", label: t("2026-12-02") },
                ]}
              />
            </Row>
            <Row title={t("Clock")} desc={t("Session times and the rhythm chart: {example}", { example: clockTime(SAMPLE_DATE) })}>
              <Seg<Clock>
                label={t("Clock")}
                value={prefs.clock}
                onChange={(v) => onPrefs({ clock: v })}
                options={[
                  { value: "24h", label: t("24-hour") },
                  { value: "12h", label: t("12-hour") },
                ]}
              />
            </Row>
            <Row title={t("Week starts on")} desc={t("Sets the first row of the weekday rhythm in Insights.")}>
              <Seg
                label={t("Week starts on")}
                value={prefs.weekStart}
                onChange={(v) => onPrefs({ weekStart: v })}
                options={[
                  { value: "mon", label: t("Monday") },
                  { value: "sun", label: t("Sunday") },
                ]}
              />
            </Row>
          </Section>

          {/* ---------------- Today ---------------- */}
          <Section id="set-today" title={t("Today")} scope="device" intro={t("Choose what the logging screen shows. The stash and the rip button always stay.")}>
            <Row title={t("Open on")} desc={t("Which stash mode Today shows first. Automatic picks the one you have.")}>
              <Seg<StartPool>
                label={t("Open Today on")}
                value={prefs.todayStartPool}
                onChange={(v) => onPrefs({ todayStartPool: v })}
                options={[
                  { value: "auto", label: t("Automatic") },
                  { value: "flower", label: t("Flower") },
                  { value: "concentrate", label: "Dab" },
                  { value: "mix", label: t("Mix") },
                ]}
              />
            </Row>
            <Row title={t("Pace strip")} desc={t("Today, 7-day pace, weekly burn and days until dry.")}>
              <Switch label={t("Pace strip")} checked={prefs.todayStats} onChange={(v) => onPrefs({ todayStats: v })} />
            </Row>
            <Row title={t("Active rotation")} desc={t("Jar labels you can click to tag the next rip.")}>
              <Switch label={t("Active rotation")} checked={prefs.todayJars} onChange={(v) => onPrefs({ todayJars: v })} />
            </Row>
            <Row title={t("14-day chart")} desc={t("Daily sessions over the last two weeks.")}>
              <Switch label={t("14-day chart")} checked={prefs.todayChart} onChange={(v) => onPrefs({ todayChart: v })} />
            </Row>
            <Row title={t("Sessions listed")} desc={t("How many recent sessions the timeline shows.")}>
              <Seg
                label={t("Sessions listed")}
                value={prefs.timelineCount}
                onChange={(v) => onPrefs({ timelineCount: v })}
                options={[5, 9, 15, 25].map((n) => ({ value: n, label: String(n) }))}
              />
            </Row>
          </Section>

          {/* ---------------- Jars & Library ---------------- */}
          <Section id="set-jars" title={t("Jars & Library")} scope="device">
            <Row title={t("Jars open on")} desc={t("The status filter Jars starts with.")}>
              <Seg
                label={t("Jars open on")}
                value={prefs.jarsDefaultStatus}
                onChange={(v) => onPrefs({ jarsDefaultStatus: v })}
                options={[
                  { value: "active", label: t("Active##filter") },
                  { value: "all", label: t("All jars") },
                ]}
              />
            </Row>
            <Row title={t("Jars layout")} desc={t("Labelled cards or a ruled list. Also changes when you switch it on Jars.")}>
              <Seg
                label={t("Jars layout")}
                value={prefs.jarsView}
                onChange={(v) => onPrefs({ jarsView: v })}
                options={[
                  { value: "cards", label: t("Cards") },
                  { value: "list", label: t("List") },
                ]}
              />
            </Row>
            <Row title={t("Terpenes per card")} desc={t("On jar cards in Today and Jars. The rest collapse into “+N more”.")}>
              <Seg
                label={t("Terpenes per card")}
                value={prefs.jarTerpCount}
                onChange={(v) => onPrefs({ jarTerpCount: v })}
                options={[
                  { value: 0, label: t("None") },
                  { value: 3, label: "3" },
                  { value: 5, label: "5" },
                  { value: 99, label: t("All") },
                ]}
              />
            </Row>
            <Row title={t("Photos on cards")} desc={t("Shows the first photo of each buy on its card.")}>
              <Switch label={t("Photos on cards")} checked={prefs.jarPhotos} onChange={(v) => onPrefs({ jarPhotos: v })} />
            </Row>
            <Row title={t("Library sort")} desc={t("How the strain index is ordered when you open Library.")}>
              <Seg<LibrarySort>
                label={t("Library sort")}
                value={prefs.librarySort}
                onChange={(v) => onPrefs({ librarySort: v })}
                options={[
                  { value: "az", label: "A–Z" },
                  { value: "rating", label: t("Top rated") },
                  { value: "recent", label: t("Recent") },
                  { value: "most", label: t("Most bought") },
                ]}
              />
            </Row>
            <Row
              title={t("Compact pre-picked tags in check-ins")}
              desc={t("Starts your previous entry's aroma and taste families folded as summary pills in Quick Check-in; click any pill to expand its sub-notes.")}
            >
              <Switch
                label={t("Compact pre-picked tags in check-ins")}
                checked={prefs.checkinSmartFold}
                onChange={(v) => onPrefs({ checkinSmartFold: v })}
              />
            </Row>
          </Section>

          {/* ---------------- New buy & sub-types ---------------- */}
          <Section
            id="set-buying"
            title={t("New buy & sub-types")}
            scope="synced"
            intro={t("Tweak how New buy, Rate/Review, and Custom sesh handle strains, sub-types, and condition tags across formats.")}
          >
            <Row title={t("New buy opens on")} desc={t("Which format tab is selected first when logging a new buy.")}>
              <Seg<BatchCategory>
                label={t("New buy opens on")}
                value={buyDefaults.default_category}
                onChange={(v) => saveBuyDefaults({ default_category: v })}
                options={ALL_CATEGORIES.map((c) => ({ value: c, label: t(CATEGORY_LABELS[c]) }))}
              />
            </Row>

            <Row
              title={t("Strain is optional on")}
              desc={t("Formats selected here ask for a product name instead of requiring a strain, keeping strainless buys out of your Library.")}
            >
              <div className="chips" role="group" aria-label={t("Formats where strain is optional")}>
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
                      {t(CATEGORY_LABELS[cat])}
                    </button>
                  );
                })}
              </div>
            </Row>

            <Row
              title={t("Strain & terpene panel")}
              desc={t("Whether the Strain-specific / full-spectrum fields start tucked away or open on optional-strain buys.")}
            >
              <Seg<"collapsed" | "expanded">
                label={t("Strain & terpene panel")}
                value={buyDefaults.expand_full_spectrum ? "expanded" : "collapsed"}
                onChange={(v) => saveBuyDefaults({ expand_full_spectrum: v === "expanded" })}
                options={[
                  { value: "collapsed", label: t("Tucked away") },
                  { value: "expanded", label: t("Open by default") },
                ]}
              />
            </Row>

            <Row
              title={t("Default type on strainless buys")}
              desc={t("Initial type badge when adding an ingestible, cart, or other strainless item.")}
            >
              <Seg<"none" | StrainType>
                label={t("Default type on strainless buys")}
                value={buyDefaults.strainless_default_type ?? "none"}
                onChange={(v) => saveBuyDefaults({ strainless_default_type: v === "none" ? null : v })}
                options={[
                  { value: "none", label: t("No type") },
                  { value: "indica", label: t("Indica") },
                  { value: "hybrid", label: t("Hybrid") },
                  { value: "sativa", label: t("Sativa") },
                  { value: "cbd", label: "CBD" },
                ]}
              />
            </Row>

            <Row
              title={t("Default unit for tinctures & RSO")}
              desc={t("Starting unit when selecting Tincture, RSO, or any liquid ingestible sub-category without pieces.")}
            >
              <Seg<"mL" | "mg">
                label={t("Default unit for tinctures & RSO")}
                value={buyDefaults.non_piece_edible_unit}
                onChange={(v) => saveBuyDefaults({ non_piece_edible_unit: v })}
                options={[
                  { value: "mL", label: t("mL (volume)") },
                  { value: "mg", label: t("mg (cannabinoids)") },
                ]}
              />
            </Row>

            <Row
              title={t("First nose on ingestibles")}
              desc={t("Off hides the opening-aroma section when logging ingestibles. Condition tags have their own per-format setting below.")}
            >
              <Switch
                label={t("First nose on ingestibles")}
                checked={buyDefaults.show_flower_sections_on_edible}
                onChange={(v) => saveBuyDefaults({ show_flower_sections_on_edible: v })}
              />
            </Row>

            <Row
              title={t("Condition section in New buy")}
              desc={t("Show batch or hardware condition tags (dryness, sulfur, clogged cart, stale pack…) when logging a buy in these formats.")}
            >
              <div className="chips" role="group" aria-label={t("Formats showing condition section in New buy")}>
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
                      {t(CATEGORY_LABELS[cat])}
                    </button>
                  );
                })}
              </div>
            </Row>

            <Row
              title={t("Concentrate & cart sub-types")}
              desc={t("Sub-type chips (Live Rosin, Live Resin, Distillate…) shown under Concentrate and Vape Cart in New buy, Today Mix, and on jar labels.")}
              stack
            >
              <div className="set-stack-body">
                <div className="chips">
                  {concentrateKinds.map((k) => (
                    <span key={k.id} className="set-tax-chip">
                      <span>{t(k.label)}</span>
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={t("Remove {label}", { label: t(k.label) })}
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
                    placeholder={t("Add sub-type, e.g. Bubble Hash, Cold Cure…")}
                    aria-label={t("New concentrate sub-type")}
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
                    {t("Add")}
                  </button>
                  {JSON.stringify(concentrateKinds) !== JSON.stringify(DEFAULT_CONCENTRATE_KINDS) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        saveNow(
                          { concentrate_kinds: DEFAULT_CONCENTRATE_KINDS.map((k) => ({ ...k })) },
                          t("Concentrate sub-types reset."),
                        )
                      }
                    >
                      {t("Reset defaults")}
                    </button>
                  )}
                </div>
              </div>
            </Row>

            <Row
              title={t("Ingestible sub-categories")}
              desc={t("Sub-category chips shown under Ingestible in New buy and on item labels (Edible, Capsule, Tincture, RSO). Sub-categories marked “no pieces” skip the piece count and offer mL / mg.")}
              stack
            >
              <div className="set-stack-body">
                <div className="chips">
                  {ingestibleKinds.map((k) => (
                    <span key={k.id} className="set-tax-chip">
                      <span>{t(k.label)}</span>
                      {k.non_piece && <small>· {t("no pieces")}</small>}
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={t("Remove {label}", { label: t(k.label) })}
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
                    placeholder={t("Add form, e.g. Syrup, Sublingual Strip…")}
                    aria-label={t("New ingestible form")}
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
                    label={t("New ingestible form counting mode")}
                    value={newIngNonPiece ? "liquid" : "pieces"}
                    onChange={(v) => setNewIngNonPiece(v === "liquid")}
                    options={[
                      { value: "pieces", label: t("Counted pieces") },
                      { value: "liquid", label: t("Liquid · no pieces") },
                    ]}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newIngLabel.trim()}
                    onClick={handleAddIngestibleKind}
                  >
                    {t("Add")}
                  </button>
                  {JSON.stringify(ingestibleKinds) !== JSON.stringify(DEFAULT_INGESTIBLE_KINDS) && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        saveNow(
                          { ingestible_kinds: DEFAULT_INGESTIBLE_KINDS.map((k) => ({ ...k })) },
                          t("Ingestible forms reset."),
                        )
                      }
                    >
                      {t("Reset defaults")}
                    </button>
                  )}
                </div>
              </div>
            </Row>

            <Row
              title={t("Condition & downside tags by format")}
              desc={t("Flaw chips offered in New buy and Rate/Review for each format — bud cure issues for Flower, purge/texture issues for Concentrate, hardware/oil issues for Vape Cart, and package/batch issues for Ingestible.")}
              stack
            >
              <div className="set-stack-body">
                <div className="set-add-row">
                  <Seg<BatchCategory>
                    label={t("Format to edit condition tags for")}
                    value={condCat}
                    onChange={setCondCat}
                    options={ALL_CATEGORIES.map((c) => ({ value: c, label: t(CATEGORY_LABELS[c]) }))}
                  />
                  <span className="set-muted">
                    {tx("Section: {name}", { name: <b>{t(CONDITION_SECTION_COPY[condCat].buyTitle)}</b> })}
                  </span>
                </div>
                <div className="chips">
                  {currentCondTags.map((tag) => (
                    <span key={tag} className="set-tax-chip">
                      <span>{t(tag)}</span>
                      <button
                        type="button"
                        className="set-tax-x"
                        aria-label={t("Remove {label} from {category}", { label: t(tag), category: t(CATEGORY_LABELS[condCat]) })}
                        onClick={() => handleRemoveConditionTag(tag)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  {currentCondTags.length === 0 && (
                    <span className="set-muted">
                      {t("No condition tags configured for {category}.", { category: t(CATEGORY_LABELS[condCat]) })}
                    </span>
                  )}
                </div>
                <div className="set-add-row">
                  <input
                    className="input"
                    placeholder={
                      condCat === "concentrate"
                        ? t("Add flaw, e.g. Sugared Up, CRC Taste…")
                        : condCat === "cart"
                          ? t("Add flaw, e.g. Weak Battery, Spitback…")
                          : condCat === "edible"
                            ? t("Add flaw, e.g. Chalky, Bloomed Chocolate…")
                            : t("Add flaw, e.g. Foxtailed, Bleached…")
                    }
                    aria-label={t("New {category} condition tag", { category: t(CATEGORY_LABELS[condCat]) })}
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
                    {t("Add")}
                  </button>
                  {condTagsModified && (
                    <button type="button" className="btn btn-sm" onClick={handleResetConditionTags}>
                      {t("Reset defaults")}
                    </button>
                  )}
                </div>
              </div>
            </Row>
          </Section>

          {/* ---------------- Logging & doses ---------------- */}
          <Section
            id="set-logging"
            title={t("Logging & doses")}
            scope="synced"
            intro={t("Choose your methods of consumption for each format, add custom gear or methods, and set default per-session amounts.")}
          >
            <Row
              title={t("Methods of consumption")}
              desc={t("Select how you consume each format. Enabled methods appear in Custom sesh, and the first active chip is used as that format's default.")}
              stack
            >
              <div className="set-stack-body">
                <div className="set-method-matrix">
                  {ALL_CATEGORIES.map((cat) => {
                    const enabled = methodsForCategory(cat, settings);
                    const allowed = allowedMethodsForCategory(cat, settings);
                    return (
                      <div className="set-method-cat" key={cat}>
                        <span className="set-method-cat-lbl">{t(CATEGORY_LABELS[cat])}</span>
                        <div className="chips" role="group" aria-label={t("Methods of consumption for {category}", { category: t(CATEGORY_LABELS[cat]) })}>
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
                          t("Methods of consumption reset to defaults."),
                        )
                      }
                    >
                      {t("Reset to defaults")}
                    </button>
                  </div>
                )}
              </div>
            </Row>

            <Row
              title={t("Custom methods")}
              desc={t("Add your own gear or methods (e.g. Ball Vape, Chillum, Gravity Bong, Nano Drops) with their format, unit, and default amount.")}
              stack
            >
              <div className="set-stack-body">
                {customMethods.length > 0 && (
                  <div className="chips">
                    {customMethods.map((cm) => (
                      <span key={cm.id} className="set-tax-chip">
                        <span>{formatMethodLabel(cm.id)}</span>
                        <small className="num">
                          {cm.category ? `${t(CATEGORY_LABELS[cm.category])} · ` : ""}
                          {settings.default_doses[cm.id] ?? cm.default_dose} {cm.unit}
                        </small>
                        <button
                          type="button"
                          className="set-tax-x"
                          aria-label={t("Remove {label}", { label: cm.label })}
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
                    placeholder={t("Method name, e.g. Ball Vape")}
                    aria-label={t("Custom method name")}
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
                    label={t("Format for custom method")}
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
                    options={ALL_CATEGORIES.map((c) => ({ value: c, label: t(CATEGORY_LABELS[c]) }))}
                  />
                  <Seg<BatchUnit>
                    label={t("Custom method unit")}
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
                    aria-label={t("Custom method default dose")}
                    placeholder={t("Dose")}
                    value={newMethodDose}
                    onChange={(e) => setNewMethodDose(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!newMethodLabel.trim()}
                    onClick={handleAddCustomMethod}
                  >
                    {t("Add method")}
                  </button>
                </div>
              </div>
            </Row>

            <Row
              title={t("Default log amounts")}
              desc={t("Amount deducted per 1× session when you tap +1, press the global hotkey, or log in Custom sesh.")}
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
                  title={t("Global hotkey")}
                  desc={t("Logs one hit from anywhere in Windows, even when TerpJar is in the tray.")}
                  htmlFor="set-hotkey"
                >
                  <div className="hotkey">
                    <input
                      id="set-hotkey"
                      className="input num"
                      value={recording ? t("Press a key combination…") : hotkey}
                      readOnly={recording}
                      onChange={(e) => setHotkey(e.target.value)}
                      placeholder="Ctrl+Shift+B"
                      spellCheck={false}
                    />
                    <button type="button" className={`btn btn-sm ${recording ? "btn-primary" : ""}`} onClick={() => setRecording((r) => !r)}>
                      {recording ? t("Cancel") : t("Record")}
                    </button>
                  </div>
                </Row>
                <Row title={t("Hotkey confirmation")} desc={t("A brief Windows notification after hotkey and tray logs. Turn off for silent fullscreen gaming.")}>
                  <Switch
                    label={t("Hotkey confirmation")}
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
              title={t("Phone access")}
              scope="synced"
              intro={
                tx(
                  "TerpJar listens only on {ip}, never your Wi-Fi. Your phone reaches it over Tailscale: through the App Hub, which signs it in for you, or straight to TerpJar's own private address with a one-time code.",
                  { ip: <code>127.0.0.1</code> },
                )
              }
            >
              <Row
                title={t("Tailscale")}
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
                  {t("Refresh")}
                </button>
              </Row>
              <Row
                title={t("App Hub")}
                desc={
                  !tsStatus
                    ? t("Checking…")
                    : hubRunning
                      ? [
                          hubManaged ? t("Running, and it started TerpJar.") : t("Running."),
                          t("On your phone, open the Hub and tap TerpJar. A phone paired with the Hub gets in without a code."),
                          !tsStatus.hub_serve_active &&
                            t("The Hub's phone address is closed right now; open it from the Hub."),
                        ]
                          .filter(Boolean)
                          .join(" ")
                      : hubManaged
                        ? t("The Hub started TerpJar but isn't answering now.")
                        : t("Not running. Start the Tailscale App Hub to reach every app from one address with one sign-in.")
                }
              >
                {hubRunning && tsStatus?.hub_url ? (
                  <div className="set-actions">
                    <code className="set-code">{tsStatus.hub_url}</code>
                    <button type="button" className="btn btn-sm" onClick={() => copyText(tsStatus.hub_url!, "hub")}>
                      {copied === "hub" ? t("Copied") : t("Copy")}
                    </button>
                  </div>
                ) : (
                  <span className="set-muted">{hubRunning ? t("Turn on MagicDNS and HTTPS in Tailscale") : t("Off")}</span>
                )}
              </Row>
              <Row
                title={t("Direct address")}
                desc={
                  <>
                    {hubManaged
                      ? t("The Hub opens this address when a phone asks for TerpJar and closes it afterwards.")
                      : t("TerpJar's own address, for reaching it without the Hub. It stays open while this is on.")}
                    {tsStatus?.port_conflict ? ` ${t("Another app is already using this port.")}` : ""}{" "}
                    <span className="num">
                      {t("Local server: {address}", { address: `127.0.0.1:${tsStatus?.local_port ?? "…"}` })}
                    </span>
                  </>
                }
              >
                <div className="set-actions">
                  {directOpen && tsStatus?.serve_url ? (
                    <>
                      <code className="set-code">{tsStatus.serve_url}</code>
                      <button type="button" className="btn btn-sm" onClick={() => copyText(tsStatus.serve_url!, "url")}>
                        {copied === "url" ? t("Copied") : t("Copy")}
                      </button>
                    </>
                  ) : (
                    <span className="set-muted">
                      {tsStatus?.direct_url
                        ? t("{url} (closed)", { url: tsStatus.direct_url })
                        : tsReady
                          ? t("Turn on MagicDNS and HTTPS in Tailscale")
                          : t("Closed")}
                    </span>
                  )}
                  {!hubManaged && (
                    <button
                      type="button"
                      className={`btn btn-sm ${settings.tailscale_enabled ? "btn-danger" : "btn-primary"}`}
                      disabled={tsBusy || (!tsReady && !settings.tailscale_enabled)}
                      onClick={() => handleToggleTailscale(!settings.tailscale_enabled)}
                    >
                      {tsBusy ? t("Updating…") : settings.tailscale_enabled ? t("Turn off") : t("Turn on")}
                    </button>
                  )}
                </div>
              </Row>
              <Row
                title={t("Account lock")}
                desc={t("Only this Tailscale login can open TerpJar, through the Hub or directly. Left empty, it is this PC's own login.")}
                htmlFor="set-lock"
              >
                <input
                  id="set-lock"
                  className="input"
                  placeholder={tsStatus?.self_user_login || t("you@example.com")}
                  value={lockUser}
                  onChange={(e) => setLockUser(e.target.value)}
                  spellCheck={false}
                />
              </Row>

              {canPair && (
                <div className="pair">
                  <div className="pair-h">
                    <div>
                      <span className="set-row-title">{t("Pair a phone directly")}</span>
                      <span className="set-row-desc">
                        {hubRunning
                          ? t("Only needed without the Hub. Scan the code with the phone's camera, or open the direct address and type it.")
                          : t("Scan the code with the phone's camera, or open the direct address and type the code.")}
                      </span>
                    </div>
                    <button type="button" className="btn btn-sm btn-primary" onClick={handleGenerateTicket}>
                      {ticket ? t("New code") : t("Show pairing code")}
                    </button>
                  </div>
                  {ticket && (
                    <div className="pair-body">
                      {ticket.qr_data_url && (
                        <img className="pair-qr" src={ticket.qr_data_url} alt={t("QR code to pair a phone")} />
                      )}
                      <div className="pair-code">
                        <span className="lbl">{t("One-time code")}</span>
                        <span className="pair-code-n num">{ticket.code}</span>
                        <div className="set-actions">
                          <button type="button" className="btn btn-sm" onClick={() => copyText(ticket.code, "code")}>
                            {copied === "code" ? t("Copied") : t("Copy code")}
                          </button>
                          <span className="pair-exp num">
                            {t("Expires in {time}", {
                              time: `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`,
                            })}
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
                    {tx("Signed-in devices {count}", {
                      count: <span className="num set-muted">({devices.length})</span>,
                    })}
                  </span>
                  {devices.length > 1 && (
                    <button type="button" className="btn btn-sm btn-danger" onClick={handleRevokeAll}>
                      {t("Sign out all")}
                    </button>
                  )}
                </div>
                {devices.length === 0 ? (
                  <p className="set-muted">{t("No phone has signed in yet.")}</p>
                ) : (
                  devices.map((d) => (
                    <div className="device" key={d.id}>
                      <div>
                        <div className="t-name">{d.label}</div>
                        <div className="t-sub">
                          {d.tailscale_user ? `${d.tailscale_user} · ` : ""}
                          {t("last active {when}", {
                            when: `${formatDate(new Date(d.last_seen_at))} ${clockTime(new Date(d.last_seen_at))}`,
                          })}
                        </div>
                      </div>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => handleRevokeDevice(d.id)}>
                        {t("Sign out")}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </Section>
          ) : (
            <Section
              id="set-phone"
              title={t("Phone access")}
              scope="synced"
              intro={t("You're connected privately to your PC through Tailscale. Host security settings can only be changed on the PC.")}
            >
              {onRemoteLogout && (
                <Row title={t("This phone")} desc={t("Signs this phone out. Come back through the Hub, or with a new pairing code.")}>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => {
                      if (window.confirm(t("Sign this phone out of TerpJar?"))) onRemoteLogout();
                    }}
                  >
                    {t("Sign out this phone")}
                  </button>
                </Row>
              )}
            </Section>
          )}

          {/* ---------------- Data & backup ---------------- */}
          <Section id="set-data" title={t("Data & backup")} scope="mixed">
            {isDesktop && (
              <>
                <Row title={t("Data folder")} desc={t("Your database and photos live here, on this PC only.")}>
                  <div className="set-actions">
                    <code className="set-code">{dataDir || "…"}</code>
                    {dataDir && (
                      <button type="button" className="btn btn-sm" onClick={() => copyText(dataDir, "dir")}>
                        {copied === "dir" ? t("Copied") : t("Copy path")}
                      </button>
                    )}
                  </div>
                </Row>
                <Row title={t("Back up")} desc={t("A JSON file with every buy, hit, review and setting, or a CSV of hits for spreadsheets. Photos are not inside it: they stay in the photos folder of your data folder.")}>
                  <div className="set-actions">
                    <button type="button" className="btn btn-sm" onClick={() => handleExport("json")}>
                      {t("Export JSON")}
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => handleExport("csv")}>
                      {t("Export hits CSV")}
                    </button>
                  </div>
                </Row>
                <Row title={t("Restore")} desc={t("Imports a TerpJar JSON backup into this PC. To bring photos along, copy the photos folder into the data folder first.")}>
                  <button type="button" className="btn btn-sm" onClick={() => importRef.current?.click()}>
                    {t("Import JSON…")}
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
                  title={t("Sample data pack")}
                  desc={t("Loads a full demo set of strains, flower jars, concentrates, vape carts, ingestibles, reviews, and sessions so you can test every feature.")}
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={sampleBusy}
                    onClick={handleLoadSampleData}
                  >
                    {sampleBusy ? t("Working…") : t("Load sample data…")}
                  </button>
                </Row>
                <Row
                  title={t("Clear stash & history")}
                  desc={t("Wipes all jars, strains, reviews, notes, and logged sessions on this PC (handy after testing sample data). Settings and paired devices stay intact.")}
                >
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={sampleBusy}
                    onClick={handleClearAllData}
                  >
                    {t("Clear all data…")}
                  </button>
                </Row>
              </>
            )}
            <Row title={t("Display preferences")} desc={t("Puts theme, accent, text size and every other choice on this device back to the defaults. Your language and your data aren't touched.")}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (window.confirm(t("Reset display preferences on this device?"))) onResetPrefs();
                }}
              >
                {t("Reset this device")}
              </button>
            </Row>
          </Section>

          {/* ---------------- About ---------------- */}
          <Section id="set-about" title={t("About & shortcuts")} scope="device">
            <Row title={t("Version")} desc={t("Your data stays in the data folder on the PC, across updates.")}>
              <span className="num">TerpJar {APP_VERSION}</span>
            </Row>
            <dl className="keys">
              {[
                ["1 – 6", t("Switch screens: Today, Jars, Library, Terpenes, Insights, Settings")],
                ["/", t("Search on Jars and Library")],
                [t("Esc"), t("Clear a search or close a dialog")],
                [t("Ctrl + Enter"), t("Save dialogs and submit journal notes or first impressions in Library")],
                ...(isDesktop && settings.hotkey
                  ? [[settings.hotkey, t("Log one hit from anywhere (global hotkey)")]]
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
          <span>{t("Unsaved changes to {list}", { list: dirtyParts.join(", ") })}</span>
          <div className="set-actions">
            <button type="button" className="btn btn-sm" onClick={discardDrafts} disabled={saving}>
              {t("Discard")}
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={saveDrafts} disabled={saving}>
              {saving ? t("Saving…") : t("Save")}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
