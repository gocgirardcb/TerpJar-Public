import type {
  AppSettings,
  Batch,
  BootstrapPayload,
  CalibrationResult,
  CreateBatchInput,
  Hit,
  LogHitInput,
  AddCheckInInput,
  CheckIn,
  NoteEntry,
  PairedDevice,
  PairingTicket,
  PooledCategory,
  Review,
  SaveSmellWordInput,
  SaveTerpeneInput,
  SmellWord,
  TerpeneEdit,
  TerpeneLayout,
  StashPools,
  Strain,
  StrainReviewInput,
  TailscaleStatus,
  UpdateBatchInput,
  UpdateCheckInInput,
  UpsertReviewInput,
} from "../types/domain";
import { t } from "../i18n";

interface DesktopBridge {
  invoke: <T = unknown>(channel: string, ...args: unknown[]) => Promise<T>;
  onSync: (cb: () => void) => () => void;
  onQuickHit: (cb: (hit: Hit) => void) => () => void;
}

declare global {
  interface Window {
    terpjarDesktop?: DesktopBridge;
  }
}

function isDesktopApp(): boolean {
  return typeof window !== "undefined" && Boolean(window.terpjarDesktop);
}

const PHOTO_URL_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

export function getPhotoUrl(filename: string, variant: "thumb" | "full" = "thumb"): string | null {
  if (!filename || !PHOTO_URL_RE.test(filename)) return null;
  const enc = encodeURIComponent(filename);
  if (isDesktopApp()) {
    return `terpjar-photo://local/${variant}/${enc}`;
  }
  return variant === "thumb" ? `/api/photos/${enc}?thumb=1` : `/api/photos/${enc}`;
}

function desktop(): DesktopBridge {
  const bridge = window.terpjarDesktop;
  if (!bridge) {
    throw new Error(t("Desktop bridge unavailable."));
  }
  return {
    ...bridge,
    // Electron wraps errors as "Error invoking remote method 'cmd_x': ValidationError: msg"; keep just msg
    invoke: async <T,>(channel: string, ...args: unknown[]) => {
      try {
        return await bridge.invoke<T>(channel, ...args);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // The backend answers in English; t() swaps in the translation when there is one
        throw new Error(t(msg.replace(/^Error invoking remote method '[^']+':\s*(?:\w*Error:\s*)?/, "")));
      }
    },
  };
}

async function httpJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    "X-TerpJar-Client": "1",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(path, {
    ...options,
    credentials: "same-origin",
    headers,
  });

  if (!res.ok) {
    let msg = t("Request failed ({status})", { status: res.status });
    try {
      const body = await res.json();
      // The backend answers in English; t() swaps in the translation when there is one
      if (typeof body?.error === "string" && body.error) msg = t(body.error);
    } catch {
      // ignore
    }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export const api = {
  isDesktop: isDesktopApp,

  async authStatus(): Promise<{
    paired: boolean;
    device: PairedDevice | null;
    tailscale_user: string | null;
  }> {
    if (isDesktopApp()) {
      return { paired: true, device: null, tailscale_user: null };
    }
    return httpJson("/api/auth/status");
  },

  async pairDevice(code: string, label?: string): Promise<void> {
    await httpJson("/api/_ts/pair", {
      method: "POST",
      body: JSON.stringify({ code, deviceLabel: label ?? "" }),
    });
  },

  async logoutRemote(): Promise<void> {
    await httpJson("/api/auth/logout", { method: "POST" });
  },

  async bootstrap(): Promise<BootstrapPayload> {
    const payload = isDesktopApp()
      ? await desktop().invoke<BootstrapPayload>("cmd_bootstrap", { lean: true })
      : await httpJson<BootstrapPayload>("/api/bootstrap?lean=1");
    if (payload.strains.some((s) => !s.batches || s.batches.length === 0)) {
      const byStrain = new Map<string, Batch[]>();
      for (const b of payload.batches) {
        if (!b.strain_id) continue;
        let list = byStrain.get(b.strain_id);
        if (!list) {
          list = [];
          byStrain.set(b.strain_id, list);
        }
        list.push(b);
      }
      for (const s of payload.strains) {
        if (!s.batches || s.batches.length === 0) {
          s.batches = byStrain.get(s.strain.id) ?? [];
        }
      }
    }
    return payload;
  },

  async logHit(input: LogHitInput): Promise<{ hit: Hit; batch: Batch | null; pools?: StashPools }> {
    if (isDesktopApp()) return desktop().invoke("cmd_log_hit", input);
    return httpJson("/api/hits", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async deleteHit(hitId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_hit", hitId);
      return;
    }
    await httpJson(`/api/hits/${encodeURIComponent(hitId)}`, { method: "DELETE" });
  },

  async createBatch(input: CreateBatchInput): Promise<Batch> {
    if (isDesktopApp()) return desktop().invoke("cmd_create_batch", input);
    return httpJson("/api/batches", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async updateBatch(input: UpdateBatchInput): Promise<Batch> {
    if (isDesktopApp()) return desktop().invoke("cmd_update_batch", input);
    return httpJson("/api/batches", {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async deleteBatch(batchId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_batch", batchId);
      return;
    }
    await httpJson(`/api/batches/${encodeURIComponent(batchId)}`, { method: "DELETE" });
  },

  async pinBatch(batchId: string): Promise<Batch> {
    if (isDesktopApp()) return desktop().invoke("cmd_pin_batch", batchId);
    return httpJson(`/api/batches/${encodeURIComponent(batchId)}/pin`, { method: "POST" });
  },

  async markBatchEmpty(batchId: string): Promise<CalibrationResult> {
    if (isDesktopApp()) return desktop().invoke("cmd_mark_batch_empty", batchId);
    return httpJson(`/api/batches/${encodeURIComponent(batchId)}/empty`, { method: "POST" });
  },

  async applyCalibration(method: string, newDose: number, unit?: string): Promise<AppSettings> {
    if (isDesktopApp()) return desktop().invoke("cmd_apply_calibration", method, newDose, unit ?? null);
    return httpJson("/api/calibrate", {
      method: "POST",
      body: JSON.stringify({ method, new_dose: newDose, unit: unit ?? null }),
    });
  },

  async setPoolTotal(category: PooledCategory, remainingAmount: number): Promise<StashPools> {
    if (isDesktopApp()) return desktop().invoke("cmd_set_pool_total", category, remainingAmount);
    return httpJson(`/api/pools/${encodeURIComponent(category)}`, {
      method: "PUT",
      body: JSON.stringify({ remaining_amount: remainingAmount }),
    });
  },

  async upsertReview(input: UpsertReviewInput): Promise<Review> {
    if (isDesktopApp()) return desktop().invoke("cmd_upsert_review", input);
    return httpJson("/api/reviews", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async deleteReview(reviewId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_review", reviewId);
      return;
    }
    await httpJson(`/api/reviews/${encodeURIComponent(reviewId)}`, { method: "DELETE" });
  },

  async addCheckin(input: AddCheckInInput): Promise<CheckIn> {
    if (isDesktopApp()) return desktop().invoke("cmd_add_checkin", input);
    return httpJson("/api/checkins", { method: "POST", body: JSON.stringify(input) });
  },

  async updateCheckin(checkinId: string, input: UpdateCheckInInput): Promise<CheckIn> {
    if (isDesktopApp()) return desktop().invoke("cmd_update_checkin", checkinId, input);
    return httpJson(`/api/checkins/${encodeURIComponent(checkinId)}`, {
      method: "PUT",
      body: JSON.stringify(input),
    });
  },

  async deleteCheckin(checkinId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_checkin", checkinId);
      return;
    }
    await httpJson(`/api/checkins/${encodeURIComponent(checkinId)}`, { method: "DELETE" });
  },

  async saveTerpene(input: SaveTerpeneInput): Promise<TerpeneEdit> {
    if (isDesktopApp()) return desktop().invoke("cmd_save_terpene", input);
    return httpJson("/api/terpenes", { method: "PUT", body: JSON.stringify(input) });
  },

  /** Puts a built-in terpene back to its original notes, or removes one of your own. */
  async deleteTerpene(name: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_terpene", name);
      return;
    }
    await httpJson(`/api/terpenes/${encodeURIComponent(name)}`, { method: "DELETE" });
  },

  /** Saves the smell families and clock spokes; null puts the defaults back. */
  async saveTerpeneLayout(layout: TerpeneLayout | null): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_save_terpene_layout", layout);
      return;
    }
    await httpJson("/api/terpene-layout", { method: "PUT", body: JSON.stringify({ layout }) });
  },

  async saveSmellWord(input: SaveSmellWordInput): Promise<SmellWord> {
    if (isDesktopApp()) return desktop().invoke("cmd_save_smell_word", input);
    return httpJson("/api/smell-words", { method: "PUT", body: JSON.stringify(input) });
  },

  /** Puts a built-in smell word back to its default angle, or removes a custom one. */
  async deleteSmellWord(name: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_smell_word", name);
      return;
    }
    await httpJson(`/api/smell-words/${encodeURIComponent(name)}`, { method: "DELETE" });
  },

  /** Puts all built-in smell words back to their default angles while keeping custom words. */
  async resetSmellWords(): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_reset_smell_words");
      return;
    }
    await httpJson("/api/smell-words/reset", { method: "POST" });
  },

  async updateStrain(
    id: string,
    name: string,
    strainType: string,
    lineage: string,
    notes: string,
    sativaPct?: number | null,
  ): Promise<Strain> {
    if (isDesktopApp()) {
      return desktop().invoke("cmd_update_strain", id, name, strainType, lineage, notes, sativaPct);
    }
    return httpJson("/api/strains", {
      method: "PUT",
      body: JSON.stringify({
        id,
        name,
        strain_type: strainType,
        lineage,
        notes,
        sativa_pct: sativaPct ?? null,
      }),
    });
  },

  /** Saves your own review of a strain; null removes it. */
  async saveStrainReview(strainId: string, review: StrainReviewInput | null): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_save_strain_review", strainId, review);
      return;
    }
    await httpJson("/api/strains/review", {
      method: "PUT",
      body: JSON.stringify({ strain_id: strainId, review }),
    });
  },

  async mergeStrains(sourceId: string, targetId: string): Promise<Strain> {
    if (isDesktopApp()) return desktop().invoke("cmd_merge_strains", sourceId, targetId);
    return httpJson("/api/strains/merge", {
      method: "POST",
      body: JSON.stringify({ source_id: sourceId, target_id: targetId }),
    });
  },

  async deleteStrain(strainId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_strain", strainId);
      return;
    }
    await httpJson(`/api/strains/${encodeURIComponent(strainId)}`, { method: "DELETE" });
  },

  async addNote(target: { strain_id: string } | { batch_id: string }, body: string): Promise<NoteEntry> {
    const input = { ...target, body };
    if (isDesktopApp()) return desktop().invoke("cmd_add_note", input);
    return httpJson("/api/notes", { method: "POST", body: JSON.stringify(input) });
  },

  async updateNote(
    noteId: string,
    body: string,
    target?: { strain_id: string } | { batch_id: string },
  ): Promise<NoteEntry> {
    if (isDesktopApp()) return desktop().invoke("cmd_update_note", noteId, body, target ?? null);
    return httpJson(`/api/notes/${encodeURIComponent(noteId)}`, {
      method: "PUT",
      body: JSON.stringify(target ? { body, ...target } : { body }),
    });
  },

  async deleteNote(noteId: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_note", noteId);
      return;
    }
    await httpJson(`/api/notes/${encodeURIComponent(noteId)}`, { method: "DELETE" });
  },

  async savePhoto(dataUrl: string, thumbDataUrl?: string): Promise<string> {
    if (isDesktopApp()) return desktop().invoke("cmd_save_photo", dataUrl, thumbDataUrl ?? null);
    const res = await httpJson<{ filename: string }>("/api/photos", {
      method: "POST",
      body: JSON.stringify({
        data_url: dataUrl,
        ...(thumbDataUrl ? { thumb_data_url: thumbDataUrl } : {}),
      }),
    });
    return res.filename;
  },

  async getPhotoDataUrl(filename: string): Promise<string> {
    return desktop().invoke("cmd_get_photo_data_url", filename);
  },

  async listMissingThumbs(): Promise<string[]> {
    return desktop().invoke("cmd_list_missing_thumbs");
  },

  async savePhotoThumb(filename: string, thumbDataUrl: string): Promise<void> {
    await desktop().invoke("cmd_save_photo_thumb", filename, thumbDataUrl);
  },

  async deletePhoto(filename: string): Promise<void> {
    if (isDesktopApp()) {
      await desktop().invoke("cmd_delete_photo", filename);
      return;
    }
    await httpJson(`/api/photos/${encodeURIComponent(filename)}`, { method: "DELETE" });
  },

  async saveSettings(settings: AppSettings): Promise<AppSettings> {
    if (isDesktopApp()) return desktop().invoke("cmd_save_settings", settings);
    return httpJson("/api/settings", {
      method: "PUT",
      body: JSON.stringify(settings),
    });
  },

  async exportJson(): Promise<string> {
    return desktop().invoke("cmd_export_json");
  },

  async exportCsv(): Promise<string> {
    return desktop().invoke("cmd_export_csv");
  },

  async importJson(json: string): Promise<string> {
    return desktop().invoke("cmd_import_json", json);
  },

  async loadSampleData(): Promise<string> {
    return desktop().invoke("cmd_load_sample_data");
  },

  async clearAllData(): Promise<void> {
    await desktop().invoke("cmd_clear_all_data");
  },

  async getDataDir(): Promise<string> {
    return desktop().invoke("cmd_get_data_dir");
  },

  async tailscaleStatus(): Promise<TailscaleStatus> {
    return desktop().invoke("cmd_tailscale_status");
  },

  async setTailscaleEnabled(enabled: boolean): Promise<TailscaleStatus> {
    return desktop().invoke("cmd_set_tailscale_enabled", enabled);
  },

  async createPairingTicket(): Promise<PairingTicket> {
    return desktop().invoke("cmd_create_pairing_ticket");
  },

  async listPairedDevices(): Promise<PairedDevice[]> {
    return desktop().invoke("cmd_list_paired_devices");
  },

  async revokeDevice(deviceId: string): Promise<void> {
    await desktop().invoke("cmd_revoke_device", deviceId);
  },

  async revokeAllDevices(): Promise<void> {
    await desktop().invoke("cmd_revoke_all_devices");
  },

  subscribeSync(onSync: () => void, onQuickHit?: (hit: Hit) => void): () => void {
    if (isDesktopApp()) {
      const u1 = desktop().onSync(onSync);
      const u2 = onQuickHit ? desktop().onQuickHit(onQuickHit) : () => {};
      return () => {
        u1();
        u2();
      };
    }

    // The browser only retries an EventSource after a network error. Any HTTP error
    // (a 502 while the desktop app restarts, 429, 401) closes it for good, so reopen
    // it ourselves with a backoff.
    let es: EventSource | null = null;
    let stopped = false;
    let hasConnectedOnce = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 2000;
    const connect = () => {
      if (stopped) return;
      const source = new EventSource("/api/events");
      es = source;
      source.onopen = () => {
        retryDelay = 2000;
        if (hasConnectedOnce) onSync();
        hasConnectedOnce = true;
      };
      source.onmessage = () => onSync();
      source.onerror = () => {
        if (stopped || source.readyState !== EventSource.CLOSED || retryTimer) return;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          connect();
        }, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 60_000);
      };
    };
    connect();
    const onVis = () => {
      if (document.visibilityState !== "visible") return;
      if (!es || es.readyState !== EventSource.OPEN) {
        onSync();
      }
      if (es && es.readyState === EventSource.CLOSED && !retryTimer) connect();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      if (retryTimer) clearTimeout(retryTimer);
      document.removeEventListener("visibilitychange", onVis);
      es?.close();
    };
  },
};
