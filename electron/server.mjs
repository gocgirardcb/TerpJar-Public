import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import {
  createTailscaleAppKit,
  formatClearSessionSetCookie,
  wrapHttpHandler,
} from "tailscale-app-kit";
import { NotFoundError, ValidationError } from "./db.mjs";

export const TERPJAR_LOCAL_PORT = 47830;
export const TERPJAR_HTTPS_PORT = 8445;

/** Version reported on the health endpoint; read from package.json so releases cannot drift. */
function readAppVersion() {
  try {
    const pkgUrl = new URL("../package.json", import.meta.url);
    const version = JSON.parse(fs.readFileSync(pkgUrl, "utf8"))?.version;
    if (typeof version === "string" && version.trim()) return version.trim();
  } catch {
    // fall through to the placeholder
  }
  return "0.0.0";
}
const APP_VERSION = readAppVersion();

const MAX_JSON_BODY = 18 * 1024 * 1024; // 18 MB for base64 photos (matches MAX_PHOTO_BYTES = 12 MB)
const MAX_SSE_PER_DEVICE = 5;
const MAX_SSE_TOTAL = 20;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".woff2": "font/woff2",
};

function isHttpsRequest(req) {
  const proto = req.headers["x-forwarded-proto"];
  return typeof proto === "string" && proto.toLowerCase() === "https";
}

function setSecurityHeaders(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self' data:; object-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
  );
  if (isHttpsRequest(req)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
}

function sendJson(req, res, status, data, extraHeaders = {}) {
  if (res.writableEnded || res.destroyed) return;
  setSecurityHeaders(req, res);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(status === 413 ? { Connection: "close" } : {}),
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let exceeded = false;

    req.on("data", (chunk) => {
      if (exceeded) return;
      total += chunk.length;
      if (total > MAX_JSON_BODY) {
        exceeded = true;
        chunks.length = 0;
        req.resume();
        reject(new ValidationError("Payload too large.", 413));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (exceeded) return;
      if (chunks.length === 0) return resolve({});
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return reject(new ValidationError("Invalid JSON body.", 400));
      }
      // Handlers read fields straight off the body; `null`, numbers and strings
      // would throw there and surface as a 500 instead of a clean 400.
      if (parsed === null || typeof parsed !== "object") {
        return reject(new ValidationError("JSON body must be an object.", 400));
      }
      resolve(parsed);
    });
    req.on("error", () => {
      if (!exceeded) reject(new ValidationError("Request stream error.", 400));
    });
  });
}

export class LocalRemoteServer {
  constructor({
    db,
    photos,
    staticDir,
    onChange,
    onRequestHeaders = null,
    kit = null,
    localPort = TERPJAR_LOCAL_PORT,
    httpsPort = TERPJAR_HTTPS_PORT,
    stateDir,
    dnsName = null,
    allowedUsers,
    tailscaleRunner,
    isDesktopWindowOpen,
    onShutdown,
    exitProcessOnShutdown = false,
  }) {
    this.db = db;
    this.photos = photos;
    this.staticDir = path.resolve(staticDir);
    this.realStaticDir = fs.existsSync(this.staticDir)
      ? fs.realpathSync(this.staticDir)
      : this.staticDir;
    this.onChange = onChange || (() => {});
    this.onRequestHeaders = onRequestHeaders;
    this.server = null;
    this.port = null;
    this.sseClientsByDevice = new Map();

    this._kitOptions = {
      appId: "terpjar",
      appName: "TerpJar",
      version: APP_VERSION,
      localPort,
      httpsPort,
      stateDir,
      dnsName,
      allowedUsers,
      tailscaleRunner,
      isDesktopWindowOpen,
      onShutdown,
      exitProcessOnShutdown,
    };

    if (kit) {
      this.kit = kit;
      this._ownsKit = false;
    } else {
      this.kit = createTailscaleAppKit(this._kitOptions);
      this._ownsKit = true;
    }

    this.syncAllowedUserFromSettings();
  }

  syncAllowedUserFromSettings() {
    if (!this.db || !this.kit) return;
    const allowed = this.db.getSettings()?.tailscale_allowed_user?.trim();
    if (allowed) {
      this.kit.authStore.setAllowedUsers([allowed]);
      this._lockedFromSettings = true;
      for (const s of this.kit.listSessions()) {
        if (s.userLogin && s.userLogin.toLowerCase() !== allowed.toLowerCase()) {
          this.kit.revokeSession(s.id);
          this.disconnectDevice(s.id);
        }
      }
    } else if (this._lockedFromSettings) {
      // The lock was cleared. An empty list is not "anyone": the kit refills it
      // with this PC's own login the next time it reads Tailscale's status.
      this.kit.authStore.setAllowedUsers([]);
      this._lockedFromSettings = false;
    }
  }

  isRunning() {
    return this.server !== null;
  }

  totalSseClients() {
    let total = 0;
    for (const set of this.sseClientsByDevice.values()) total += set.size;
    return total;
  }

  broadcastSync() {
    for (const [deviceId, set] of this.sseClientsByDevice.entries()) {
      for (const client of [...set]) {
        try {
          client.res.write("data: sync\n\n");
        } catch {
          clearInterval(client.ping);
          set.delete(client);
        }
      }
      if (set.size === 0) this.sseClientsByDevice.delete(deviceId);
    }
  }

  disconnectDevice(deviceId) {
    const set = this.sseClientsByDevice.get(deviceId);
    if (!set) return;
    for (const client of set) {
      clearInterval(client.ping);
      try {
        client.res.end();
      } catch {
        // ignore
      }
    }
    this.sseClientsByDevice.delete(deviceId);
  }

  disconnectAll() {
    for (const deviceId of [...this.sseClientsByDevice.keys()]) {
      this.disconnectDevice(deviceId);
    }
  }

  verifyCsrf(req, res) {
    if (req.headers["x-terpjar-client"] !== "1") {
      sendJson(req, res, 403, { error: "Missing client header." });
      return false;
    }
    return true;
  }

  async handleRequest(req, res) {
    try {
      if (!this.server || !this.db) {
        return sendJson(req, res, 503, { error: "Server shutting down." });
      }
      this.onRequestHeaders?.({ ...req.headers }, req.url || "/");

      const auth = this.kit.getRequestAuth(req);
      if (!auth?.authenticated) {
        return sendJson(req, res, 401, { error: "Device not paired." });
      }

      let urlObj;
      try {
        urlObj = new URL(req.url || "/", `http://${req.headers.host || `127.0.0.1:${this.port ?? this.kit.localPort}`}`);
      } catch {
        return sendJson(req, res, 400, { error: "Malformed request URL." });
      }

      const pathname = urlObj.pathname;
      const method = (req.method || "GET").toUpperCase();

      // --- Auth status & logout bridged to tailscale-app-kit ---
      if (pathname === "/api/auth/logout" && method === "POST") {
        if (!this.verifyCsrf(req, res)) return;
        if (auth.sessionId) {
          this.kit.revokeSession(auth.sessionId);
          this.disconnectDevice(auth.sessionId);
        }
        return sendJson(
          req,
          res,
          200,
          { ok: true },
          {
            "Set-Cookie": formatClearSessionSetCookie(
              this.kit.appId,
              Boolean(auth.isProxiedHttps),
            ),
          },
        );
      }

      if (pathname === "/api/auth/status" && method === "GET") {
        return sendJson(req, res, 200, {
          paired: true,
          device: {
            id: auth.sessionId || "desktop",
            label: auth.source === "desktop" ? "Desktop" : "Paired Device",
            tailscale_user: auth.userLogin,
          },
          tailscale_user: auth.userLogin,
        });
      }

      // --- Authenticated API endpoints ---
      if (pathname.startsWith("/api/")) {
        if (pathname === "/api/events" && method === "GET") {
          const deviceKey = auth.sessionId || "desktop";
          const devSet = this.sseClientsByDevice.get(deviceKey) || new Set();
          if (devSet.size >= MAX_SSE_PER_DEVICE || this.totalSseClients() >= MAX_SSE_TOTAL) {
            return sendJson(req, res, 429, { error: "Too many live sync connections." });
          }

          setSecurityHeaders(req, res);
          res.writeHead(200, {
            "Content-Type": "text/event-stream",
            "Cache-Control": "no-cache",
            Connection: "keep-alive",
          });
          res.write(": connected\n\n");

          const client = { res, ping: null };
          client.ping = setInterval(() => {
            try {
              res.write(": ping\n\n");
            } catch {
              clearInterval(client.ping);
              devSet.delete(client);
              if (devSet.size === 0 && this.sseClientsByDevice.get(deviceKey) === devSet) {
                this.sseClientsByDevice.delete(deviceKey);
              }
            }
          }, 25000);

          devSet.add(client);
          this.sseClientsByDevice.set(deviceKey, devSet);

          req.on("close", () => {
            clearInterval(client.ping);
            devSet.delete(client);
            if (devSet.size === 0 && this.sseClientsByDevice.get(deviceKey) === devSet) {
              this.sseClientsByDevice.delete(deviceKey);
            }
          });
          return;
        }

        if (pathname === "/api/bootstrap" && method === "GET") {
          return sendJson(req, res, 200, this.db.bootstrap());
        }

        if (pathname.startsWith("/api/photos/") && method === "GET") {
          const filename = decodeURIComponent(pathname.slice("/api/photos/".length));
          const wantThumb = urlObj.searchParams.get("thumb") === "1";
          try {
            const { bytes, mime, isThumb } = wantThumb
              ? await this.photos.readThumbBytesAsync(filename)
              : { ...(await this.photos.readBytesAsync(filename)), isThumb: true };
            setSecurityHeaders(req, res);
            res.writeHead(200, {
              "Content-Type": mime,
              "Cache-Control": wantThumb && !isThumb ? "no-store" : "private, max-age=86400",
            });
            res.end(bytes);
          } catch {
            setSecurityHeaders(req, res);
            res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
            res.end("Not found");
          }
          return;
        }

        // All mutating API routes enforce CSRF verification
        if (!this.verifyCsrf(req, res)) return;

        if (pathname === "/api/hits" && method === "POST") {
          const body = await readJsonBody(req);
          const out = this.db.logHit(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, out);
        }

        if (pathname.startsWith("/api/hits/") && method === "DELETE") {
          const id = decodeURIComponent(pathname.slice("/api/hits/".length));
          this.db.deleteHit(id);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/batches" && method === "POST") {
          const body = await readJsonBody(req);
          const batch = this.db.createBatch(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, batch);
        }

        if (pathname === "/api/batches" && method === "PUT") {
          const body = await readJsonBody(req);
          const prev = body && typeof body.id === "string" ? this.db.getBatch(body.id) : null;
          const prevPhotos = prev ? prev.photos : [];
          const batch = this.db.updateBatch(body);
          const removed = prevPhotos.filter((p) => !batch.photos.includes(p));
          for (const orphan of this.db.getUnreferencedPhotos(removed)) {
            this.photos.delete(orphan);
          }
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, batch);
        }

        if (pathname.startsWith("/api/batches/") && method === "DELETE") {
          const id = decodeURIComponent(pathname.slice("/api/batches/".length));
          const removedPhotos = this.db.deleteBatch(id);
          for (const p of removedPhotos) this.photos.delete(p);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        const pinMatch = pathname.match(/^\/api\/batches\/([^/]+)\/pin$/);
        if (pinMatch && method === "POST") {
          const batch = this.db.pinBatch(decodeURIComponent(pinMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, batch);
        }

        const emptyMatch = pathname.match(/^\/api\/batches\/([^/]+)\/empty$/);
        if (emptyMatch && method === "POST") {
          const result = this.db.markBatchEmpty(decodeURIComponent(emptyMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, result);
        }

        if (pathname === "/api/calibrate" && method === "POST") {
          const body = await readJsonBody(req);
          const settings = this.db.applyCalibration(body.method, body.new_dose, body.unit ?? null);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, settings);
        }

        const poolMatch = pathname.match(/^\/api\/pools\/([^/]+)$/);
        if (poolMatch && method === "PUT") {
          const body = await readJsonBody(req);
          const pools = this.db.setPoolTotal(
            decodeURIComponent(poolMatch[1]),
            body.remaining_amount,
          );
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, pools);
        }

        if (pathname === "/api/reviews" && method === "POST") {
          const body = await readJsonBody(req);
          const review = this.db.upsertReview(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, review);
        }
        const reviewMatch = pathname.match(/^\/api\/reviews\/([^/]+)$/);
        if (reviewMatch && method === "DELETE") {
          this.db.deleteReview(decodeURIComponent(reviewMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/checkins" && method === "POST") {
          const body = await readJsonBody(req);
          const checkin = this.db.addCheckin(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, checkin);
        }
        const checkinMatch = pathname.match(/^\/api\/checkins\/([^/]+)$/);
        if (checkinMatch && method === "PUT") {
          const body = await readJsonBody(req);
          const checkin = this.db.updateCheckin(decodeURIComponent(checkinMatch[1]), body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, checkin);
        }
        if (checkinMatch && method === "DELETE") {
          this.db.deleteCheckin(decodeURIComponent(checkinMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/terpenes" && method === "PUT") {
          const body = await readJsonBody(req);
          const terpene = this.db.saveTerpene(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, terpene);
        }
        if (pathname === "/api/terpene-layout" && method === "PUT") {
          const body = await readJsonBody(req);
          // { layout: null } puts the default families and spokes back
          const layout = this.db.saveTerpeneLayout(body && "layout" in body ? body.layout : body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { layout });
        }
        const terpeneMatch = pathname.match(/^\/api\/terpenes\/([^/]+)$/);
        if (terpeneMatch && method === "DELETE") {
          this.db.deleteTerpene(decodeURIComponent(terpeneMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/smell-words" && method === "PUT") {
          const body = await readJsonBody(req);
          const word = this.db.saveSmellWord(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, word);
        }
        if (pathname === "/api/smell-words/reset" && method === "POST") {
          this.db.resetSmellWords();
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }
        if (pathname.startsWith("/api/smell-words/") && method === "DELETE") {
          let name;
          try {
            name = decodeURIComponent(pathname.slice("/api/smell-words/".length));
          } catch {
            return sendJson(req, res, 400, { error: "Invalid smell word name." });
          }
          this.db.deleteSmellWord(name);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/strains" && method === "PUT") {
          const body = await readJsonBody(req);
          const strain = this.db.updateStrain(
            body.id,
            body.name,
            body.strain_type,
            body.lineage,
            body.notes,
            body.sativa_pct,
          );
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, strain);
        }

        if (pathname === "/api/strains/review" && method === "PUT") {
          const body = await readJsonBody(req);
          const review = this.db.saveStrainReview(body.strain_id, body.review ?? null);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { review });
        }

        if (pathname === "/api/strains/merge" && method === "POST") {
          const body = await readJsonBody(req);
          const strain = this.db.mergeStrains(body.source_id, body.target_id);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, strain);
        }

        const strainDelMatch = pathname.match(/^\/api\/strains\/([^/]+)$/);
        if (strainDelMatch && method === "DELETE") {
          this.db.deleteStrain(decodeURIComponent(strainDelMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/notes" && method === "POST") {
          const body = await readJsonBody(req);
          const note = this.db.addNote(body);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, note);
        }

        const noteMatch = pathname.match(/^\/api\/notes\/([^/]+)$/);
        if (noteMatch && method === "PUT") {
          const body = await readJsonBody(req);
          const hasTarget =
            body && (body.strain_id !== undefined || body.batch_id !== undefined);
          const target = hasTarget
            ? { strain_id: body.strain_id ?? null, batch_id: body.batch_id ?? null }
            : null;
          const note = this.db.updateNote(decodeURIComponent(noteMatch[1]), body.body, target);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, note);
        }
        if (noteMatch && method === "DELETE") {
          this.db.deleteNote(decodeURIComponent(noteMatch[1]));
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/photos" && method === "POST") {
          const body = await readJsonBody(req);
          try {
            const filename = this.photos.saveDataUrl(body.data_url, body.thumb_data_url ?? null);
            return sendJson(req, res, 200, { filename });
          } catch (err) {
            throw new ValidationError(err?.message || "Invalid photo payload.", 400);
          }
        }

        if (pathname.startsWith("/api/photos/") && method === "DELETE") {
          const filename = decodeURIComponent(pathname.slice("/api/photos/".length));
          for (const orphan of this.db.getUnreferencedPhotos([filename])) {
            this.photos.delete(orphan);
          }
          return sendJson(req, res, 200, { ok: true });
        }

        if (pathname === "/api/settings" && method === "PUT") {
          const incoming = await readJsonBody(req);
          if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
            throw new ValidationError("Invalid settings payload.");
          }
          // Remote phone browsers can ONLY alter safe display, taxonomy & default dose settings
          const current = this.db.getSettings();
          const filtered = {
            ...current,
            theme: incoming.theme,
            currency_symbol: incoming.currency_symbol,
            default_doses: incoming.default_doses,
            ...(incoming.custom_methods !== undefined ? { custom_methods: incoming.custom_methods } : {}),
            ...(incoming.methods_by_category !== undefined
              ? { methods_by_category: incoming.methods_by_category }
              : {}),
            ...(incoming.concentrate_kinds !== undefined
              ? { concentrate_kinds: incoming.concentrate_kinds }
              : {}),
            ...(incoming.ingestible_kinds !== undefined
              ? { ingestible_kinds: incoming.ingestible_kinds }
              : {}),
            ...(incoming.condition_tags_by_category !== undefined
              ? { condition_tags_by_category: incoming.condition_tags_by_category }
              : {}),
            ...(incoming.mix_presets !== undefined ? { mix_presets: incoming.mix_presets } : {}),
            ...(incoming.buy_defaults !== undefined ? { buy_defaults: incoming.buy_defaults } : {}),
          };
          const saved = this.db.saveSettings(filtered);
          this.broadcastSync();
          this.onChange();
          return sendJson(req, res, 200, saved);
        }

        return sendJson(req, res, 404, { error: "Unknown API route." });
      }

      // --- Static PWA SPA Serving (async, non-blocking) ---
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      if (rel.includes("..") || rel.includes("\\") || rel.includes("\0")) {
        setSecurityHeaders(req, res);
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Bad request");
        return;
      }

      const candidate = path.resolve(this.staticDir, rel);
      const safeDirPrefix = this.realStaticDir.endsWith(path.sep)
        ? this.realStaticDir
        : this.realStaticDir + path.sep;

      let target = path.join(this.staticDir, "index.html");
      try {
        const realCandidate = await fsp.realpath(candidate);
        const cmpCandidate =
          process.platform === "win32" ? realCandidate.toLowerCase() : realCandidate;
        const cmpPrefix =
          process.platform === "win32" ? safeDirPrefix.toLowerCase() : safeDirPrefix;
        if (cmpCandidate.startsWith(cmpPrefix)) {
          const st = await fsp.stat(realCandidate);
          if (st.isFile()) target = realCandidate;
        }
      } catch {
        // fallback to SPA index.html
      }

      let fileBytes;
      try {
        fileBytes = await fsp.readFile(target);
      } catch {
        setSecurityHeaders(req, res);
        res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("TerpJar frontend bundle not found. Run `npm run build`.");
        return;
      }

      const ext = path.extname(target).toLowerCase();
      setSecurityHeaders(req, res);
      res.writeHead(200, {
        "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      });
      res.end(fileBytes);
    } catch (err) {
      if (err instanceof ValidationError || err instanceof NotFoundError) {
        return sendJson(req, res, err.statusCode, { error: err.message });
      }
      if (err instanceof URIError) {
        return sendJson(req, res, 400, { error: "Malformed URL encoding." });
      }
      return sendJson(req, res, 500, { error: "Internal server error." });
    }
  }

  async start(port = this.kit.localPort) {
    if (this.server && this.port === port) return this.port;
    if (this.server) await this.stop();

    if (port !== this.kit.localPort && this._ownsKit) {
      this.kit.close();
      this._kitOptions.localPort = port;
      this.kit = createTailscaleAppKit(this._kitOptions);
      this.syncAllowedUserFromSettings();
    }

    const srv = http.createServer(
      wrapHttpHandler(this.kit, (req, res) => this.handleRequest(req, res)),
    );
    srv.headersTimeout = 15_000;
    srv.requestTimeout = 30_000;
    srv.keepAliveTimeout = 10_000;

    // STRICTLY bind to 127.0.0.1 via tailscale-app-kit — ZERO Wi-Fi/LAN exposure!
    const boundPort = await this.kit.listenLoopback(srv);
    this.server = srv;
    this.port = boundPort;
    return boundPort;
  }

  async stop() {
    this.disconnectAll();
    const srv = this.server;
    this.server = null;
    this.port = null;
    if (srv) {
      srv.closeIdleConnections?.();
      await new Promise((resolve) => srv.close(() => resolve()));
    }
    if (this._ownsKit && this.kit) {
      this.kit.close();
    }
  }
}
