import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  StashPools,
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
import { loadThemeFamily, saveThemeFamily, type ThemeFamily } from "./theme";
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
import { BatchModal, type FirstNoseEdit, type FirstNoseInput } from "./components/BatchModal";
import {
  MAX_BATCH_PHOTOS,
  backfillDesktopThumbnails,
  batchWithPhotosInput,
  uploadPhotoFiles,
} from "./photoUpload";
import { ReviewModal, type ReviewDialogMode } from "./components/ReviewModal";
import type { SeshMixDraft } from "./components/CheckInForm";
import { analyzeNose, strongestSmell } from "./nose";
import { NoseBatchesContext, TerpeneSmellsContext } from "./noseContext";
import { SaveSubNoteContext } from "./subNotes";
import { ToastStack, type ToastMessage } from "./components/ToastStack";
import { PairingGate } from "./components/PairingGate";
import { QuickLogModal } from "./components/QuickLogModal";
import { CalibrateModal } from "./components/CalibrateModal";
import { JarNotesModal } from "./components/JarNotesModal";
import { TerpDetailModal } from "./components/TerpDetail";
import { DashboardView } from "./views/DashboardView";
import { StashView } from "./views/StashView";
import { StrainsView, type StrainActions } from "./views/StrainsView";
import { TerpenesView } from "./views/TerpenesView";
import { AnalyticsView } from "./views/AnalyticsView";
import { SettingsView } from "./views/SettingsView";
import { FingerprintContext, type FingerprintDetail } from "./components/TerpFingerprint";
import { t, tn } from "./i18n";

let earlyDesktopBootstrap: Promise<BootstrapPayload> | null =
  api.isDesktop() ? api.bootstrap() : null;

function replaceBatchInData(prev: BootstrapPayload | null, updated: Batch): BootstrapPayload | null {
  if (!prev) return prev;
  return {
    ...prev,
    batches: prev.batches.map((b) => (b.id === updated.id ? updated : b)),
    strains: prev.strains.map((s) =>
      s.strain.id === updated.strain_id || s.batches.some((b) => b.id === updated.id)
        ? { ...s, batches: s.batches.map((b) => (b.id === updated.id ? updated : b)) }
        : s,
    ),
  };
}

function applyLoggedHitToData(
  prev: BootstrapPayload | null,
  hit: Hit,
  batch: Batch | null,
  pools?: StashPools,
): BootstrapPayload | null {
  if (!prev) return prev;
  const base = batch ? replaceBatchInData(prev, batch)! : prev;
  return {
    ...base,
    pools: pools ?? prev.pools,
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
}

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
          setToasts((prev) => prev.filter((toast) => toast.id !== id));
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
            pushToast("error", err instanceof Error ? err.message : t("Could not load TerpJar data."));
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
          t("Logged 1 {method} · {strain}", { method: formatMethodLabel(hit.method), strain: hit.strain_name }),
        );
      },
    );
    return unsub;
  }, [paired, loadData, pushToast]);

  // One-time idle backfill + background nose warm-up after Today paints
  const hasBootstrapped = Boolean(data);
  useEffect(() => {
    if (!hasBootstrapped) return;
    const tNose = window.setTimeout(() => {
      setNoseReady(true);
    }, 350);
    const tThumbs = isDesktop
      ? window.setTimeout(() => {
          void backfillDesktopThumbnails();
        }, 2500)
      : undefined;
    return () => {
      window.clearTimeout(tNose);
      if (tThumbs !== undefined) window.clearTimeout(tThumbs);
    };
  }, [isDesktop, hasBootstrapped]);

  useEffect(() => {
    if (activeTab !== "dashboard" || batchModalOpen || reviewDialog !== null) {
      setNoseReady(true);
    }
  }, [activeTab, batchModalOpen, reviewDialog]);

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
    document.documentElement.setAttribute("data-theme", themeFamily);
    document.documentElement.setAttribute("data-mode", resolvedTheme);
  }, [themeFamily, resolvedTheme]);

  const handleThemeFamily = useCallback((next: ThemeFamily) => {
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
    pushToast("info", t("Display preferences on this device are back to their defaults."));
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
      setData((prev) => applyLoggedHitToData(prev, hit, batch, pools));
      pushToast("success", `+1 ${formatMethodLabel(hit.method)} · ${hit.strain_name}`, {
        label: t("Review sesh"),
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
      pushToast("error", err instanceof Error ? err.message : t("Could not log hit."));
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
      const { hit, batch, pools } = await runWithSyncSuppressed(() => api.logHit(input));
      setData((prev) => applyLoggedHitToData(prev, hit, batch, pools));
      pushToast(
        "success",
        t("Logged {count}× {method} · {strain}", {
          count: hit.count,
          method: formatMethodLabel(hit.method),
          strain: hit.strain_name,
        }),
        {
          label: t("Review sesh"),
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
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not log session."));
      throw err;
    }
  }

  async function handleSetPoolTotal(category: PooledCategory, remainingAmount: number) {
    try {
      const pools = await runWithSyncSuppressed(() => api.setPoolTotal(category, remainingAmount));
      setData((prev) => (prev ? { ...prev, pools } : prev));
      const amount = remainingAmount.toFixed(2);
      pushToast(
        "success",
        category === "flower"
          ? t("Flower stash total updated to {amount} g.", { amount })
          : t("Concentrate stash total updated to {amount} g.", { amount }),
      );
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not update stash total."));
      throw err;
    }
  }

  async function handleUndoHit(hitId: string) {
    try {
      await runWithSyncSuppressed(() => api.deleteHit(hitId));
      setData((prev) => {
        if (!prev) return prev;
        const target = prev.recent_hits.find((h) => h.id === hitId);
        const mixGroup = target?.mix_group_id;
        return {
          ...prev,
          recent_hits: prev.recent_hits.filter((h) =>
            mixGroup ? h.mix_group_id !== mixGroup && h.id !== hitId : h.id !== hitId,
          ),
        };
      });
      pushToast("info", t("Hit undone and stash amount restored."));
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not undo hit."));
    }
  }

  async function handleCreateBatch(input: CreateBatchInput, firstNose?: FirstNoseInput | null) {
    const { created, createdNose } = await runWithSyncSuppressed(async () => {
      const createdBatch = await api.createBatch(input);
      let nose: CheckIn | null = null;
      if (firstNose) {
        nose = await api.addCheckin({ batch_id: createdBatch.id, ...firstNose });
      }
      return { created: createdBatch, createdNose: nose };
    });
    const seededBatch: Batch = createdNose
      ? { ...created, checkins: [createdNose, ...created.checkins] }
      : created;
    const prevBatches = dataRef.current?.batches ?? [];
    const combinedBatches = [seededBatch, ...prevBatches];
    const top =
      firstNose && firstNose.aromas.length > 0 && seededBatch.terpenes.length > 0
        ? strongestSmell(combinedBatches, seededBatch.terpenes)
        : null;
    setData((prev) => (prev ? { ...prev, batches: [seededBatch, ...prev.batches] } : prev));
    pushToast(
      "success",
      top
        ? t("Added {name} to your stash · your nose: {terpene} → {word}.", {
            name: batchTitle(seededBatch),
            terpene: t(top.terpene),
            word: t(top.word),
          })
        : t("Added {name} to your stash.", { name: batchTitle(seededBatch) }),
    );
    void loadData();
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
    setData((prev) => replaceBatchInData(prev, b));
    pushToast("success", t("Updated {name}.", { name: batchTitle(b) }));
    void loadData();
  }

  async function handleAddBatchPhotos(batch: Batch, files: FileList | File[]) {
    try {
      const saved = await uploadPhotoFiles(files, batch.photos.length);
      if (saved.length === 0) return;
      const latest = dataRef.current?.batches.find((x) => x.id === batch.id) ?? batch;
      const nextPhotos = [...latest.photos, ...saved].slice(0, MAX_BATCH_PHOTOS);
      const updated = await runWithSyncSuppressed(() => api.updateBatch(batchWithPhotosInput(latest, nextPhotos)));
      setData((prev) => replaceBatchInData(prev, updated));
      pushToast(
        "success",
        tn(saved.length, "Added {n} photo to {name}.", "Added {n} photos to {name}.", { name: batchTitle(latest) }),
      );
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not add photo."));
    }
  }

  /** Removes one photo from a jar. The backend deletes the image file once no jar references it. */
  async function handleRemoveBatchPhoto(batchId: string, filename: string): Promise<boolean> {
    const latest = dataRef.current?.batches.find((x) => x.id === batchId);
    if (!latest) return false;
    try {
      const nextPhotos = latest.photos.filter((p) => p !== filename);
      const updated = await runWithSyncSuppressed(() => api.updateBatch(batchWithPhotosInput(latest, nextPhotos)));
      setData((prev) => replaceBatchInData(prev, updated));
      pushToast("success", t("Deleted a photo from {name}.", { name: batchTitle(latest) }));
      void loadData();
      return true;
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not delete photo."));
      return false;
    }
  }

  async function handleDeleteBatch(batchId: string) {
    try {
      await runWithSyncSuppressed(() => api.deleteBatch(batchId));
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          batches: prev.batches.filter((b) => b.id !== batchId),
          strains: prev.strains.map((s) =>
            s.batches.some((b) => b.id === batchId)
              ? { ...s, batches: s.batches.filter((b) => b.id !== batchId) }
              : s,
          ),
        };
      });
      pushToast("info", t("Batch deleted."));
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Delete failed."));
    }
  }

  async function handlePinBatch(batchId: string) {
    try {
      const b = await runWithSyncSuppressed(() => api.pinBatch(batchId));
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          batches: prev.batches.map((x) => (x.id === b.id ? b : x.is_pinned ? { ...x, is_pinned: false } : x)),
          strains: prev.strains.map((s) =>
            s.batches.some((x) => x.id === b.id || x.is_pinned)
              ? {
                  ...s,
                  batches: s.batches.map((x) =>
                    x.id === b.id ? b : x.is_pinned ? { ...x, is_pinned: false } : x,
                  ),
                }
              : s,
          ),
        };
      });
      pushToast("info", t("Active item set to {name}.", { name: batchTitle(b) }));
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not pin jar."));
    }
  }

  async function handleMarkEmpty(batchId: string) {
    try {
      const res = await runWithSyncSuppressed(() => api.markBatchEmpty(batchId));
      setData((prev) => {
        if (!prev) return prev;
        const markEmpty = (x: Batch): Batch =>
          x.id === batchId
            ? {
                ...x,
                status: "empty",
                remaining_amount: 0,
                pieces_remaining: x.pieces_remaining != null ? 0 : null,
                is_pinned: false,
              }
            : x;
        return {
          ...prev,
          batches: prev.batches.map(markEmpty),
          strains: prev.strains.map((s) =>
            s.batches.some((x) => x.id === batchId) ? { ...s, batches: s.batches.map(markEmpty) } : s,
          ),
        };
      });
      if (res.pool_cleared === false) {
        const rem = res.remaining_active_in_pool ?? 0;
        pushToast(
          "info",
          tn(
            rem,
            "{strain} marked finished · {n} active jar left in stash.",
            "{strain} marked finished · {n} active jars left in stash.",
            { strain: res.strain_name },
          ),
        );
      } else {
        setCalibrationResult(res);
      }
      void loadData();
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : t("Could not mark batch empty."));
    }
  }

  async function handleApplyCalibration(method: string, newDose: number, unit: string) {
    const saved = await runWithSyncSuppressed(() => api.applyCalibration(method, newDose, unit));
    setData((prev) => (prev ? { ...prev, settings: saved } : prev));
    pushToast("success", t("Updated default dose to {dose}.", { dose: newDose }));
    void loadData();
  }

  async function handleSaveReview(input: UpsertReviewInput) {
    const savedReview = await runWithSyncSuppressed(() => api.upsertReview(input));
    const cur = dataRef.current;
    const targetBatch = cur?.batches.find((x) => x.id === input.batch_id) ?? null;
    const updatedBatches =
      cur && targetBatch
        ? cur.batches.map((b) =>
            b.id === input.batch_id
              ? {
                  ...b,
                  review: savedReview,
                  reviews: [savedReview, ...(b.reviews ?? []).filter((r) => r.id !== savedReview.id)],
                }
              : b,
          )
        : cur?.batches ?? [];
    if (cur && targetBatch) {
      const patched = updatedBatches.find((x) => x.id === input.batch_id)!;
      setData((prev) => replaceBatchInData(prev, patched));
    }
    const top =
      cur && input.aromas.length > 0 && targetBatch && targetBatch.terpenes.length > 0
        ? strongestSmell(updatedBatches, targetBatch.terpenes)
        : null;
    const savedText = top
      ? t("Batch review saved · your nose: {terpene} → {word}.", { terpene: t(top.terpene), word: t(top.word) })
      : t("Batch review saved.");
    // The batch review never changes the strain's own review; offer one when it has none
    const strain = cur?.strains.find((s) => s.batches.some((b) => b.id === input.batch_id));
    if (strain && !strain.strain.review) {
      const nudge = t("{strain} has no strain review yet.", { strain: strain.strain.name });
      pushToast("success", `${savedText} ${nudge}`, {
        label: t("Rate the strain"),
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
          ? `${savedText} ${t("Your strain review stays at {rating}.", {
              rating: strain.strain.review.overall_rating.toFixed(1),
            })}`
          : savedText,
      );
    }
    void loadData();
  }

  async function handleLogHitAndCheckin(
    hitInput: LogHitInput,
    buildCheckin: (hitId?: string | null) => AddCheckInInput,
  ) {
    const { hit, batch, pools } = await runWithSyncSuppressed(() => api.logHit(hitInput));
    let checkin: CheckIn;
    try {
      checkin = await runWithSyncSuppressed(() => api.addCheckin(buildCheckin(hit.id)));
    } catch (err) {
      // The form stays open for a retry; take the hit back so the retry does not deduct twice
      await runWithSyncSuppressed(() => api.deleteHit(hit.id).catch(() => {}));
      void loadData();
      throw err;
    }
    setData((prev) => {
      const next = applyLoggedHitToData(prev, hit, batch, pools);
      if (!next) return next;
      const target = next.batches.find((b) => b.id === checkin.batch_id);
      if (!target) return next;
      const patched: Batch = { ...target, checkins: [checkin, ...target.checkins] };
      return replaceBatchInData(next, patched);
    });
    pushToast("success", t("Logged hit + saved live sesh · {strain}.", { strain: hit.strain_name }));
    void loadData();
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
        if (success) pushToast("success", success);
        if (opts?.refresh !== false) {
          await loadData();
        }
      } catch (err) {
        pushToast("error", err instanceof Error && err.message ? err.message : failure);
        throw err;
      }
    },
    [loadData, pushToast, runWithSyncSuppressed],
  );

  const handleDeleteReview = useCallback(
    (reviewId: string) =>
      mutate(() => api.deleteReview(reviewId), t("Batch review deleted."), t("Couldn't delete batch review.")),
    [mutate],
  );

  const strainActions: StrainActions = useMemo(
    () => ({
      rename: (summary: StrainSummary, name: string) => {
        const st = summary.strain;
        return mutate(
          () => api.updateStrain(st.id, name, st.strain_type, st.lineage, st.notes, st.sativa_pct),
          t("Renamed {from} to {to}.", { from: st.name, to: name }),
          t("Couldn't rename the strain."),
        );
      },
      merge: (source: StrainSummary, targetId: string) => {
        const target = dataRef.current?.strains.find((x) => x.strain.id === targetId);
        return mutate(
          () => api.mergeStrains(source.strain.id, targetId),
          target
            ? t("Merged {source} into {target}.", { source: source.strain.name, target: target.strain.name })
            : t("Merged {source} into the other strain.", { source: source.strain.name }),
          t("Couldn't merge the strains."),
        );
      },
      saveReview: (summary: StrainSummary, review) =>
        mutate(
          () => api.saveStrainReview(summary.strain.id, review),
          review
            ? t("Strain review saved for {name}.", { name: summary.strain.name })
            : t("Strain review removed from {name}.", { name: summary.strain.name }),
          t("Couldn't save the strain review."),
        ),
      remove: (summary: StrainSummary) =>
        mutate(
          () => api.deleteStrain(summary.strain.id),
          t("Removed {name} from the library.", { name: summary.strain.name }),
          t("Couldn't delete the strain."),
        ),
      addNote: (strainId: string, body: string) =>
        mutate(() => api.addNote({ strain_id: strainId }, body), t("Note added."), t("Couldn't add the note.")),
      addJarNote: (batchId: string, body: string) =>
        mutate(() => api.addNote({ batch_id: batchId }, body), t("Jar note added."), t("Couldn't add the note.")),
      updateNote: (
        noteId: string,
        body: string,
        target?: { strain_id: string } | { batch_id: string },
      ) =>
        mutate(() => api.updateNote(noteId, body, target), t("Note updated."), t("Couldn't save the note.")),
      deleteNote: (noteId: string) =>
        mutate(() => api.deleteNote(noteId), t("Note deleted."), t("Couldn't delete the note.")),
      addCheckin: (input: AddCheckInInput, opts?: { refresh?: boolean }) =>
        mutate(
          () => api.addCheckin(input),
          input.entry_kind === "nose" ? t("First impression saved.") : t("Live sesh saved."),
          t("Couldn't save the entry."),
          opts,
        ),
      updateCheckin: (checkinId: string, input: UpdateCheckInInput, opts?: { refresh?: boolean }) =>
        mutate(
          () => api.updateCheckin(checkinId, input),
          input.entry_kind === "nose" ? t("First impression updated.") : t("Live sesh updated."),
          t("Couldn't update the entry."),
          opts,
        ),
      deleteCheckin: (checkinId: string, opts?: { refresh?: boolean }) =>
        mutate(() => api.deleteCheckin(checkinId), t("Entry deleted."), t("Couldn't delete the entry."), opts),
      deleteReview: handleDeleteReview,
      updateBatchCondition: (b: Batch, budFlaws: string[], opts?: { refresh?: boolean }) =>
        mutate(
          () => api.updateBatch({ ...batchWithPhotosInput(b, b.photos), bud_flaws: budFlaws }),
          t("Condition updated."),
          t("Couldn't update condition."),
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
          input.original_name
            ? t("{name} saved.", { name: t(input.name) })
            : t("{name} added.", { name: t(input.name) }),
          t("Couldn't save the terpene."),
        ),
      /** Resets a built-in to its original notes, or deletes one of your own. */
      remove: (name: string, custom: boolean) =>
        mutate(
          () => api.deleteTerpene(name),
          custom
            ? t("{name} deleted.", { name: t(name) })
            : t("{name} is back to its original notes.", { name: t(name) }),
          custom ? t("Couldn't delete the terpene.") : t("Couldn't reset the terpene."),
        ),
      /** Saves the smell families and clock spokes; null puts the defaults back. */
      saveLayout: (layout: TerpeneLayout | null) =>
        mutate(() => api.saveTerpeneLayout(layout), t("Clock updated."), t("Couldn't save the clock.")),
    }),
    [mutate],
  );

  const smellActions = useMemo(
    () => ({
      save: (input: SaveSmellWordInput) =>
        mutate(
          () => api.saveSmellWord(input),
          input.original_name ? null : t("{name} added.", { name: t(input.name) }),
          t("Couldn't save the smell map."),
        ),
      remove: (name: string) =>
        mutate(() => api.deleteSmellWord(name), null, t("Couldn't update the smell map.")),
      resetAll: () =>
        mutate(() => api.resetSmellWords(), t("Smell map reset to defaults."), t("Couldn't reset the smell map.")),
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
    void loadData();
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
                    {t("Connecting to TerpJar...")}
                  </div>
                </div>
              ) : !paired ? (
                <PairingGate
                  tailscaleUser={tailscaleUser}
                  onPaired={() => {
                    setPaired(true);
                    void loadData();
                  }}
                />
              ) : !data ? (
                <div style={{ position: "relative", zIndex: 2, height: "100%", display: "grid", placeItems: "center" }}>
                  <div className="muted" style={{ fontSize: 14 }}>
                    {t("Loading your stash...")}
                  </div>
                </div>
              ) : (
                <Shell
                  activeTab={activeTab}
                  onSelectTab={setActiveTab}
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
                      onRemovePhoto={handleRemoveBatchPhoto}
                      onLoadSample={
                        isDesktop
                          ? async () => {
                              if (
                                !window.confirm(
                                  t(
                                    "Load the TerpJar sample data pack? You can clear it later in Settings → Data & backup.",
                                  ),
                                )
                              ) {
                                return;
                              }
                              try {
                                const msg = await runWithSyncSuppressed(() => api.loadSampleData());
                                await loadData();
                                pushToast(
                                  "success",
                                  t("Sample data loaded ({summary})", { summary: msg.replace(/^Imported\s+/i, "") }),
                                );
                              } catch (err) {
                                pushToast("error", err instanceof Error ? err.message : t("Could not load sample data."));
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
                      onRemovePhoto={handleRemoveBatchPhoto}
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
                </Shell>
              )}

              {/* Modals */}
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
                    mutate(() => api.addNote({ batch_id: batchId }, body), t("Note added."), t("Couldn't add the note."))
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

              <ToastStack
                toasts={toasts}
                onDismiss={(id) => setToasts((prev) => prev.filter((toast) => toast.id !== id))}
              />
            </FingerprintContext.Provider>
          </SaveSubNoteContext.Provider>
        </TerpeneSmellsContext.Provider>
      </NoseBatchesContext.Provider>
    </PrefsContext.Provider>
  );
}
