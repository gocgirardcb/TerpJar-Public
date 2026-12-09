import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { TerpDatabase, canonicalTerpeneName } from "./db.mjs";
import { PhotoStore } from "./photos.mjs";
import { LocalRemoteServer } from "./server.mjs";
import { shiftSampleBundle } from "./sampleShift.mjs";

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "terpjar-test-"));
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      s.close((err) => (err ? reject(err) : resolve(port)));
    });
    s.on("error", reject);
  });
}

test("stash, multi-format hit logging, undo restore, calibration, and connoisseur analytics", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "test.db"));

  try {
    const batch = db.createBatch({
      strain_name: "GMO Cookies",
      strain_type: "indica",
      lineage: "Chemdog × Girl Scout Cookies",
      category: "flower",
      grower: "Craft Grow Co",
      dispensary: "Greenhouse",
      purchase_date: new Date().toISOString().slice(0, 10),
      harvest_date: "2026-11-10",
      batch_code: "GM-01",
      initial_amount: 3.5,
      unit: "g",
      pieces_total: null,
      price: 45,
      thc_pct: 28.1,
      cbd_pct: 0.1,
      cbg_pct: 1.2,
      total_terps_pct: 3.4,
      terpenes: [
        { name: "Caryophyllene", pct: 1.3 },
        { name: "Limonene", pct: 0.9 },
      ],
      photos: [],
      pin_active: true,
    });

    assert.equal(batch.is_pinned, true);
    assert.equal(batch.remaining_amount, 3.5);
    assert.equal(batch.cbg_pct, 1.2);
    assert.equal(batch.sativa_pct, null);

    // Hybrid strain stores sativa_pct (Indica/Sativa balance) & rejects out-of-range values
    const hybridBatch = db.createBatch({
      strain_name: "Blue Dream",
      strain_type: "hybrid",
      sativa_pct: 70,
      initial_amount: 3.5,
      unit: "g",
      thc_pct: 21.5,
      cbd_pct: 0.2,
      cbg_pct: 0.9,
      pin_active: false,
    });
    assert.equal(hybridBatch.strain_type, "hybrid");
    assert.equal(hybridBatch.sativa_pct, 70);
    assert.equal(hybridBatch.cbg_pct, 0.9);
    assert.throws(() =>
      db.createBatch({
        strain_name: "Invalid Split",
        strain_type: "hybrid",
        sativa_pct: 120,
        initial_amount: 3.5,
      }),
    );
    assert.throws(() =>
      db.createBatch({
        strain_name: "Invalid CBG",
        strain_type: "hybrid",
        cbg_pct: -2,
        initial_amount: 3.5,
      }),
    );

    // Pooled flower stash now holds 3.5 + 3.5 = 7.0g
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 7.0) < 1e-6);

    // Log 6 Mix / Pool bong rips (no batch_id) + 4 tagged hits on GMO Cookies (0.2g default each)
    let lastHitId = "";
    for (let i = 0; i < 6; i++) {
      const { hit, batch: hitBatch } = db.logHit({ count: 1 });
      assert.equal(hit.batch_id, null);
      assert.equal(hit.strain_name, "Mix / Flower Stash");
      assert.equal(hitBatch, null);
      assert.ok(hit.cost_estimate > 0);
      lastHitId = hit.id;
    }
    for (let i = 0; i < 4; i++) {
      const { hit } = db.logHit({ batch_id: batch.id, count: 1 });
      assert.equal(hit.batch_id, batch.id);
      assert.equal(hit.strain_name, "GMO Cookies");
      lastHitId = hit.id;
    }
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 5.0) < 1e-6);
    assert.equal(db.getPools().flower.cycle_hits, 10);

    // Undo 1 hit -> restores 0.2g to the shared flower pool
    db.deleteHit(lastHitId);
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 5.2) < 1e-6);
    assert.equal(db.getPools().flower.cycle_hits, 9);

    // Manual re-weigh / adjust total works cleanly
    db.setPoolTotal("flower", 4.5);
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 4.5) < 1e-6);

    // Connoisseur review
    db.upsertReview({
      batch_id: batch.id,
      overall_rating: 9,
      flavor_score: 10,
      potency_score: 9,
      smoothness_score: 9,
      burn_score: 8.5,
      bag_appeal_score: 8,
      value_score: 9,
      effects: ["Relaxed", "Euphoric"],
      flavors: ["Gassy", "Garlic / Funk"],
      negatives: ["Dry Mouth"],
      would_buy_again: true,
      notes: "Loud funk out of the jar.",
    });
    // A review without a separate aroma list (older phone client) uses the one list for both
    assert.deepEqual(db.getBatch(batch.id).review.aromas, ["Gassy", "Garlic / Funk"]);
    assert.equal(db.getBatch(batch.id).review.burn_score, 8.5);
    const firstWritten = db.getBatch(batch.id).review.created_at;
    const reReviewed = db.upsertReview({
      batch_id: batch.id,
      overall_rating: 9,
      flavor_score: 10,
      potency_score: 9,
      smoothness_score: 9,
      burn_score: 9.5,
      bag_appeal_score: 8,
      value_score: 9,
      effects: ["Relaxed", "Euphoric"],
      aromas: ["Garlic / Funk"],
      flavors: ["Gassy", "Garlic / Funk"],
      negatives: ["Dry Mouth"],
      would_buy_again: true,
      notes: "Loud funk out of the jar.",
    });
    assert.deepEqual(reReviewed.aromas, ["Garlic / Funk"]);
    assert.equal(reReviewed.burn_score, 9.5);
    assert.equal(reReviewed.created_at, firstWritten);

    // Trichomes: cloudy is whatever clear and amber leave, and unknown choices are dropped
    assert.equal(reReviewed.trichomes, null);
    const reviewBody = {
      batch_id: batch.id,
      overall_rating: 9,
      flavor_score: 10,
      potency_score: 9,
      smoothness_score: 9,
      bag_appeal_score: 8,
      value_score: 9,
      effects: [],
      aromas: [],
      flavors: [],
      negatives: [],
      would_buy_again: true,
      notes: "",
    };
    const withTrichomes = db.upsertReview({
      ...reviewBody,
      trichomes: { ratio: { clear: 10, cloudy: 999, amber: 20 }, heads: "intact", coverage: "nope", head_size: "large" },
    });
    assert.deepEqual(withTrichomes.trichomes, {
      ratio: { clear: 10, cloudy: 70, amber: 20 },
      heads: "intact",
      coverage: "",
      head_size: "large",
    });
    assert.deepEqual(db.getBatch(batch.id).review.trichomes, withTrichomes.trichomes);
    // An older client that sends no trichomes leaves them alone; an explicit null clears them
    assert.deepEqual(db.upsertReview(reviewBody).trichomes, withTrichomes.trichomes);
    assert.equal(
      db.upsertReview({ ...reviewBody, trichomes: { ratio: { clear: 80, amber: 40 } } }).trichomes,
      null,
    );
    assert.equal(
      db.upsertReview({ ...reviewBody, trichomes: { ratio: { clear: null, amber: null } } }).trichomes,
      null,
    );
    assert.equal(
      db.upsertReview({ ...reviewBody, trichomes: { ratio: { clear: "", amber: "" } } }).trichomes,
      null,
    );
    db.upsertReview({ ...reviewBody, trichomes: withTrichomes.trichomes });
    assert.equal(db.upsertReview({ ...reviewBody, trichomes: null }).trichomes, null);
    assert.equal(db.getBatch(batch.id).review.trichomes, null);
    db.upsertReview({
      ...reviewBody,
      burn_score: 9.5,
      effects: ["Relaxed", "Euphoric"],
      aromas: ["Garlic / Funk"],
      flavors: ["Gassy", "Garlic / Funk"],
      negatives: ["Dry Mouth"],
      notes: "Loud funk out of the jar.",
    });

    // Quick check-ins: many per jar. A reviewed batch counts once, by its review.
    assert.throws(() => db.addCheckin({ batch_id: batch.id, overall_rating: 11 }), /1 to 10/);
    assert.throws(() => db.addCheckin({ batch_id: "nope", overall_rating: 8 }), /not found/i);
    const ci = db.addCheckin({
      batch_id: batch.id,
      overall_rating: 7,
      trend: "faded",
      aromas: ["Earthy"],
      tastes: ["Gassy"],
      note: "Quieter nose",
    });
    assert.equal(ci.trend, "faded");
    assert.equal(db.getBatch(batch.id).checkins.length, 1);
    const withCheckin = db.listStrainSummaries().find((s) => s.strain.id === batch.strain_id);
    assert.ok(Math.abs(withCheckin.avg_rating - 9) < 1e-6);
    const copy = new TerpDatabase(":memory:");
    copy.importJson(db.exportJson());
    assert.equal(copy.getBatch(batch.id).checkins[0].note, "Quieter nose");
    assert.deepEqual(copy.getBatch(batch.id).review.aromas, ["Garlic / Funk"]);
    copy.close();
    db.deleteCheckin(ci.id);
    assert.equal(db.getBatch(batch.id).checkins.length, 0);

    // Analytics check (uses pool total + all hits including mix hits)
    const analytics = db.computeAnalytics();
    assert.equal(analytics.burn_rate.today_hits, 9);
    assert.ok(Math.abs(analytics.burn_rate.active_flower_grams - 4.5) < 1e-6);
    assert.equal(analytics.terpene_insights[0].name, "Caryophyllene");
    assert.equal(analytics.grower_insights[0].grower, "Craft Grow Co");
    assert.equal(analytics.grower_insights[0].buy_again_rate, 100);

    // THC dose: every hit is covered by a jar's lab number or its format's average
    const todayPoint = analytics.daily_trend_14d.at(-1);
    assert.equal(analytics.potency.hits_with_thc_30d, 9);
    assert.ok(todayPoint.thc_mg > 0);
    assert.ok(Math.abs(analytics.potency.thc_mg_per_day_30d - todayPoint.thc_mg) < 1e-6);
    assert.ok(Math.abs(analytics.potency.thc_mg_per_hit_30d - todayPoint.thc_mg / 9) < 1e-6);
    // Flower between the two jars' labels (21.5% and 28.1%): 215 to 281 mg THC a gram
    const mgPerGram = todayPoint.thc_mg / todayPoint.grams;
    assert.ok(mgPerGram >= 215 - 1e-6 && mgPerGram <= 281 + 1e-6);

    // Mark 1st flower jar finished: does NOT double-subtract from pool and does NOT trigger premature calibration
    const cal1 = db.markBatchEmpty(batch.id);
    assert.equal(cal1.pool_cleared, false);
    assert.equal(cal1.computed_avg_dose, null);
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 4.5) < 1e-6);

    // Mark last active flower jar finished: clears pool to 0g & calibrates across full 7.0g / 9 hits = 0.778g
    const cal2 = db.markBatchEmpty(hybridBatch.id);
    assert.equal(cal2.pool_cleared, true);
    assert.equal(cal2.total_hits, 9);
    assert.ok(Math.abs(cal2.computed_avg_dose - 0.778) < 0.002);
    assert.equal(db.getPools().flower.remaining_amount, 0);

    // Per-item Edible tracking still deducts remaining_amount & pieces_remaining individually
    const edible = db.createBatch({
      strain_name: "Wyld Pear",
      strain_type: "hybrid",
      category: "edible",
      initial_amount: 100,
      unit: "mg",
      pieces_total: 10,
      price: 25,
    });
    db.logHit({ batch_id: edible.id, count: 2 });
    const edibleMid = db.getBatch(edible.id);
    assert.equal(edibleMid.pieces_remaining, 8);
    assert.equal(edibleMid.remaining_amount, 80);

    // JSON export omits host-specific Tailscale fields and includes pools
    const exported = db.exportJson();
    assert.ok(exported.includes("GMO Cookies"));
    const parsedExport = JSON.parse(exported);
    assert.equal(parsedExport.settings.tailscale_allowed_user, undefined);
    assert.equal(parsedExport.settings.tailscale_port, undefined);
    assert.ok(parsedExport.pools && parsedExport.pools.flower);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("database hardens against prototype pollution, invalid inputs, and CSV formula injection", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "sec.db"));

  try {
    // 1. Prototype pollution / invalid calibration method rejected
    assert.throws(() => db.applyCalibration("__proto__", 0.5));
    assert.throws(() => db.applyCalibration("constructor", 0.5));
    assert.throws(() => db.applyCalibration("bong", Infinity));
    assert.throws(() => db.applyCalibration("bong", -1));

    // 2. Settings allowlist drops unknown/injected keys and validates port
    const saved = db.saveSettings({
      theme: "dark",
      currency_symbol: "$",
      tailscale_port: 80, // privileged port -> rejected to fallback
      malicious_blob: "should-not-persist",
      default_doses: { bong: 0.25, __proto__: 999, custom_injected: 123 },
    });
    assert.equal(saved.tailscale_port, 47830);
    assert.equal("malicious_blob" in saved, false);
    assert.equal("custom_injected" in saved.default_doses, false);
    assert.equal(saved.default_doses.bong, 0.25);

    // 3. Invalid enum / infinite numeric inputs rejected
    assert.throws(() =>
      db.createBatch({
        strain_name: "Test",
        strain_type: "invalid_type",
        initial_amount: 3.5,
      }),
    );
    assert.throws(() =>
      db.createBatch({
        strain_name: "Test",
        strain_type: "hybrid",
        initial_amount: Infinity,
      }),
    );

    // 4. CSV formula injection neutralized (CWE-1236)
    const formulaBatch = db.createBatch({
      strain_name: "=CMD|' /C calc'!A0",
      strain_type: "hybrid",
      grower: "+SUM(1,2)",
      initial_amount: 3.5,
      unit: "g",
    });
    db.logHit({ batch_id: formulaBatch.id, count: 1, note: "@HYPERLINK(evil)" });
    const csv = db.exportCsv();
    assert.ok(csv.includes('"\'=CMD'));
    assert.ok(csv.includes('"\'+SUM(1,2)"'));
    assert.ok(csv.includes('"\'@HYPERLINK(evil)"'));
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("photo store blocks traversal, reserved names, forged magic bytes, and strips EXIF/PNG metadata", async () => {
  const dir = makeTempDir();
  try {
    const store = new PhotoStore(dir);
    assert.throws(() => store.resolveSafePath("../secret.txt"));
    assert.throws(() => store.resolveSafePath("..\\secret.txt"));
    assert.throws(() => store.resolveSafePath("sub/a.png"));
    assert.throws(() => store.resolveSafePath("CON"));
    assert.throws(() => store.resolveSafePath("NUL"));
    assert.throws(() => store.resolveSafePath("not-a-uuid.png"));
    assert.throws(() => store.saveDataUrl("data:image/png;base64,bm90YXBuZw=="));
    assert.throws(() => store.saveDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="));

    // Valid PNG magic header with a tEXt metadata chunk that must be stripped
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdrData = Buffer.alloc(13);
    const makeChunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const crc = Buffer.alloc(4);
      return Buffer.concat([len, Buffer.from(type, "ascii"), data, crc]);
    };
    const pngWithText = Buffer.concat([
      pngSig,
      makeChunk("IHDR", ihdrData),
      makeChunk("tEXt", Buffer.from("GPS\0SECRET_COORDS", "ascii")),
      makeChunk("IEND", Buffer.alloc(0)),
    ]);
    const fn = store.saveDataUrl(`data:image/png;base64,${pngWithText.toString("base64")}`);
    assert.ok(fn.endsWith(".png"));
    const read = store.readBytes(fn);
    assert.equal(read.mime, "image/png");
    assert.equal(read.bytes.includes(Buffer.from("SECRET_COORDS")), false);
    assert.equal(await store.readAsDataUrlAsync(fn), store.readAsDataUrl(fn));

    // JPEG with APP1 EXIF segment must have EXIF stripped
    const exifPayload = Buffer.from("Exif\0\0GPS_SECRET_DATA", "ascii");
    const app1Len = Buffer.alloc(2);
    app1Len.writeUInt16BE(exifPayload.length + 2, 0);
    const jpegWithExif = Buffer.concat([
      Buffer.from([0xff, 0xd8]), // SOI
      Buffer.from([0xff, 0xe1]), // APP1
      app1Len,
      exifPayload,
      Buffer.from([0xff, 0xda, 0x00, 0x02, 0xaa, 0xbb, 0xff, 0xd9]), // SOS + data + EOI
    ]);
    const jpgFn = store.saveDataUrl(`data:image/jpeg;base64,${jpegWithExif.toString("base64")}`);
    const readJpg = store.readBytes(jpgFn);
    assert.equal(readJpg.mime, "image/jpeg");
    assert.equal(readJpg.bytes.includes(Buffer.from("GPS_SECRET_DATA")), false);

    // Sidecar thumbnails: saved alongside original, fallback before backfill, metadata stripped, quota & cleanup enforced
    const pngDataUrl = `data:image/png;base64,${pngWithText.toString("base64")}`;
    const jpgDataUrl = `data:image/jpeg;base64,${jpegWithExif.toString("base64")}`;
    const withThumbFn = store.saveDataUrl(pngDataUrl, jpgDataUrl);
    assert.equal(store.listMissingThumbnails().includes(withThumbFn), false);
    assert.equal(store.readBytes(withThumbFn).mime, "image/png");
    const thumbRead = store.readThumbBytes(withThumbFn);
    const thumbReadAsync = await store.readThumbBytesAsync(withThumbFn);
    assert.equal(thumbRead.isThumb, true);
    assert.equal(thumbRead.mime, "image/jpeg");
    assert.equal(thumbRead.bytes.includes(Buffer.from("GPS_SECRET_DATA")), false);
    assert.deepEqual(thumbReadAsync.bytes, thumbRead.bytes);

    // Legacy photo without thumb appears in listMissingThumbnails & falls back until saveThumbnail runs
    assert.equal(store.listMissingThumbnails().includes(jpgFn), true);
    const fallbackThumb = store.readThumbBytes(jpgFn);
    assert.equal(fallbackThumb.isThumb, false);
    assert.deepEqual(fallbackThumb.bytes, readJpg.bytes);

    store.saveThumbnail(jpgFn, pngDataUrl);
    assert.equal(store.listMissingThumbnails().includes(jpgFn), false);
    const backfilledThumb = store.readThumbBytes(jpgFn);
    assert.equal(backfilledThumb.isThumb, true);
    assert.equal(backfilledThumb.mime, "image/png");
    assert.equal(backfilledThumb.bytes.includes(Buffer.from("SECRET_COORDS")), false);

    // Security rejections on thumbnail APIs: traversal, non-existent parent UUID, forged magic bytes, SVG
    const missingUuid = "00000000-0000-0000-0000-000000000000.png";
    assert.throws(() => store.readThumbBytes("../secret.txt"));
    assert.throws(() => store.readThumbBytes("..\\secret.txt"));
    assert.throws(() => store.readThumbBytes(missingUuid), /Photo not found/);
    assert.throws(() => store.saveThumbnail("../secret.txt", jpgDataUrl));
    assert.throws(() => store.saveThumbnail("..\\secret.txt", jpgDataUrl));
    assert.throws(() => store.saveThumbnail(missingUuid, jpgDataUrl), /Photo not found/);
    assert.equal(fs.readdirSync(store.thumbsDir).some((f) => f.startsWith("00000000-")), false);
    assert.throws(() => store.saveThumbnail(jpgFn, "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="));
    assert.throws(() => store.saveThumbnail(jpgFn, "data:image/png;base64,bm90YXBuZw=="));
    assert.throws(() => store.saveDataUrl(pngDataUrl, "data:image/png;base64,bm90YXBuZw=="));

    // Quota counts both originals and sidecar thumbnails
    const quotaDir = makeTempDir();
    try {
      const tinyQuota = new PhotoStore(quotaDir, {
        maxStoreBytes: read.bytes.length + readJpg.bytes.length - 1,
      });
      assert.throws(() => tinyQuota.saveDataUrl(pngDataUrl, jpgDataUrl), /quota/i);
    } finally {
      fs.rmSync(quotaDir, { recursive: true, force: true });
    }

    // Deleting a photo removes both original and sidecar thumbnail
    const stemToDelete = withThumbFn.slice(0, withThumbFn.lastIndexOf("."));
    assert.equal(fs.existsSync(path.join(store.thumbsDir, `${stemToDelete}.jpg`)), true);
    store.delete(withThumbFn);
    assert.equal(fs.existsSync(path.join(store.dir, withThumbFn)), false);
    assert.equal(fs.existsSync(path.join(store.thumbsDir, `${stemToDelete}.jpg`)), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("hardened loopback server enforces tailscale-app-kit auth, health, Funnel block, Pairing Gate, client.js injection, credential stripping, and SSE revocation", async () => {
  const dir = makeTempDir();
  const stateDir = makeTempDir();
  const staticDir = makeTempDir();
  fs.writeFileSync(
    path.join(staticDir, "index.html"),
    "<!doctype html><html><head><title>TerpJar</title></head><body><div id='root'></div></body></html>",
  );

  const db = new TerpDatabase(path.join(dir, "srv.db"));
  const photos = new PhotoStore(dir);
  let desktopOpen = false;
  const seenHeaders = [];

  const port = await getFreePort();
  const httpsPort = 8445;
  const dnsName = "pc.tailnet.ts.net";
  const srv = new LocalRemoteServer({
    db,
    photos,
    staticDir,
    localPort: port,
    httpsPort,
    stateDir,
    dnsName,
    allowedUsers: ["owner@example.com"],
    isDesktopWindowOpen: () => desktopOpen,
    onRequestHeaders: (headers, url) => seenHeaders.push({ headers, url }),
  });

  await srv.start(port);
  const base = `http://127.0.0.1:${port}`;

  const sendRaw = (reqPath, { method = "GET", headers = {}, body = null } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          path: reqPath,
          method,
          headers: { Host: `127.0.0.1:${port}`, ...headers },
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            const raw = Buffer.concat(chunks);
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: raw.toString("utf8"),
              raw,
            });
          });
        },
      );
      req.on("error", reject);
      if (body != null) req.write(body);
      req.end();
    });

  try {
    // 1. GET /api/_ts/health on loopback returns 200 { ok: true, appId: 'terpjar', ... }
    const health1 = await sendRaw("/api/_ts/health");
    assert.equal(health1.status, 200);
    const healthJson1 = JSON.parse(health1.body);
    assert.equal(healthJson1.ok, true);
    assert.equal(healthJson1.appId, "terpjar");
    assert.equal(healthJson1.desktopWindowOpen, false);
    assert.equal(typeof healthJson1.activeMobileClients, "number");

    desktopOpen = true;
    const health2 = await sendRaw("/api/_ts/health");
    assert.equal(JSON.parse(health2.body).desktopWindowOpen, true);

    // 2. Unauthenticated loopback bootstrap rejected with 401 and security headers
    const rUnauth = await sendRaw("/api/bootstrap");
    assert.equal(rUnauth.status, 401);
    assert.equal(rUnauth.headers["x-frame-options"], "DENY");
    assert.equal(rUnauth.headers["x-content-type-options"], "nosniff");

    // 3. Tailscale-Funnel-Request header returns 403
    const rFunnel = await sendRaw("/api/_ts/health", {
      headers: { "Tailscale-Funnel-Request": "?1" },
    });
    assert.equal(rFunnel.status, 403);

    // 4. DNS rebinding / untrusted Host header rejected with 403
    const rBadHost = await sendRaw("/api/auth/status", {
      headers: { Host: `evil-rebind.example:${port}` },
    });
    assert.equal(rBadHost.status, 403);

    // 5. Wrong Tailscale user blocked with 403 over proxied HTTPS
    const httpsBaseHeaders = {
      Host: `${dnsName}:${httpsPort}`,
      "X-Forwarded-Proto": "https",
      Origin: `https://${dnsName}:${httpsPort}`,
      "Sec-Fetch-Site": "same-origin",
    };
    const rWrongUser = await sendRaw("/", {
      headers: {
        ...httpsBaseHeaders,
        Accept: "text/html",
        "Tailscale-User-Login": "intruder@example.com",
      },
    });
    assert.equal(rWrongUser.status, 403);

    // 6. Unauthenticated HTTPS HTML renders the Pairing Gate
    const rGate = await sendRaw("/", {
      headers: {
        ...httpsBaseHeaders,
        Accept: "text/html",
        "Tailscale-User-Login": "owner@example.com",
      },
    });
    assert.equal(rGate.status, 200);
    assert.ok(rGate.body.includes("Pair this device with TerpJar"));
    assert.ok(rGate.body.includes("/api/_ts/pair-ui.js"));
    assert.ok(!rGate.body.includes("/api/_ts/client.js"));

    // 7. Pair via tailscale-app-kit POST /api/_ts/pair and verify __Host-terpjar_session cookie
    const pairCode = srv.kit.generatePairingCode();
    const rPair = await sendRaw("/api/_ts/pair", {
      method: "POST",
      headers: {
        ...httpsBaseHeaders,
        "Content-Type": "application/json",
        "Tailscale-User-Login": "owner@example.com",
      },
      body: JSON.stringify({ code: pairCode.code, deviceLabel: "Test iPhone" }),
    });
    assert.equal(rPair.status, 200);
    const setCookie = Array.isArray(rPair.headers["set-cookie"])
      ? rPair.headers["set-cookie"][0]
      : rPair.headers["set-cookie"];
    assert.ok(setCookie.startsWith("__Host-terpjar_session="));
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Strict"));
    assert.ok(setCookie.includes("Secure"));
    const sessionCookie = setCookie.split(";")[0];

    // 8. Authenticated HTTPS HTML injects <script src="/api/_ts/client.js" defer></script>
    const rAuthedHtml = await sendRaw("/", {
      headers: {
        ...httpsBaseHeaders,
        Accept: "text/html",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rAuthedHtml.status, 200);
    assert.ok(rAuthedHtml.body.includes('<script src="/api/_ts/client.js" defer></script>'));

    // 9. Hub/kit credentials are stripped before reaching app route handlers; custom cookies survive
    seenHeaders.length = 0;
    const rStripDesktop = await sendRaw("/api/bootstrap", {
      headers: {
        "X-TS-Desktop-Token": srv.kit.getDesktopToken(),
        Cookie: "__Host-tailscale-hub_session=hubsecret; __Host-terpjar_session=selfsecret; terpjar_pref=dark",
      },
    });
    assert.equal(rStripDesktop.status, 200);
    const lastDesktopHeaders = seenHeaders.at(-1).headers;
    assert.equal(lastDesktopHeaders["x-ts-desktop-token"], undefined);
    assert.equal(lastDesktopHeaders.cookie, "terpjar_pref=dark");

    seenHeaders.length = 0;
    const rStripMobile = await sendRaw("/api/auth/status", {
      headers: {
        ...httpsBaseHeaders,
        "Tailscale-User-Login": "owner@example.com",
        Cookie: `__Host-tailscale-hub_session=hubsecret; ${sessionCookie}; terpjar_pref=light`,
      },
    });
    assert.equal(rStripMobile.status, 200);
    assert.equal(JSON.parse(rStripMobile.body).paired, true);
    const lastMobileHeaders = seenHeaders.at(-1).headers;
    assert.equal(lastMobileHeaders.cookie, "terpjar_pref=light");

    // 10. Authenticated PUT /api/pools/flower & PUT /api/settings enforce CSRF and allowlist
    const rPool = await sendRaw("/api/pools/flower", {
      method: "PUT",
      headers: {
        ...httpsBaseHeaders,
        "Content-Type": "application/json",
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({ remaining_amount: 6.25 }),
    });
    assert.equal(rPool.status, 200);
    assert.equal(JSON.parse(rPool.body).flower.remaining_amount, 6.25);

    const rSettings = await sendRaw("/api/settings", {
      method: "PUT",
      headers: {
        ...httpsBaseHeaders,
        "Content-Type": "application/json",
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        theme: "light",
        tailscale_allowed_user: "attacker@evil.com",
        hotkey: "Ctrl+Alt+Delete",
        injected_key: "nope",
      }),
    });
    assert.equal(rSettings.status, 200);
    const afterSettings = db.getSettings();
    assert.equal(afterSettings.theme, "light");
    assert.equal(afterSettings.hotkey, "Ctrl+Shift+B");
    assert.equal("injected_key" in afterSettings, false);

    // 10b. Photo & thumbnail HTTP endpoints enforce auth, nosniff, and no-store fallback
    const fullPngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const thumbJpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0xaa, 0xbb, 0xff, 0xd9]);
    const rUploadWithThumb = await sendRaw("/api/photos", {
      method: "POST",
      headers: {
        ...httpsBaseHeaders,
        "Content-Type": "application/json",
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        data_url: `data:image/png;base64,${fullPngBytes.toString("base64")}`,
        thumb_data_url: `data:image/jpeg;base64,${thumbJpgBytes.toString("base64")}`,
      }),
    });
    assert.equal(rUploadWithThumb.status, 200);
    const { filename: uploadedWithThumb } = JSON.parse(rUploadWithThumb.body);

    const rUnauthThumb = await sendRaw(`/api/photos/${encodeURIComponent(uploadedWithThumb)}?thumb=1`);
    assert.equal(rUnauthThumb.status, 401);

    const rAuthedThumb = await sendRaw(`/api/photos/${encodeURIComponent(uploadedWithThumb)}?thumb=1`, {
      headers: {
        ...httpsBaseHeaders,
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rAuthedThumb.status, 200);
    assert.equal(rAuthedThumb.headers["content-type"], "image/jpeg");
    assert.equal(rAuthedThumb.headers["cache-control"], "private, max-age=86400");
    assert.equal(rAuthedThumb.headers["x-content-type-options"], "nosniff");
    assert.deepEqual(rAuthedThumb.raw, thumbJpgBytes);

    const rAuthedFull = await sendRaw(`/api/photos/${encodeURIComponent(uploadedWithThumb)}`, {
      headers: {
        ...httpsBaseHeaders,
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rAuthedFull.status, 200);
    assert.equal(rAuthedFull.headers["content-type"], "image/png");
    assert.deepEqual(rAuthedFull.raw, fullPngBytes);

    const rUploadLegacy = await sendRaw("/api/photos", {
      method: "POST",
      headers: {
        ...httpsBaseHeaders,
        "Content-Type": "application/json",
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
      body: JSON.stringify({
        data_url: `data:image/png;base64,${fullPngBytes.toString("base64")}`,
      }),
    });
    assert.equal(rUploadLegacy.status, 200);
    const { filename: uploadedLegacy } = JSON.parse(rUploadLegacy.body);

    const rLegacyThumbFallback = await sendRaw(`/api/photos/${encodeURIComponent(uploadedLegacy)}?thumb=1`, {
      headers: {
        ...httpsBaseHeaders,
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rLegacyThumbFallback.status, 200);
    assert.equal(rLegacyThumbFallback.headers["cache-control"], "no-store");
    assert.deepEqual(rLegacyThumbFallback.raw, fullPngBytes);

    // Referenced photo is protected against DELETE /api/photos/:filename; unreferenced draft upload is cleaned up
    db.createBatch({
      strain_name: "Photo Guard",
      strain_type: "hybrid",
      initial_amount: 1,
      unit: "g",
      photos: [uploadedWithThumb],
    });
    const rDelReferenced = await sendRaw(`/api/photos/${encodeURIComponent(uploadedWithThumb)}`, {
      method: "DELETE",
      headers: {
        ...httpsBaseHeaders,
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rDelReferenced.status, 200);
    assert.equal(fs.existsSync(path.join(photos.dir, uploadedWithThumb)), true);

    const rDelOrphan = await sendRaw(`/api/photos/${encodeURIComponent(uploadedLegacy)}`, {
      method: "DELETE",
      headers: {
        ...httpsBaseHeaders,
        "X-TerpJar-Client": "1",
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rDelOrphan.status, 200);
    assert.equal(fs.existsSync(path.join(photos.dir, uploadedLegacy)), false);

    // 11. Open SSE connection is terminated when session is revoked and subsequent requests fail 401
    const sessions = srv.kit.listSessions();
    assert.equal(sessions.length, 1);

    let sseClosed = false;
    await new Promise((resolve, reject) => {
      const sseReq = http.request(
        {
          host: "127.0.0.1",
          port,
          path: "/api/events",
          method: "GET",
          headers: {
            ...httpsBaseHeaders,
            "Tailscale-User-Login": "owner@example.com",
            Cookie: sessionCookie,
          },
        },
        (sseRes) => {
          assert.equal(sseRes.statusCode, 200);
          sseRes.once("data", () => {
            srv.kit.revokeSession(sessions[0].id);
            srv.disconnectDevice(sessions[0].id);
          });
          sseRes.on("end", () => {
            sseClosed = true;
            resolve();
          });
        },
      );
      sseReq.on("error", reject);
      sseReq.end();
    });
    assert.equal(sseClosed, true);

    const rAfterRevoke = await sendRaw("/api/bootstrap", {
      headers: {
        ...httpsBaseHeaders,
        "Tailscale-User-Login": "owner@example.com",
        Cookie: sessionCookie,
      },
    });
    assert.equal(rAfterRevoke.status, 401);
  } finally {
    await srv.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("strain merge/delete, dated notes, date kind, canonical terpenes, and v3 backup round-trip", () => {
  const dir = makeTempDir();
  const dbPath = path.join(dir, "notes.db");
  let db = new TerpDatabase(dbPath);

  try {
    const base = {
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 40,
      photos: [],
    };

    // Terpene spellings fold onto one name and variants are summed
    const good = db.createBatch({
      ...base,
      strain_name: "Gelato 41",
      harvest_date: "2026-11-01",
      terpenes: [
        { name: "β-Pinene", pct: 0.2 },
        { name: "alpha-pinene", pct: 0.1 },
        { name: "d-Limonene", pct: 0.5 },
        { name: "Sabinene", pct: 0.05 },
      ],
    });
    assert.equal(good.date_kind, "packaged", "date kind defaults to packaged");
    assert.deepEqual(
      good.terpenes.map((t) => t.name),
      ["Pinene", "Limonene", "Sabinene"],
    );
    assert.equal(good.terpenes[0].pct, 0.3);

    // A typo makes a second strain; the jar keeps a harvest date
    const typo = db.createBatch({
      ...base,
      strain_name: "Gelato41",
      lineage: "Sunset Sherbet × Thin Mint GSC",
      harvest_date: "2026-10-20",
      date_kind: "harvest",
      terpenes: [],
    });
    assert.equal(typo.date_kind, "harvest");
    assert.throws(() => db.createBatch({ ...base, strain_name: "X", date_kind: "bogus" }), /date_kind/);

    const updated = db.updateBatch({ ...typo, date_kind: "packaged" });
    assert.equal(updated.date_kind, "packaged");

    // Renaming onto an existing name is refused with a merge hint
    assert.throws(
      () => db.updateStrain(typo.strain_id, "gelato 41", "hybrid", "", "", 50),
      (err) => err.statusCode === 409 && /Merge/.test(err.message),
    );

    // Notes on the strain and on a jar
    const sNote = db.addNote({ strain_id: typo.strain_id, body: "  Best after dinner  " });
    assert.equal(sNote.body, "Best after dinner");
    assert.ok(sNote.created_at);
    const jNote = db.addNote({ batch_id: good.id, body: "Harsh near the bottom" });
    assert.throws(() => db.addNote({ body: "orphan" }), /strain or a jar/);
    assert.throws(() => db.addNote({ strain_id: typo.strain_id, batch_id: good.id, body: "both" }), /strain or a jar/);
    assert.throws(() => db.addNote({ strain_id: typo.strain_id, body: "   " }), /empty/);

    const edited = db.updateNote(jNote.id, "Harsh near the bottom of the jar");
    assert.equal(edited.body, "Harsh near the bottom of the jar");
    assert.equal(db.getBatch(good.id).notes_log.length, 1);

    // Deleting a strain that still has buys is refused
    assert.throws(() => db.deleteStrain(typo.strain_id), (err) => err.statusCode === 409);

    // Merge the typo into the real strain: buys and notes move, lineage fills in
    const merged = db.mergeStrains(typo.strain_id, good.strain_id);
    assert.equal(merged.id, good.strain_id);
    assert.equal(merged.lineage, "Sunset Sherbet × Thin Mint GSC");
    const summaries = db.listStrainSummaries();
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].batch_count, 2);
    assert.equal(summaries[0].notes_log.length, 1);
    assert.equal(summaries[0].notes_log[0].body, "Best after dinner");
    assert.throws(() => db.mergeStrains(good.strain_id, good.strain_id), /different/);

    // A strain left with no buys can be deleted, and its notes go with it
    const lone = db.createBatch({ ...base, strain_name: "Oops Kush", terpenes: [] });
    db.addNote({ strain_id: lone.strain_id, body: "delete me" });
    db.deleteBatch(lone.id);
    db.deleteStrain(lone.strain_id);
    assert.equal(db.listStrainSummaries().length, 1);
    assert.equal(db.listNotes().filter((n) => n.body === "delete me").length, 0);

    db.deleteNote(jNote.id);
    assert.equal(db.getBatch(good.id).notes_log.length, 0);
    assert.throws(() => db.deleteNote(jNote.id), /not found/i);

    // v3 backup round-trip keeps notes and date kinds without duplicating them
    db.addNote({ batch_id: good.id, body: "Jar note for backup" });
    const exported = db.exportJson();
    db.close();

    const db2 = new TerpDatabase(path.join(dir, "restore.db"));
    try {
      db2.importJson(exported);
      assert.equal(db2.listNotes().length, 2);
      assert.equal(db2.getBatch(good.id).notes_log[0].body, "Jar note for backup");
      assert.equal(db2.getBatch(typo.id).date_kind, "packaged");
      db2.importJson(exported);
      assert.equal(db2.listNotes().length, 2, "re-import does not duplicate notes");
    } finally {
      db2.close();
    }

    // A v2 backup's single strain note becomes one dated entry
    const v2 = JSON.parse(exported);
    v2.version = 2;
    delete v2.notes;
    v2.strains = v2.strains.map((st) => ({ ...st, notes: "Old single note", notes_migrated: undefined }));
    const db3 = new TerpDatabase(path.join(dir, "legacy.db"));
    try {
      db3.importJson(JSON.stringify(v2));
      const entries = db3.listStrainSummaries()[0].notes_log;
      assert.equal(entries.length, 1);
      assert.equal(entries[0].body, "Old single note");
    } finally {
      db3.close();
    }

    // Reopening a database migrates legacy notes once only
    db = new TerpDatabase(dbPath);
    db.db.prepare("UPDATE strains SET notes = 'Legacy', notes_migrated = 0").run();
    db.close();
    db = new TerpDatabase(dbPath);
    db.close();
    db = new TerpDatabase(dbPath);
    const legacy = db.listStrainSummaries()[0].notes_log.filter((n) => n.body === "Legacy");
    assert.equal(legacy.length, 1);
  } finally {
    try {
      db.close();
    } catch {
      // already closed
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("terpene notes: edit a built-in, add, rename and delete your own, and carry them in a backup", () => {
  const db = new TerpDatabase(":memory:");
  try {
    assert.deepEqual(db.bootstrap().terpenes, []);

    // Editing a built-in keeps its name and is not "custom"
    const lim = db.saveTerpene({ name: "limonene", original_name: "Limonene", family: "citrus", taste: "Lemon candy" });
    assert.equal(lim.name, "Limonene");
    assert.equal(lim.custom, false);
    assert.equal(lim.taste, "Lemon candy");

    // Adding: no clash with a built-in, one of its spellings, or an existing one
    assert.throws(() => db.saveTerpene({ name: "Myrcene", family: "earthy" }), /already exists/);
    assert.throws(() => db.saveTerpene({ name: "beta-Pinene", family: "pine" }), /spelling of Pinene/);
    assert.throws(() => db.saveTerpene({ name: "Sabinene", family: "nope" }), /smell family/);
    assert.throws(() => db.saveTerpene({ name: "  ", family: "spicy" }), /needs a name/);
    const sab = db.saveTerpene({ name: "Sabinene", family: "spicy", aroma: "Peppery", also_in: "Nutmeg" });
    assert.equal(sab.custom, true);
    assert.throws(() => db.saveTerpene({ name: "sabinene", family: "spicy" }), /already exists/);

    // Renaming your own follows through to the jars that list it; built-ins can't be renamed
    const batch = db.createBatch({
      strain_name: "Jack Herer",
      strain_type: "sativa",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [
        { name: "Sabinene", pct: 0.2 },
        { name: "Terpinolene", pct: 0.6 },
      ],
    });
    assert.throws(
      () => db.saveTerpene({ name: "Lemonene", original_name: "Limonene", family: "citrus" }),
      /can't be renamed/,
    );
    assert.throws(
      () => db.saveTerpene({ name: "Limonene", original_name: "Sabinene", family: "citrus" }),
      /already exists/,
    );
    const renamed = db.saveTerpene({ name: "Sabinen", original_name: "Sabinene", family: "woody", aroma: "Peppery" });
    assert.equal(renamed.family, "woody");
    assert.deepEqual(db.listTerpeneEdits().map((t) => t.name), ["Limonene", "Sabinen"]);
    assert.deepEqual(db.getBatch(batch.id).terpenes.map((t) => t.name), ["Sabinen", "Terpinolene"]);

    const copy = new TerpDatabase(":memory:");
    copy.importJson(db.exportJson());
    assert.deepEqual(copy.listTerpeneEdits().map((t) => [t.name, t.family]), [["Limonene", "citrus"], ["Sabinen", "woody"]]);
    copy.close();

    // Deleting resets a built-in and removes a custom one
    db.deleteTerpene("Limonene");
    db.deleteTerpene("Sabinen");
    assert.deepEqual(db.listTerpeneEdits(), []);
    assert.throws(() => db.deleteTerpene("Sabinen"), /not found/i);
  } finally {
    db.close();
  }
});

test("terpene tags and the clock layout: save, validate, reset, and carry them in a backup", () => {
  const db = new TerpDatabase(":memory:");
  try {
    assert.equal(db.bootstrap().terpene_layout, null);
    const clock = [
      "Limonene", "Ocimene", "Valencene", "Linalool", "Bisabolol", "Terpineol",
      "Terpinolene", "Pinene", "Humulene", "Nerolidol", "Myrcene", "Caryophyllene",
    ];
    const families = [
      { id: "citrus", label: "Citrus", color: "#AA5500" },
      { id: "floral", label: "Floral", color: null },
      { id: "dank", label: "Dank" },
    ];

    // A family of the user's own can only be used once the layout holds it
    assert.throws(() => db.saveTerpene({ name: "Sabinene", family: "dank" }), /smell family/);
    const saved = db.saveTerpeneLayout({ families, clock: clock.map((n) => n.toLowerCase()) });
    assert.deepEqual(saved.clock, clock);
    assert.deepEqual(saved.families[0], { id: "citrus", label: "Citrus", color: "#aa5500" });
    assert.equal(saved.families[2].color, null);
    assert.deepEqual(db.bootstrap().terpene_layout, saved);

    const sab = db.saveTerpene({
      name: "Sabinene",
      family: "dank",
      aroma_tags: ["Spicy", "spicy", " Woody ", ""],
      taste_tags: [],
    });
    assert.deepEqual(sab.aroma_tags, ["Spicy", "Woody"]);
    assert.deepEqual(sab.taste_tags, []);
    // Tags left out stay "not set", so a built-in keeps the app's own
    assert.equal(db.saveTerpene({ name: "Limonene", original_name: "Limonene", family: "citrus" }).aroma_tags, null);

    assert.throws(() => db.saveTerpeneLayout({ families, clock: clock.slice(1) }), /exactly twelve/);
    assert.throws(() => db.saveTerpeneLayout({ families, clock: [...clock.slice(1), "ocimene"] }), /twice/);
    assert.throws(() => db.saveTerpeneLayout({ families: [], clock }), /smell families/);
    assert.throws(() => db.saveTerpeneLayout({ families: [{ id: "Bad Id", label: "x" }], clock }), /smell family/);
    assert.throws(
      () => db.saveTerpeneLayout({ families: [{ id: "a", label: "Same" }, { id: "b", label: "same" }], clock }),
      /already a smell family/,
    );
    assert.throws(() => db.saveTerpeneLayout({ families: [{ id: "a", label: "A", color: "red" }], clock }), /colour/);

    const copy = new TerpDatabase(":memory:");
    copy.importJson(db.exportJson());
    assert.deepEqual(copy.getTerpeneLayout(), saved);
    assert.deepEqual(
      copy.listTerpeneEdits().map((t) => [t.name, t.family, t.aroma_tags]),
      [["Limonene", "citrus", null], ["Sabinene", "dank", ["Spicy", "Woody"]]],
    );
    copy.close();

    assert.equal(db.saveTerpeneLayout(null), null);
    assert.equal(db.bootstrap().terpene_layout, null);
  } finally {
    db.close();
  }
});

test("terpene_insights averages only measured percentages and reports measured_count", () => {
  const db = new TerpDatabase(":memory:");
  try {
    db.createBatch({
      strain_name: "Pink Kush",
      strain_type: "indica",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 35,
      terpenes: [
        { name: "Myrcene", pct: 0.62 },
        { name: "Limonene", pct: 0.28 },
      ],
    });
    db.createBatch({
      strain_name: "Pink Kush",
      strain_type: "indica",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [
        { name: "Myrcene", pct: 0 },
        { name: "Caryophyllene", pct: 0 },
      ],
    });
    const { terpene_insights: insights } = db.computeAnalytics();
    const myr = insights.find((t) => t.name === "Myrcene");
    const cary = insights.find((t) => t.name === "Caryophyllene");
    assert.equal(myr.batch_count, 2);
    assert.equal(myr.measured_count, 1);
    assert.ok(Math.abs(myr.avg_pct - 0.62) < 1e-6);
    assert.equal(cary.batch_count, 1);
    assert.equal(cary.measured_count, 0);
    assert.equal(cary.avg_pct, 0);
  } finally {
    db.close();
  }
});

test("smell words: move built-in, save back to default, reset, custom add/rename/delete, validation, and backup round-trip", () => {
  const db = new TerpDatabase(":memory:");
  try {
    assert.deepEqual(db.bootstrap().smell_words, []);

    // Move a built-in (including normalizing lowercase input casing) and one with a slash
    const citrus = db.saveSmellWord({ name: "citrus", original_name: "Citrus", angle: 15 });
    assert.equal(citrus.name, "Citrus");
    assert.equal(citrus.angle, 15);
    assert.equal(citrus.custom, false);

    const gf = db.saveSmellWord({ name: "Garlic / Funk", original_name: "Garlic / Funk", angle: 315 });
    assert.equal(gf.name, "Garlic / Funk");
    assert.equal(gf.angle, 315);
    assert.equal(gf.custom, false);

    // Saving a built-in back to its default angle removes the override row
    const citrusDefault = db.saveSmellWord({ name: "Citrus", original_name: "Citrus", angle: 0 });
    assert.equal(citrusDefault.angle, 0);
    assert.equal(citrusDefault.custom, false);
    assert.equal(db.listSmellWords().some((w) => w.name === "Citrus"), false);

    // Resetting one built-in by deleteSmellWord works (including slash word) and is idempotent
    db.deleteSmellWord("Garlic / Funk");
    db.deleteSmellWord("Garlic / Funk");
    assert.deepEqual(db.listSmellWords(), []);

    // Add a custom word and record it on a review and check-in
    const custom = db.saveSmellWord({ name: "grassy", angle: 165 });
    assert.equal(custom.name, "grassy");
    assert.equal(custom.angle, 165);
    assert.equal(custom.custom, true);

    const batch = db.createBatch({
      strain_name: "Jack Herer",
      strain_type: "sativa",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [{ name: "Terpinolene", pct: 0.5 }],
    });
    db.upsertReview({
      batch_id: batch.id,
      overall_rating: 4,
      aromas: ["grassy", "Pine"],
      flavors: ["grassy", "Citrus"],
    });
    db.addCheckin({
      batch_id: batch.id,
      overall_rating: 4,
      aromas: ["grassy", "GRASSY"],
      tastes: ["grassy", "Pine"],
    });

    // Case-only rename rewrites stored review & check-in arrays and deduplicates
    const caseRenamed = db.saveSmellWord({ name: "Grassy", original_name: "grassy", angle: 165 });
    assert.equal(caseRenamed.name, "Grassy");
    assert.equal(caseRenamed.custom, true);
    let refreshed = db.getBatch(batch.id);
    assert.deepEqual(refreshed.review.aromas, ["Grassy", "Pine"]);
    assert.deepEqual(refreshed.review.flavors, ["Grassy", "Citrus"]);
    assert.deepEqual(refreshed.checkins[0].aromas, ["Grassy"]);
    assert.deepEqual(refreshed.checkins[0].tastes, ["Grassy", "Pine"]);

    // Full rename of custom word moves row and cascades to notes
    const renamed = db.saveSmellWord({ name: "Sage", original_name: "Grassy", angle: null });
    assert.equal(renamed.name, "Sage");
    assert.equal(renamed.angle, null);
    assert.equal(renamed.custom, true);
    refreshed = db.getBatch(batch.id);
    assert.deepEqual(refreshed.review.aromas, ["Sage", "Pine"]);
    assert.deepEqual(refreshed.review.flavors, ["Sage", "Citrus"]);
    assert.deepEqual(refreshed.checkins[0].aromas, ["Sage"]);
    assert.deepEqual(refreshed.checkins[0].tastes, ["Sage", "Pine"]);

    // Reset all built-ins restores moved built-ins while leaving custom words intact
    db.saveSmellWord({ name: "Creamy", original_name: "Creamy", angle: 105 });
    db.resetSmellWords();
    assert.deepEqual(
      db.listSmellWords().map((w) => [w.name, w.angle, w.custom]),
      [["Sage", null, true]],
    );

    // Export/import round-trip (plus invalid row skipping & no-op built-in omission)
    db.saveSmellWord({ name: "Citrus", original_name: "Citrus", angle: 15 });
    const exportedJson = db.exportJson();
    const copy = new TerpDatabase(":memory:");
    const parsed = JSON.parse(exportedJson);
    assert.equal(parsed.version, 4);
    parsed.smell_words.push(
      { name: "BadAngle", angle: 20 },
      { name: "", angle: 0 },
      { name: "TooLongName123456789012345678901", angle: 0 },
      { name: "Sweet", angle: 45 },
    );
    copy.importJson(JSON.stringify(parsed));
    assert.deepEqual(
      copy.listSmellWords().map((w) => [w.name, w.angle, w.custom]),
      [
        ["Citrus", 15, false],
        ["Sage", null, true],
      ],
    );
    copy.close();

    // Validation rejections
    assert.throws(() => db.saveSmellWord({ name: "Mint", original_name: "Mint", angle: 20 }), /multiple of 15/);
    assert.throws(() => db.saveSmellWord({ name: "   ", angle: 0 }), /needs a name/);
    assert.throws(() => db.saveSmellWord({ name: "1234567890123456789012345678901", angle: 0 }), /30 characters/);
    assert.throws(() => db.saveSmellWord({ name: "citrus", angle: 0 }), /already exists/);
    assert.throws(() => db.saveSmellWord({ name: "sage", angle: 30 }), /already exists/);
    assert.throws(
      () => db.saveSmellWord({ name: "Zesty", original_name: "Citrus", angle: 0 }),
      /can't be renamed/,
    );

    // Deleting custom word removes it from map while old notes keep text
    db.deleteSmellWord("Sage");
    assert.equal(db.listSmellWords().some((w) => w.name === "Sage"), false);
    assert.deepEqual(db.getBatch(batch.id).review.aromas, ["Sage", "Pine"]);
    assert.throws(() => db.deleteSmellWord("Sage"), /not found/i);
  } finally {
    db.close();
  }
});

test("HTTP smell-words routes handle save, prefix DELETE with slash, and reset", async () => {
  const dir = makeTempDir();
  const stateDir = makeTempDir();
  const staticDir = makeTempDir();
  fs.writeFileSync(path.join(staticDir, "index.html"), "<!doctype html><html><body></body></html>");
  const db = new TerpDatabase(path.join(dir, "smell-srv.db"));
  const photos = new PhotoStore(dir);
  const port = await getFreePort();
  const srv = new LocalRemoteServer({
    db,
    photos,
    staticDir,
    localPort: port,
    httpsPort: 8446,
    stateDir,
    dnsName: "pc.tailnet.ts.net",
    allowedUsers: ["owner@example.com"],
    isDesktopWindowOpen: () => true,
  });
  await srv.start(port);
  const desktopToken = srv.kit.getDesktopToken();
  const reqJson = (reqPath, method, bodyObj) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: "127.0.0.1",
          port,
          path: reqPath,
          method,
          headers: {
            Host: `127.0.0.1:${port}`,
            "X-TS-Desktop-Token": desktopToken,
            "Content-Type": "application/json",
            "X-TerpJar-Client": "1",
          },
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
        },
      );
      req.on("error", reject);
      if (bodyObj !== undefined) req.write(JSON.stringify(bodyObj));
      req.end();
    });

  try {
    const rPut = await reqJson("/api/smell-words", "PUT", {
      name: "Garlic / Funk",
      original_name: "Garlic / Funk",
      angle: 315,
    });
    assert.equal(rPut.status, 200);
    assert.equal(JSON.parse(rPut.body).angle, 315);

    const rDel = await reqJson(`/api/smell-words/${encodeURIComponent("Garlic / Funk")}`, "DELETE");
    assert.equal(rDel.status, 200);
    assert.deepEqual(db.listSmellWords(), []);

    await reqJson("/api/smell-words", "PUT", { name: "Citrus", original_name: "Citrus", angle: 15 });
    const rReset = await reqJson("/api/smell-words/reset", "POST");
    assert.equal(rReset.status, 200);
    assert.deepEqual(db.listSmellWords(), []);

    // A JSON body that is not an object is a client error, never a 500
    const rNull = await reqJson("/api/calibrate", "POST", null);
    assert.equal(rNull.status, 400);
    const rString = await reqJson("/api/strains", "PUT", "nope");
    assert.equal(rString.status, 400);
    const rNumber = await reqJson("/api/terpene-layout", "PUT", 7);
    assert.equal(rNumber.status, 400);
  } finally {
    await srv.stop();
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(stateDir, { recursive: true, force: true });
    fs.rmSync(staticDir, { recursive: true, force: true });
  }
});

test("custom sub-notes are stored as Family: Sub rows and follow their family", () => {
  const db = new TerpDatabase(":memory:");
  try {
    // A sub-note has no place of its own: any angle sent with it is dropped
    const sub = db.saveSmellWord({ name: "Sweet: Churro", angle: 45 });
    assert.equal(sub.name, "Sweet: Churro");
    assert.equal(sub.angle, null);
    assert.equal(sub.custom, true);
    assert.throws(() => db.saveSmellWord({ name: "Sweet: Churro", angle: null }), /already exists/);
    assert.throws(() => db.saveSmellWord({ name: "Sweet: ", angle: null }), /name/i);

    // Sub-notes under a custom family move with it on rename, in the word list and on entries
    db.saveSmellWord({ name: "Boozy", angle: 75 });
    db.saveSmellWord({ name: "Boozy: Rum", angle: null });
    const batch = db.createBatch({
      strain_name: "Rum Cake",
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [{ name: "Limonene", pct: 0 }],
    });
    db.upsertReview({ batch_id: batch.id, overall_rating: 4, aromas: ["Boozy: Rum", "Sweet: Churro"], flavors: ["Boozy"] });
    db.saveSmellWord({ name: "Liquor", original_name: "Boozy", angle: 75 });
    assert.deepEqual(
      db.listSmellWords().map((w) => w.name),
      ["Liquor", "Liquor: Rum", "Sweet: Churro"],
    );
    const after = db.getBatch(batch.id);
    assert.deepEqual(after.review.aromas, ["Liquor: Rum", "Sweet: Churro"]);
    assert.deepEqual(after.review.flavors, ["Liquor"]);

    // Backups carry sub-notes; removing a custom family removes its sub-notes
    const copy = new TerpDatabase(":memory:");
    copy.importJson(db.exportJson());
    assert.ok(copy.listSmellWords().some((w) => w.name === "Liquor: Rum" && w.angle === null));
    copy.close?.();
    db.deleteSmellWord("Liquor");
    assert.deepEqual(
      db.listSmellWords().map((w) => w.name),
      ["Sweet: Churro"],
    );
  } finally {
    db.close?.();
  }
});

test("a first-nose entry is a check-in with no score and stays out of the strain rating", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const batch = db.createBatch({
      strain_name: "Lemon Haze",
      strain_type: "sativa",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [{ name: "Limonene", pct: 0 }],
    });
    const nose = db.addCheckin({ batch_id: batch.id, overall_rating: 0, aromas: ["Citrus: Lemon"], tastes: [], note: "Loud" });
    assert.equal(nose.overall_rating, 0);
    assert.throws(() => db.addCheckin({ batch_id: batch.id, overall_rating: 0.5 }), /1 to 10/);
    const strainOf = () => db.listStrainSummaries().find((s) => s.strain.name === "Lemon Haze");
    assert.equal(strainOf().avg_rating, null);
    db.addCheckin({ batch_id: batch.id, overall_rating: 8, aromas: ["Citrus"], tastes: ["Citrus"] });
    assert.equal(strainOf().avg_rating, 8);
  } finally {
    db.close?.();
  }
});

test("a strain review is yours: batches never change it, each batch counts once, and it survives merge and backup", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const buy = (grower) =>
      db.createBatch({
        strain_name: "Pink Kush",
        strain_type: "indica",
        category: "flower",
        grower,
        initial_amount: 3.5,
        unit: "g",
        price: 30,
      });
    const review = (batch, overall, again = true) =>
      db.upsertReview({ batch_id: batch.id, overall_rating: overall, would_buy_again: again });
    const strainOf = (name = "Pink Kush") => db.listStrainSummaries().find((s) => s.strain.name === name);

    const good = buy("Purple Farms");
    review(good, 4.5);
    // Four low check-ins on one jar still make one vote, and the review wins over them
    for (let i = 0; i < 4; i++) db.addCheckin({ batch_id: good.id, overall_rating: 2 });
    assert.equal(strainOf().avg_rating, 4.5);
    assert.equal(strainOf().rating_source, "batches");

    const strainId = strainOf().strain.id;
    assert.throws(() => db.saveStrainReview(strainId, { overall_rating: 11 }), /1 to 10/);
    assert.throws(() => db.saveStrainReview("nope", { overall_rating: 4 }), /not found/i);
    db.saveStrainReview(strainId, { overall_rating: 4.5, would_buy_again: true, effects: ["Relaxed"], negatives: ["Dry Mouth"], notes: "Evening default" });

    // A bad batch moves the batch average and nothing else
    const bad = buy("Bud Lafleur");
    review(bad, 2, false);
    const s = strainOf();
    assert.equal(s.avg_rating, 4.5);
    assert.equal(s.rating_source, "own");
    assert.equal(s.batch_avg_rating, 3.25);
    assert.equal(s.rebuy, true);
    assert.deepEqual(s.strain.review.effects, ["Relaxed"]);

    // Backup round-trip keeps the strain review
    const restored = new TerpDatabase(":memory:");
    try {
      restored.importJson(db.exportJson());
      const r = restored.listStrainSummaries().find((x) => x.strain.name === "Pink Kush");
      assert.equal(r.strain.review.overall_rating, 4.5);
      assert.equal(r.strain.review.notes, "Evening default");
      assert.deepEqual(r.strain.review.negatives, ["Dry Mouth"]);
    } finally {
      restored.close?.();
    }

    // Merging into a strain without a review carries this one over
    const other = db.createBatch({ strain_name: "Pink Kush OG", strain_type: "indica", category: "flower", initial_amount: 1, unit: "g", price: 10 });
    db.mergeStrains(strainId, other.strain_id);
    assert.equal(strainOf("Pink Kush OG").strain.review.overall_rating, 4.5);

    // Removing it hands the score back to the batches
    db.saveStrainReview(other.strain_id, null);
    assert.equal(strainOf("Pink Kush OG").strain.review, null);
    assert.equal(strainOf("Pink Kush OG").rating_source, "batches");
  } finally {
    db.close?.();
  }
});

test("bud condition is stored on the buy, survives an edit that omits it, and travels in backups", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const batch = db.createBatch({
      strain_name: "Hay Day",
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 20,
      bud_flaws: ["Too Dry", "Hay Smell"],
    });
    assert.deepEqual(db.getBatch(batch.id).bud_flaws, ["Too Dry", "Hay Smell"]);

    const edit = { ...db.getBatch(batch.id), id: batch.id, strain_name: "Hay Day" };
    delete edit.bud_flaws;
    db.updateBatch(edit);
    assert.deepEqual(db.getBatch(batch.id).bud_flaws, ["Too Dry", "Hay Smell"]);

    db.updateBatch({ ...edit, bud_flaws: ["Mold"] });
    assert.deepEqual(db.getBatch(batch.id).bud_flaws, ["Mold"]);

    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      assert.deepEqual(copy.getBatch(batch.id).bud_flaws, ["Mold"]);
    } finally {
      copy.close?.();
    }
  } finally {
    db.close?.();
  }
});

test("importJson remaps colliding strain names without FK crashes, restores settings, and resets default layout", () => {
  const db1 = new TerpDatabase(":memory:");
  const db2 = new TerpDatabase(":memory:");
  try {
    const b1 = db1.createBatch({
      strain_name: "Blue Dream",
      strain_type: "hybrid",
      sativa_pct: 70,
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 35,
    });
    db1.saveStrainReview(b1.strain_id, {
      overall_rating: 4.5,
      would_buy_again: true,
      effects: ["Creative"],
      negatives: ["Dry Mouth"],
      notes: "Backup strain review",
    });
    db1.addNote({ strain_id: b1.strain_id, body: "Backup strain note" });
    db1.saveSettings({
      ...db1.getSettings(),
      theme: "light",
      currency_symbol: "€",
      default_doses: { ...db1.getSettings().default_doses, bong: 0.33 },
    });
    const backup = db1.exportJson();

    // Target DB already has "Blue Dream" under a different UUID + custom layout + moved smell word
    const existing = db2.createBatch({
      strain_name: "Blue Dream",
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 1.0,
      unit: "g",
      price: 10,
    });
    assert.notEqual(existing.strain_id, b1.strain_id);
    db2.saveTerpeneLayout({
      families: [{ id: "citrus", label: "Citrus", color: "#ffaa00" }],
      clock: [
        "Limonene", "Ocimene", "Farnesene", "Linalool", "Bisabolol", "Terpineol",
        "Terpinolene", "Pinene", "Humulene", "Nerolidol", "Myrcene", "Caryophyllene",
      ],
    });
    db2.saveSmellWord({ name: "Citrus", original_name: "Citrus", angle: 45 });

    // Must NOT throw FOREIGN KEY constraint failed
    db2.importJson(backup);
    assert.equal(db2.listBatches().length, 2);
    const mergedSummary = db2.listStrainSummaries().find((s) => s.strain.name === "Blue Dream");
    assert.equal(mergedSummary.batch_count, 2);
    assert.equal(mergedSummary.strain.review.overall_rating, 4.5);
    assert.equal(mergedSummary.notes_log.some((n) => n.body === "Backup strain note"), true);
    assert.equal(db2.getSettings().theme, "light");
    assert.equal(db2.getSettings().currency_symbol, "€");
    assert.equal(db2.getSettings().default_doses.bong, 0.33);
    assert.equal(db2.getTerpeneLayout(), null);
    assert.equal(db2.listSmellWords().some((w) => w.name === "Citrus"), false);
  } finally {
    db1.close();
    db2.close();
  }
});

test("stash pool syncs across archive/active toggles, undo clamps to actual deducted amount, and 0% THC CBD flower + 7d pace are accurate", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const jar = db.createBatch({
      strain_name: "ACDC CBD",
      strain_type: "cbd",
      lineage: "Cannatonic",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 25,
      thc_pct: 0,
      cbd_pct: 16,
    });
    const thcJar = db.createBatch({
      strain_name: "Gorilla Glue",
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 35,
      thc_pct: 28,
    });
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 7.0) < 1e-6);

    // Archive and unarchive jar: pool must drop to 3.5g and return to 7.0g (never 10.5g), and lineage can be cleared
    db.updateBatch({ ...db.getBatch(jar.id), status: "archived", lineage: "" });
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 3.5) < 1e-6);
    assert.equal(db.getBatch(jar.id).lineage, "");
    assert.throws(() => db.pinBatch(jar.id), /active/i);

    db.updateBatch({ ...db.getBatch(jar.id), status: "active" });
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 7.0) < 1e-6);

    // Cross-category method ("edible" 10mg on flower "g") falls back to flower default dose (0.2g), not 10g
    const crossHit = db.logHit({ batch_id: jar.id, method: "edible", count: 1 });
    assert.ok(Math.abs(crossHit.hit.amount - 0.2) < 1e-6);
    db.deleteHit(crossHit.hit.id);

    // Zero-clamp undo guard: 0.05g left in pool, 0.20g hit deducts 0.05g, undo restores 0.05g (not 0.20g)
    db.setPoolTotal("flower", 0.05);
    const clampedHit = db.logHit({ batch_id: jar.id, method: "bong", count: 1 });
    assert.equal(db.getPools().flower.remaining_amount, 0);
    db.deleteHit(clampedHit.hit.id);
    assert.ok(Math.abs(db.getPools().flower.remaining_amount - 0.05) < 1e-6);

    // 0% THC CBD flower logs 0 mg THC even when a 28% THC jar exists in the same format
    db.setPoolTotal("flower", 7.0);
    const oldHit = db.logHit({ batch_id: thcJar.id, method: "bong", amount: 0.5, count: 1 });
    const tenDaysAgo = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.db.prepare("UPDATE hits SET logged_at = ? WHERE id = ?").run(tenDaysAgo, oldHit.hit.id);
    db.logHit({ batch_id: jar.id, method: "bong", amount: 0.7, count: 1 });

    const analytics = db.computeAnalytics();
    const todayPt = analytics.daily_trend_14d.at(-1);
    assert.equal(todayPt.thc_mg, 0);
    // History spans >7 days, so 0.7g on 1 day in last 7d averages 0.1g/day (not 0.7g/day)
    assert.ok(Math.abs(analytics.burn_rate.avg_grams_per_day_7d - 0.1) < 1e-6);
  } finally {
    db.close();
  }
});

test("mergeStrains preserves source strain review tags and notes, and smell/terpene edge cases hold", () => {
  const db = new TerpDatabase(":memory:");
  try {
    // Multi-prefix COA canonicalization
    assert.equal(canonicalTerpeneName("trans-beta-Ocimene"), "Ocimene");
    assert.equal(canonicalTerpeneName("(-)-alpha-Bisabolol"), "Bisabolol");
    assert.equal(canonicalTerpeneName("(+)-Limonene"), "Limonene");

    // Merging two reviewed strains keeps target score and unions effects/negatives/notes
    const s1 = db.createBatch({ strain_name: "Gelato #33", strain_type: "hybrid", initial_amount: 3.5, unit: "g" });
    const s2 = db.createBatch({ strain_name: "Gelato 33", strain_type: "hybrid", initial_amount: 3.5, unit: "g" });
    db.saveStrainReview(s1.strain_id, {
      overall_rating: 4.0,
      would_buy_again: true,
      effects: ["Euphoric"],
      negatives: ["Dry Eyes"],
      notes: "Sweet dessert cut.",
    });
    db.saveStrainReview(s2.strain_id, {
      overall_rating: 4.5,
      would_buy_again: true,
      effects: ["Relaxed", "Euphoric"],
      negatives: ["Dry Mouth"],
      notes: "Heavy evening batch.",
    });
    const merged = db.mergeStrains(s1.strain_id, s2.strain_id);
    assert.equal(merged.review.overall_rating, 4.5);
    assert.deepEqual(merged.review.effects, ["Relaxed", "Euphoric"]);
    assert.deepEqual(merged.review.negatives, ["Dry Mouth", "Dry Eyes"]);
    assert.ok(merged.review.notes.includes("Heavy evening batch.") && merged.review.notes.includes("Sweet dessert cut."));

    // Smell word guards: Diesel blocked as top-level family, family-to-subnote rename blocked, case-only family rename moves sub-notes
    assert.throws(() => db.saveSmellWord({ name: "Diesel", angle: 315 }), /Gassy/);
    db.saveSmellWord({ name: "boozy", angle: 45 });
    db.saveSmellWord({ name: "boozy: Rum", angle: null });
    assert.throws(
      () => db.saveSmellWord({ name: "Sweet: Honey", original_name: "boozy", angle: null }),
      /sub-note/i,
    );
    db.saveSmellWord({ name: "Boozy", original_name: "boozy", angle: 45 });
    assert.equal(db.listSmellWords().some((w) => w.name === "Boozy: Rum"), true);
    assert.equal(db.listSmellWords().some((w) => w.name === "boozy: Rum"), false);

    // Custom terpene case-only rename updates batch terpenes
    db.saveTerpene({ name: "sabinene", family: "earthy", aroma: "", taste: "", also_in: "", notes: "" });
    const tb = db.createBatch({
      strain_name: "Sab Test",
      strain_type: "hybrid",
      initial_amount: 1,
      unit: "g",
      terpenes: [{ name: "sabinene", pct: 0.3 }],
    });
    db.saveTerpene({
      name: "Sabinene",
      original_name: "sabinene",
      family: "earthy",
      aroma: "",
      taste: "",
      also_in: "",
      notes: "",
    });
    assert.equal(db.getBatch(tb.id).terpenes[0].name, "Sabinene");
  } finally {
    db.close();
  }
});

test("strainless edibles/ingestibles stay out of Library, full-spectrum edibles link to strains, and backups round-trip", () => {
  const db = new TerpDatabase(":memory:");
  try {
    // Non-edibles still require a strain name; edibles require at least a product name or strain name
    assert.throws(
      () => db.createBatch({ product_name: "Mystery Flower", strain_name: "", category: "flower", initial_amount: 3.5 }),
      /strain name is required/i,
    );
    assert.throws(
      () => db.createBatch({ product_name: "", strain_name: "", category: "edible", initial_amount: 100, unit: "mg" }),
      /product name is required/i,
    );

    // 1. Strainless edible with "No type" (strain_type: null)
    const gummies = db.createBatch({
      product_name: "Sour Cherry Gummies",
      strain_name: "",
      strain_type: null,
      category: "edible",
      ingestible_kind: "gummies",
      grower: "Wana",
      initial_amount: 100,
      unit: "mg",
      pieces_total: 10,
      price: 18,
    });
    assert.equal(gummies.strain_id, null);
    assert.equal(gummies.strain_name, "");
    assert.equal(gummies.product_name, "Sour Cherry Gummies");
    assert.equal(gummies.strain_type, null);
    assert.equal(gummies.ingestible_kind, "gummies");
    assert.equal(db.listStrainsRaw().length, 0);
    assert.equal(db.listStrainSummaries().length, 0);

    // 2. Strainless ingestible oil in mL with Indica type: +1 logs 1 mL default dose, still 0 strains in Library
    const oil = db.createBatch({
      product_name: "Reign Drops 30:0",
      strain_name: "",
      strain_type: "hybrid",
      sativa_pct: 35,
      category: "edible",
      ingestible_kind: "oil",
      grower: "Redecan",
      initial_amount: 30,
      unit: "mL",
      price: 35,
    });
    assert.equal(oil.strain_id, null);
    assert.equal(oil.strain_type, "hybrid");
    assert.equal(oil.sativa_pct, 35);
    assert.equal(db.listStrainsRaw().length, 0);

    const { hit: oilHit, batch: oilAfter } = db.logHit({ batch_id: oil.id, count: 1 });
    assert.equal(oilHit.amount, 1);
    assert.equal(oilHit.unit, "mL");
    assert.equal(oilHit.strain_name, "Reign Drops 30:0");
    assert.equal(oilAfter.remaining_amount, 29);

    // Analytics skips null strain_type and includes batch-level hybrid without crashing
    const analytics = db.computeAnalytics();
    assert.equal(analytics.type_insights.some((t) => t.strain_type == null), false);
    assert.equal(analytics.type_insights.some((t) => t.strain_type === "hybrid"), true);
    assert.equal(
      analytics.burn_rate.item_forecasts.some((f) => f.strain_name === "Sour Cherry Gummies"),
      true,
    );

    // 3. Full-spectrum / strain-specific edible links to Library while keeping its product_name
    const rosinGummies = db.createBatch({
      product_name: "Live Rosin Raspberry Chews",
      strain_name: "Pink Kush",
      strain_type: "indica",
      lineage: "OG Kush pheno",
      category: "edible",
      ingestible_kind: "gummies",
      grower: "Simply Bare",
      initial_amount: 10,
      unit: "mg",
      pieces_total: 2,
      price: 8.5,
      terpenes: [{ name: "Myrcene", pct: 0 }],
    });
    assert.ok(rosinGummies.strain_id);
    assert.equal(rosinGummies.product_name, "Live Rosin Raspberry Chews");
    assert.equal(rosinGummies.strain_name, "Pink Kush");
    assert.equal(db.listStrainSummaries().length, 1);
    assert.equal(db.listStrainSummaries()[0].strain.name, "Pink Kush");

    const { hit: rosinHit } = db.logHit({ batch_id: rosinGummies.id, count: 1 });
    assert.equal(rosinHit.strain_name, "Live Rosin Raspberry Chews (Pink Kush)");
    assert.equal(rosinHit.amount, 5);

    // Review + note on strainless edible survive backup export/import round-trip
    db.upsertReview({
      batch_id: gummies.id,
      overall_rating: 4.0,
      flavor_score: 4.5,
      potency_score: 4.0,
      smoothness_score: 4.0,
      bag_appeal_score: 4.0,
      value_score: 4.0,
      effects: ["Relaxed"],
      aromas: [],
      flavors: ["Berry: Cherry", "Sour"],
      negatives: [],
      would_buy_again: true,
      notes: "Clean tart cherry.",
    });
    db.addNote({ batch_id: gummies.id, body: "Take 45 mins before movie." });

    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      assert.equal(copy.listStrainsRaw().length, 1);
      assert.equal(copy.listStrainsRaw()[0].name, "Pink Kush");
      const importedGummies = copy.getBatch(gummies.id);
      assert.equal(importedGummies.strain_id, null);
      assert.equal(importedGummies.product_name, "Sour Cherry Gummies");
      assert.equal(importedGummies.strain_type, null);
      assert.equal(importedGummies.ingestible_kind, "gummies");
      assert.equal(importedGummies.review.overall_rating, 4.0);
      assert.equal(importedGummies.notes_log[0].body, "Take 45 mins before movie.");

      const importedOil = copy.getBatch(oil.id);
      assert.equal(importedOil.strain_id, null);
      assert.equal(importedOil.strain_type, "hybrid");
      assert.equal(importedOil.sativa_pct, 35);
      assert.equal(importedOil.ingestible_kind, "oil");

      const importedRosin = copy.getBatch(rosinGummies.id);
      assert.ok(importedRosin.strain_id);
      assert.equal(importedRosin.product_name, "Live Rosin Raspberry Chews");
      assert.equal(importedRosin.strain_name, "Pink Kush");

      // Unlinking a strain-linked edible via updateBatch detaches strain_id cleanly
      const detached = copy.updateBatch({
        ...importedRosin,
        strain_name: "",
        strain_type: "indica",
        lineage: "",
      });
      assert.equal(detached.strain_id, null);
      assert.equal(detached.strain_name, "");
      assert.equal(detached.product_name, "Live Rosin Raspberry Chews");
      assert.equal(detached.strain_type, "indica");
    } finally {
      copy.close();
    }
  } finally {
    db.close();
  }
});

test("legacy batches table migration (strain_id NOT NULL -> nullable) preserves reviews, checkins, notes, and hits", () => {
  const dir = makeTempDir();
  const dbPath = path.join(dir, "legacy.db");
  try {
    // Build a pre-migration database with batches.strain_id NOT NULL and ON DELETE CASCADE child rows
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE strains (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        strain_type TEXT NOT NULL DEFAULT 'hybrid',
        sativa_pct INTEGER,
        lineage TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE batches (
        id TEXT PRIMARY KEY,
        strain_id TEXT NOT NULL REFERENCES strains(id) ON DELETE RESTRICT,
        category TEXT NOT NULL DEFAULT 'flower',
        grower TEXT NOT NULL DEFAULT '',
        dispensary TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL,
        harvest_date TEXT NOT NULL DEFAULT '',
        batch_code TEXT NOT NULL DEFAULT '',
        initial_amount REAL NOT NULL,
        remaining_amount REAL NOT NULL,
        unit TEXT NOT NULL DEFAULT 'g',
        pieces_total INTEGER,
        pieces_remaining INTEGER,
        price REAL NOT NULL DEFAULT 0,
        thc_pct REAL,
        cbd_pct REAL,
        total_terps_pct REAL,
        terpenes_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'active',
        is_pinned INTEGER NOT NULL DEFAULT 1,
        photos_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE TABLE reviews (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL UNIQUE REFERENCES batches(id) ON DELETE CASCADE,
        overall_rating REAL NOT NULL DEFAULT 4.5,
        flavor_score REAL NOT NULL DEFAULT 4.5,
        potency_score REAL NOT NULL DEFAULT 4.5,
        smoothness_score REAL NOT NULL DEFAULT 4.5,
        bag_appeal_score REAL NOT NULL DEFAULT 4.5,
        value_score REAL NOT NULL DEFAULT 4.5,
        effects_json TEXT NOT NULL DEFAULT '["Relaxed"]',
        flavors_json TEXT NOT NULL DEFAULT '["Gassy"]',
        negatives_json TEXT NOT NULL DEFAULT '[]',
        would_buy_again INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT 'Legacy review survives!',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE checkins (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
        overall_rating REAL NOT NULL DEFAULT 4.0,
        trend TEXT NOT NULL DEFAULT 'same',
        aromas_json TEXT NOT NULL DEFAULT '["Pine"]',
        tastes_json TEXT NOT NULL DEFAULT '[]',
        note TEXT NOT NULL DEFAULT 'Legacy checkin survives!',
        created_at TEXT NOT NULL
      );
      CREATE TABLE notes (
        id TEXT PRIMARY KEY,
        strain_id TEXT REFERENCES strains(id) ON DELETE CASCADE,
        batch_id TEXT REFERENCES batches(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK ((strain_id IS NULL) <> (batch_id IS NULL))
      );
      CREATE TABLE hits (
        id TEXT PRIMARY KEY,
        batch_id TEXT REFERENCES batches(id) ON DELETE SET NULL,
        category TEXT NOT NULL DEFAULT 'flower',
        method TEXT NOT NULL DEFAULT 'bong',
        amount REAL NOT NULL DEFAULT 0.2,
        unit TEXT NOT NULL DEFAULT 'g',
        count INTEGER NOT NULL DEFAULT 1,
        cost_estimate REAL NOT NULL DEFAULT 2.0,
        logged_at TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT 'Legacy hit'
      );
      INSERT INTO strains (id, name, strain_type, created_at) VALUES ('s1', 'Northern Lights', 'indica', '2026-11-01T00:00:00Z');
      INSERT INTO batches (id, strain_id, category, purchase_date, initial_amount, remaining_amount, unit, price, created_at)
        VALUES ('b1', 's1', 'flower', '2026-11-01', 3.5, 3.3, 'g', 35, '2026-11-01T00:00:00Z');
      INSERT INTO reviews (id, batch_id, updated_at) VALUES ('r1', 'b1', '2026-11-02T00:00:00Z');
      INSERT INTO checkins (id, batch_id, created_at) VALUES ('c1', 'b1', '2026-11-03T00:00:00Z');
      INSERT INTO notes (id, strain_id, batch_id, body, created_at, updated_at)
        VALUES ('n1', NULL, 'b1', 'Legacy jar note survives!', '2026-11-03T00:00:00Z', '2026-11-03T00:00:00Z');
      INSERT INTO hits (id, batch_id, logged_at) VALUES ('h1', 'b1', '2026-11-02T12:00:00Z');
    `);
    raw.close();

    const db = new TerpDatabase(dbPath);
    try {
      const fkViolations = db.db.prepare("PRAGMA foreign_key_check").all();
      assert.equal(fkViolations.length, 0);

      const migrated = db.getBatch("b1");
      assert.ok(migrated);
      assert.equal(migrated.strain_name, "Northern Lights");
      assert.equal(migrated.review?.notes, "Legacy review survives!");
      assert.equal(migrated.review?.overall_rating, 9);
      assert.equal(migrated.review?.burn_score, 0);
      assert.equal(migrated.checkins.length, 1);
      assert.equal(migrated.checkins[0].note, "Legacy checkin survives!");
      assert.equal(migrated.checkins[0].overall_rating, 8);
      assert.equal(migrated.notes_log.length, 1);
      assert.equal(migrated.notes_log[0].body, "Legacy jar note survives!");
      assert.equal(migrated.hit_count, 1);
      assert.equal(db.listHits(10)[0].batch_id, "b1");

      // Strainless edible now inserts cleanly into the upgraded DB
      const edible = db.createBatch({
        product_name: "CBN Nighttime Capsules",
        strain_name: "",
        strain_type: null,
        category: "edible",
        ingestible_kind: "capsules",
        initial_amount: 150,
        unit: "mg",
        pieces_total: 15,
      });
      assert.equal(edible.strain_id, null);
      assert.equal(edible.product_name, "CBN Nighttime Capsules");
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("concentrate custom log supports dab, edible, capsules, tincture, and hash with gram defaults and clean analytics", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const rosin = db.createBatch({
      strain_name: "Papaya",
      strain_type: "indica",
      category: "concentrate",
      initial_amount: 2.0,
      unit: "g",
      thc_pct: 75.0,
      price: 80,
    });

    // All five concentrate methods deduct grams cleanly (edible on concentrate uses 0.05g concentrate default, not 10g!)
    const hDab = db.logHit({ batch_id: rosin.id, category: "concentrate", method: "dab", count: 1 }).hit;
    const hEdible = db.logHit({ batch_id: rosin.id, category: "concentrate", method: "edible", count: 1 }).hit;
    const hCaps = db.logHit({ batch_id: null, category: "concentrate", method: "capsules", count: 2 }).hit;
    const hTinc = db.logHit({ batch_id: rosin.id, category: "concentrate", method: "tincture", count: 1 }).hit;
    const hHash = db.logHit({ batch_id: null, category: "concentrate", method: "hash", count: 1 }).hit;

    assert.equal(hDab.amount, 0.05);
    assert.equal(hEdible.amount, 0.05);
    assert.equal(hEdible.unit, "g");
    assert.equal(hCaps.amount, 0.1);
    assert.equal(hTinc.amount, 0.05);
    assert.equal(hHash.amount, 0.1);
    assert.ok(Math.abs(db.getPools().concentrate.remaining_amount - 1.65) < 1e-6);

    // Settings & calibration accept new concentrate methods
    db.applyCalibration("hash", 0.15);
    assert.equal(db.getSettings().default_doses.hash, 0.15);

    // Mixed edible hits (concentrate in g + packaged gummy in mg) roll up cleanly in mg THC
    const gummy = db.createBatch({
      product_name: "Mango Gummies",
      strain_name: "",
      category: "edible",
      initial_amount: 100,
      unit: "mg",
      pieces_total: 10,
    });
    db.logHit({ batch_id: gummy.id, method: "edible", count: 2 }); // 20 mg
    const breakdown = db.computeAnalytics().method_breakdown;
    const edibleRow = breakdown.find((m) => m.method === "edible");
    assert.equal(edibleRow.unit, "mg");
    // 0.05g * 75% THC = 37.5 mg + 20 mg gummy = 57.5 mg
    assert.ok(Math.abs(edibleRow.total_amount - 57.5) < 1e-6);
  } finally {
    db.close();
  }
});

test("concentrate sub-types, custom methods, per-format method lists, and new-buy settings persist and round-trip", () => {
  const db = new TerpDatabase(":memory:");
  try {
    // 1. Concentrate sub-types: built-in and custom slugs work; unsafe slugs are rejected
    assert.throws(
      () =>
        db.createBatch({
          strain_name: "Papaya",
          category: "concentrate",
          concentrate_kind: "../bad",
          initial_amount: 1,
        }),
      /invalid concentrate_kind/i,
    );

    const liveRosin = db.createBatch({
      strain_name: "Papaya",
      strain_type: "indica",
      category: "concentrate",
      concentrate_kind: "live_rosin",
      initial_amount: 1,
      unit: "g",
      thc_pct: 76,
      price: 50,
    });
    assert.equal(liveRosin.concentrate_kind, "live_rosin");

    const updatedRosin = db.updateBatch({
      ...liveRosin,
      concentrate_kind: "cold_cure_rosin",
    });
    assert.equal(updatedRosin.concentrate_kind, "cold_cure_rosin");

    // 2. Customize settings: custom method, per-category method lists, custom sub-types, and strainless concentrate default
    const current = db.getSettings();
    const saved = db.saveSettings({
      ...current,
      custom_methods: [{ id: "ball_vape", label: "Ball Vape", unit: "g", default_dose: 0.14 }],
      default_doses: { ...current.default_doses, ball_vape: 0.14 },
      methods_by_category: {
        flower: ["ball_vape", "bong"],
        concentrate: ["hash", "dab", "edible"],
        cart: [], // empty array falls back to ["cart"] so no format ever has 0 methods
        edible: ["edible"],
      },
      concentrate_kinds: [
        ...current.concentrate_kinds,
        { id: "cold_cure_rosin", label: "Cold Cure Rosin" },
      ],
      ingestible_kinds: [
        ...current.ingestible_kinds,
        { id: "syrup", label: "Nano Syrup", non_piece: true },
      ],
      buy_defaults: {
        default_category: "concentrate",
        strainless_categories: ["edible", "concentrate"],
        expand_full_spectrum: true,
        strainless_default_type: "indica",
        non_piece_edible_unit: "mg",
        show_flower_sections_on_edible: true,
      },
    });

    assert.equal(saved.custom_methods.length, 1);
    assert.equal(saved.default_doses.ball_vape, 0.14);
    assert.deepEqual(saved.methods_by_category.flower, ["ball_vape", "bong"]);
    // Cross-format "edible" is stripped from concentrate, leaving only valid concentrate methods
    assert.deepEqual(saved.methods_by_category.concentrate, ["hash", "dab"]);
    assert.deepEqual(saved.methods_by_category.cart, ["cart"]);
    assert.deepEqual(saved.buy_defaults.strainless_categories, ["edible", "concentrate"]);

    // 3. Strainless concentrate is now allowed while flower still requires a strain
    const templeBall = db.createBatch({
      product_name: "Aged Temple Ball",
      strain_name: "",
      strain_type: null,
      category: "concentrate",
      concentrate_kind: "hash",
      initial_amount: 2,
      unit: "g",
    });
    assert.equal(templeBall.strain_id, null);
    assert.equal(templeBall.product_name, "Aged Temple Ball");
    assert.equal(templeBall.concentrate_kind, "hash");
    assert.throws(
      () => db.createBatch({ product_name: "No Strain Flower", strain_name: "", category: "flower", initial_amount: 3.5 }),
      /strain name is required/i,
    );

    // 4. Custom method logs hits, uses configured first method by default, and supports calibration
    const flowerJar = db.createBatch({
      strain_name: "Blue Dream",
      strain_type: "sativa",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
    });
    const autoFlowerHit = db.logHit({ batch_id: flowerJar.id, count: 1 }).hit;
    assert.equal(autoFlowerHit.method, "ball_vape");
    assert.equal(autoFlowerHit.amount, 0.14);

    db.applyCalibration("ball_vape", 0.18);
    assert.equal(db.getSettings().default_doses.ball_vape, 0.18);

    // 5. Backup export/import preserves custom methods, hits using them, concentrate_kind, and buy_defaults
    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      assert.equal(copy.getBatch(liveRosin.id).concentrate_kind, "cold_cure_rosin");
      assert.equal(copy.getBatch(templeBall.id).product_name, "Aged Temple Ball");
      assert.equal(copy.getBatch(templeBall.id).concentrate_kind, "hash");
      assert.equal(copy.listHits(10)[0].method, "ball_vape");
      const copySettings = copy.getSettings();
      assert.equal(copySettings.custom_methods[0].id, "ball_vape");
      assert.equal(copySettings.default_doses.ball_vape, 0.18);
      assert.deepEqual(copySettings.buy_defaults.strainless_categories, ["edible", "concentrate"]);
      assert.equal(copySettings.ingestible_kinds.some((k) => k.id === "syrup" && k.non_piece === true), true);
    } finally {
      copy.close();
    }
  } finally {
    db.close();
  }
});

test("mix hit logging deducts both pools, counts as one session, undoes atomically, and ingestible/concentrate sub-types round-trip", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const def = db.getSettings();
    assert.deepEqual(
      def.ingestible_kinds.map((k) => k.id),
      ["edible", "capsule", "tincture", "rso"],
    );
    assert.equal(def.concentrate_kinds.find((k) => k.id === "distillate")?.label, "Distillate");
    assert.deepEqual(def.methods_by_category.flower, ["bong", "joint", "blunt", "pipe", "dry_herb_vape"]);
    assert.deepEqual(def.methods_by_category.concentrate, ["dab", "dab_pen", "hash", "conc_vape"]);
    assert.deepEqual(def.methods_by_category.cart, ["cart", "disposable"]);
    assert.deepEqual(def.methods_by_category.edible, ["edible", "drink", "capsules", "tincture", "rso"]);
    assert.ok(def.mix_presets.length >= 3);

    const herb = db.createBatch({
      strain_name: "Permanent Marker",
      strain_type: "hybrid",
      category: "flower",
      initial_amount: 7.0,
      unit: "g",
      thc_pct: 25.0,
      price: 70, // $10/g
    });
    const rosin = db.createBatch({
      strain_name: "Papaya Punch",
      strain_type: "indica",
      category: "concentrate",
      concentrate_kind: "live_rosin",
      initial_amount: 1.0,
      unit: "g",
      thc_pct: 75.0,
      price: 50, // $50/g
    });

    // Log a tweakable Mix rip: 0.20g Permanent Marker + 0.04g Papaya Punch Live Rosin
    const { hit: mixHit, pools: afterMixPools } = db.logHit({
      mix: {
        flower_batch_id: herb.id,
        flower_amount: 0.2,
        concentrate_batch_id: rosin.id,
        concentrate_kind: "live_rosin",
        concentrate_amount: 0.04,
        method: "dry_herb_vape",
        note: "Sandwich pack",
      },
    });
    assert.ok(mixHit.mix_group_id);
    assert.equal(mixHit.strain_name, "Permanent Marker + Papaya Punch");
    assert.ok(Math.abs(mixHit.amount - 0.24) < 1e-6);
    // $2.00 flower + $2.00 rosin = $4.00
    assert.ok(Math.abs(mixHit.cost_estimate - 4.0) < 1e-6);
    assert.ok(Math.abs(afterMixPools.flower.remaining_amount - 6.8) < 1e-6);
    assert.ok(Math.abs(afterMixPools.concentrate.remaining_amount - 0.96) < 1e-6);

    // Analytics counts the two legs as 1 session with combined grams, cost, and THC mg (50mg + 30mg = 80mg)
    const an = db.computeAnalytics();
    assert.equal(an.burn_rate.today_hits, 1);
    assert.ok(Math.abs(an.burn_rate.today_grams - 0.24) < 1e-6);
    assert.ok(Math.abs(an.burn_rate.today_cost - 4.0) < 1e-6);
    assert.equal(an.potency.hits_30d, 1);
    assert.equal(an.potency.hits_with_thc_30d, 1);
    assert.ok(Math.abs(an.potency.thc_mg_per_hit_30d - 80.0) < 1e-6);

    // Undo restores both flower & concentrate pools atomically
    db.deleteHit(mixHit.id);
    const restoredPools = db.getPools();
    assert.ok(Math.abs(restoredPools.flower.remaining_amount - 7.0) < 1e-6);
    assert.ok(Math.abs(restoredPools.concentrate.remaining_amount - 1.0) < 1e-6);
    assert.equal(db.listHits(10).length, 0);

    // Untagged concentrate hit with concentrate_kind + untagged ingestible hits (rso & capsule)
    const { hit: hashHit } = db.logHit({
      category: "concentrate",
      concentrate_kind: "hash",
      method: "hash",
      count: 1,
    });
    assert.equal(hashHit.concentrate_kind, "hash");
    assert.equal(hashHit.strain_name, "Hash · Concentrate Stash");

    const { hit: rsoHit } = db.logHit({
      category: "edible",
      ingestible_kind: "rso",
      method: "rso",
      count: 1,
    });
    assert.equal(rsoHit.ingestible_kind, "rso");
    assert.equal(rsoHit.unit, "mL");
    assert.equal(rsoHit.amount, 0.05);
    assert.equal(rsoHit.strain_name, "RSO");

    // Save custom mix preset & round-trip via backup JSON
    const MixSaved = db.saveSettings({
      ...db.getSettings(),
      mix_presets: [
        ...db.getSettings().mix_presets,
        {
          id: "heavy_bowl",
          label: "Heavy Bowl",
          flower_batch_id: herb.id,
          flower_amount: 1.0,
          concentrate_batch_id: null,
          concentrate_kind: "hash",
          concentrate_amount: 0.25,
          method: "bong",
        },
      ],
    });
    assert.equal(MixSaved.mix_presets.some((p) => p.id === "heavy_bowl" && p.flower_amount === 1.0), true);

    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      assert.equal(copy.getSettings().mix_presets.some((p) => p.id === "heavy_bowl"), true);
      const importedHits = copy.listHits(10);
      assert.equal(importedHits.some((h) => h.concentrate_kind === "hash"), true);
      assert.equal(importedHits.some((h) => h.ingestible_kind === "rso"), true);
    } finally {
      copy.close();
    }
  } finally {
    db.close();
  }
});

test("vape carts support concentrate_kind, per-format condition tags persist, and clearAllData resets journal cleanly", () => {
  const db = new TerpDatabase(":memory:");
  try {
    // 1. Default condition tags exist for all four formats
    const def = db.getSettings();
    assert.ok(def.condition_tags_by_category.flower.includes("Too Dry"));
    assert.ok(def.condition_tags_by_category.concentrate.includes("Sulfur Taste"));
    assert.ok(def.condition_tags_by_category.concentrate.includes("Runny"));
    assert.ok(def.condition_tags_by_category.concentrate.includes("Muted Terps"));
    assert.ok(def.condition_tags_by_category.cart.includes("Bad Tech"));
    assert.ok(def.condition_tags_by_category.cart.includes("Too Thick"));
    assert.ok(def.condition_tags_by_category.cart.includes("Air Bubbles"));
    assert.ok(def.condition_tags_by_category.edible.includes("Melted / Stuck"));
    assert.deepEqual(def.buy_defaults.condition_categories, ["flower", "concentrate", "cart", "edible"]);

    // 2. Vape cart stores concentrate_kind + cart condition flaws
    const rosinCart = db.createBatch({
      strain_name: "Cuban Linx",
      strain_type: "sativa",
      category: "cart",
      concentrate_kind: "live_rosin",
      initial_amount: 1.0,
      unit: "mL",
      thc_pct: 78.5,
      price: 46.99,
      bud_flaws: ["Air Bubbles", "Too Thick"],
    });
    assert.equal(rosinCart.concentrate_kind, "live_rosin");
    assert.deepEqual(rosinCart.bud_flaws, ["Air Bubbles", "Too Thick"]);

    const updatedCart = db.updateBatch({
      ...rosinCart,
      concentrate_kind: "hash_rosin",
    });
    assert.equal(updatedCart.concentrate_kind, "hash_rosin");

    // Tagged cart hit inherits concentrate_kind; untagged cart hit formats label with concentrate_kind
    const taggedCartHit = db.logHit({ batch_id: rosinCart.id, count: 2 }).hit;
    assert.equal(taggedCartHit.concentrate_kind, "hash_rosin");

    const untaggedCartHit = db.logHit({
      category: "cart",
      concentrate_kind: "distillate",
      method: "cart",
      count: 1,
    }).hit;
    assert.equal(untaggedCartHit.concentrate_kind, "distillate");
    assert.equal(untaggedCartHit.strain_name, "Distillate · Vape Cart");

    // 3. Customize condition_tags_by_category and condition_categories and verify backup round-trip
    db.saveSettings({
      ...def,
      condition_tags_by_category: {
        ...def.condition_tags_by_category,
        cart: [...def.condition_tags_by_category.cart, "Spitback"],
      },
      buy_defaults: {
        ...def.buy_defaults,
        condition_categories: ["flower", "concentrate", "cart"],
      },
    });

    const exported = db.exportJson();
    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(exported);
      const importedCart = copy.getBatch(rosinCart.id);
      assert.equal(importedCart.concentrate_kind, "hash_rosin");
      assert.deepEqual(importedCart.bud_flaws, ["Air Bubbles", "Too Thick"]);
      assert.ok(copy.getSettings().condition_tags_by_category.cart.includes("Spitback"));
      assert.deepEqual(copy.getSettings().buy_defaults.condition_categories, ["flower", "concentrate", "cart"]);
      assert.equal(copy.listHits(10).some((h) => h.category === "cart" && h.concentrate_kind === "distillate"), true);
    } finally {
      copy.close();
    }

    // 4. clearAllData wipes batches, strains, and hits while preserving custom settings
    db.clearAllData();
    assert.equal(db.listBatches().length, 0);
    assert.equal(db.listStrainsRaw().length, 0);
    assert.equal(db.listHits(10).length, 0);
    assert.equal(db.getPools().flower.remaining_amount, 0);
    assert.ok(db.getSettings().condition_tags_by_category.cart.includes("Spitback"));
  } finally {
    db.close();
  }
});

test("multi-reviews per batch, unrated 0 sub-scores, deleteReview fallback, and legacy UNIQUE(batch_id) migration", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const b1 = db.createBatch({
      strain_name: "Super Boof",
      strain_type: "hybrid",
      category: "flower",
      grower: "Craft Lab",
      initial_amount: 3.5,
      price: 45,
      terpenes: [{ name: "Limonene", pct: 1.4 }],
    });

    const r1 = db.upsertReview({
      batch_id: b1.id,
      create_new: true,
      label: "Fresh crack",
      overall_rating: 4,
      flavor_score: 0,
      potency_score: 4,
      smoothness_score: 0,
      bag_appeal_score: 0,
      value_score: 0,
      effects: ["Uplifted"],
      aromas: ["Citrus: Grapefruit"],
      flavors: ["Citrus"],
      negatives: [],
      would_buy_again: true,
      notes: "Bright nose right out of the jar",
    });

    const r2 = db.upsertReview({
      batch_id: b1.id,
      create_new: true,
      label: "2 weeks cured",
      overall_rating: 5,
      flavor_score: 5,
      potency_score: 0,
      smoothness_score: 4.5,
      bag_appeal_score: 0,
      value_score: 4,
      effects: ["Creative"],
      aromas: ["Citrus: Grapefruit"],
      flavors: ["Citrus"],
      negatives: [],
      would_buy_again: true,
      notes: "Even smoother two weeks in",
    });

    // Updating a specific review by id edits it in place without creating a 3rd
    const r2Edited = db.upsertReview({
      id: r2.id,
      batch_id: b1.id,
      label: "2 weeks cured (updated)",
      overall_rating: 4.5,
      flavor_score: 5,
      potency_score: 0,
      smoothness_score: 4.5,
      bag_appeal_score: 0,
      value_score: 4,
      effects: ["Creative"],
      aromas: ["Citrus: Grapefruit"],
      flavors: ["Citrus"],
      negatives: [],
      would_buy_again: true,
      notes: "Even smoother",
    });
    assert.equal(r2Edited.id, r2.id);

    const fetched = db.getBatch(b1.id);
    assert.equal(fetched.reviews.length, 2);
    assert.equal(fetched.review.id, r2.id);
    assert.equal(fetched.review.label, "2 weeks cured (updated)");

    // Add a second batch of same strain & grower with only unrated flavor_score = 0
    const b2 = db.createBatch({
      strain_name: "Super Boof",
      strain_type: "hybrid",
      category: "flower",
      grower: "Craft Lab",
      initial_amount: 3.5,
      price: 45,
      terpenes: [{ name: "Limonene", pct: 1.1 }],
    });
    db.upsertReview({
      batch_id: b2.id,
      overall_rating: 3.5,
      flavor_score: 0,
      potency_score: 3.5,
      smoothness_score: 0,
      bag_appeal_score: 0,
      value_score: 0,
      effects: [],
      aromas: [],
      flavors: [],
      negatives: [],
      would_buy_again: false,
      notes: "No flavor score logged",
    });

    // Unrated 0 sub-scores must not pull strain summaries or analytics down
    const sum = db.listStrainSummaries().find((s) => s.strain.name === "Super Boof");
    assert.equal(sum.avg_flavor, 5);
    assert.equal(sum.avg_potency, 3.5);

    const analytics = db.computeAnalytics();
    const terpRow = analytics.terpene_insights.find((t) => t.name === "Limonene");
    assert.equal(terpRow.avg_flavor_score, 5);
    const growerRow = analytics.grower_insights.find((g) => g.grower === "Craft Lab");
    assert.equal(growerRow.avg_value_score, 4);

    // Export -> import preserves both dated reviews on b1
    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      const impB1 = copy.getBatch(b1.id);
      assert.equal(impB1.reviews.length, 2);
    } finally {
      copy.close();
    }

    // Deleting r2 falls back batch.review cleanly to r1
    db.deleteReview(r2.id);
    const afterDel = db.getBatch(b1.id);
    assert.equal(afterDel.reviews.length, 1);
    assert.equal(afterDel.review.id, r1.id);
  } finally {
    db.close();
  }

  // Legacy schema migration: reviews table with UNIQUE(batch_id) must allow adding a second review
  const dir = makeTempDir();
  const dbPath = path.join(dir, "legacy-rev-unique.db");
  try {
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE strains (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE COLLATE NOCASE,
        strain_type TEXT NOT NULL DEFAULT 'hybrid',
        sativa_pct INTEGER,
        lineage TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );
      CREATE TABLE batches (
        id TEXT PRIMARY KEY,
        strain_id TEXT REFERENCES strains(id) ON DELETE RESTRICT,
        category TEXT NOT NULL DEFAULT 'flower',
        grower TEXT NOT NULL DEFAULT '',
        dispensary TEXT NOT NULL DEFAULT '',
        purchase_date TEXT NOT NULL,
        harvest_date TEXT NOT NULL DEFAULT '',
        batch_code TEXT NOT NULL DEFAULT '',
        initial_amount REAL NOT NULL,
        remaining_amount REAL NOT NULL,
        unit TEXT NOT NULL DEFAULT 'g',
        pieces_total INTEGER,
        pieces_remaining INTEGER,
        price REAL NOT NULL DEFAULT 0,
        thc_pct REAL,
        cbd_pct REAL,
        total_terps_pct REAL,
        terpenes_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'active',
        is_pinned INTEGER NOT NULL DEFAULT 1,
        photos_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
      );
      CREATE TABLE reviews (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL UNIQUE REFERENCES batches(id) ON DELETE CASCADE,
        overall_rating REAL NOT NULL DEFAULT 4.0,
        flavor_score REAL NOT NULL DEFAULT 0,
        potency_score REAL NOT NULL DEFAULT 0,
        smoothness_score REAL NOT NULL DEFAULT 0,
        bag_appeal_score REAL NOT NULL DEFAULT 0,
        value_score REAL NOT NULL DEFAULT 0,
        effects_json TEXT NOT NULL DEFAULT '[]',
        flavors_json TEXT NOT NULL DEFAULT '[]',
        negatives_json TEXT NOT NULL DEFAULT '[]',
        would_buy_again INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT 'First legacy review',
        updated_at TEXT NOT NULL
      );
      INSERT INTO strains (id, name, strain_type, created_at) VALUES ('s1', 'Jack Herer', 'sativa', '2026-11-01T00:00:00Z');
      INSERT INTO batches (id, strain_id, category, purchase_date, initial_amount, remaining_amount, unit, price, created_at)
        VALUES ('b1', 's1', 'flower', '2026-11-01', 3.5, 3.5, 'g', 35, '2026-11-01T00:00:00Z');
      INSERT INTO reviews (id, batch_id, updated_at) VALUES ('r-legacy', 'b1', '2026-11-02T00:00:00Z');
    `);
    raw.close();

    const upgraded = new TerpDatabase(dbPath);
    try {
      const rSecond = upgraded.upsertReview({
        batch_id: "b1",
        create_new: true,
        label: "Later revisit",
        overall_rating: 4.5,
        would_buy_again: true,
        notes: "Still hits great",
      });
      const b = upgraded.getBatch("b1");
      assert.equal(b.reviews.length, 2);
      assert.equal(b.reviews.some((r) => r.id === rSecond.id && r.label === "Later revisit"), true);
    } finally {
      upgraded.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("live sesh updateCheckin, Mix partner_batch_id round-trip, deleteHit hit_id unlink, extended strain review & merge, and note re-scoping", () => {
  const db = new TerpDatabase(":memory:");
  try {
    const herb = db.createBatch({
      strain_name: "GMO Cookies",
      strain_type: "indica",
      category: "flower",
      initial_amount: 7,
      price: 60,
    });
    const rosin = db.createBatch({
      strain_name: "Papaya",
      strain_type: "hybrid",
      category: "concentrate",
      concentrate_kind: "live_rosin",
      initial_amount: 1,
      price: 55,
    });

    const hitRes = db.logHit({
      mix: {
        flower_batch_id: herb.id,
        flower_amount: 0.16,
        concentrate_batch_id: rosin.id,
        concentrate_kind: "live_rosin",
        concentrate_amount: 0.04,
        method: "dry_herb_vape",
      },
    });

    const sesh = db.addCheckin({
      batch_id: herb.id,
      entry_kind: "sesh",
      overall_rating: 0,
      trend: "better",
      method: "dry_herb_vape",
      setup_note: "190C Venty sandwich",
      partner_batch_id: rosin.id,
      mix_summary: "GMO Cookies + Papaya",
      hit_id: hitRes.hit.id,
      effects: ["Relaxed", "Euphoric"],
      negatives: ["Dry Mouth"],
      moments: [
        { time: "00:35", text: "Tropical garlic terp wave" },
        { time: "04:10", text: "Heavy eyelids" },
      ],
      aromas: ["Gassy: Petrol"],
      tastes: ["Tropical"],
      note: "Insane combo bowl",
    });

    assert.equal(sesh.entry_kind, "sesh");
    assert.equal(sesh.overall_rating, 0);
    assert.equal(sesh.partner_batch_id, rosin.id);
    assert.equal(sesh.moments.length, 2);

    // Partner concentrate batch also sees the Mix sesh in its checkins
    assert.equal(db.getBatch(rosin.id).checkins.some((c) => c.id === sesh.id), true);

    // Update sesh rating, moments, and note
    const updatedSesh = db.updateCheckin(sesh.id, {
      overall_rating: 5,
      setup_note: "195C step up",
      effects: ["Relaxed", "Sleepy"],
      moments: [...sesh.moments, { time: "08:00", text: "Clean AVB" }],
      note: "Insane combo bowl (updated)",
    });
    assert.equal(updatedSesh.overall_rating, 5);
    assert.equal(updatedSesh.setup_note, "195C step up");
    assert.equal(updatedSesh.moments.length, 3);

    // Export & re-import with duplicated checkin ID across batches succeeds cleanly
    const copy = new TerpDatabase(":memory:");
    try {
      copy.importJson(db.exportJson());
      const impHerb = copy.getBatch(herb.id);
      const impRosin = copy.getBatch(rosin.id);
      assert.equal(impHerb.checkins.find((c) => c.id === sesh.id)?.moments.length, 3);
      assert.equal(impRosin.checkins.some((c) => c.id === sesh.id), true);
    } finally {
      copy.close();
    }

    // Deleting the linked hit clears checkins.hit_id
    db.deleteHit(hitRes.hit.id);
    assert.equal(db.getBatch(herb.id).checkins.find((c) => c.id === sesh.id).hit_id, null);

    // Extended strain review fields + rebuy_tier sync + mergeStrains union
    const strains = db.listStrainsRaw();
    const gmo = strains.find((s) => s.name === "GMO Cookies");
    const pap = strains.find((s) => s.name === "Papaya");

    const gmoRev = db.saveStrainReview(gmo.id, {
      overall_rating: 4.5,
      rebuy_tier: "staple",
      time_of_day: ["Evening", "Nightcap"],
      aromas: ["Gassy: Garlic"],
      flavors: ["Earthy"],
      effects: ["Hungry"],
      negatives: ["Dry Mouth"],
      notes: "Nighttime staple",
    });
    assert.equal(gmoRev.rebuy_tier, "staple");
    assert.equal(gmoRev.would_buy_again, true);
    assert.deepEqual(gmoRev.time_of_day, ["Evening", "Nightcap"]);

    db.saveStrainReview(pap.id, {
      overall_rating: 4,
      rebuy_tier: "grower",
      time_of_day: ["Afternoon"],
      aromas: ["Fruity"],
      flavors: ["Tropical"],
      effects: ["Uplifted"],
      negatives: ["Dry Eyes"],
      notes: "Look for fresh wash",
    });

    db.mergeStrains(pap.id, gmo.id);
    const mergedStrain = db.listStrainsRaw().find((s) => s.id === gmo.id);
    assert.equal(mergedStrain.review.rebuy_tier, "staple");
    assert.deepEqual(mergedStrain.review.time_of_day, ["Evening", "Nightcap", "Afternoon"]);
    assert.deepEqual(mergedStrain.review.aromas, ["Gassy: Garlic", "Fruity"]);
    assert.deepEqual(mergedStrain.review.flavors, ["Earthy", "Tropical"]);

    // Note update switching target from strain_id -> batch_id
    const note = db.addNote({ strain_id: gmo.id, body: "Cure tip" });
    assert.equal(note.strain_id, gmo.id);
    assert.equal(note.batch_id, null);
    const rescoped = db.updateNote(note.id, "Cure tip moved to jar", { batch_id: herb.id, strain_id: null });
    assert.equal(rescoped.strain_id, null);
    assert.equal(rescoped.batch_id, herb.id);
    assert.equal(rescoped.body, "Cure tip moved to jar");
  } finally {
    db.close();
  }
});


test("review fixes: legacy 1-5 backups rescale on import, partial batch updates keep stored fields, one pin after finishing a jar, deducted amount round-trips", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "fixes.db"));
  const dir2 = makeTempDir();
  try {
    const photo = "11111111-2222-3333-4444-555555555555.jpg";
    const a = db.createBatch({
      strain_name: "Alpha",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 42,
      grower: "Grower A",
      thc_pct: 24,
      terpenes: [{ name: "Limonene", pct: 1.2 }],
      photos: [photo],
    });
    const b = db.createBatch({ strain_name: "Beta", category: "flower", initial_amount: 3.5, unit: "g" });
    const c = db.createBatch({ strain_name: "Gamma", category: "flower", initial_amount: 3.5, unit: "g" });

    // Partial update: only the batch code changes
    const patched = db.updateBatch({ id: a.id, batch_code: "X1" });
    assert.equal(patched.batch_code, "X1");
    assert.equal(patched.price, 42);
    assert.equal(patched.grower, "Grower A");
    assert.equal(patched.thc_pct, 24);
    assert.deepEqual(patched.photos, [photo]);
    assert.equal(patched.terpenes.length, 1);
    assert.deepEqual(db.getUnreferencedPhotos([photo]), []);
    // An explicit empty list still clears
    assert.deepEqual(db.updateBatch({ id: a.id, photos: [] }).photos, []);

    // Finishing an unpinned jar must not create a second pin
    db.pinBatch(a.id);
    db.markBatchEmpty(b.id);
    const pinned = db.listBatches().filter((x) => x.is_pinned);
    assert.deepEqual(pinned.map((x) => x.id), [a.id]);
    // Finishing the pinned jar hands the pin on
    db.markBatchEmpty(a.id);
    assert.deepEqual(
      db.listBatches().filter((x) => x.is_pinned).map((x) => x.id),
      [c.id],
    );

    // deducted_amount survives export -> import
    db.setPoolTotal("flower", 0.1);
    const { hit } = db.logHit({ batch_id: c.id, method: "bong", amount: 0.5, count: 1 });
    db.upsertReview({ batch_id: c.id, overall_rating: 9, flavor_score: 8, create_new: true });
    const exported = JSON.parse(db.exportJson());
    assert.equal(exported.version, 4);
    const exportedHit = exported.hits.find((h) => h.id === hit.id);
    assert.ok(Math.abs(exportedHit.deducted_amount - 0.1) < 1e-9);

    const db2 = new TerpDatabase(path.join(dir2, "restore.db"));
    try {
      db2.importJson(JSON.stringify(exported));
      // Version 4 ratings are imported as they are
      const restored = db2.listBatches().find((x) => x.id === c.id);
      assert.equal(restored.reviews[0].overall_rating, 9);
      const before = db2.getPools().flower.remaining_amount;
      db2.deleteHit(hit.id);
      assert.ok(Math.abs(db2.getPools().flower.remaining_amount - before - 0.1) < 1e-9);
    } finally {
      db2.close();
    }

    // A pre-1-10 backup (version 3, no burn_score / hit_id / rebuy_tier) is doubled
    const legacy = {
      version: 3,
      exported_at: new Date().toISOString(),
      strains: [
        { id: "ls1", name: "Legacy Kush", strain_type: "hybrid", review: { overall_rating: 5, would_buy_again: true } },
      ],
      batches: [
        {
          id: "lb1",
          strain_id: "ls1",
          strain_name: "Legacy Kush",
          category: "flower",
          initial_amount: 3.5,
          remaining_amount: 3.5,
          unit: "g",
          status: "active",
          reviews: [{ id: "lr1", overall_rating: 4.5, flavor_score: 5, potency_score: 0 }],
          checkins: [{ id: "lc1", overall_rating: 4, note: "old sesh" }],
        },
      ],
      hits: [],
    };
    const fresh = (name) => new TerpDatabase(path.join(dir2, name));
    const dbLegacy = fresh("legacy.db");
    try {
      dbLegacy.importJson(JSON.stringify(legacy));
      const lb = dbLegacy.listBatches().find((x) => x.id === "lb1");
      assert.equal(lb.reviews[0].overall_rating, 9);
      assert.equal(lb.reviews[0].flavor_score, 10);
      assert.equal(lb.reviews[0].potency_score, 0);
      assert.equal(lb.checkins[0].overall_rating, 8);
    } finally {
      dbLegacy.close();
    }

    // v0.1.5 also wrote version 3, but already on the 1-10 scale: left alone
    const v015 = structuredClone(legacy);
    v015.batches[0].reviews[0] = { id: "lr1", overall_rating: 4.5, flavor_score: 5, burn_score: 0 };
    const db015 = fresh("v015.db");
    try {
      db015.importJson(JSON.stringify(v015));
      const lb = db015.listBatches().find((x) => x.id === "lb1");
      assert.equal(lb.reviews[0].overall_rating, 4.5);
      assert.equal(lb.checkins[0].overall_rating, 4);
    } finally {
      db015.close();
    }
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test("pool cycles: reactivating a finished jar and undoing an old hit add no phantom stock; import merges pools; calibration checks units", () => {
  const dir = makeTempDir();
  const dir2 = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "cycles.db"));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
  const flower = () => db.getPools().flower;
  const jar = (name) =>
    db.createBatch({ strain_name: name, category: "flower", initial_amount: 3.5, unit: "g", price: 35 });
  try {
    // Same cycle: empty -> active again must not count the jar twice
    const a = jar("Cycle A");
    const b = jar("Cycle B");
    near(flower().remaining_amount, 7);
    db.markBatchEmpty(a.id);
    near(flower().remaining_amount, 7);
    db.updateBatch({ id: a.id, status: "active" });
    near(flower().remaining_amount, 7);
    near(flower().cycle_bought_amount, 7);
    // Archive / unarchive stays the inverse pair it always was
    db.updateBatch({ id: a.id, status: "archived" });
    near(flower().remaining_amount, 3.5);
    db.updateBatch({ id: a.id, status: "active" });
    near(flower().remaining_amount, 7);
    // The same through the edit dialog path (status -> empty, then back)
    db.updateBatch({ id: a.id, status: "empty" });
    db.updateBatch({ id: a.id, status: "active" });
    near(flower().remaining_amount, 7);

    // Undo within the cycle restores, but never past what was bought
    const { hit: h1 } = db.logHit({ category: "flower", method: "bong", amount: 1, count: 1 });
    near(flower().remaining_amount, 6);
    db.setPoolTotal("flower", 7); // re-weighed: the scale says it is all still there
    db.deleteHit(h1.id);
    near(flower().remaining_amount, 7);

    // A hit from a finished cycle gives nothing back to the next one
    const { hit: old } = db.logHit({ category: "flower", method: "bong", amount: 1, count: 1 });
    db.markBatchEmpty(a.id);
    db.markBatchEmpty(b.id); // last jar: cycle ends
    near(flower().remaining_amount, 0);
    const c = jar("Cycle C");
    near(flower().remaining_amount, 3.5);
    db.deleteHit(old.id);
    near(flower().remaining_amount, 3.5);
    assert.equal(db.listHits(10).some((h) => h.id === old.id), false);
    // A jar finished in the previous cycle is a fresh buy when it comes back
    db.updateBatch({ id: a.id, status: "active" });
    near(flower().remaining_amount, 7);
    near(flower().cycle_bought_amount, 7);

    // Import into a stash that already has jars: pools merge, one pin survives
    const other = new TerpDatabase(path.join(dir2, "other.db"));
    let bundle;
    try {
      other.createBatch({ strain_name: "Imported", category: "flower", initial_amount: 2, unit: "g" });
      bundle = other.exportJson();
    } finally {
      other.close();
    }
    db.pinBatch(c.id);
    db.importJson(bundle);
    near(flower().remaining_amount, 9);
    near(flower().cycle_bought_amount, 9);
    assert.deepEqual(
      db.listBatches().filter((x) => x.is_pinned).map((x) => x.id),
      [c.id],
    );
    // Importing the same backup again adds nothing
    db.importJson(bundle);
    near(flower().remaining_amount, 9);

    // Calibration: a dose measured in another unit than the method's is refused
    assert.throws(() => db.applyCalibration("tincture", 33, "mg"), /measured in mg/);
    assert.equal(db.applyCalibration("tincture", 0.8, "mL").default_doses.tincture, 0.8);
    assert.equal(db.applyCalibration("bong", 0.25).default_doses.bong, 0.25);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
  }
});

test("single-row getBatch, analytics revision cache invalidation, and bootstrapWire", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "cache.db"));
  try {
    const b1 = db.createBatch({
      strain_name: "Tropicana Cookies",
      category: "flower",
      initial_amount: 3.5,
      unit: "g",
      price: 35,
      terpenes: [{ name: "Limonene", pct: 0.72 }, { name: "Caryophyllene", pct: 0.41 }],
      bud_flaws: ["Too Dry"],
    });
    db.upsertReview({ batch_id: b1.id, overall_rating: 8.5, aromas: ["Citrus"], effects: ["Uplifted"] });
    db.addCheckin({ batch_id: b1.id, overall_rating: 8, trend: "same", aromas: ["Citrus"] });
    db.addNote({ batch_id: b1.id, body: "Vapes great at 185C" });
    db.logHit({ batch_id: b1.id, method: "bong", amount: 0.2, count: 1 });

    // O(1) getBatch must match full listBatches() hydration exactly
    const single = db.getBatch(b1.id);
    const fromList = db.listBatches().find((x) => x.id === b1.id);
    assert.deepEqual(single, fromList);
    assert.equal(db.getBatch("missing-id"), null);

    // Analytics cache hits on repeat call and invalidates immediately on mutation
    const a1 = db.computeAnalytics();
    const a2 = db.computeAnalytics();
    assert.equal(a1, a2);
    assert.equal(a1.burn_rate.today_hits, 1);

    const h2 = db.logHit({ batch_id: b1.id, method: "bong", amount: 0.2, count: 1 });
    assert.ok(db._analyticsHitsCache && db._analyticsHitsCache.rows.length === 2);
    const a3 = db.computeAnalytics();
    assert.notEqual(a3, a1);
    assert.equal(a3.burn_rate.today_hits, 2);

    // Mix hit updates incremental hits cache as 1 session (2 legs with shared mix_group_id)
    const c1 = db.createBatch({
      strain_name: "Gorilla Glue Rosin",
      category: "concentrate",
      concentrate_kind: "live_rosin",
      initial_amount: 1.0,
      unit: "g",
      price: 60,
    });
    const mixRes = db.logHit({
      mix: {
        flower_batch_id: b1.id,
        flower_amount: 0.2,
        concentrate_batch_id: c1.id,
        concentrate_amount: 0.05,
        method: "dry_herb_vape",
        count: 1,
      },
    });
    assert.ok(db._analyticsHitsCache && db._analyticsHitsCache.rows.length === 4);
    const a4 = db.computeAnalytics();
    assert.equal(a4.burn_rate.today_hits, 3);

    // deleteHit invalidates hits cache via SQLite TEMP trigger
    db.deleteHit(mixRes.hit.id);
    const a5 = db.computeAnalytics();
    assert.equal(a5.burn_rate.today_hits, 2);

    // Direct SQL mutation on hits also invalidates both caches via TEMP trigger + total_changes()
    db.db
      .prepare("UPDATE hits SET logged_at = ? WHERE id = ?")
      .run(new Date(Date.now() - 10 * 86_400_000).toISOString(), h2.hit.id);
    const a6 = db.computeAnalytics();
    assert.equal(a6.burn_rate.today_hits, 1);

    // bootstrapWire strips redundant nested strain batches while keeping full batches list
    const full = db.bootstrap();
    const wire = db.bootstrapWire();
    assert.equal(full.strains[0].batches.length, 1);
    assert.deepEqual(wire.strains[0].batches, []);
    assert.equal(wire.batches.length, full.batches.length);
  } finally {
    db.close();
  }

  // Reopening on-disk DB hits SCHEMA_USER_VERSION fast-path cleanly and retains all data
  const reopened = new TerpDatabase(path.join(dir, "cache.db"));
  try {
    const boot2 = reopened.bootstrapWire();
    assert.equal(boot2.batches.length, 2);
    assert.equal(boot2.analytics.burn_rate.today_hits, 1);
  } finally {
    reopened.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("vape carts carry a cartridge type (510 or AIO) through edits, other formats and a backup", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "cart-type.db"));
  const dir2 = makeTempDir();
  const db2 = new TerpDatabase(path.join(dir2, "cart-type-2.db"));
  try {
    const base = {
      strain_name: "Super Lemon Haze",
      strain_type: "sativa",
      sativa_pct: 80,
      lineage: "",
      grower: "",
      dispensary: "",
      purchase_date: "2026-11-01",
      harvest_date: "",
      batch_code: "",
      initial_amount: 1,
      unit: "mL",
      pieces_total: null,
      price: 35,
      thc_pct: 84,
      cbd_pct: null,
      cbg_pct: null,
      total_terps_pct: null,
      terpenes: [],
      photos: [],
      pin_active: false,
    };
    const aio = db.createBatch({ ...base, category: "cart", concentrate_kind: "live_resin", cart_type: "aio" });
    assert.equal(aio.cart_type, "aio");
    assert.equal(db.createBatch({ ...base, category: "cart" }).cart_type, "");
    assert.equal(
      db.createBatch({ ...base, category: "flower", unit: "g", cart_type: "510" }).cart_type,
      "",
      "only carts have a cartridge type",
    );
    assert.throws(() => db.createBatch({ ...base, category: "cart", cart_type: "pod" }), /cart_type/);

    // An older phone that doesn't know the field leaves it alone
    assert.equal(db.updateBatch({ id: aio.id, price: 40 }).cart_type, "aio");
    assert.equal(db.updateBatch({ id: aio.id, cart_type: "510" }).cart_type, "510");
    assert.equal(db.listBatches().find((b) => b.id === aio.id).cart_type, "510");

    db2.importJson(db.exportJson());
    assert.equal(db2.listBatches().find((b) => b.id === aio.id).cart_type, "510");

    assert.equal(db.updateBatch({ id: aio.id, category: "concentrate", unit: "g" }).cart_type, "");
  } finally {
    db.close();
    db2.close();
  }
});

test("a database from before the cartridge type gains the column when it is opened", () => {
  const dir = makeTempDir();
  const dbPath = path.join(dir, "old.db");
  let db = new TerpDatabase(dbPath);
  try {
    // Put the file back to how the previous release left it: schema version 7, no cart_type
    db.db.exec("ALTER TABLE batches DROP COLUMN cart_type; PRAGMA user_version = 7;");
    db.close();
    db = new TerpDatabase(dbPath);
    const cart = db.createBatch({
      strain_name: "Cuban Linx",
      strain_type: "sativa",
      sativa_pct: 85,
      lineage: "",
      category: "cart",
      cart_type: "510",
      purchase_date: "2026-11-01",
      initial_amount: 1,
      unit: "mL",
      price: 40,
      terpenes: [],
      photos: [],
    });
    assert.equal(cart.cart_type, "510");
  } finally {
    db.close();
  }
});

test("a database from before trichomes gains the column when it is opened", () => {
  const dir = makeTempDir();
  const dbPath = path.join(dir, "old.db");
  let db = new TerpDatabase(dbPath);
  try {
    const batch = db.createBatch({
      strain_name: "Tropicana Cookies",
      strain_type: "hybrid",
      sativa_pct: 50,
      lineage: "",
      category: "flower",
      purchase_date: "2026-11-01",
      initial_amount: 3.5,
      unit: "g",
      price: 35,
      terpenes: [],
      photos: [],
    });
    // Put the file back to how the previous release left it: schema version 8, no trichomes_json
    db.db.exec("ALTER TABLE reviews DROP COLUMN trichomes_json; PRAGMA user_version = 8;");
    db.close();
    db = new TerpDatabase(dbPath);
    const saved = db.upsertReview({
      batch_id: batch.id,
      overall_rating: 8,
      flavor_score: 0,
      potency_score: 0,
      smoothness_score: 0,
      bag_appeal_score: 0,
      value_score: 0,
      effects: [],
      aromas: [],
      flavors: [],
      negatives: [],
      trichomes: { ratio: { clear: 15, amber: 20 }, heads: "intact" },
      would_buy_again: true,
      notes: "",
    });
    assert.deepEqual(saved.trichomes.ratio, { clear: 15, cloudy: 65, amber: 20 });
    assert.equal(db.getBatch(batch.id).review.trichomes.heads, "intact");
  } finally {
    db.close();
  }
});

test("restoring a backup never leaves blank pictures, and photos come back once their files are there", async () => {
  const { importBackupJson } = await import("./backup.mjs");
  const png = `data:image/png;base64,${fs
    .readFileSync(new URL("../public/icon-192.png", import.meta.url))
    .toString("base64")}`;
  const dirA = makeTempDir();
  const dbA = new TerpDatabase(path.join(dirA, "a.db"));
  const photosA = new PhotoStore(dirA);
  const dirB = makeTempDir();
  const dbB = new TerpDatabase(path.join(dirB, "b.db"));
  const photosB = new PhotoStore(dirB);
  try {
    const photo = photosA.saveDataUrl(png, png);
    const jar = dbA.createBatch({
      strain_name: "Pink Kush",
      strain_type: "indica",
      sativa_pct: null,
      lineage: "",
      category: "flower",
      purchase_date: "2026-11-01",
      initial_amount: 3.5,
      unit: "g",
      price: 30,
      terpenes: [],
      photos: [photo],
    });
    const backup = dbA.exportJson();
    assert.ok(!backup.includes("base64"), "a backup holds file names, never the images");
    const photosOf = (db) => db.listBatches().find((b) => b.id === jar.id).photos;

    // The same PC still has the file: nothing is lost
    assert.doesNotMatch(importBackupJson(dbA, photosA, backup), /left off/);
    assert.deepEqual(photosOf(dbA), [photo]);

    // Another PC without the photos folder: the jar restores with no dead picture
    assert.match(importBackupJson(dbB, photosB, backup), /1 photo is not on this PC/);
    assert.deepEqual(photosOf(dbB), []);

    // Copy the photos folder over, restore again: the picture is back
    fs.cpSync(photosA.dir, photosB.dir, { recursive: true });
    assert.doesNotMatch(importBackupJson(dbB, photosB, backup), /left off/);
    assert.deepEqual(photosOf(dbB), [photo]);
    assert.ok(photosB.readBytes(photo).bytes.length > 0);

    assert.throws(() => importBackupJson(dbB, photosB, "{nope"), /Invalid JSON/);
    assert.throws(() => importBackupJson(dbB, photosB, "{}"), /Invalid TerpJar backup/);
  } finally {
    dbA.close();
    dbB.close();
  }
});

test("sample pack dates move by whole days and keep their time of day", () => {
  const local = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);
  const bundle = {
    exported_at: local(2026, 3, 1, 9).toISOString(),
    batches: [{ purchase_date: "2026-02-20", harvest_date: "2026-01-15", created_at: local(2026, 2, 20, 16, 30).toISOString() }],
    hits: [
      { id: "old", logged_at: local(2026, 2, 27, 21, 15).toISOString() },
      { id: "today-early", logged_at: local(2026, 3, 1, 8, 0).toISOString() },
      { id: "mix-a", logged_at: local(2026, 3, 1, 20, 0).toISOString() },
      { id: "mix-b", logged_at: local(2026, 3, 1, 20, 0).toISOString() },
      { id: "today-late", logged_at: local(2026, 3, 1, 22, 30).toISOString() },
    ],
  };
  // Loaded ten days later, at two in the afternoon
  const now = local(2026, 3, 11, 14, 0);
  shiftSampleBundle(bundle, now);
  const at = (id) => new Date(bundle.hits.find((h) => h.id === id).logged_at);

  assert.equal(bundle.batches[0].purchase_date, "2026-03-02");
  assert.equal(bundle.batches[0].harvest_date, "2026-01-25");
  assert.equal(new Date(bundle.batches[0].created_at).getHours(), 16);
  // An evening session two days before the pack was built is still at 21:15
  assert.deepEqual([at("old").getDate(), at("old").getHours(), at("old").getMinutes()], [9, 21, 15]);
  assert.deepEqual([at("today-early").getDate(), at("today-early").getHours()], [11, 8]);
  // Tonight's sessions haven't happened yet: they land just before now, in order
  assert.ok(at("mix-a") < now && at("today-late") < now);
  assert.equal(at("mix-a").getTime(), at("mix-b").getTime());
  assert.ok(at("mix-a") < at("today-late"));
  assert.ok(now - at("mix-a") <= 2 * 3600_000);
});

test("a sample pack loaded in the morning has no sessions crammed in before breakfast", () => {
  const local = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);
  const bundle = {
    exported_at: local(2026, 3, 1, 23).toISOString(),
    batches: [
      { id: "old-jar", created_at: local(2026, 2, 1, 16).toISOString() },
      { id: "new-jar", created_at: local(2026, 2, 26, 16).toISOString() },
    ],
    hits: [
      { id: "a", batch_id: "old-jar", logged_at: local(2026, 3, 1, 20, 0).toISOString() },
      { id: "b", batch_id: "new-jar", logged_at: local(2026, 3, 1, 21, 30).toISOString() },
    ],
  };
  shiftSampleBundle(bundle, local(2026, 3, 1, 8, 15));
  const at = (id) => new Date(bundle.hits.find((h) => h.id === id).logged_at);
  // Tonight's sessions go to the same hour a week back, or to yesterday for a jar bought since
  assert.deepEqual([at("a").getMonth() + 1, at("a").getDate(), at("a").getHours()], [2, 22, 20]);
  assert.deepEqual([at("b").getMonth() + 1, at("b").getDate(), at("b").getHours(), at("b").getMinutes()], [2, 28, 21, 30]);
});

test("shiftSampleBundle keeps mix halves together and never dates a hit before its jar was bought", () => {
  const local = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min);
  const bundle = {
    exported_at: local(2026, 3, 1, 23).toISOString(),
    batches: [
      { id: "old-rosin", created_at: local(2026, 2, 15, 16).toISOString() },
      { id: "recent-flower", created_at: local(2026, 2, 26, 16).toISOString() },
      { id: "bought-today", created_at: local(2026, 3, 1, 12).toISOString() },
    ],
    hits: [
      { id: "mix-rosin", batch_id: "old-rosin", mix_group_id: "mg-1", logged_at: local(2026, 3, 1, 20, 0).toISOString() },
      { id: "mix-flower", batch_id: "recent-flower", mix_group_id: "mg-1", logged_at: local(2026, 3, 1, 20, 0).toISOString() },
      { id: "today-hit", batch_id: "bought-today", logged_at: local(2026, 3, 1, 21, 0).toISOString() },
    ],
  };
  const now = local(2026, 3, 1, 8, 15);
  shiftSampleBundle(bundle, now);
  const mixRosin = bundle.hits.find((h) => h.id === "mix-rosin").logged_at;
  const mixFlower = bundle.hits.find((h) => h.id === "mix-flower").logged_at;
  const todayHit = Date.parse(bundle.hits.find((h) => h.id === "today-hit").logged_at);
  const todayBought = Date.parse(bundle.batches.find((b) => b.id === "bought-today").created_at);
  assert.equal(mixRosin, mixFlower, "both legs of a mix keep the same logged_at");
  assert.ok(Date.parse(mixRosin) >= Date.parse(bundle.batches.find((b) => b.id === "recent-flower").created_at));
  assert.ok(todayHit > todayBought && todayHit < now.getTime(), "a same-day jar hit stays between purchase and now");
});

test("the shipped sample pack imports, and its pools hold what the open jars hold", () => {
  const dir = makeTempDir();
  const db = new TerpDatabase(path.join(dir, "sample.db"));
  try {
    const raw = fs.readFileSync(new URL("../sample-data/terpjar-sample.json", import.meta.url), "utf8");
    db.importJson(JSON.stringify(shiftSampleBundle(JSON.parse(raw))));
    const batches = db.listBatches();
    const hits = db.listHits(100000);
    assert.ok(batches.length >= 25 && hits.length >= 400);
    assert.ok(hits.every((h) => Date.parse(h.logged_at) <= Date.now()), "no session is in the future");

    for (const category of ["flower", "concentrate"]) {
      const open = batches.filter((b) => b.category === category && b.status === "active");
      const ids = new Set(open.map((b) => b.id));
      const bought = open.reduce((s, b) => s + b.initial_amount, 0);
      const used = hits.filter((h) => ids.has(h.batch_id)).reduce((s, h) => s + h.amount, 0);
      const pool = db.getPools()[category].remaining_amount;
      assert.ok(Math.abs(pool - (bought - used)) < 0.05, `${category} pool ${pool} vs ${bought - used}`);
    }
    // Every finished flower jar was used up, not just marked empty
    for (const b of batches.filter((x) => x.category === "flower" && x.status === "empty")) {
      const used = hits.filter((h) => h.batch_id === b.id).reduce((s, h) => s + h.amount, 0);
      assert.ok(Math.abs(used - b.initial_amount) < 0.01, `${b.strain_name}: ${used} of ${b.initial_amount}`);
    }
  } finally {
    db.close();
  }
});
