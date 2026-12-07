import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const builtHtml = path.join(root, "dist", "index.html");

function latestMtime(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const st = fs.statSync(targetPath);
  if (!st.isDirectory()) return st.mtimeMs;
  let max = st.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const child = path.join(targetPath, entry.name);
    const t = entry.isDirectory() ? latestMtime(child) : fs.statSync(child).mtimeMs;
    if (t > max) max = t;
  }
  return max;
}

function needsBuild() {
  if (!fs.existsSync(builtHtml)) return true;
  const builtAt = fs.statSync(builtHtml).mtimeMs;
  const inputs = ["index.html", "package.json", "tsconfig.json", "vite.config.ts", "src", "public"];
  for (const rel of inputs) {
    if (latestMtime(path.join(root, rel)) > builtAt) return true;
  }
  return false;
}

if (needsBuild()) {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  const res = spawnSync(npmCmd, ["run", "build"], {
    cwd: root,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  process.exit(res.status ?? 1);
}
