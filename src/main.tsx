import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/schibsted-grotesk/wght.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import "@fontsource-variable/jetbrains-mono/wght.css";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "./styles/terpjar.css";
import { ACCENT_PREF_KEY, loadPrefs } from "./prefs";
import { loadThemeFamily } from "./theme";
import { applyLangAttribute } from "./i18n";
import { App } from "./App";

applyLangAttribute();
const initFamily = loadThemeFamily();
const initPrefs = loadPrefs();
if (typeof document !== "undefined") {
  const root = document.documentElement;
  root.setAttribute("data-theme", initFamily);
  root.setAttribute(
    "data-mode",
    window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
  );
  root.setAttribute("data-accent", initPrefs[ACCENT_PREF_KEY[initFamily]]);
  root.setAttribute("data-density", initPrefs.density);
  root.setAttribute("data-motion", initPrefs.motion);
  root.setAttribute("data-fp", initPrefs.fingerprints ? "on" : "off");
  root.setAttribute("data-fp-color", initPrefs.fingerprintColor ? "on" : "off");
  root.setAttribute("data-clock", initPrefs.clock);
  root.style.zoom = initPrefs.textSize === 100 ? "" : String(initPrefs.textSize / 100);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
