// A JSON backup that carries its pictures.
//
// The database only stores photo file names, so a backup made from it alone
// restores jars whose photos point at files that are not there: blank tiles.
// These two functions wrap the database's own export and import so the image
// bytes travel inside the backup and are put back in the photo store.
import { deleteOrphanPhotos, ValidationError } from "./db.mjs";
import { isValidPhotoFilename } from "./photos.mjs";

/** Room for a full photo store (512 MB) as base64 plus the data itself. */
const MAX_BACKUP_CHARS = 800 * 1024 * 1024;

function hasPhoto(photos, filename) {
  try {
    photos.resolveSafePath(filename);
    return true;
  } catch {
    return false;
  }
}

function referencedPhotos(bundle) {
  const names = new Set();
  for (const b of Array.isArray(bundle?.batches) ? bundle.batches : []) {
    for (const p of Array.isArray(b?.photos) ? b.photos : []) {
      if (typeof p === "string" && isValidPhotoFilename(p)) names.add(p);
    }
  }
  return names;
}

/** The database export plus `photo_files`: every referenced picture, and its thumbnail, as data URLs. */
export function exportBackupJson(db, photos) {
  const bundle = JSON.parse(db.exportJson());
  const files = {};
  for (const name of referencedPhotos(bundle)) {
    try {
      const entry = { data: photos.readAsDataUrl(name) };
      try {
        const thumb = photos.readThumbBytes(name);
        if (thumb.isThumb) entry.thumb = `data:${thumb.mime};base64,${thumb.bytes.toString("base64")}`;
      } catch {
        // no thumbnail: the app draws one again when the photo is next shown
      }
      files[name] = entry;
    } catch {
      // the file is already gone from this PC; the backup simply has no picture for it
    }
  }
  bundle.photo_files = files;
  return JSON.stringify(bundle, null, 2);
}

/**
 * Restores a backup. Pictures inside it are written to the photo store first
 * (as new files, through the same checks as an upload) and the jars are
 * pointed at them. A photo that is neither in the backup nor on this PC is
 * dropped from its jar, so an older picture-less backup restores without
 * blank tiles. Returns the database's own summary, plus a line about photos.
 */
export function importBackupJson(db, photos, jsonStr) {
  if (typeof jsonStr !== "string" || jsonStr.length > MAX_BACKUP_CHARS) {
    throw new ValidationError("Backup JSON is invalid or too large.");
  }
  let bundle;
  try {
    bundle = JSON.parse(jsonStr);
  } catch {
    throw new ValidationError("Invalid JSON syntax.");
  }
  if (!bundle || typeof bundle !== "object" || !Array.isArray(bundle.batches)) {
    // Not a backup: let the database say so in its own words.
    return db.importJson(jsonStr);
  }

  const files =
    bundle.photo_files && typeof bundle.photo_files === "object" && !Array.isArray(bundle.photo_files)
      ? bundle.photo_files
      : {};
  delete bundle.photo_files;

  const renamed = new Map();
  const written = [];
  let restored = 0;
  let missing = 0;
  let unreadable = 0;
  try {
    for (const name of referencedPhotos(bundle)) {
      if (hasPhoto(photos, name)) continue;
      const entry = Object.prototype.hasOwnProperty.call(files, name) ? files[name] : null;
      if (!entry || typeof entry.data !== "string") {
        missing += 1;
        renamed.set(name, null);
        continue;
      }
      let saved;
      try {
        saved = photos.saveDataUrl(entry.data, typeof entry.thumb === "string" ? entry.thumb : null);
      } catch (err) {
        if (/quota/i.test(err?.message || "")) throw err;
        try {
          // A damaged thumbnail should not cost the picture itself
          saved = photos.saveDataUrl(entry.data, null);
        } catch (err2) {
          if (/quota/i.test(err2?.message || "")) throw err2;
          unreadable += 1;
          renamed.set(name, null);
          continue;
        }
      }
      written.push(saved);
      renamed.set(name, saved);
      restored += 1;
    }

    for (const b of bundle.batches) {
      if (!Array.isArray(b?.photos)) continue;
      b.photos = b.photos
        .map((p) => (renamed.has(p) ? renamed.get(p) : p))
        .filter((p) => typeof p === "string");
    }

    const summary = db.importJson(JSON.stringify(bundle));
    // A jar that was already here keeps its own photos, so its copies from the backup are spare
    try {
      deleteOrphanPhotos(db, photos, written);
    } catch {
      // spare copies only cost disk space; never fail a finished restore over them
    }

    const notes = [];
    if (restored > 0) notes.push(`${restored} ${restored === 1 ? "photo" : "photos"} restored.`);
    const lost = missing + unreadable;
    if (lost > 0) {
      notes.push(
        `${lost} ${lost === 1 ? "photo was" : "photos were"} not in this backup and ${lost === 1 ? "was" : "were"} left off.`,
      );
    }
    return [summary, ...notes].join(" ");
  } catch (err) {
    for (const name of written) photos.delete(name);
    throw err;
  }
}
