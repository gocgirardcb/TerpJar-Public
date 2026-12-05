import { api } from "./api/client";
import type { Batch, UpdateBatchInput } from "./types/domain";

/** Maximum photos stored on a single jar (matches cleanPhotos in electron/db.mjs). */
export const MAX_BATCH_PHOTOS = 20;

/** Longest edge in pixels: keeps trichomes and small lab-label print crisp while shrinking phone camera files ~90%. */
const MAX_DIMENSION = 1800;
const THUMB_MAX_DIMENSION = 320;
const MAX_RAW_FILE_BYTES = 50 * 1024 * 1024;
const WEBP_QUALITY = 0.84;
const JPEG_QUALITY = 0.85;
const THUMB_WEBP_QUALITY = 0.8;
const THUMB_JPEG_QUALITY = 0.82;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image."));
    reader.readAsDataURL(file);
  });
}

function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Unsupported or unreadable image."));
    img.src = src;
  });
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return loadImageFromSrc(url).finally(() => {
    URL.revokeObjectURL(url);
  });
}

function renderCanvasThumb(source: CanvasImageSource, srcW: number, srcH: number): string {
  const scale = Math.min(1, THUMB_MAX_DIMENSION / Math.max(srcW, srcH));
  const thumbW = Math.max(1, Math.round(srcW * scale));
  const thumbH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = thumbW;
  canvas.height = thumbH;
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable.");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, thumbW, thumbH);

    const webp = canvas.toDataURL("image/webp", THUMB_WEBP_QUALITY);
    if (webp.startsWith("data:image/webp")) {
      return webp;
    }
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, thumbW, thumbH);
    ctx.globalCompositeOperation = "source-over";
    return canvas.toDataURL("image/jpeg", THUMB_JPEG_QUALITY);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Resizes and re-encodes a camera or gallery photo (plus a <=320px thumbnail) right on the device before upload.
 * - Bakes in phone EXIF rotation so portrait shots never land sideways after metadata stripping.
 * - Shrinks 5–12 MB camera originals down to ~200–350 KB and thumbnails to ~6–12 KB so scrolling stays instant.
 */
export async function preparePhotoAssets(
  file: File,
): Promise<{ dataUrl: string; thumbDataUrl?: string }> {
  if (!file || file.size === 0) {
    throw new Error("Empty image file.");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Photo is too large (over 50 MB).");
  }

  try {
    const img = await loadImageElement(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) throw new Error("Could not read image dimensions.");

    // Already-compact WebP/PNG screenshots that need no shrinking can still pass through canvas
    // quickly, ensuring clean orientation and format compatibility (including iOS HEIC).
    const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    try {
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const webp = canvas.toDataURL("image/webp", WEBP_QUALITY);
      let dataUrl: string;
      if (webp.startsWith("data:image/webp")) {
        dataUrl = webp;
      } else if (file.type === "image/png") {
        dataUrl = canvas.toDataURL("image/png");
      } else {
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.globalCompositeOperation = "source-over";
        dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
      }

      const thumbDataUrl = renderCanvasThumb(canvas, targetW, targetH);
      return { dataUrl, thumbDataUrl };
    } finally {
      // Free mobile Safari GPU backing memory immediately between multi-photo uploads
      canvas.width = 0;
      canvas.height = 0;
    }
  } catch {
    // Fallback for valid small PNG/JPEG/WebP files if browser image decoding failed
    if (
      file.size <= 12 * 1024 * 1024 &&
      (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp")
    ) {
      return { dataUrl: await readFileAsDataUrl(file) };
    }
    throw new Error("Couldn't process that picture. Please try a standard photo from your camera or library.");
  }
}

export async function preparePhotoDataUrl(file: File): Promise<string> {
  const { dataUrl } = await preparePhotoAssets(file);
  return dataUrl;
}

/** Uploads one or more picked files and returns their stored filenames. */
export async function uploadPhotoFiles(
  files: FileList | File[],
  existingCount = 0,
): Promise<string[]> {
  const list = Array.from(files);
  if (list.length === 0) return [];
  const room = MAX_BATCH_PHOTOS - existingCount;
  if (room <= 0) {
    throw new Error(`Each jar can hold up to ${MAX_BATCH_PHOTOS} photos.`);
  }
  const toUpload = list.slice(0, room);
  const saved: string[] = [];
  try {
    for (const file of toUpload) {
      const { dataUrl, thumbDataUrl } = await preparePhotoAssets(file);
      const filename = await api.savePhoto(dataUrl, thumbDataUrl);
      saved.push(filename);
    }
    return saved;
  } catch (err) {
    for (const fn of saved) {
      await api.deletePhoto(fn).catch(() => {});
    }
    throw err;
  }
}

let backfillStarted = false;

/**
 * Generates missing sidecar thumbnails once per desktop session for any pre-existing photos on disk.
 * Runs sequentially (one image at a time with short yields) so startup and scrolling stay responsive.
 */
export async function backfillDesktopThumbnails(): Promise<void> {
  if (!api.isDesktop() || backfillStarted) return;
  backfillStarted = true;

  await new Promise((r) => setTimeout(r, 600));

  let missing: string[];
  try {
    missing = await api.listMissingThumbs();
  } catch {
    return;
  }
  if (missing.length === 0) return;

  for (const filename of missing) {
    try {
      const dataUrl = await api.getPhotoDataUrl(filename);
      const img = await loadImageFromSrc(dataUrl);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w > 0 && h > 0) {
        const thumbDataUrl = renderCanvasThumb(img, w, h);
        await api.savePhotoThumb(filename, thumbDataUrl);
      }
    } catch {
      // Skip individual deleted or unreadable files without aborting the rest
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** Builds a safe UpdateBatchInput that preserves every field of `batch` while updating its `photos`. */
export function batchWithPhotosInput(batch: Batch, photos: string[]): UpdateBatchInput {
  return {
    id: batch.id,
    product_name: batch.product_name,
    strain_name: batch.strain_name,
    strain_type: batch.strain_type,
    sativa_pct: batch.sativa_pct,
    lineage: batch.lineage,
    category: batch.category,
    ingestible_kind: batch.ingestible_kind,
    concentrate_kind: batch.concentrate_kind,
    grower: batch.grower,
    dispensary: batch.dispensary,
    purchase_date: batch.purchase_date,
    harvest_date: batch.harvest_date,
    date_kind: batch.date_kind,
    batch_code: batch.batch_code,
    initial_amount: batch.initial_amount,
    remaining_amount: batch.remaining_amount,
    unit: batch.unit,
    pieces_total: batch.pieces_total,
    pieces_remaining: batch.pieces_remaining,
    price: batch.price,
    thc_pct: batch.thc_pct,
    cbd_pct: batch.cbd_pct,
    cbg_pct: batch.cbg_pct,
    total_terps_pct: batch.total_terps_pct,
    terpenes: batch.terpenes,
    status: batch.status,
    photos,
    bud_flaws: batch.bud_flaws,
  };
}
