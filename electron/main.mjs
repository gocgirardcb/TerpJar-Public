import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  protocol,
  screen,
  session,
  Tray,
} from "electron";
import {
  batchDisplayLabel,
  defaultMethodForCategory,
  deleteOrphanPhotos,
  TerpDatabase,
} from "./db.mjs";
import { PhotoStore } from "./photos.mjs";
import {
  LocalRemoteServer,
  TERPJAR_HTTPS_PORT,
  TERPJAR_LOCAL_PORT,
} from "./server.mjs";
import { renderQrSvg } from "tailscale-app-kit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Where the Tailscale App Hub listens on this PC. */
const HUB_LOCAL_PORT = 47800;
const PROJECT_ROOT = path.resolve(__dirname, "..");

function resolveUnpackedAsset(...parts) {
  const direct = path.join(PROJECT_ROOT, ...parts);
  if (PROJECT_ROOT.includes("app.asar")) {
    const unpacked = path.join(PROJECT_ROOT.replace(/app\.asar(?![.])/i, "app.asar.unpacked"), ...parts);
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return direct;
}

const DIST_DIR = path.join(PROJECT_ROOT, "dist");
const DIST_INDEX_URL = pathToFileURL(path.join(DIST_DIR, "index.html")).href;
const SAMPLE_JSON_PATH = path.join(PROJECT_ROOT, "sample-data", "terpjar-sample.json");
const ICON_PATH = resolveUnpackedAsset("build", "icon.ico");
const TRAY_PNG_PATH = resolveUnpackedAsset("build", "32x32.png");
const MAX_IPC_PHOTO_URL_LEN = 18 * 1024 * 1024;
const MAX_IPC_THUMB_URL_LEN = 1 * 1024 * 1024;

// Ensure single instance
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: "terpjar-photo",
    privileges: {
      standard: true,
      secure: true,
      bypassCSP: false,
      supportFetchAPI: false,
      allowServiceWorkers: false,
      corsEnabled: false,
    },
  },
]);

let mainWindow = null;
let tray = null;
let db = null;
let photos = null;
let remoteServer = null;
let dataDir = null;
let isQuitting = false;
let bootServerError = null;
let trayRefreshPending = false;

function getValidatedDevUrl() {
  if (app.isPackaged || !process.env.TERPJAR_DEV_URL) return null;
  try {
    const parsed = new URL(process.env.TERPJAR_DEV_URL);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
    ) {
      return parsed.href;
    }
  } catch {
    // invalid dev URL ignored
  }
  return null;
}

function isAllowedAppUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl) return false;
  const devUrl = getValidatedDevUrl();
  if (devUrl) {
    try {
      const target = new URL(rawUrl);
      const allowed = new URL(devUrl);
      if (target.origin === allowed.origin) return true;
    } catch {
      return false;
    }
  }
  try {
    const target = new URL(rawUrl);
    if (target.protocol !== "file:") return false;
    const expectedPath = path.resolve(path.join(DIST_DIR, "index.html"));
    const actualPath = path.resolve(fileURLToPath(target));
    return process.platform === "win32"
      ? actualPath.toLowerCase() === expectedPath.toLowerCase()
      : actualPath === expectedPath;
  } catch {
    return false;
  }
}

function handleIpc(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    const senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || "";
    if (!isAllowedAppUrl(senderUrl)) {
      throw new Error("Unauthorized IPC sender.");
    }
    return handler(event, ...args);
  });
}

function resolveLocalAppDataDir() {
  // Explicitly use LocalAppData (outside OneDrive!)
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    return path.join(process.env.LOCALAPPDATA, "TerpJar");
  }
  return path.join(app.getPath("userData"), "TerpJarData");
}

function formatRemainingShort(batch) {
  if (batch.category === "edible" && batch.pieces_remaining != null) {
    return `${batch.pieces_remaining} pcs (${Math.round(batch.remaining_amount)}mg)`;
  }
  if (batch.unit === "mL") return `${batch.remaining_amount.toFixed(2)}mL`;
  if (batch.unit === "mg") return `${Math.round(batch.remaining_amount)}mg`;
  return `${batch.remaining_amount.toFixed(2)}g`;
}

function methodVerb(method, settings = null) {
  switch (method) {
    case "bong":
      return "bong rip";
    case "joint":
      return "joint";
    case "blunt":
      return "blunt";
    case "pipe":
      return "bowl";
    case "dry_herb_vape":
      return "vape bowl";
    case "dab":
      return "dab";
    case "dab_pen":
      return "dab pen hit";
    case "conc_vape":
      return "concentrate vape";
    case "capsules":
      return "capsule";
    case "tincture":
      return "tincture dose";
    case "rso":
      return "RSO dose";
    case "hash":
      return "hash hit";
    case "cart":
      return "cart puff";
    case "disposable":
      return "disposable puff";
    case "cart_bubbler":
      return "bubbler puff";
    case "edible":
      return "edible";
    case "drink":
      return "drink";
    default: {
      const custom = settings?.custom_methods?.find((m) => m.id === method);
      return custom ? custom.label.toLowerCase() : "hit";
    }
  }
}

function showNotification(body) {
  if (Notification.isSupported()) {
    new Notification({ title: "TerpJar", body, silent: true }).show();
  }
}

function scheduleTrayRefresh() {
  if (trayRefreshPending || isQuitting || !tray || !db) return;
  trayRefreshPending = true;
  setImmediate(() => {
    trayRefreshPending = false;
    if (isQuitting || !tray || !db) return;
    refreshTrayMenu();
  });
}

function emitSyncAndRefreshTray(excludeSender = null) {
  if (remoteServer) remoteServer.broadcastSync();
  if (
    mainWindow &&
    !mainWindow.isDestroyed() &&
    (!excludeSender || mainWindow.webContents !== excludeSender)
  ) {
    mainWindow.webContents.send("terpjar:sync");
  }
  scheduleTrayRefresh();
}

function triggerQuickHit(fromHotkeyOrTray) {
  try {
    const { hit, batch, pools } = db.logHit({ count: 1 });
    emitSyncAndRefreshTray();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("terpjar:quick-hit", hit);
    }
    if (fromHotkeyOrTray) {
      const settings = db.getSettings();
      if (settings.toast_on_hotkey) {
        const remLabel =
          hit.category === "flower" && pools?.flower
            ? `${pools.flower.remaining_amount.toFixed(2)}g`
            : hit.category === "concentrate" && pools?.concentrate
              ? `${pools.concentrate.remaining_amount.toFixed(2)}g`
              : batch
                ? formatRemainingShort(batch)
                : "";
        showNotification(
          `Logged 1 ${methodVerb(hit.method, settings)} · ${hit.strain_name}${remLabel ? ` · ~${remLabel} left` : ""}`,
        );
      }
    }
  } catch (err) {
    if (fromHotkeyOrTray) showNotification(err.message);
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  revealWindow(mainWindow);
}

/**
 * The hub starts us with a hidden-window flag (windowsHide), and Windows then
 * swallows the process's first ShowWindow call. Asking twice makes the first
 * tray click actually open the window.
 */
function revealWindow(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  if (!win.isVisible()) win.show();
  win.focus();
}

function refreshTrayMenu() {
  if (!tray || !db) return;
  const activeBatches = db.getTrayActiveBatches(12);
  const pools = db.getPools();
  const pinned = activeBatches.find((b) => b.is_pinned) || activeBatches[0] || null;

  let quickLabel = "+1 Bong Rip · Flower Stash";
  let tooltip = "TerpJar · Ready";
  if (pools.flower.remaining_amount > 0 || pools.flower.active_batch_count > 0) {
    const rem = `${pools.flower.remaining_amount.toFixed(2)}g`;
    quickLabel = `+1 bong rip · Flower Stash (${rem} left)`;
    tooltip = `TerpJar · Flower Stash (${rem} left)`;
  } else if (pools.concentrate.remaining_amount > 0 || pools.concentrate.active_batch_count > 0) {
    const rem = `${pools.concentrate.remaining_amount.toFixed(2)}g`;
    quickLabel = `+1 dab · Concentrate Stash (${rem} left)`;
    tooltip = `TerpJar · Concentrate Stash (${rem} left)`;
  } else if (pinned) {
    const rem = formatRemainingShort(pinned);
    const settings = db.getSettings();
    const catMethod =
      settings.methods_by_category?.[pinned.category]?.[0] || defaultMethodForCategory(pinned.category);
    const verb = methodVerb(catMethod, settings);
    const label = batchDisplayLabel(pinned);
    quickLabel = `+1 ${verb} · ${label} (${rem} left)`;
    tooltip = `TerpJar · ${label} (${rem} left)`;
  }

  const template = [
    {
      label: quickLabel,
      enabled: true,
      click: () => triggerQuickHit(true),
    },
  ];

  if (activeBatches.length > 0) {
    template.push({
      label: "Switch Active Jar",
      submenu: activeBatches.slice(0, 12).map((b) => ({
        label: `${b.is_pinned ? "● " : "   "}${batchDisplayLabel(b)} (${
          b.category === "flower" || b.category === "concentrate"
            ? `${b.initial_amount}g`
            : formatRemainingShort(b)
        })`,
        click: () => {
          const updated = db.pinBatch(b.id);
          emitSyncAndRefreshTray();
          showNotification(`Active jar switched to ${batchDisplayLabel(updated)}`);
        },
      })),
    });
  }

  template.push(
    { type: "separator" },
    { label: "Open TerpJar", click: () => showMainWindow() },
    { type: "separator" },
    {
      label: "Quit TerpJar",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  );

  tray.setToolTip(tooltip);
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function registerUserHotkey(hotkeyStr) {
  globalShortcut.unregisterAll();
  const trimmed = String(hotkeyStr || "").trim();
  if (!trimmed) return;
  const accelerator = trimmed.replace(/\bCtrl\b/gi, "CommandOrControl");
  const ok = globalShortcut.register(accelerator, () => triggerQuickHit(true));
  if (!ok) {
    throw new Error(`Could not register global hotkey "${trimmed}". It may be in use by another app.`);
  }
}

function isAllowedPhotoInitiator(initiatorOrigin) {
  if (initiatorOrigin == null || initiatorOrigin === "") return true;
  if (typeof initiatorOrigin !== "string") return false;
  const devUrl = getValidatedDevUrl();
  if (devUrl) {
    try {
      if (initiatorOrigin === new URL(devUrl).origin) return true;
    } catch {
      // ignore
    }
  }
  // Production loads from file:///.../dist/index.html, whose origin serializes as "null" (or "file://...")
  return initiatorOrigin === "null" || initiatorOrigin.startsWith("file://");
}

function configureSessionSecurity() {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });

  const devUrl = getValidatedDevUrl();
  const csp = devUrl
    ? "default-src 'self' http://127.0.0.1:* http://localhost:*; script-src 'self' 'unsafe-inline' http://127.0.0.1:* http://localhost:*; img-src 'self' terpjar-photo: data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*; font-src 'self' data:; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'"
    : "default-src 'self'; img-src 'self' terpjar-photo: data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self' data:; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'";

  session.defaultSession.protocol.handle("terpjar-photo", async (request) => {
    const method = (request.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { "X-Content-Type-Options": "nosniff" },
      });
    }

    if (
      "initiatorOrigin" in request &&
      request.initiatorOrigin !== undefined &&
      !isAllowedPhotoInitiator(request.initiatorOrigin)
    ) {
      return new Response("Forbidden", {
        status: 403,
        headers: { "X-Content-Type-Options": "nosniff" },
      });
    }

    try {
      const parsed = new URL(request.url);
      if (parsed.hostname !== "local") {
        throw new Error("Invalid photo host.");
      }
      const match = parsed.pathname.match(/^\/(thumb|full)\/([^/]+)$/);
      if (!match) {
        throw new Error("Invalid photo path.");
      }
      const variant = match[1];
      const filename = decodeURIComponent(match[2]);
      const { bytes, mime, isThumb } =
        variant === "thumb"
          ? await photos.readThumbBytesAsync(filename)
          : { ...(await photos.readBytesAsync(filename)), isThumb: true };

      const body =
        method === "HEAD"
          ? null
          : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return new Response(body, {
        status: 200,
        headers: {
          "Content-Type": mime,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": variant === "thumb" && !isThumb ? "no-store" : "private, max-age=86400",
        },
      });
    } catch {
      return new Response("Not found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  });

  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        `http://127.0.0.1:${TERPJAR_LOCAL_PORT}/*`,
        `http://localhost:${TERPJAR_LOCAL_PORT}/*`,
      ],
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      if (remoteServer?.kit) {
        requestHeaders["X-TS-Desktop-Token"] = remoteServer.kit.getDesktopToken();
      }
      callback({ requestHeaders });
    },
  );

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });
}

function createMainWindow() {
  // Start at three quarters of the screen, and at least roomy enough for the side-by-side
  // layouts (Terpenes clock + card), but never larger than the screen it opens on.
  const area = screen.getPrimaryDisplay().workAreaSize;
  const startSize = (full, roomy, floor) =>
    Math.max(floor, Math.min(full - 40, Math.max(roomy, Math.round(full * 0.75))));
  const bg = db?.getSettings()?.theme === "light" ? "#f6f6f3" : "#0e0e0e";
  mainWindow = new BrowserWindow({
    width: startSize(area.width, 1500, 980),
    height: startSize(area.height, 960, 660),
    // Floor for the desktop layout; below this the rail + two-column views get cramped.
    // The UI itself also adapts to the content width (CSS container queries).
    minWidth: 980,
    minHeight: 660,
    title: "TerpJar",
    show: false,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: true,
    backgroundColor: bg,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  });

  // Block navigation away from the trusted app bundle (e.g., dropped HTML files or external links)
  mainWindow.webContents.on("will-navigate", (e, url) => {
    if (!isAllowedAppUrl(url)) {
      e.preventDefault();
    }
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-attach-webview", (e) => {
    e.preventDefault();
  });

  // Run from the project folder (by hand or by the Hub), the app shares its taskbar
  // identity with any installed copy, and Windows then draws the installed copy's
  // icon. Give this window its own identity so the taskbar uses the icon above.
  if (process.platform === "win32" && !app.isPackaged && fs.existsSync(ICON_PATH)) {
    mainWindow.setAppDetails({
      appId: "com.terpjar.desktop.dev",
      appIconPath: ICON_PATH,
      appIconIndex: 0,
    });
  }

  const devUrl = getValidatedDevUrl();
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadURL(DIST_INDEX_URL);
  }

  const win = mainWindow;
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) revealWindow(win);
  });

  mainWindow.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function ensureRemoteServer() {
  if (!remoteServer) {
    remoteServer = new LocalRemoteServer({
      db,
      photos,
      staticDir: DIST_DIR,
      localPort: TERPJAR_LOCAL_PORT,
      httpsPort: TERPJAR_HTTPS_PORT,
      isDesktopWindowOpen: () =>
        Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
      onShutdown: () => {
        isQuitting = true;
        app.quit();
      },
      exitProcessOnShutdown: false,
      onChange: () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("terpjar:sync");
        }
        scheduleTrayRefresh();
      },
    });
  }
  return remoteServer;
}

function registerIpc() {
  handleIpc("cmd_bootstrap", (_e, opts) => (opts?.lean ? db.bootstrapWire() : db.bootstrap()));

  handleIpc("cmd_log_hit", (event, input) => {
    const out = db.logHit(input);
    emitSyncAndRefreshTray(event.sender);
    return out;
  });

  handleIpc("cmd_delete_hit", (event, hitId) => {
    db.deleteHit(hitId);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_create_batch", (event, input) => {
    const b = db.createBatch(input);
    emitSyncAndRefreshTray(event.sender);
    return b;
  });

  handleIpc("cmd_update_batch", (event, input) => {
    const prev = input && typeof input.id === "string" ? db.getBatch(input.id) : null;
    const prevPhotos = prev ? prev.photos : [];
    const b = db.updateBatch(input);
    const removed = prevPhotos.filter((p) => !b.photos.includes(p));
    deleteOrphanPhotos(db, photos, removed);
    emitSyncAndRefreshTray(event.sender);
    return b;
  });

  handleIpc("cmd_delete_batch", (event, batchId) => {
    const removed = db.deleteBatch(batchId);
    for (const p of removed) photos.delete(p);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_pin_batch", (event, batchId) => {
    const b = db.pinBatch(batchId);
    emitSyncAndRefreshTray(event.sender);
    return b;
  });

  handleIpc("cmd_mark_batch_empty", (event, batchId) => {
    const res = db.markBatchEmpty(batchId);
    emitSyncAndRefreshTray(event.sender);
    return res;
  });

  handleIpc("cmd_apply_calibration", (event, method, newDose, unit = null) => {
    const s = db.applyCalibration(method, newDose, unit);
    emitSyncAndRefreshTray(event.sender);
    return s;
  });

  handleIpc("cmd_set_pool_total", (event, category, remainingAmount) => {
    const pools = db.setPoolTotal(category, remainingAmount);
    emitSyncAndRefreshTray(event.sender);
    return pools;
  });

  handleIpc("cmd_upsert_review", (event, input) => {
    const r = db.upsertReview(input);
    emitSyncAndRefreshTray(event.sender);
    return r;
  });

  handleIpc("cmd_delete_review", (event, reviewId) => {
    db.deleteReview(reviewId);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_add_checkin", (event, input) => {
    const c = db.addCheckin(input);
    emitSyncAndRefreshTray(event.sender);
    return c;
  });

  handleIpc("cmd_update_checkin", (event, checkinId, input) => {
    const c = db.updateCheckin(checkinId, input);
    emitSyncAndRefreshTray(event.sender);
    return c;
  });

  handleIpc("cmd_delete_checkin", (event, checkinId) => {
    db.deleteCheckin(checkinId);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_save_terpene", (event, input) => {
    const t = db.saveTerpene(input);
    emitSyncAndRefreshTray(event.sender);
    return t;
  });

  handleIpc("cmd_delete_terpene", (event, name) => {
    db.deleteTerpene(name);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_save_terpene_layout", (event, input) => {
    const layout = db.saveTerpeneLayout(input);
    emitSyncAndRefreshTray(event.sender);
    return layout;
  });

  handleIpc("cmd_save_smell_word", (event, input) => {
    const w = db.saveSmellWord(input);
    emitSyncAndRefreshTray(event.sender);
    return w;
  });

  handleIpc("cmd_delete_smell_word", (event, name) => {
    db.deleteSmellWord(name);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_reset_smell_words", (event) => {
    db.resetSmellWords();
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_update_strain", (event, id, name, strainType, lineage, notes, sativaPct) => {
    const s = db.updateStrain(id, name, strainType, lineage, notes, sativaPct);
    emitSyncAndRefreshTray(event.sender);
    return s;
  });

  handleIpc("cmd_save_strain_review", (event, strainId, review) => {
    const r = db.saveStrainReview(strainId, review);
    emitSyncAndRefreshTray(event.sender);
    return r;
  });

  handleIpc("cmd_merge_strains", (event, sourceId, targetId) => {
    const s = db.mergeStrains(sourceId, targetId);
    emitSyncAndRefreshTray(event.sender);
    return s;
  });

  handleIpc("cmd_delete_strain", (event, strainId) => {
    db.deleteStrain(strainId);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_add_note", (event, input) => {
    const n = db.addNote(input);
    emitSyncAndRefreshTray(event.sender);
    return n;
  });

  handleIpc("cmd_update_note", (event, noteId, body, target = null) => {
    const n = db.updateNote(noteId, body, target);
    emitSyncAndRefreshTray(event.sender);
    return n;
  });

  handleIpc("cmd_delete_note", (event, noteId) => {
    db.deleteNote(noteId);
    emitSyncAndRefreshTray(event.sender);
  });

  handleIpc("cmd_save_photo", (_e, dataUrl, thumbDataUrl) => {
    if (typeof dataUrl !== "string" || dataUrl.length > MAX_IPC_PHOTO_URL_LEN) {
      throw new Error("Image payload too large.");
    }
    if (
      thumbDataUrl != null &&
      (typeof thumbDataUrl !== "string" || thumbDataUrl.length > MAX_IPC_THUMB_URL_LEN)
    ) {
      throw new Error("Thumbnail payload too large.");
    }
    return photos.saveDataUrl(dataUrl, thumbDataUrl ?? null);
  });
  handleIpc("cmd_get_photo_data_url", (_e, filename) => photos.readAsDataUrlAsync(filename));
  handleIpc("cmd_list_missing_thumbs", () => photos.listMissingThumbnails());
  handleIpc("cmd_save_photo_thumb", (_e, filename, thumbDataUrl) => {
    if (typeof filename !== "string") {
      throw new Error("Invalid photo filename.");
    }
    if (typeof thumbDataUrl !== "string" || thumbDataUrl.length > MAX_IPC_THUMB_URL_LEN) {
      throw new Error("Thumbnail payload too large.");
    }
    photos.saveThumbnail(filename, thumbDataUrl);
    return { ok: true };
  });
  handleIpc("cmd_delete_photo", (_e, filename) => {
    if (typeof filename === "string") {
      deleteOrphanPhotos(db, photos, [filename]);
    }
    return { ok: true };
  });

  handleIpc("cmd_save_settings", (event, next) => {
    const prev = db.getSettings();
    if (prev.hotkey !== next?.hotkey) {
      try {
        registerUserHotkey(next?.hotkey);
      } catch (err) {
        // Registering clears the old shortcut first, so put it back before reporting
        try {
          registerUserHotkey(prev.hotkey);
        } catch {
          // the old one is gone too; nothing more to do
        }
        throw err;
      }
    }
    const saved = db.saveSettings(next);
    remoteServer?.syncAllowedUserFromSettings();
    emitSyncAndRefreshTray(event.sender);
    return saved;
  });

  handleIpc("cmd_export_json", () => db.exportJson());
  handleIpc("cmd_export_csv", () => db.exportCsv());
  handleIpc("cmd_import_json", (event, json) => {
    const msg = db.importJson(json);
    emitSyncAndRefreshTray(event.sender);
    return msg;
  });
  handleIpc("cmd_load_sample_data", (event) => {
    if (!fs.existsSync(SAMPLE_JSON_PATH)) {
      throw new Error("Sample data file (sample-data/terpjar-sample.json) was not found.");
    }
    const raw = fs.readFileSync(SAMPLE_JSON_PATH, "utf8");
    let jsonToImport = raw;
    try {
      const bundle = JSON.parse(raw);
      const exportedMs = Date.parse(bundle?.exported_at || "");
      const deltaMs = Number.isFinite(exportedMs) ? Date.now() - exportedMs : 0;
      if (Math.abs(deltaMs) > 12 * 3600 * 1000) {
        const deltaDays = Math.round(deltaMs / 86_400_000);
        const shiftYmd = (s) => {
          if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
          const d = new Date(`${s}T12:00:00`);
          if (Number.isNaN(d.getTime())) return s;
          d.setDate(d.getDate() + deltaDays);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        };
        const shiftIso = (s) => {
          if (typeof s !== "string" || !s) return s;
          const t = Date.parse(s);
          return Number.isFinite(t) ? new Date(t + deltaMs).toISOString() : s;
        };
        bundle.exported_at = new Date().toISOString();
        for (const st of bundle.strains ?? []) {
          st.created_at = shiftIso(st.created_at);
          if (st.review) st.review.updated_at = shiftIso(st.review.updated_at);
        }
        for (const b of bundle.batches ?? []) {
          b.purchase_date = shiftYmd(b.purchase_date);
          b.harvest_date = shiftYmd(b.harvest_date);
          b.created_at = shiftIso(b.created_at);
          if (b.review) {
            b.review.created_at = shiftIso(b.review.created_at);
            b.review.updated_at = shiftIso(b.review.updated_at);
          }
          for (const r of b.reviews ?? []) {
            r.created_at = shiftIso(r.created_at);
            r.updated_at = shiftIso(r.updated_at);
          }
          for (const c of b.checkins ?? []) {
            c.created_at = shiftIso(c.created_at);
            if (c.updated_at) c.updated_at = shiftIso(c.updated_at);
          }
        }
        for (const n of bundle.notes ?? []) {
          n.created_at = shiftIso(n.created_at);
          n.updated_at = shiftIso(n.updated_at);
        }
        for (const h of bundle.hits ?? []) h.logged_at = shiftIso(h.logged_at);
        jsonToImport = JSON.stringify(bundle);
      }
    } catch {
      jsonToImport = raw;
    }
    const msg = db.importJson(jsonToImport);
    emitSyncAndRefreshTray(event.sender);
    return msg;
  });
  handleIpc("cmd_clear_all_data", (event) => {
    const removed = db.clearAllData();
    for (const p of removed) photos.delete(p);
    emitSyncAndRefreshTray(event.sender);
    return { ok: true };
  });
  handleIpc("cmd_get_data_dir", () => dataDir);

  /** True when the Tailscale App Hub answers on its local port. */
  const isHubRunning = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${HUB_LOCAL_PORT}/api/_ts/health`, {
        signal: AbortSignal.timeout(1200),
      });
      if (!res.ok) return false;
      const body = await res.json();
      return body?.appId === "tailscale-hub";
    } catch {
      return false;
    }
  };

  const mapKitStatus = async () => {
    const srv = ensureRemoteServer();
    const kit = srv.kit;
    let st = null;
    let installed = true;
    let error = null;
    try {
      st = await kit.getStatus();
      error = st.error || null;
    } catch (err) {
      installed = err?.code !== "ERR_TAILSCALE_NOT_FOUND";
      error = err instanceof Error ? err.message : String(err);
    }
    const dnsName = st?.dnsName ?? null;
    const serveActive = Boolean(st?.portBoundToThisLocalPort);
    const directUrl =
      st?.httpsUrl || (dnsName ? `https://${dnsName}:${TERPJAR_HTTPS_PORT}` : null);
    const hubRunning = await isHubRunning();
    const hubRule = st?.serveRules?.[443];
    // The Hub's phone address is the PC's plain HTTPS name; a loopback URL is no use on a phone
    const learnedHubUrl = kit.getHubUrl();
    const hubUrl = /^https:/i.test(learnedHubUrl || "")
      ? learnedHubUrl
      : dnsName
        ? `https://${dnsName}`
        : null;
    return {
      installed,
      running: Boolean(st?.connected),
      backend_state: st?.backendState ?? null,
      tailscale_ip: st?.tailscaleIPs?.[0] ?? null,
      dns_name: dnsName,
      self_user_login: st?.selfUserLogin ?? null,
      serve_active: serveActive,
      serve_url: serveActive ? directUrl : null,
      direct_url: directUrl,
      port_conflict: st?.portConflictLocalPort != null,
      server_running: srv.isRunning(),
      local_port: srv.port ?? TERPJAR_LOCAL_PORT,
      hub_managed: Boolean(kit.hubManaged),
      hub_running: hubRunning,
      hub_serve_active: Boolean(hubRule && hubRule.localPort === HUB_LOCAL_PORT),
      hub_url: hubUrl,
      error: error || (!srv.isRunning() ? bootServerError : null),
    };
  };

  handleIpc("cmd_tailscale_status", async () => {
    return mapKitStatus();
  });

  handleIpc("cmd_set_tailscale_enabled", async (event, enabled) => {
    const srv = ensureRemoteServer();
    const settings = db.getSettings();
    if (enabled) {
      // The local server already runs on the port the Hub knows; only start it if it stopped
      if (!srv.isRunning()) {
        await srv.start(TERPJAR_LOCAL_PORT);
        bootServerError = null;
      }
      const info = await srv.kit.getStatus();
      if (!settings.tailscale_allowed_user && info.selfUserLogin) {
        settings.tailscale_allowed_user = info.selfUserLogin;
      }
      await srv.kit.enableTailscaleServe();
      settings.tailscale_enabled = true;
      db.saveSettings(settings);
      srv.syncAllowedUserFromSettings();
    } else {
      await srv.kit.disableTailscaleServe();
      settings.tailscale_enabled = false;
      db.saveSettings(settings);
    }
    emitSyncAndRefreshTray(event.sender);
    return mapKitStatus();
  });

  handleIpc("cmd_create_pairing_ticket", async () => {
    const srv = ensureRemoteServer();
    const st = await srv.kit.getStatus();
    const pair = srv.kit.generatePairingCode();
    const baseUrl =
      st.httpsUrl ||
      (st.dnsName ? `https://${st.dnsName}:${TERPJAR_HTTPS_PORT}` : null);
    const pairUrl = baseUrl
      ? `${baseUrl.replace(/\/+$/, "")}/#pair=${encodeURIComponent(pair.code)}`
      : null;
    const svg = pairUrl
      ? renderQrSvg(pairUrl, { sizePx: 220, quietZone: 2, darkColor: "#111111", lightColor: "#ffffff" })
      : null;
    const qr_data_url = svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
    return {
      code: pair.code,
      expires_at: new Date(pair.expiresAt).toISOString(),
      pair_url: pairUrl,
      qr_data_url,
    };
  });

  handleIpc("cmd_list_paired_devices", () =>
    ensureRemoteServer()
      .kit.listSessions()
      .map((s) => ({
        id: s.id,
        label: s.deviceLabel || "Paired Device",
        user_agent: s.userAgent || "",
        tailscale_user: s.userLogin || null,
        created_at: new Date(s.createdAt).toISOString(),
        last_seen_at: new Date(s.lastSeenAt).toISOString(),
      })),
  );
  handleIpc("cmd_revoke_device", (_e, id) => {
    const srv = ensureRemoteServer();
    srv.kit.revokeSession(id);
    srv.disconnectDevice(id);
  });
  handleIpc("cmd_revoke_all_devices", () => {
    const srv = ensureRemoteServer();
    srv.kit.revokeAllSessions();
    srv.disconnectAll();
  });
}

if (gotLock) {
  app.on("second-instance", () => showMainWindow());

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.terpjar.desktop");
    dataDir = resolveLocalAppDataDir();
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });

    const startHidden = process.argv.includes("--hub-tray");

    db = new TerpDatabase(path.join(dataDir, "terpjar.db"));
    photos = new PhotoStore(dataDir);

    configureSessionSecurity();
    registerIpc();

    if (!startHidden) {
      createMainWindow();
    }

    setImmediate(() => {
      if (isQuitting || !db) return;
      const trayIcon = fs.existsSync(TRAY_PNG_PATH)
        ? nativeImage.createFromPath(TRAY_PNG_PATH)
        : nativeImage.createEmpty();
      tray = new Tray(trayIcon);
      tray.on("click", () => showMainWindow());
      refreshTrayMenu();

      const settings = db.getSettings();
      try {
        registerUserHotkey(settings.hotkey);
      } catch {
        // ignore if another app holds the default hotkey
      }
    });

    const startServerAndSync = async () => {
      if (isQuitting || !db) return;
      try {
        const srv = ensureRemoteServer();
        if (!srv.isRunning()) {
          await srv.start(TERPJAR_LOCAL_PORT);
        }
        bootServerError = null;
        const settings = db.getSettings();
        // Started by the Hub, the Hub opens and closes the private address itself
        if (settings.tailscale_enabled && !srv.kit.hubManaged) {
          await srv.kit.enableTailscaleServe().catch(() => {});
        }
      } catch (err) {
        bootServerError = err instanceof Error ? err.message : String(err);
      }
    };

    if (startHidden) {
      await startServerAndSync();
    } else {
      setTimeout(() => {
        void startServerAndSync();
      }, 1200);
    }

    setTimeout(() => {
      if (!isQuitting && db && photos) {
        deleteOrphanPhotos(db, photos, photos.listAllFilenames());
      }
    }, 4000).unref?.();
  });
}

let shutdownDone = false;
app.on("before-quit", (e) => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (shutdownDone) return;
  if (remoteServer) {
    e.preventDefault();
    const srv = remoteServer;
    remoteServer = null;
    srv
      .stop()
      .catch(() => {})
      .finally(() => {
        shutdownDone = true;
        if (db) {
          db.close();
          db = null;
        }
        app.quit();
      });
    return;
  }
  shutdownDone = true;
  if (db) {
    db.close();
    db = null;
  }
});
