// Redraws the Windows icons (taskbar, tray, installer) from public/icon.svg,
// the same drawing the Tailscale App Hub and the phone show for TerpJar.
// Run with: npx electron scripts/make-icons.mjs
import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = (name) => path.join(root, "build", name);

const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

/** Draws the SVG once, large; every icon size is scaled down from that. */
async function drawLarge() {
  const win = new BrowserWindow({
    width: 512,
    height: 512,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  await win.loadFile(path.join(root, "public", "icon.svg"));
  await new Promise((r) => setTimeout(r, 300));
  const shot = await win.webContents.capturePage();
  win.destroy();
  return shot;
}

/** An .ico is a small directory followed by the PNG of each size. */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, at);
    header.writeUInt8(size >= 256 ? 0 : size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.png)]);
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  try {
    const pngs = [];
    const large = await drawLarge();
    for (const size of ICO_SIZES) {
      pngs.push({ size, png: large.resize({ width: size, height: size, quality: "best" }).toPNG() });
    }
    const by = (size) => pngs.find((p) => p.size === size).png;
    fs.mkdirSync(path.join(root, "build"), { recursive: true });
    fs.writeFileSync(out("icon.ico"), ico(pngs));
    fs.writeFileSync(out("32x32.png"), by(32));
    fs.writeFileSync(out("128x128.png"), by(128));
    fs.writeFileSync(out("128x128@2x.png"), by(256));
    console.log("Icons written to build/");
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
