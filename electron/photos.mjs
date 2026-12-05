import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const MAX_PHOTO_BYTES = 12 * 1024 * 1024; // 12 MB per image
const MAX_THUMB_BYTES = 512 * 1024; // 512 KB per thumbnail
const MAX_STORE_BYTES = 512 * 1024 * 1024; // 512 MB total photo store quota
const THUMB_EXTS = ["webp", "jpg", "png"];

export const PHOTO_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

const MIME_BY_EXT = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const PNG_STRIP_CHUNKS = new Set(["eXIf", "tEXt", "zTXt", "iTXt", "tIME"]);

/**
 * Strips EXIF, XMP, IPTC, GPS, and comment metadata segments from JPEG images
 * while preserving image data, JFIF (APP0), and ICC color profiles (APP2).
 */
function stripJpegMetadata(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out = [buf.subarray(0, 2)]; // SOI
  let pos = 2;
  let sawSos = false;

  let strippedAny = false;

  while (pos < buf.length) {
    if (buf[pos] !== 0xff) return strippedAny && sawSos ? Buffer.concat(out) : strippedAny ? Buffer.concat([...out, buf.subarray(pos)]) : buf;
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    if (pos >= buf.length) break;

    const marker = buf[pos++];
    // Standalone markers without length
    if (marker === 0xd9) {
      out.push(Buffer.from([0xff, 0xd9]));
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      out.push(Buffer.from([0xff, marker]));
      continue;
    }
    if (pos + 2 > buf.length) {
      if (strippedAny) throw new Error("Corrupted JPEG structure.");
      return buf;
    }
    const segLen = buf.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buf.length) {
      if (strippedAny) throw new Error("Corrupted JPEG segment.");
      return buf;
    }

    if (marker === 0xda) {
      // Start of Scan: copy header + remaining entropy-coded image data to end
      sawSos = true;
      out.push(Buffer.from([0xff, marker]));
      out.push(buf.subarray(pos));
      break;
    }

    // Drop APP1 (EXIF/XMP/GPS), APP12-APP15 (IPTC/Adobe), COM (comments), and non-essential APPn
    const isStrippedApp =
      (marker >= 0xe1 && marker <= 0xef && marker !== 0xe2) || marker === 0xfe;

    if (isStrippedApp) {
      strippedAny = true;
    } else {
      out.push(Buffer.from([0xff, marker]));
      out.push(buf.subarray(pos, pos + segLen));
    }
    pos += segLen;
  }

  return sawSos ? Buffer.concat(out) : strippedAny ? Buffer.concat(out) : buf;
}

/**
 * Strips textual, timestamp, and EXIF metadata chunks from PNG images.
 */
function stripPngMetadata(buf) {
  // Minimal signature-only fixtures remain untouched
  if (buf.length <= 8) return buf;
  const out = [buf.subarray(0, 8)];
  let pos = 8;
  let sawChunk = false;
  let strippedAny = false;

  while (pos + 12 <= buf.length) {
    const length = buf.readUInt32BE(pos);
    const chunkTotal = 12 + length;
    if (pos + chunkTotal > buf.length) {
      if (strippedAny) throw new Error("Corrupted PNG chunk.");
      return buf;
    }

    const type = buf.subarray(pos + 4, pos + 8).toString("ascii");
    sawChunk = true;
    if (PNG_STRIP_CHUNKS.has(type)) {
      strippedAny = true;
    } else {
      out.push(buf.subarray(pos, pos + chunkTotal));
    }
    pos += chunkTotal;
    if (type === "IEND") break;
  }

  return sawChunk ? Buffer.concat(out) : buf;
}

/**
 * Strips EXIF and XMP RIFF chunks from WebP images and updates VP8X flags & RIFF size.
 */
function stripWebpMetadata(buf) {
  if (buf.length <= 12) return buf;
  const chunks = [];
  let pos = 12;
  let strippedAny = false;

  while (pos + 8 <= buf.length) {
    const fourcc = buf.subarray(pos, pos + 4).toString("ascii");
    const size = buf.readUInt32LE(pos + 4);
    const paddedSize = size + (size % 2);
    const chunkEnd = pos + 8 + paddedSize;
    if (chunkEnd > buf.length) {
      if (strippedAny) throw new Error("Corrupted WebP chunk.");
      return buf;
    }

    if (fourcc === "EXIF" || fourcc === "XMP ") {
      strippedAny = true;
    } else if (fourcc === "VP8X" && size >= 10) {
      const copy = Buffer.from(buf.subarray(pos, chunkEnd));
      // Clear EXIF (bit 3 = 0x08) and XMP (bit 2 = 0x04) flags
      copy[8] &= ~(0x08 | 0x04);
      chunks.push(copy);
    } else {
      chunks.push(buf.subarray(pos, chunkEnd));
    }
    pos = chunkEnd;
  }

  if (!strippedAny) return buf;
  const payload = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(payload.length + 4, 4);
  header.write("WEBP", 8, "ascii");
  return Buffer.concat([header, payload]);
}

function stripImageMetadata(ext, bytes) {
  if (ext === "jpg") return stripJpegMetadata(bytes);
  if (ext === "png") return stripPngMetadata(bytes);
  if (ext === "webp") return stripWebpMetadata(bytes);
  return bytes;
}

export function isValidPhotoFilename(filename) {
  return typeof filename === "string" && PHOTO_FILENAME_RE.test(filename);
}

function parseAndSanitizeDataUrl(dataUrl, maxBytes = MAX_PHOTO_BYTES) {
  if (typeof dataUrl !== "string") throw new Error("Invalid image payload.");
  const commaIdx = dataUrl.indexOf(",");
  if (commaIdx === -1 || commaIdx > 128) throw new Error("Invalid image data URL.");

  const header = dataUrl.slice(0, commaIdx).toLowerCase();
  const b64 = dataUrl.slice(commaIdx + 1).trim();
  const maxBase64Chars = Math.ceil((maxBytes * 4) / 3) + 64;
  const sizeErr =
    maxBytes === MAX_PHOTO_BYTES
      ? "Image must be between 1 byte and 12 MB."
      : "Thumbnail must be between 1 byte and 512 KB.";

  if (b64.length === 0 || b64.length > maxBase64Chars) {
    throw new Error(sizeErr);
  }

  let ext = null;
  if (header.includes("image/png")) ext = "png";
  else if (header.includes("image/webp")) ext = "webp";
  else if (header.includes("image/jpeg") || header.includes("image/jpg")) ext = "jpg";
  else throw new Error("Unsupported image format. Please use PNG, JPEG, or WebP.");

  const rawBytes = Buffer.from(b64, "base64");
  if (rawBytes.length === 0 || rawBytes.length > maxBytes) {
    throw new Error(sizeErr);
  }

  // Magic-byte signature validation
  const validMagic =
    (ext === "png" &&
      rawBytes.length >= 4 &&
      rawBytes[0] === 0x89 &&
      rawBytes[1] === 0x50 &&
      rawBytes[2] === 0x4e &&
      rawBytes[3] === 0x47) ||
    (ext === "jpg" &&
      rawBytes.length >= 3 &&
      rawBytes[0] === 0xff &&
      rawBytes[1] === 0xd8 &&
      rawBytes[2] === 0xff) ||
    (ext === "webp" &&
      rawBytes.length >= 12 &&
      rawBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      rawBytes.subarray(8, 12).toString("ascii") === "WEBP");

  if (!validMagic) {
    throw new Error("Image file signature does not match declared type.");
  }

  const sanitizedBytes = stripImageMetadata(ext, rawBytes);
  return { ext, sanitizedBytes };
}

function writeFileAtomicSync(destPath, bytes) {
  const tmpPath = `${destPath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmpPath, bytes, { mode: 0o600 });
    fs.renameSync(tmpPath, destPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup failure
    }
    throw err;
  }
}

export class PhotoStore {
  constructor(baseDir, { maxStoreBytes = MAX_STORE_BYTES } = {}) {
    this.dir = path.join(baseDir, "photos");
    this.thumbsDir = path.join(this.dir, "thumbs");
    this.maxStoreBytes = maxStoreBytes;
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.mkdirSync(this.thumbsDir, { recursive: true, mode: 0o700 });
    this.realDir = fs.realpathSync(this.dir);
    this.realThumbsDir = fs.realpathSync(this.thumbsDir);
  }

  _isPathInside(realTarget, realBaseDir) {
    const dirWithSep = realBaseDir.endsWith(path.sep) ? realBaseDir : realBaseDir + path.sep;
    const compareFile = process.platform === "win32" ? realTarget.toLowerCase() : realTarget;
    const compareDir = process.platform === "win32" ? dirWithSep.toLowerCase() : dirWithSep;
    return compareFile.startsWith(compareDir);
  }

  _dirBytes(dirPath) {
    let total = 0;
    try {
      for (const entry of fs.readdirSync(dirPath)) {
        if (!PHOTO_FILENAME_RE.test(entry)) continue;
        try {
          const st = fs.statSync(path.join(dirPath, entry));
          if (st.isFile()) total += st.size;
        } catch {
          // ignore race
        }
      }
    } catch {
      // ignore
    }
    return total;
  }

  getTotalBytes() {
    return this._dirBytes(this.dir) + this._dirBytes(this.thumbsDir);
  }

  _findExistingThumbSync(stem) {
    for (const ext of THUMB_EXTS) {
      const candidate = path.join(this.thumbsDir, `${stem}.${ext}`);
      if (!fs.existsSync(candidate)) continue;
      const realThumb = fs.realpathSync(candidate);
      if (!this._isPathInside(realThumb, this.realThumbsDir)) {
        throw new Error("Forbidden photo path.");
      }
      return { filePath: realThumb, ext, mime: MIME_BY_EXT[ext] };
    }
    return null;
  }

  saveDataUrl(dataUrl, thumbDataUrl = null) {
    const main = parseAndSanitizeDataUrl(dataUrl, MAX_PHOTO_BYTES);
    const thumb =
      thumbDataUrl != null ? parseAndSanitizeDataUrl(thumbDataUrl, MAX_THUMB_BYTES) : null;

    const neededBytes = main.sanitizedBytes.length + (thumb ? thumb.sanitizedBytes.length : 0);
    if (this.getTotalBytes() + neededBytes > this.maxStoreBytes) {
      throw new Error("Photo storage quota exceeded.");
    }

    const stem = crypto.randomUUID();
    const filename = `${stem}.${main.ext}`;
    const destPath = path.join(this.dir, filename);
    writeFileAtomicSync(destPath, main.sanitizedBytes);

    if (thumb) {
      const thumbPath = path.join(this.thumbsDir, `${stem}.${thumb.ext}`);
      writeFileAtomicSync(thumbPath, thumb.sanitizedBytes);
    }

    return filename;
  }

  saveThumbnail(filename, thumbDataUrl) {
    const origPath = this.resolveSafePath(filename);
    const stem = path.basename(origPath, path.extname(origPath));
    const thumb = parseAndSanitizeDataUrl(thumbDataUrl, MAX_THUMB_BYTES);

    const existing = this._findExistingThumbSync(stem);
    let existingBytes = 0;
    if (existing) {
      try {
        existingBytes = fs.statSync(existing.filePath).size;
      } catch {
        existingBytes = 0;
      }
    }

    if (this.getTotalBytes() - existingBytes + thumb.sanitizedBytes.length > this.maxStoreBytes) {
      throw new Error("Photo storage quota exceeded.");
    }

    const destPath = path.join(this.thumbsDir, `${stem}.${thumb.ext}`);
    writeFileAtomicSync(destPath, thumb.sanitizedBytes);

    if (existing && existing.ext !== thumb.ext) {
      try {
        if (
          !fs.lstatSync(existing.filePath).isSymbolicLink() &&
          this._isPathInside(existing.filePath, this.realThumbsDir)
        ) {
          fs.unlinkSync(existing.filePath);
        }
      } catch {
        // ignore stale thumb cleanup race
      }
    }
  }

  resolveSafePath(filename) {
    if (!isValidPhotoFilename(filename)) {
      throw new Error("Invalid photo filename.");
    }

    const candidate = path.join(this.dir, filename);
    if (!fs.existsSync(candidate)) {
      throw new Error("Photo not found.");
    }
    const realFile = fs.realpathSync(candidate);
    if (!this._isPathInside(realFile, this.realDir)) {
      throw new Error("Forbidden photo path.");
    }
    return realFile;
  }

  resolveThumbTarget(filename) {
    const origPath = this.resolveSafePath(filename);
    const stem = path.basename(origPath, path.extname(origPath));
    const hit = this._findExistingThumbSync(stem);
    if (hit) {
      return { filePath: hit.filePath, mime: hit.mime, isThumb: true };
    }
    const origExt = path.extname(origPath).slice(1).toLowerCase();
    return {
      filePath: origPath,
      mime: MIME_BY_EXT[origExt] || "application/octet-stream",
      isThumb: false,
    };
  }

  readBytes(filename) {
    const filePath = this.resolveSafePath(filename);
    const bytes = fs.readFileSync(filePath);
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = MIME_BY_EXT[ext] || "application/octet-stream";
    return { bytes, mime };
  }

  async readBytesAsync(filename) {
    const filePath = this.resolveSafePath(filename);
    const bytes = await fsp.readFile(filePath);
    const ext = path.extname(filePath).slice(1).toLowerCase();
    const mime = MIME_BY_EXT[ext] || "application/octet-stream";
    return { bytes, mime };
  }

  readThumbBytes(filename) {
    const { filePath, mime, isThumb } = this.resolveThumbTarget(filename);
    const bytes = fs.readFileSync(filePath);
    return { bytes, mime, isThumb };
  }

  async readThumbBytesAsync(filename) {
    const { filePath, mime, isThumb } = this.resolveThumbTarget(filename);
    const bytes = await fsp.readFile(filePath);
    return { bytes, mime, isThumb };
  }

  listMissingThumbnails() {
    const existingStems = new Set();
    try {
      for (const entry of fs.readdirSync(this.thumbsDir)) {
        if (!PHOTO_FILENAME_RE.test(entry)) continue;
        try {
          if (fs.statSync(path.join(this.thumbsDir, entry)).isFile()) {
            existingStems.add(entry.slice(0, entry.lastIndexOf(".")).toLowerCase());
          }
        } catch {
          // ignore race
        }
      }
    } catch {
      // ignore
    }

    const missing = [];
    try {
      for (const entry of fs.readdirSync(this.dir)) {
        if (!PHOTO_FILENAME_RE.test(entry)) continue;
        try {
          if (!fs.statSync(path.join(this.dir, entry)).isFile()) continue;
        } catch {
          continue;
        }
        const stem = entry.slice(0, entry.lastIndexOf(".")).toLowerCase();
        if (!existingStems.has(stem)) missing.push(entry);
      }
    } catch {
      // ignore
    }
    return missing.sort();
  }

  readAsDataUrl(filename) {
    const { bytes, mime } = this.readBytes(filename);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }

  async readAsDataUrlAsync(filename) {
    const { bytes, mime } = await this.readBytesAsync(filename);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  }

  listAllFilenames() {
    const out = [];
    try {
      for (const entry of fs.readdirSync(this.dir)) {
        if (!PHOTO_FILENAME_RE.test(entry)) continue;
        try {
          if (fs.statSync(path.join(this.dir, entry)).isFile()) out.push(entry);
        } catch {
          // ignore race
        }
      }
    } catch {
      // ignore
    }
    return out;
  }

  delete(filename) {
    try {
      const filePath = this.resolveSafePath(filename);
      fs.unlinkSync(filePath);
    } catch {
      // ignore missing photo on delete
    }

    if (!isValidPhotoFilename(filename)) return;
    const stem = filename.slice(0, filename.lastIndexOf("."));
    for (const ext of THUMB_EXTS) {
      try {
        const candidate = path.join(this.thumbsDir, `${stem}.${ext}`);
        if (!fs.existsSync(candidate)) continue;
        if (fs.lstatSync(candidate).isSymbolicLink()) continue;
        const realThumb = fs.realpathSync(candidate);
        if (this._isPathInside(realThumb, this.realThumbsDir)) {
          fs.unlinkSync(realThumb);
        }
      } catch {
        // ignore missing thumb on delete
      }
    }
  }
}
