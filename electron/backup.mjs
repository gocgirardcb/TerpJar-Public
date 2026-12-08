// Restoring a backup without leaving blank pictures.
//
// A JSON backup holds photo file names, not the images: a library can run to
// hundreds of pictures, and those live in the data folder's `photos` directory.
// Restored on a PC that doesn't have that folder, every jar would point at
// files that are not there. So before the database imports a backup, photos
// that are not on this PC are taken off their jars.
//
// To move pictures to another PC, copy the `photos` folder over first and then
// restore: the files are found and the jars keep them.
import { ValidationError } from "./db.mjs";
import { isValidPhotoFilename } from "./photos.mjs";

function hasPhoto(photos, filename) {
  try {
    photos.resolveSafePath(filename);
    return true;
  } catch {
    return false;
  }
}

/** Imports a backup, keeping only the photos whose files are on this PC. Returns the import summary. */
export function importBackupJson(db, photos, jsonStr) {
  let bundle = null;
  try {
    bundle = typeof jsonStr === "string" ? JSON.parse(jsonStr) : null;
  } catch {
    throw new ValidationError("Invalid JSON syntax.");
  }
  if (!bundle || typeof bundle !== "object" || !Array.isArray(bundle.batches)) {
    // Not a backup: let the database say so in its own words.
    return db.importJson(jsonStr);
  }

  const known = new Map();
  const missing = new Set();
  for (const b of bundle.batches) {
    if (!Array.isArray(b?.photos)) continue;
    b.photos = b.photos.filter((p) => {
      if (typeof p !== "string" || !isValidPhotoFilename(p)) return false;
      if (!known.has(p)) known.set(p, hasPhoto(photos, p));
      if (!known.get(p)) missing.add(p);
      return known.get(p);
    });
  }

  const summary = db.importJson(missing.size > 0 ? JSON.stringify(bundle) : jsonStr);
  if (missing.size === 0) return summary;
  const n = missing.size;
  return `${summary} ${n} ${n === 1 ? "photo is" : "photos are"} not on this PC and ${n === 1 ? "was" : "were"} left off. To bring photos along, copy the photos folder into the data folder, then restore again.`;
}
