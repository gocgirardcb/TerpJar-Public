const fs = require("node:fs");
const path = require("node:path");

function pruneExtras(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      pruneExtras(full);
    } else if (
      entry.name.endsWith(".map") ||
      entry.name.endsWith(".d.ts") ||
      entry.name.endsWith(".d.cts")
    ) {
      fs.rmSync(full, { force: true });
    }
  }
}

module.exports = async function afterPack(context) {
  const appOutDir = context.appOutDir;
  const localesDir = path.join(appOutDir, "locales");
  if (fs.existsSync(localesDir)) {
    for (const file of fs.readdirSync(localesDir)) {
      // Keep the languages the app itself speaks, so date pickers and right-click menus match.
      if (file.endsWith(".pak") && !["en-us.pak", "fr.pak"].includes(file.toLowerCase())) {
        fs.rmSync(path.join(localesDir, file), { force: true });
      }
    }
  }

  const unpackedDir = path.join(appOutDir, "resources", "app.asar.unpacked");
  pruneExtras(unpackedDir);
};
