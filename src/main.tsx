import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/schibsted-grotesk/wght.css";
import "./styles/terpjar.css";
import { ACCENT_PREF_KEY, loadPrefs } from "./prefs";
import { ensureThemeFonts, loadThemeFamily } from "./theme";
import { App } from "./App";

const initFamily = loadThemeFamily();
const initPrefs = loadPrefs();
if (typeof document !== "undefined") {
  const root = document.documentElement;
  root.setAttribute("data-theme", initFamily);
  root.setAttribute("data-accent", initPrefs[ACCENT_PREF_KEY[initFamily]]);
  root.setAttribute("data-density", initPrefs.density);
  root.setAttribute("data-motion", initPrefs.motion);
  root.setAttribute("data-fp", initPrefs.fingerprints ? "on" : "off");
  root.setAttribute("data-fp-color", initPrefs.fingerprintColor ? "on" : "off");
  root.setAttribute("data-clock", initPrefs.clock);
  root.style.zoom = initPrefs.textSize === 100 ? "" : String(initPrefs.textSize / 100);
  ensureThemeFonts(initFamily);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
