import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api/client";
import type {
  AddCheckInInput,
  AppSettings,
  Batch,
  BatchCategory,
  BootstrapPayload,
  CalibrationResult,
  CheckIn,
  CreateBatchInput,
  Hit,
  LogHitInput,
  PooledCategory,
  SaveSmellWordInput,
  TerpeneLayout,
  SaveTerpeneInput,
  StrainSummary,
  UpdateBatchInput,
  UpdateCheckInInput,
  UpsertReviewInput,
} from "./types/domain";
import {
  applySmellWords,
  applyTaxonomySettings,
  applyTerpeneEdits,
  batchTitle,
  formatMethodLabel,
} from "./types/domain";
import { Shell, type NavTab } from "./components/Shell";
import { ensureThemeFonts, loadThemeFamily, saveThemeFamily, type ThemeFamily } from "./theme";
import {
  ACCENT_PREF_KEY,
  DEFAULT_PREFS,
  PrefsContext,
  applyFormatPrefs,
  clearLegacyCustomSubNotes,
  clearPrefs,
  loadLegacyCustomSubNotes,
  loadPrefs,
  savePrefs,
  type Prefs,
} from "./prefs";
import type { FirstNoseEdit, FirstNoseInput } from "./components/BatchModal";
import {
  MAX_BATCH_PHOTOS,
  backfillDesktopThumbnails,
  batchWithPhotosInput,
  uploadPhotoFiles,
} from "./photoUpload";
import type { ReviewDialogMode } from "./components/ReviewModal";
import type { SeshMixDraft } from "./components/CheckInForm";
import { analyzeNose, strongestSmell } from "./nose";
import { NoseBatchesContext, TerpeneSmellsContext } from "./noseContext";
import { SaveSubNoteContext } from "./subNotes";
import { ToastStack, type ToastMessage } from "./components/ToastStack";
import { DashboardView } from "./views/DashboardView";
import type { StrainActions } from "./views/StrainsView";
import { FingerprintContext, type FingerprintDetail } from "./components/TerpFingerprint";

const loadStashView = () => import("./views/StashView");
const loadStrainsView = () => import("./views/StrainsView");
const loadTerpenesView = () => import("./views/TerpenesView");
const loadAnalyticsView = () => import("./views/AnalyticsView");
const loadPotencyView = () => import("./views/PotencyView");
const loadSettingsView = () => import("./views/SettingsView");
const loadBatchModal = () => import("./components/BatchModal");
const loadReviewModal = () => import("./components/ReviewModal");
const loadQuickLogModal = () => import("./components/QuickLogModal");
const loadCalibrateModal = () => import("./components/CalibrateModal");
const loadJarNotesModal = () => import("./components/JarNotesModal");
const loadTerpDetailModal = () => import("./components/TerpDetail");
const loadTerpeneEditor = () => import("./components/TerpeneEditor");
const loadFamilyEditor = () => import("./components/FamilyEditor");
const loadSmellMapEditor = () => import("./components/SmellMapEditor");

function preloadViewChunk(tab: NavTab) {
  switch (tab) {
    case "stash":
      void loadStashView();
      break;
    case "strains":
      void loadStrainsView();
      break;
    case "terpenes":
      void loadTerpenesView();
      break;
    case "analytics":
      void loadAnalyticsView();
      void loadPotencyView();
      break;
    case "settings":
      void loadSettingsView();
      break;
    default:
      break;
  }
}

let earlyDesktopBootstrap: Promise<BootstrapPayload> | null =
  api.isDesktop() ? api.bootstrap() : null;

const PairingGate = lazy(() =>
  import("./components/PairingGate").then((m) => ({ default: m.PairingGate })),
);
const BatchModal = lazy(() =>
  loadBatchModal().then((m) => ({ default: m.BatchModal })),
);
const ReviewModal = lazy(() =>
  loadReviewModal().then((m) => ({ default: m.ReviewModal })),
);
const QuickLogModal = lazy(() =>
  loadQuickLogModal().then((m) => ({ default: m.QuickLogModal })),
);
const CalibrateModal = lazy(() =>
  loadCalibrateModal().then((m) => ({ default: m.CalibrateModal })),
);
const JarNotesModal = lazy(() =>
  loadJarNotesModal().then((m) => ({ default: m.JarNotesModal })),
);
const TerpDetailModal = lazy(() =>
  loadTerpDetailModal().then((m) => ({ default: m.TerpDetailModal })),
);
const StashView = lazy(() =>
  loadStashView().then((m) => ({ default: m.StashView })),
);
const StrainsView = lazy(() =>
  loadStrainsView().then((m) => ({ default: m.StrainsView })),
);
const TerpenesView = lazy(() =>
  loadTerpenesView().then((m) => ({ default: m.TerpenesView })),
);
const AnalyticsView = lazy(() =>
  loadAnalyticsView().then((m) => ({ default: m.AnalyticsView })),
);
const SettingsView = lazy(() =>
  loadSettingsView().then((m) => ({ default: m.SettingsView })),
);

function resolveThemeMode(pref: "system" | "light" | "dark", systemDark?: boolean): "light" | "dark" {
  if (pref === "light" || pref === "dark") return pref;
  if (systemDark !== undefined) return systemDark ? "dark" : "light";
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function App() {
  const isDesktop = api.isDesktop();
  const [authChecked, setAuthChecked] = useState(isDesktop);
  const [paired, setPaired] = useState(isDesktop);
  const [tailscaleUser, setTailscaleUser] = useState<string | null>(null);

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const dataRef = useRef<BootstrapPayload | null>(null);
  dataRef.current = data;
  const loadSeqRef = useRef(0);
  const inFlightLoadRef = useRef<Promise<BootstrapPayload | null> | null>(null);
  const loadDirtyRef = useRef(false);
  const suppressSyncUntilRef = useRef(0);
  const [quickHitBusy, setQuickHitBusy] = useState(false);
  const quickHitBusyRef = useRef(false);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)").matches : true,
  );
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [themeFamily, setThemeFamily] = useState<ThemeFamily>(loadThemeFamily);
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  // Formatting helpers read these at render time, so keep them in step every render
  applyFormatPrefs(prefs);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Modals
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [reviewDialog, setReviewDialog] = useState<{
    mode: ReviewDialogMode;
    batchId?: string | null;
    strainId?: string | null;
    reviewId?: string | null;
    createNew?: boolean;
    editingCheckin?: CheckIn | null;
    initialMix?: SeshMixDraft | null;
    initialMethod?: string;
    linkedHitId?: string | null;
    linkedHitLabel?: string;
  } | null>(null);
  const [quickLogOpen, setQuickLogOpen] = useState<{
    batchId: string | null;
    category?: BatchCategory;
  } | null>(null);
  const [calibrationResult, setCalibrationResult] = useState<CalibrationResult | null>(null);
  const [fpDetail, setFpDetail] = useState<FingerprintDetail | null>(null);
  const [notesBatchId, setNotesBatchId] = useState<string | null>(null);
  const [libraryFocusId, setLibraryFocusId] = useState<string | null>(null);
  const [noseReady, setNoseReady] = useState(false);
  const clearLibraryFocus = useCallback(() => setLibraryFocusId(null), []);

  const pushToast = useCallback(
    (kind: "success" | "error" | "info", text: string, action?: { label: string; run: () => void }) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, text, action }]);
      // A toast that offers something stays long enough to be read and clicked
      window.setTimeout(
        () => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        },
        action ? 9000 : 3800,
      );
    },
    [],
  );

  const loadData = useCallback(
    async (opts?: { fromSync?: boolean }): Promise<BootstrapPayload | null> => {
      if (opts?.fromSync && Date.now() < suppressSyncUntilRef.current) {
        return dataRef.current;
      }
      if (inFlightLoadRef.current) {
        if (!opts?.fromSync) {
          loadDirtyRef.current = true;
        }
        return inFlightLoadRef.current;
      }
      const run = (async (): Promise<BootstrapPayload | null> => {
        let latest: BootstrapPayload | null = dataRef.current;
        do {
          loadDirtyRef.current = false;
          const seq = ++loadSeqRef.current;
          try {
            const pendingEarly = earlyDesktopBootstrap;
            earlyDesktopBootstrap = null;
            const payload = pendingEarly ? await pendingEarly : await api.bootstrap();
            if (seq !== loadSeqRef.current) return dataRef.current;
            // Terpene notes, smell map, and custom methods/sub-types are read at render time
            applyTerpeneEdits(payload.terpenes ?? [], payload.terpene_layout);
            applySmellWords(payload.smell_words ?? []);
            applyTaxonomySettings(payload.settings);
            setData(payload);
            latest = payload;
          } catch (err) {
            if (seq !== loadSeqRef.current) return dataRef.current;
            const status = (err as Error & { status?: number })?.status;
            if (status === 401 && !isDesktop) {
              setPaired(false);
              return null;
            }
            pushToast("error", err instanceof Error ? err.message : "Could not load TerpJar data.");
            return null;
          }
        } while (loadDirtyRef.current);
        return latest;
      })();
      inFlightLoadRef.current = run;
      try {
        return await run;
      } finally {
        if (inFlightLoadRef.current === run) {
          inFlightLoadRef.current = null;
        }
      }
    },
    [isDesktop, pushToast],
  );

  const runWithSyncSuppressed = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    const prev = suppressSyncUntilRef.current;
    suppressSyncUntilRef.current = Date.now() + 10_000;
    try {
      const res = await fn();
      suppressSyncUntilRef.current = Date.now() + 400;
      return res;
    } catch (err) {
      suppressSyncUntilRef.current = prev;
      throw err;
    }
  }, []);

  // Check remote pairing status when opened in a phone browser over Tailscale
  useEffect(() => {
    if (isDesktop) return;
    api
      .authStatus()
      .then((st) => {
        setPaired(st.paired);
        setTailscaleUser(st.tailscale_user);
      })
      .catch(() => setPaired(false))
      .finally(() => setAuthChecked(true));
  }, [isDesktop]);

  // Initial load + live sync (Electron events on PC / SSE over Tailscale on phone)
  useEffect(() => {
    if (!paired) return;
    void loadData();
    const unsub = api.subscribeSync(
      () => {
        void loadData({ fromSync: true });
      },
      (hit) => {
        pushToast(
          "success",
          `Logged 1 ${formatMethodLabel(hit.method)} · ${hit.strain_name}`,
        );
      },
    );
    return unsub;
  }, [paired, loadData, pushToast]);

  // One-time idle backfill + background chunk/nose warm-up after Today paints
  const hasBootstrapped = Boolean(data);
  useEffect(() => {
    if (!hasBootstrapped) return;
    const tViews = window.setTimeout(() => {
      void loadStashView();
      void loadStrainsView();
      void loadTerpenesView();
      void loadAnalyticsView();
      void loadPotencyView();
      void loadSettingsView();
    }, 50);
    const tModals = window.setTimeout(() => {
      void loadBatchModal();
      void loadReviewModal();
      void loadTerpDetailModal();
      void loadQuickLogModal();
      void loadCalibrateModal();
      void loadJarNotesModal();
      void loadTerpeneEditor();
      void loadFamilyEditor();
      void loadSmellMapEditor();
    }, 180);
    const tNose = window.setTimeout(() => {
      setNoseReady(true);
    }, 350);
    const tThumbs = isDesktop
      ? window.setTimeout(() => {
          void backfillDesktopThumbnails();
        }, 2500)
      : undefined;
    return () => {
      window.clearTimeout(tViews);
      window.clearTimeout(tModals);
      window.clearTimeout(tNose);
      if (tThumbs !== undefined) window.clearTimeout(tThumbs);
    };
  }, [isDesktop, hasBootstrapped]);

  useEffect(() => {
    if (batchModalOpen || reviewDialog !== null) {
      setNoseReady(true);
    }
  }, [batchModalOpen, reviewDialog]);

  // Track live OS colour-scheme changes when theme is set to "system"
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Theme family (per device) + light/dark mode (synced through settings)
  const resolvedTheme = resolveThemeMode(data?.settings.theme ?? "dark", systemDark);
  useEffect(() => {
    ensureThemeFonts(themeFamily);
    document.documentElement.setAttribute("data-theme", themeFamily);
    document.documentElement.setAttribute("data-mode", resolvedTheme);
  }, [themeFamily, resolvedTheme]);

  const handleThemeFamily = useCallback((next: ThemeFamily) => {
    ensureThemeFonts(next);
    setThemeFamily(next);
    saveThemeFamily(next);
  }, []);

  // Device display prefs land on <html> as data attributes the CSS reads
  useEffect(() => {
    const root = document.documentElement;
    const accent = prefs[ACCENT_PREF_KEY[themeFamily]];
    root.setAttribute("data-accent", accent);
    root.setAttribute("data-density", prefs.density);
    root.setAttribute("data-motion", prefs.motion);
    root.setAttribute("data-fp", prefs.fingerprints ? "on" : "off");
    root.setAttribute("data-fp-color", prefs.fingerprintColor ? "on" : "off");
    root.setAttribute("data-clock", prefs.clock);
    root.style.zoom = prefs.textSize === 100 ? "" : String(prefs.textSize / 100);
  }, [prefs, themeFamily]);

  const handlePrefs = useCallback((patch: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      return next;
    });
  }, []);

  const handleResetPrefs = useCallback(() => {
    clearPrefs();
    handlePrefs(DEFAULT_PREFS);
    handleThemeFamily("fieldguide");
    pushToast("info", "Display preferences on this device are back to their defaults.");
  }, [handlePrefs, handleThemeFamily, pushToast]);

  async function handleToggleTheme() {
    if (!data) return;
    const prevSettings = data.settings;
    const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
    const nextSettings: AppSettings = { ...prevSettings, theme: nextTheme };
    setData({ ...data, settings: nextSettings });
    try {
      await runWithSyncSuppressed(() => api.saveSettings(nextSettings));
    } catch {
      setData((cur) => (cur ? { ...cur, settings: prevSettings } : cur));
    }
  }

  async function handleQuickHit(input?: string | LogHitInput) {
    if (quickHitBusyRef.current) return;
    quickHitBusyRef.current = true;
    setQuickHitBusy(true);
    try {
      const payload: LogHitInput =
        typeof input === "string"
          ? { batch_id: input, count: 1 }
          : { count: 1, ...(input ?? {}) };
      const { hit, batch, pools } = await runWithSyncSuppressed(() => api.logHit(payload));
      setData((prev) => {
        if (!prev) return prev;
        const nextBatches = batch
          ? prev.batches.map((b) => (b.id === batch.id ? batch : b))
          : prev.batches;
        const nextStrains = batch
          ? prev.strains.map((s) =>
              s.strain.id === batch.strain_id || s.batches.some((b) => b.id === batch.id)
                ? { ...s, batches: s.batches.map((b) => (b.id === batch.id ? batch : b)) }
                : s,
            )
          : prev.strains;
        return {
          ...prev,
          pools: pools ?? prev.pools,
          batches: nextBatches,
          strains: nextStrains,
          recent_hits: [hit, ...prev.recent_hits].slice(0, 100),
          analytics: {
            ...prev.analytics,
            burn_rate: {
              ...prev.analytics.burn_rate,
              today_hits: prev.analytics.burn_rate.today_hits + hit.count,
              today_grams: prev.analytics.burn_rate.today_grams + (hit.unit === "g" ? hit.amount : 0),
              today_cost: prev.analytics.burn_rate.today_cost + hit.cost_estimate,
            },
          },
        };
      });
      pushToast("success", `+1 ${formatMethodLabel(hit.method)} · ${hit.strain_name}`, {
        label: "Review sesh",
        run: () =>
          setReviewDialog({
            mode: "sesh",
            batchId: seshBatchIdForHit(hit),
            initialMethod: hit.method,
            linkedHitId: hit.id,
            linkedHitLabel: `${formatMethodLabel(hit.method)} · ${hit.strain_name}`,
          }),
      });
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not log hit.");
    } finally {
      quickHitBusyRef.current = false;
      setQuickHitBusy(false);
    }
  }

  /**
   * The jar a "Review sesh" should open on. A stash-pool hit names no jar, and the dialog
   * would otherwise fall back to the pinned jar of any category (a cart, for a flower hit).
   */
  function seshBatchIdForHit(hit: Hit): string | null {
    if (hit.batch_id) return hit.batch_id;
    const sameKind = (dataRef.current?.batches ?? []).filter(
      (b) => b.status === "active" && b.category === hit.category,
    );
    return (sameKind.find((b) => b.is_pinned) ?? sameKind[0])?.id ?? null;
  }

  async function handleCustomLog(input: LogHitInput) {
    try {
      const { hit } = await runWithSyncSuppressed(() => api.logHit(input));
      await loadData();
      pushToast(
        "success",
        `Logged ${hit.count}× ${formatMethodLabel(hit.method)} · ${hit.strain_name}`,
        {
          label: "Review sesh",
          run: () =>
            setReviewDialog({
              mode: "sesh",
              batchId: seshBatchIdForHit(hit),
              initialMethod: hit.method,
              linkedHitId: hit.id,
              linkedHitLabel: `${formatMethodLabel(hit.method)} · ${hit.strain_name}`,
            }),
        },
      );
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not log session.");
      throw err;
    }
  }

  async function handleSetPoolTotal(category: PooledCategory, remainingAmount: number) {
    try {
      await runWithSyncSuppressed(() => api.setPoolTotal(category, remainingAmount));
      await loadData();
      const label = category === "flower" ? "Flower" : "Concentrate";
      pushToast("success", `${label} stash total updated to ${remainingAmount.toFixed(2)} g.`);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not update stash total.");
      throw err;
    }
  }

  async function handleUndoHit(hitId: string) {
    try {
      await runWithSyncSuppressed(() => api.deleteHit(hitId));
      await loadData();
      pushToast("info", "Hit undone and stash amount restored.");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not undo hit.");
    }
  }

  async function handleCreateBatch(input: CreateBatchInput, firstNose?: FirstNoseInput | null) {
    const b = await runWithSyncSuppressed(async () => {
      const created = await api.createBatch(input);
      if (firstNose) {
        await api.addCheckin({ batch_id: created.id, ...firstNose });
      }
      return created;
    });
    const fresh = await loadData();
    let clockSuffix = "";
    if (firstNose && firstNose.aromas.length > 0 && fresh && b.terpenes.length > 0) {
      const top = strongestSmell(fresh.batches, b.terpenes);
      if (top) clockSuffix = ` · your nose: ${top.terpene} → ${top.word}`;
    }
    pushToast("success", `Added ${batchTitle(b)} to your stash${clockSuffix}.`);
  }

  async function handleUpdateBatch(input: UpdateBatchInput, firstNose?: FirstNoseEdit) {
    const b = await runWithSyncSuppressed(async () => {
      const updated = await api.updateBatch(input);
      if (firstNose) {
        if (firstNose.data) {
          if (firstNose.existingId) {
            await api.updateCheckin(firstNose.existingId, firstNose.data);
          } else if (firstNose.data.aromas.length > 0 || firstNose.data.note.trim()) {
            // Condition tags alone live on the jar; they must not mint a
            // "first impression" dated today when an old jar is merely edited.
            await api.addCheckin({ batch_id: updated.id, ...firstNose.data });
          }
        } else if (firstNose.existingId) {
          await api.deleteCheckin(firstNose.existingId);
        }
      }
      return updated;
    });
    await loadData();
    pushToast("success", `Updated ${batchTitle(b)}.`);
  }

  async function handleAddBatchPhotos(batch: Batch, files: FileList | File[]) {
    try {
      const saved = await uploadPhotoFiles(files, batch.photos.length);
      if (saved.length === 0) return;
      const latest = dataRef.current?.batches.find((x) => x.id === batch.id) ?? batch;
      const nextPhotos = [...latest.photos, ...saved].slice(0, MAX_BATCH_PHOTOS);
      await runWithSyncSuppressed(() => api.updateBatch(batchWithPhotosInput(latest, nextPhotos)));
      await loadData();
      pushToast(
        "success",
        `Added ${saved.length} ${saved.length === 1 ? "photo" : "photos"} to ${batchTitle(latest)}.`,
      );
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not add photo.");
    }
  }

  async function handleDeleteBatch(batchId: string) {
    try {
      await runWithSyncSuppressed(() => api.deleteBatch(batchId));
      await loadData();
      pushToast("info", "Batch deleted.");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Delete failed.");
    }
  }

  async function handlePinBatch(batchId: string) {
    try {
      const b = await runWithSyncSuppressed(() => api.pinBatch(batchId));
      await loadData();
      pushToast("info", `Active item set to ${batchTitle(b)}.`);
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not pin jar.");
    }
  }

  async function handleMarkEmpty(batchId: string) {
    try {
      const res = await runWithSyncSuppressed(() => api.markBatchEmpty(batchId));
      await loadData();
      if (res.pool_cleared === false) {
        const rem = res.remaining_active_in_pool ?? 0;
        pushToast(
          "info",
          `${res.strain_name} marked finished · ${rem} active ${rem === 1 ? "jar" : "jars"} left in stash.`,
        );
      } else {
        setCalibrationResult(res);
      }
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Could not mark batch empty.");
    }
  }

  async function handleApplyCalibration(method: string, newDose: number, unit: string) {
    await runWithSyncSuppressed(() => api.applyCalibration(method, newDose, unit));
    await loadData();
    pushToast("success", `Updated default dose to ${newDose}.`);
  }

  async function handleSaveReview(input: UpsertReviewInput) {
    await runWithSyncSuppressed(() => api.upsertReview(input));
    const fresh = await loadData();
    let clockSuffix = "";
    if (fresh && input.aromas.length > 0) {
      const batch = fresh.batches.find((x) => x.id === input.batch_id);
      if (batch && batch.terpenes.length > 0) {
        const top = strongestSmell(fresh.batches, batch.terpenes);
        if (top) clockSuffix = ` · your nose: ${top.terpene} → ${top.word}`;
      }
    }
    // The batch review never changes the strain's own review; offer one when it has none
    const strain = fresh?.strains.find((s) => s.batches.some((b) => b.id === input.batch_id));
    if (strain && !strain.strain.review) {
      pushToast("success", `Batch review saved${clockSuffix}. ${strain.strain.name} has no strain review yet.`, {
        label: "Rate the strain",
        run: () =>
          setReviewDialog({
            mode: "strain",
            strainId: strain.strain.id,
            batchId: input.batch_id,
          }),
      });
    } else {
      pushToast(
        "success",
        strain?.strain.review
          ? `Batch review saved${clockSuffix}. Your strain review stays at ${strain.strain.review.overall_rating.toFixed(1)}.`
          : `Batch review saved${clockSuffix}.`,
      );
    }
  }

  async function handleLogHitAndCheckin(
    hitInput: LogHitInput,
    buildCheckin: (hitId?: string | null) => AddCheckInInput,
  ) {
    const { hit } = await runWithSyncSuppressed(() => api.logHit(hitInput));
    try {
      await runWithSyncSuppressed(() => api.addCheckin(buildCheckin(hit.id)));
    } catch (err) {
      // The form stays open for a retry; take the hit back so the retry does not deduct twice
      await runWithSyncSuppressed(() => api.deleteHit(hit.id).catch(() => {}));
      await loadData();
      throw err;
    }
    await loadData();
    pushToast("success", `Logged hit + saved live sesh · ${hit.strain_name}.`);
  }

  /** Runs a change, reloads, and shows a toast either way; rethrows so dialogs can stay open. */
  const mutate = useCallback(
    async (
      run: () => Promise<unknown>,
      success: string | null,
      failure: string,
      opts?: { refresh?: boolean },
    ) => {
      try {
        await runWithSyncSuppressed(run);
        if (opts?.refresh !== false) {
          await loadData();
        }
        if (success) pushToast("success", success);
      } catch (err) {
        pushToast("error", err instanceof Error && err.message ? err.message : failure);
        throw err;
      }
    },
    [loadData, pushToast, runWithSyncSuppressed],
  );

  const handleDeleteReview = useCallback(
    (reviewId: string) =>
      mutate(() => api.deleteReview(reviewId), "Batch review deleted.", "Couldn't delete batch review."),
    [mutate],
  );

  const strainActions: StrainActions = useMemo(
    () => ({
      rename: (summary: StrainSummary, name: string) => {
        const st = summary.strain;
        return mutate(
          () => api.updateStrain(st.id, name, st.strain_type, st.lineage, st.notes, st.sativa_pct),
          `Renamed ${st.name} to ${name}.`,
          "Couldn't rename the strain.",
        );
      },
      merge: (source: StrainSummary, targetId: string) => {
        const target = dataRef.current?.strains.find((x) => x.strain.id === targetId);
        return mutate(
          () => api.mergeStrains(source.strain.id, targetId),
          `Merged ${source.strain.name} into ${target?.strain.name ?? "the other strain"}.`,
          "Couldn't merge the strains.",
        );
      },
      saveReview: (summary: StrainSummary, review) =>
        mutate(
          () => api.saveStrainReview(summary.strain.id, review),
          review
            ? `Strain review saved for ${summary.strain.name}.`
            : `Strain review removed from ${summary.strain.name}.`,
          "Couldn't save the strain review.",
        ),
      remove: (summary: StrainSummary) =>
        mutate(
          () => api.deleteStrain(summary.strain.id),
          `Removed ${summary.strain.name} from the library.`,
          "Couldn't delete the strain.",
        ),
      addNote: (strainId: string, body: string) =>
        mutate(() => api.addNote({ strain_id: strainId }, body), "Note added.", "Couldn't add the note."),
      addJarNote: (batchId: string, body: string) =>
        mutate(() => api.addNote({ batch_id: batchId }, body), "Jar note added.", "Couldn't add the note."),
      updateNote: (
        noteId: string,
        body: string,
        target?: { strain_id: string } | { batch_id: string },
      ) =>
        mutate(() => api.updateNote(noteId, body, target), "Note updated.", "Couldn't save the note."),
      deleteNote: (noteId: string) =>
        mutate(() => api.deleteNote(noteId), "Note deleted.", "Couldn't delete the note."),
      addCheckin: (input: AddCheckInInput, opts?: { refresh?: boolean }) =>
        mutate(
          () => api.addCheckin(input),
          input.entry_kind === "nose" ? "First impression saved." : "Live sesh saved.",
          "Couldn't save the entry.",
          opts,
        ),
      updateCheckin: (checkinId: string, input: UpdateCheckInInput, opts?: { refresh?: boolean }) =>
        mutate(
          () => api.updateCheckin(checkinId, input),
          input.entry_kind === "nose" ? "First impression updated." : "Live sesh updated.",
          "Couldn't update the entry.",
          opts,
        ),
      deleteCheckin: (checkinId: string, opts?: { refresh?: boolean }) =>
        mutate(() => api.deleteCheckin(checkinId), "Entry deleted.", "Couldn't delete the entry.", opts),
      deleteReview: handleDeleteReview,
      updateBatchCondition: (b: Batch, budFlaws: string[], opts?: { refresh?: boolean }) =>
        mutate(
          () => api.updateBatch({ ...batchWithPhotosInput(b, b.photos), bud_flaws: budFlaws }),
          "Condition updated.",
          "Couldn't update condition.",
          opts,
        ),
    }),
    [handleDeleteReview, mutate],
  );

  const terpeneActions = useMemo(
    () => ({
      save: (input: SaveTerpeneInput) =>
        mutate(
          () => api.saveTerpene(input),
          input.original_name ? `${input.name} saved.` : `${input.name} added.`,
          "Couldn't save the terpene.",
        ),
      /** Resets a built-in to its original notes, or deletes one of your own. */
      remove: (name: string, custom: boolean) =>
        mutate(
          () => api.deleteTerpene(name),
          custom ? `${name} deleted.` : `${name} is back to its original notes.`,
          custom ? "Couldn't delete the terpene." : "Couldn't reset the terpene.",
        ),
      /** Saves the smell families and clock spokes; null puts the defaults back. */
      saveLayout: (layout: TerpeneLayout | null) =>
        mutate(() => api.saveTerpeneLayout(layout), "Clock updated.", "Couldn't save the clock."),
    }),
    [mutate],
  );

  const smellActions = useMemo(
    () => ({
      save: (input: SaveSmellWordInput) =>
        mutate(
          () => api.saveSmellWord(input),
          input.original_name ? null : `${input.name} added.`,
          "Couldn't save the smell map.",
        ),
      remove: (name: string) =>
        mutate(() => api.deleteSmellWord(name), null, "Couldn't update the smell map."),
      resetAll: () =>
        mutate(() => api.resetSmellWords(), "Smell map reset to defaults.", "Couldn't reset the smell map."),
    }),
    [mutate],
  );

  const handleOpenStrainInLibrary = useCallback((strainId: string) => {
    setLibraryFocusId(strainId);
    setActiveTab("strains");
  }, []);

  async function handleSaveSettings(next: AppSettings) {
    const saved = await runWithSyncSuppressed(() => api.saveSettings(next));
    applyTaxonomySettings(saved);
    setData((cur) => (cur ? { ...cur, settings: saved } : cur));
    await loadData();
  }

  async function handleRemoteLogout() {
    await api.logoutRemote();
    setPaired(false);
    setData(null);
  }

  const pinnedBatch =
    data?.batches.find((b) => b.is_pinned && b.status === "active") ||
    data?.batches.find((b) => b.status === "active") ||
    null;

  const notesBatch = notesBatchId ? data?.batches.find((b) => b.id === notesBatchId) ?? null : null;
  const liveEditingBatch = editingBatch ? data?.batches.find((b) => b.id === editingBatch.id) ?? editingBatch : null;
  const liveReviewBatch = reviewDialog?.batchId
    ? data?.batches.find((b) => b.id === reviewDialog.batchId) ?? null
    : null;
  const noseBatches = useMemo(() => data?.batches ?? [], [data?.batches]);
  const terpeneSmellsMap = useMemo(
    () => (noseReady ? analyzeNose(noseBatches).smells : null),
    [noseReady, noseBatches],
  );
  const handleHoverNewBatch = useCallback(() => {
    void loadBatchModal();
  }, []);
  const strainScores = useMemo(
    () =>
      new Map(
        (data?.strains ?? []).map((s) => [s.strain.id, { score: s.avg_rating, own: s.rating_source === "own" }]),
      ),
    [data?.strains],
  );

  /** Saves a custom sub-note ("Family: Sub") to the database quietly; it sits wherever its family sits. */
  const saveSubNote = useCallback(
    (family: string, sub: string) => {
      runWithSyncSuppressed(() => api.saveSmellWord({ name: `${family}: ${sub}`, angle: null }))
        .then(() => loadData())
        .catch(() => {
          // Already saved, or offline: the pick itself is still kept on the entry
        });
    },
    [loadData, runWithSyncSuppressed],
  );

  // One-time move of sub-notes that an older version kept on this device only into the database
  const legacySubsMoved = useRef(false);
  useEffect(() => {
    if (!data || legacySubsMoved.current) return;
    legacySubsMoved.current = true;
    const legacy = loadLegacyCustomSubNotes();
    const pending = Object.entries(legacy).flatMap(([fam, subs]) => subs.map((sub) => `${fam}: ${sub}`));
    if (pending.length === 0) return;
    const have = new Set((data.smell_words ?? []).map((w) => w.name.toLowerCase()));
    (async () => {
      const savedAny = await runWithSyncSuppressed(async () => {
        let changed = false;
        for (const name of pending) {
          if (have.has(name.toLowerCase())) continue;
          try {
            await api.saveSmellWord({ name, angle: null });
            changed = true;
          } catch {
            // A duplicate or an over-long name: skip it and carry on
          }
        }
        return changed;
      });
      clearLegacyCustomSubNotes();
      if (savedAny) {
        await loadData();
      }
    })();
  }, [data, loadData, runWithSyncSuppressed]);

  return (
    <PrefsContext.Provider value={prefs}>
      <NoseBatchesContext.Provider value={noseBatches}>
        <TerpeneSmellsContext.Provider value={terpeneSmellsMap}>
          <SaveSubNoteContext.Provider value={saveSubNote}>
            <FingerprintContext.Provider value={setFpDetail}>
              {!authChecked ? (
                <div style={{ position: "relative", zIndex: 2, height: "100%", display: "grid", placeItems: "center" }}>
                  <div className="muted" style={{ fontSize: 14 }}>
                    Connecting to TerpJar...
                  </div>
                </div>
              ) : !paired ? (
                <Suspense fallback={null}>
                  <PairingGate
                    tailscaleUser={tailscaleUser}
                    onPaired={() => {
                      setPaired(true);
                      void loadData();
                    }}
                  />
                </Suspense>
              ) : !data ? (
                <div style={{ position: "relative", zIndex: 2, height: "100%", display: "grid", placeItems: "center" }}>
                  <div className="muted" style={{ fontSize: 14 }}>
                    Loading your stash...
                  </div>
                </div>
              ) : (
                <Shell
                  activeTab={activeTab}
                  onSelectTab={setActiveTab}
                  onHoverTab={preloadViewChunk}
                  onHoverNewBatch={handleHoverNewBatch}
                  resolvedMode={resolvedTheme}
                  onToggleMode={handleToggleTheme}
                  onOpenNewBatch={() => {
                    setEditingBatch(null);
                    setBatchModalOpen(true);
                  }}
                  pinnedBatch={pinnedBatch}
                  pools={data.pools}
                  hotkey={data.settings.hotkey}
                  isDesktop={isDesktop}
                  tailscaleEnabled={data.settings.tailscale_enabled}
                >
                  {activeTab === "dashboard" && (
                    <DashboardView
                      batches={data.batches}
                      pools={data.pools}
                      recentHits={data.recent_hits}
                      analytics={data.analytics}
                      settings={data.settings}
                      isDesktop={isDesktop}
                      quickHitBusy={quickHitBusy}
                      onQuickHit={handleQuickHit}
                      onSetPoolTotal={handleSetPoolTotal}
                      onOpenCustomLog={(bid, cat) => setQuickLogOpen({ batchId: bid ?? null, category: cat })}
                      onOpenNewBatch={() => {
                        setEditingBatch(null);
                        setBatchModalOpen(true);
                      }}
                      onOpenReview={(b) =>
                        setReviewDialog({ mode: "batch", batchId: b.id, strainId: b.strain_id })
                      }
                      onOpenSeshReview={(opts) =>
                        setReviewDialog({
                          mode: "sesh",
                          batchId: opts?.batchId ?? null,
                          initialMethod: opts?.method,
                          linkedHitId: opts?.hitId ?? null,
                          linkedHitLabel: opts?.hitLabel,
                          initialMix: opts?.mix ?? null,
                        })
                      }
                      onUndoHit={handleUndoHit}
                      onSaveSettings={handleSaveSettings}
                    />
                  )}

                  {activeTab !== "dashboard" && (
                    <Suspense
                      fallback={
                        <div className="muted" style={{ padding: "24px 0", fontSize: 14 }}>
                          Loading...
                        </div>
                      }
                    >
                      {activeTab === "stash" && (
                        <StashView
                          strainScores={strainScores}
                          onOpenStrain={handleOpenStrainInLibrary}
                          batches={data.batches}
                          currency={data.settings.currency_symbol}
                          onPrefs={handlePrefs}
                          onOpenNewBatch={() => {
                            setEditingBatch(null);
                            setBatchModalOpen(true);
                          }}
                          onEditBatch={(b) => {
                            setEditingBatch(b);
                            setBatchModalOpen(true);
                          }}
                          onDeleteBatch={handleDeleteBatch}
                          onPinBatch={handlePinBatch}
                          onQuickHit={handleQuickHit}
                          onOpenReview={(b, opts) =>
                            setReviewDialog({
                              mode: opts?.mode ?? "batch",
                              batchId: b.id,
                              strainId: b.strain_id,
                              createNew: opts?.createNew,
                            })
                          }
                          onOpenNotes={(b) => setNotesBatchId(b.id)}
                          onMarkEmpty={handleMarkEmpty}
                          onAddPhotos={handleAddBatchPhotos}
                          onLoadSample={
                            isDesktop
                              ? async () => {
                                  if (
                                    !window.confirm(
                                      "Load the TerpJar sample data pack? You can clear it later in Settings → Data & backup.",
                                    )
                                  ) {
                                    return;
                                  }
                                  try {
                                    const msg = await runWithSyncSuppressed(() => api.loadSampleData());
                                    await loadData();
                                    pushToast("success", `Sample data loaded (${msg.replace(/^Imported\s+/i, "")})`);
                                  } catch (err) {
                                    pushToast("error", err instanceof Error ? err.message : "Could not load sample data.");
                                  }
                                }
                              : undefined
                          }
                        />
                      )}

                      {activeTab === "strains" && (
                        <StrainsView
                          strains={data.strains}
                          batches={data.batches}
                          currency={data.settings.currency_symbol}
                          settings={data.settings}
                          onOpenReview={(b, opts) =>
                            setReviewDialog({
                              mode: opts?.mode ?? "batch",
                              batchId: b.id,
                              strainId: b.strain_id,
                              reviewId: opts?.reviewId,
                              createNew: opts?.createNew,
                              editingCheckin: opts?.editingCheckin ?? null,
                            })
                          }
                          onAddPhotos={handleAddBatchPhotos}
                          actions={strainActions}
                          focusStrainId={libraryFocusId}
                          onFocusHandled={clearLibraryFocus}
                        />
                      )}

                      {activeTab === "terpenes" && (
                        <TerpenesView
                          strains={data.strains}
                          smellWords={data.smell_words ?? []}
                          onOpenStrain={handleOpenStrainInLibrary}
                          onSaveTerpene={terpeneActions.save}
                          onRemoveTerpene={terpeneActions.remove}
                          onSaveLayout={terpeneActions.saveLayout}
                          onSaveSmellWord={smellActions.save}
                          onRemoveSmellWord={smellActions.remove}
                          onResetSmellWords={smellActions.resetAll}
                        />
                      )}

                      {activeTab === "analytics" && (
                        <AnalyticsView
                          analytics={data.analytics}
                          batches={data.batches}
                          currency={data.settings.currency_symbol}
                        />
                      )}

                      {activeTab === "settings" && (
                        <SettingsView
                          settings={data.settings}
                          isDesktop={isDesktop}
                          themeFamily={themeFamily}
                          onThemeFamily={handleThemeFamily}
                          prefs={prefs}
                          onPrefs={handlePrefs}
                          onResetPrefs={handleResetPrefs}
                          onSaveSettings={handleSaveSettings}
                          onNotify={pushToast}
                          onImported={async () => {
                            await loadData();
                          }}
                          onRemoteLogout={!isDesktop ? handleRemoteLogout : undefined}
                        />
                      )}
                    </Suspense>
                  )}
                </Shell>
              )}

              {/* Modals */}
              <Suspense fallback={null}>
                {batchModalOpen && data && (
                  <BatchModal
                    existingBatch={liveEditingBatch}
                    strains={data.strains}
                    currency={data.settings.currency_symbol}
                    settings={data.settings}
                    onPrefs={handlePrefs}
                    onClose={() => {
                      setBatchModalOpen(false);
                      setEditingBatch(null);
                    }}
                    onCreate={handleCreateBatch}
                    onUpdate={handleUpdateBatch}
                  />
                )}

                {reviewDialog && data && (
                  <ReviewModal
                    initialMode={reviewDialog.mode}
                    batch={liveReviewBatch}
                    batches={data.batches}
                    strains={data.strains}
                    initialStrainId={reviewDialog.strainId}
                    initialReviewId={reviewDialog.reviewId}
                    initialCreateNew={reviewDialog.createNew}
                    editingCheckin={reviewDialog.editingCheckin}
                    initialMix={reviewDialog.initialMix}
                    initialMethod={reviewDialog.initialMethod}
                    linkedHitId={reviewDialog.linkedHitId}
                    linkedHitLabel={reviewDialog.linkedHitLabel}
                    settings={data.settings}
                    onClose={() => setReviewDialog(null)}
                    onSaveReview={handleSaveReview}
                    onDeleteReview={handleDeleteReview}
                    onAddCheckin={strainActions.addCheckin}
                    onUpdateCheckin={strainActions.updateCheckin}
                    onLogHitAndCheckin={handleLogHitAndCheckin}
                    onSaveStrainReview={(summary, review) => strainActions.saveReview(summary, review)}
                  />
                )}

                {quickLogOpen !== null && data && (
                  <QuickLogModal
                    batches={data.batches}
                    pools={data.pools}
                    settings={data.settings}
                    initialBatchId={quickLogOpen.batchId}
                    initialCategory={quickLogOpen.category}
                    onClose={() => setQuickLogOpen(null)}
                    onSubmit={handleCustomLog}
                  />
                )}

                {calibrationResult && (
                  <CalibrateModal
                    result={calibrationResult}
                    settings={data?.settings}
                    onClose={() => setCalibrationResult(null)}
                    onApply={handleApplyCalibration}
                  />
                )}

                {notesBatch && (
                  <JarNotesModal
                    batch={notesBatch}
                    onClose={() => setNotesBatchId(null)}
                    onAdd={(batchId, body) =>
                      mutate(() => api.addNote({ batch_id: batchId }, body), "Note added.", "Couldn't add the note.")
                    }
                    onUpdate={strainActions.updateNote}
                    onDelete={strainActions.deleteNote}
                  />
                )}

                {fpDetail && data && (
                  <TerpDetailModal
                    detail={fpDetail}
                    strains={data.strains}
                    batches={data.batches}
                    onClose={() => setFpDetail(null)}
                    onOpenStrain={handleOpenStrainInLibrary}
                    onOpenTerpenes={() => setActiveTab("terpenes")}
                    onAddCheckin={strainActions.addCheckin}
                    onOpenReview={(b) => {
                      setFpDetail(null);
                      setReviewDialog({ mode: "batch", batchId: b.id, strainId: b.strain_id });
                    }}
                  />
                )}
              </Suspense>

              <ToastStack
                toasts={toasts}
                onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
              />
            </FingerprintContext.Provider>
          </SaveSubNoteContext.Provider>
        </TerpeneSmellsContext.Provider>
      </NoseBatchesContext.Provider>
    </PrefsContext.Provider>
  );
}
