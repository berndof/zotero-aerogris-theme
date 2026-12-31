/* AeroGris Theme — Zotero 11 native bootstrap extension */

const PLUGIN_ID = "aerogris@berndof.dev";
const PREF_PREFIX = "extensions.aerogris.";
const BASE_CHROME_SHEET = "chrome://aerogris/content/aerogris-chrome.css";
const BASE_CONTENT_SHEET = "chrome://aerogris/content/aerogris-content.css";
const APP_SHUTDOWN_REASON = 2;

const DEFAULTS = {
  palette: "aerogris-sol",
  mode: "dark",
  effect: "obsidian-caustics",
  radius: 4,
  glassOpacity: 52,
};

const VALID_PALETTES = new Set(["aerogris-sol", "aerogris"]);
const VALID_MODES = new Set(["dark", "light"]);
const VALID_EFFECTS = new Set([
  "obsidian-caustics",
  "fluted-aurora",
  "optical-traces",
  "static-glass",
  "none",
]);

const PRESETS = [
  {
    id: "sol-obsidian",
    label: "Sol Obsidian",
    swatchTop: "#8c4a67",
    swatchBottom: "#232a35",
    cfg: { palette: "aerogris-sol", mode: "dark", effect: "obsidian-caustics", radius: 4, glassOpacity: 52 },
  },
  {
    id: "sol-aurora",
    label: "Sol Aurora",
    swatchTop: "#9e5877",
    swatchBottom: "#3b434f",
    cfg: { palette: "aerogris-sol", mode: "dark", effect: "fluted-aurora", radius: 4, glassOpacity: 48 },
  },
  {
    id: "sol-traces",
    label: "Sol Traces",
    swatchTop: "#c484a1",
    swatchBottom: "#1b2028",
    cfg: { palette: "aerogris-sol", mode: "dark", effect: "optical-traces", radius: 4, glassOpacity: 50 },
  },
  {
    id: "sol-alabaster",
    label: "Sol Alabaster",
    swatchTop: "#f3f6fa",
    swatchBottom: "#7c3b58",
    cfg: { palette: "aerogris-sol", mode: "light", effect: "obsidian-caustics", radius: 4, glassOpacity: 58 },
  },
  {
    id: "slate-studio",
    label: "Slate Studio",
    swatchTop: "#616a78",
    swatchBottom: "#1b2028",
    cfg: { palette: "aerogris", mode: "dark", effect: "obsidian-caustics", radius: 4, glassOpacity: 52 },
  },
  {
    id: "slate-alabaster",
    label: "Slate Alabaster",
    swatchTop: "#f3f6fa",
    swatchBottom: "#3e5f80",
    cfg: { palette: "aerogris", mode: "light", effect: "obsidian-caustics", radius: 4, glassOpacity: 58 },
  },
  {
    id: "eco-sharp",
    label: "Eco Sharp (0% CPU)",
    swatchTop: "#874864",
    swatchBottom: "#13171d",
    cfg: { palette: "aerogris-sol", mode: "dark", effect: "static-glass", radius: 0, glassOpacity: 68 },
  },
];

const EFFECT_MENU_ITEMS = [
  ["obsidian-caustics", "Obsidian Caustics"],
  ["fluted-aurora", "Fluted Aurora"],
  ["optical-traces", "Optical Traces"],
  ["static-glass", "Static Glass (0% CPU)"],
  ["none", "None"],
];

let chromeHandle = null;
let sss = null;
let dynamicSheetURI = null;
let prefObserver = null;
let registeredPaneId = null;
let tokensBundle = null;
let extensionRootURI = null;
let batching = false;

function log(msg) {
  try {
    Zotero.debug("AeroGris: " + msg);
  } catch (_) {
    // Ignore when Zotero logger is unavailable during early teardown
  }
}

function ensureDefaultPrefs() {
  const branch = Services.prefs.getDefaultBranch(PREF_PREFIX);
  branch.setStringPref("palette", DEFAULTS.palette);
  branch.setStringPref("mode", DEFAULTS.mode);
  branch.setStringPref("effect", DEFAULTS.effect);
  branch.setIntPref("radius", DEFAULTS.radius);
  branch.setIntPref("glassOpacity", DEFAULTS.glassOpacity);
}

function getStringPref(key, fallback) {
  const full = PREF_PREFIX + key;
  try {
    if (Services.prefs.getPrefType(full) === Services.prefs.PREF_STRING) {
      return Services.prefs.getStringPref(full, fallback);
    }
  } catch (_) {}
  return fallback;
}

function getIntPref(key, fallback) {
  const full = PREF_PREFIX + key;
  try {
    if (Services.prefs.getPrefType(full) === Services.prefs.PREF_INT) {
      return Services.prefs.getIntPref(full, fallback);
    }
  } catch (_) {}
  return fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function getConfig() {
  const rawPalette = getStringPref("palette", DEFAULTS.palette);
  const rawMode = getStringPref("mode", DEFAULTS.mode);
  const rawEffect = getStringPref("effect", DEFAULTS.effect);
  const rawRadius = getIntPref("radius", DEFAULTS.radius);
  const rawOpacity = getIntPref("glassOpacity", DEFAULTS.glassOpacity);

  return {
    palette: VALID_PALETTES.has(rawPalette) ? rawPalette : DEFAULTS.palette,
    mode: VALID_MODES.has(rawMode) ? rawMode : DEFAULTS.mode,
    effect: VALID_EFFECTS.has(rawEffect) ? rawEffect : DEFAULTS.effect,
    radius: rawRadius === 0 ? 0 : 4,
    glassOpacity: clamp(Number.isFinite(rawOpacity) ? rawOpacity : DEFAULTS.glassOpacity, 15, 95),
  };
}

function computeHeaderFxKey(cfg) {
  if (cfg.effect === "none") {
    return "none";
  }
  const slugPart = cfg.palette === "aerogris-sol" ? "sol" : "slate";
  return `${cfg.effect}-${slugPart}-${cfg.mode}`;
}

function buildDynamicCSS(cfg) {
  const preset = (tokensBundle && tokensBundle[cfg.palette]) || (tokensBundle && tokensBundle["aerogris-sol"]);
  const pal = preset.palette;
  const aur = preset.aurorae;
  const lightAccent = preset.light_accent || (cfg.palette === "aerogris-sol" ? "#7c3b58" : "#3e5f80");
  const lightLink = preset.light_link || (cfg.palette === "aerogris-sol" ? "#733451" : "#2f5375");
  const r = cfg.radius;
  const panelR = r > 0 ? r + 2 : 0;
  const op = cfg.glassOpacity / 100;

  const lines = [
    `/* AeroGris live overrides: palette=${cfg.palette} mode=${cfg.mode} effect=${cfg.effect} radius=${r} opacity=${cfg.glassOpacity}% */`,
    '@-moz-document url-prefix("chrome://"), url-prefix("resource://zotero/reader/") {',
    "  :root, window, dialog, #main-window {",
    `    --ag-accent: ${pal.accent} !important;`,
    `    --ag-accent-alt: ${pal.accent_alt} !important;`,
    `    --ag-accent-hover: ${pal.accent_hover} !important;`,
    `    --ag-accent-pressed: ${pal.accent_pressed} !important;`,
    `    --ag-accent-focus: ${pal.accent_focus} !important;`,
    `    --ag-link: ${pal.link} !important;`,
    `    --ag-visited: ${pal.visited} !important;`,
    `    --ag-title-active-top: ${aur.active_top} !important;`,
    `    --ag-title-active-upper: ${aur.active_upper} !important;`,
    `    --ag-title-active-mid: ${aur.active_mid} !important;`,
    `    --ag-title-active-deep: ${aur.active_deep} !important;`,
    `    --ag-title-active-bottom: ${aur.active_bottom} !important;`,
    `    --ag-title-active-rim: ${aur.active_rim} !important;`,
    `    --ag-title-active-groove: ${aur.active_groove} !important;`,
    `    --ag-light-accent: ${lightAccent} !important;`,
    `    --ag-light-link: ${lightLink} !important;`,
    `    --ag-zotero-radius: ${r}px !important;`,
    `    --ag-zotero-panel-radius: ${panelR}px !important;`,
  ];

  if (cfg.mode === "dark") {
    const barTop = (op * 0.85).toFixed(3);
    const barBot = Math.min(0.96, op * 1.15).toFixed(3);
    const tabAlpha = Math.min(0.96, op * 0.92).toFixed(3);
    const veilAlpha = (op * 0.38).toFixed(3);
    const cardTop = (0.36 + op * 0.30).toFixed(3);
    const cardBot = (0.48 + op * 0.30).toFixed(3);

    lines.push(
      `    --ag-zotero-smoked-bar: linear-gradient(180deg, rgba(24, 29, 36, ${barTop}) 0%, rgba(18, 22, 29, ${barBot}) 100%) !important;`,
      `    --ag-zotero-smoked-tab: rgba(24, 29, 36, ${tabAlpha}) !important;`,
      `    --ag-ui-titlebar-veil: rgba(16, 20, 26, ${veilAlpha}) !important;`,
      `    --ag-zotero-card-grad: linear-gradient(180deg, rgba(35, 42, 53, ${cardTop}) 0%, rgba(22, 26, 33, ${cardBot}) 100%) !important;`,
    );
  } else {
    const barTop = Math.min(0.98, op * 0.95).toFixed(3);
    const barBot = Math.min(0.98, op * 1.15).toFixed(3);
    const tabAlpha = Math.min(0.98, op * 1.05).toFixed(3);
    const veilAlpha = (op * 0.42).toFixed(3);
    const cardTop = Math.min(0.98, 0.72 + op * 0.24).toFixed(3);
    const cardBot = Math.min(0.98, 0.82 + op * 0.16).toFixed(3);

    lines.push(
      "    /* Light — Frosted Alabaster override */",
      `    --ag-accent: ${lightAccent} !important;`,
      `    --ag-link: ${lightLink} !important;`,
      "    --ag-ui-surface-root: #e4e9f0 !important;",
      "    --ag-ui-sidepane-grad: linear-gradient(180deg, #f3f6fa 0%, #eaeff6 100%) !important;",
      "    --ag-ui-items-bg: #f7f9fc !important;",
      "    --ag-ui-itempane-grad: linear-gradient(180deg, #f3f6fa 0%, #eaeff6 100%) !important;",
      "    --ag-ui-sidenav-bg: #e6ebf2 !important;",
      "    --ag-ui-table-header-grad: linear-gradient(180deg, #fafbfd 0%, #edf1f6 100%) !important;",
      "    --ag-ui-table-header-fg: #374151 !important;",
      "    --ag-ui-item-header-grad: linear-gradient(180deg, rgba(255, 255, 255, 0.92) 0%, rgba(240, 244, 250, 0.96) 100%) !important;",
      "    --ag-ui-section-title-fg: #1e2530 !important;",
      `    --ag-ui-titlebar-veil: rgba(246, 249, 253, ${veilAlpha}) !important;`,
      "    --ag-ui-outer-border: #bcc6d4 !important;",
      "    --ag-ui-border-subtle: rgba(30, 37, 48, 0.14) !important;",
      "    --ag-ui-border-faint: rgba(30, 37, 48, 0.09) !important;",
      "    --ag-ui-border-sep: rgba(30, 37, 48, 0.16) !important;",
      "    --ag-ui-border-hover: rgba(30, 37, 48, 0.26) !important;",
      "    --ag-ui-rim-top: rgba(255, 255, 255, 0.82) !important;",
      "    --ag-ui-rim-panel: rgba(255, 255, 255, 0.90) !important;",
      "    --ag-ui-rim-soft: rgba(255, 255, 255, 0.72) !important;",
      "    --ag-ui-rim-faint: rgba(255, 255, 255, 0.60) !important;",
      "    --ag-ui-hover-bg: rgba(30, 37, 48, 0.08) !important;",
      "    --ag-ui-row-hover-bg: rgba(30, 37, 48, 0.055) !important;",
      "    --ag-ui-zebra-bg: rgba(30, 37, 48, 0.03) !important;",
      "    --ag-ui-search-bg: rgba(255, 255, 255, 0.72) !important;",
      "    --ag-ui-search-focus-bg: rgba(255, 255, 255, 0.96) !important;",
      "    --ag-ui-input-bg: #ffffff !important;",
      "    --ag-ui-tag-bg: rgba(226, 232, 240, 0.72) !important;",
      "    --ag-ui-tag-filter-bg: rgba(235, 240, 247, 0.78) !important;",
      "    --ag-ui-btn-grad: linear-gradient(180deg, #ffffff 0%, #eef2f7 100%) !important;",
      "    --ag-ui-btn-hover-grad: linear-gradient(180deg, #ffffff 0%, #e4eaf3 100%) !important;",
      `    --ag-ui-unfocused-sel-bg: color-mix(in srgb, ${lightAccent} 18%, #e4e9f0) !important;`,
      "    --ag-ui-unfocused-sel-fg: #11161d !important;",
      "    --ag-ui-unfocused-sel-ring: rgba(30, 37, 48, 0.16) !important;",
      `    --ag-ui-menu-open-bg: color-mix(in srgb, ${lightAccent} 22%, rgba(255, 255, 255, 0.88)) !important;`,
      `    --ag-ui-sidenav-hl-bg: color-mix(in srgb, ${lightAccent} 18%, rgba(255, 255, 255, 0.78)) !important;`,
      "    --ag-ui-menu-bg: rgba(247, 249, 252, 0.97) !important;",
      "    --ag-ui-menu-opaque: #f5f7fb !important;",
      "    --ag-ui-scrollbar-thumb: rgba(77, 88, 104, 0.28) !important;",
      "    --ag-ui-scrollbar-hover: rgba(77, 88, 104, 0.48) !important;",
      "    --ag-ui-text: #1e2530 !important;",
      "    --ag-ui-text-bright: #11161d !important;",
      "    --ag-ui-text-muted: #4d5868 !important;",
      "    --ag-ui-text-tertiary: rgba(77, 88, 104, 0.68) !important;",
      "    --ag-ui-capsule-fg: #f4f7fa !important;",
      "    --ag-ui-shadow-inset-sm: inset 0 1px 2px rgba(15, 23, 42, 0.08) !important;",
      "    --ag-ui-shadow-preview: 0 4px 14px rgba(15, 23, 42, 0.14) !important;",
      "    --ag-ui-shadow-tooltip: 0 6px 16px rgba(15, 23, 42, 0.16) !important;",
      "    --ag-zotero-bar-grad: linear-gradient(180deg, #fafbfd 0%, #f3f6fa 28%, #edf1f6 78%, #e4e9f0 100%) !important;",
      `    --ag-zotero-smoked-bar: linear-gradient(180deg, rgba(250, 251, 253, ${barTop}) 0%, rgba(236, 241, 248, ${barBot}) 100%) !important;`,
      `    --ag-zotero-smoked-tab: rgba(250, 251, 253, ${tabAlpha}) !important;`,
      "    --ag-zotero-smoked-hover: rgba(30, 37, 48, 0.08) !important;",
      `    --ag-zotero-card-grad: linear-gradient(180deg, rgba(255, 255, 255, ${cardTop}) 0%, rgba(244, 247, 252, ${cardBot}) 100%) !important;`,
      "    --ag-zotero-dialog-4stop: linear-gradient(180deg, #ffffff 0%, #f5f7fb 48%, #eaeff6 84%, #eef2f8 100%) !important;",
      "    --ag-zotero-shadow-panel: 0 8px 24px rgba(15, 23, 42, 0.14) !important;",
      "    --ag-zotero-rim-top: rgba(255, 255, 255, 0.85) !important;",
      "    --color-button: #eef2f7 !important;",
      "    --color-invalid: #b91c1c !important;",
      "    --color-invalid-background: #fee2e2 !important;",
    );
  }

  lines.push("  }", "}", "");
  return lines.join("\n");
}

function registerStaticSheet(uriString) {
  const uri = Services.io.newURI(uriString);
  if (!sss.sheetRegistered(uri, sss.USER_SHEET)) {
    sss.loadAndRegisterSheet(uri, sss.USER_SHEET);
  }
}

function unregisterStaticSheet(uriString) {
  const uri = Services.io.newURI(uriString);
  if (sss.sheetRegistered(uri, sss.USER_SHEET)) {
    sss.unregisterSheet(uri, sss.USER_SHEET);
  }
}

function applyWindowAttrs(win, cfg) {
  const root = win && win.document && win.document.documentElement;
  if (!root || !root.setAttribute) {
    return;
  }
  root.setAttribute("data-ag-header-fx", computeHeaderFxKey(cfg));
  root.setAttribute("data-ag-palette", cfg.palette);
  root.setAttribute("data-ag-mode", cfg.mode);
}

function clearWindowAttrs(win) {
  const root = win && win.document && win.document.documentElement;
  if (!root || !root.removeAttribute) {
    return;
  }
  root.removeAttribute("data-ag-header-fx");
  root.removeAttribute("data-ag-palette");
  root.removeAttribute("data-ag-mode");
}

function syncNativeColorScheme(mode) {
  const wantToolbar = mode === "light" ? 1 : 0;
  const wantDark = mode === "light" ? 0 : 1;

  try {
    if (
      Services.prefs.getPrefType("browser.theme.toolbar-theme") !== Services.prefs.PREF_INT ||
      Services.prefs.getIntPref("browser.theme.toolbar-theme") !== wantToolbar
    ) {
      Services.prefs.setIntPref("browser.theme.toolbar-theme", wantToolbar);
    }
    if (
      Services.prefs.getPrefType("ui.systemUsesDarkTheme") !== Services.prefs.PREF_INT ||
      Services.prefs.getIntPref("ui.systemUsesDarkTheme") !== wantDark
    ) {
      Services.prefs.setIntPref("ui.systemUsesDarkTheme", wantDark);
    }
  } catch (e) {
    log("syncNativeColorScheme failed: " + e);
  }
}

function applyTheme() {
  if (!sss || !tokensBundle) {
    return;
  }
  const cfg = getConfig();
  const css = buildDynamicCSS(cfg);
  const newURI = Services.io.newURI(
    "data:text/css;charset=utf-8," + encodeURIComponent(css)
  );
  const oldURI = dynamicSheetURI;

  // Register new sheet first, then unregister old to prevent visual flash
  sss.loadAndRegisterSheet(newURI, sss.USER_SHEET);
  dynamicSheetURI = newURI;
  if (oldURI && sss.sheetRegistered(oldURI, sss.USER_SHEET)) {
    sss.unregisterSheet(oldURI, sss.USER_SHEET);
  }

  for (const win of Services.wm.getEnumerator(null)) {
    applyWindowAttrs(win, cfg);
  }
  syncNativeColorScheme(cfg.mode);
}

function getActivePresetId(cfgArg) {
  const cfg = cfgArg || getConfig();
  for (const p of PRESETS) {
    if (
      p.cfg.palette === cfg.palette &&
      p.cfg.mode === cfg.mode &&
      p.cfg.effect === cfg.effect &&
      p.cfg.radius === cfg.radius &&
      p.cfg.glassOpacity === cfg.glassOpacity
    ) {
      return p.id;
    }
  }
  return null;
}

function setRadioChecked(item, checked) {
  if (!item) return;
  if (checked) {
    item.setAttribute("checked", "true");
  } else {
    item.removeAttribute("checked");
  }
}

function buildStylePopup(doc, idPrefix) {
  const popup = doc.createXULElement("menupopup");
  popup.id = `${idPrefix}-popup`;

  for (const preset of PRESETS) {
    const item = doc.createXULElement("menuitem");
    item.id = `${idPrefix}-preset-${preset.id}`;
    item.setAttribute("type", "radio");
    item.setAttribute("name", `${idPrefix}-preset`);
    item.setAttribute("label", preset.label);
    item.setAttribute("data-ag-preset", preset.id);
    item.addEventListener("command", () => AeroGrisManager.applyPreset(preset.id));
    popup.appendChild(item);
  }

  popup.appendChild(doc.createXULElement("menuseparator"));

  for (const [modeVal, modeLabel] of [
    ["dark", "Dark — Studio Glass"],
    ["light", "Light — Frosted Alabaster"],
  ]) {
    const item = doc.createXULElement("menuitem");
    item.id = `${idPrefix}-mode-${modeVal}`;
    item.setAttribute("type", "radio");
    item.setAttribute("name", `${idPrefix}-mode`);
    item.setAttribute("label", modeLabel);
    item.setAttribute("data-ag-mode", modeVal);
    item.addEventListener("command", () => AeroGrisManager.setPref("mode", modeVal));
    popup.appendChild(item);
  }

  const fxMenu = doc.createXULElement("menu");
  fxMenu.id = `${idPrefix}-fx-menu`;
  fxMenu.setAttribute("label", "Header Effect");
  const fxPopup = doc.createXULElement("menupopup");
  for (const [fxVal, fxLabel] of EFFECT_MENU_ITEMS) {
    const item = doc.createXULElement("menuitem");
    item.id = `${idPrefix}-fx-${fxVal}`;
    item.setAttribute("type", "radio");
    item.setAttribute("name", `${idPrefix}-fx`);
    item.setAttribute("label", fxLabel);
    item.setAttribute("data-ag-fx", fxVal);
    item.addEventListener("command", () => AeroGrisManager.setPref("effect", fxVal));
    fxPopup.appendChild(item);
  }
  fxMenu.appendChild(fxPopup);
  popup.appendChild(fxMenu);

  popup.appendChild(doc.createXULElement("menuseparator"));

  const settingsItem = doc.createXULElement("menuitem");
  settingsItem.id = `${idPrefix}-open-settings`;
  settingsItem.setAttribute("label", "AeroGris Settings\u2026");
  settingsItem.addEventListener("command", () => AeroGrisManager.openSettings());
  popup.appendChild(settingsItem);

  popup.addEventListener("popupshowing", () => {
    const cfg = getConfig();
    const activePreset = getActivePresetId(cfg);
    for (const el of popup.querySelectorAll("menuitem[data-ag-preset]")) {
      setRadioChecked(el, el.getAttribute("data-ag-preset") === activePreset);
    }
    for (const el of popup.querySelectorAll("menuitem[data-ag-mode]")) {
      setRadioChecked(el, el.getAttribute("data-ag-mode") === cfg.mode);
    }
    for (const el of fxPopup.querySelectorAll("menuitem[data-ag-fx]")) {
      setRadioChecked(el, el.getAttribute("data-ag-fx") === cfg.effect);
    }
  });

  return popup;
}

function injectWindowUI(win) {
  const doc = win && win.document;
  if (!doc || !doc.createXULElement || !extensionRootURI) {
    return;
  }

  // 1. View -> AeroGris Style
  const viewPopup = doc.getElementById("menu_viewPopup");
  if (viewPopup && !doc.getElementById("aerogris-view-menu")) {
    const sep = doc.createXULElement("menuseparator");
    sep.id = "aerogris-view-sep";
    const menu = doc.createXULElement("menu");
    menu.id = "aerogris-view-menu";
    menu.setAttribute("label", "AeroGris Style");
    menu.appendChild(buildStylePopup(doc, "aerogris-view"));
    viewPopup.appendChild(sep);
    viewPopup.appendChild(menu);
  }

  // 2. Compact prism menu button on #zotero-tabs-toolbar (visible in Library & Reader)
  const tabsToolbar = doc.getElementById("zotero-tabs-toolbar");
  if (tabsToolbar && !doc.getElementById("aerogris-style-button")) {
    const btn = doc.createXULElement("toolbarbutton");
    btn.id = "aerogris-style-button";
    btn.className = "zotero-tb-button";
    btn.setAttribute("type", "menu");
    btn.setAttribute("tooltiptext", "AeroGris Style");
    btn.setAttribute("aria-label", "AeroGris Style");
    btn.style.listStyleImage = `url("${extensionRootURI}chrome/icons/aerogris.svg")`;
    btn.appendChild(buildStylePopup(doc, "aerogris-tb"));

    const tabsMenuBtn = doc.getElementById("zotero-toolbar-tabs-menu");
    if (tabsMenuBtn && tabsMenuBtn.parentNode === tabsToolbar) {
      tabsToolbar.insertBefore(btn, tabsMenuBtn);
    } else {
      tabsToolbar.appendChild(btn);
    }
  }
}

function removeWindowUI(win) {
  const doc = win && win.document;
  if (!doc) {
    return;
  }
  for (const id of ["aerogris-view-sep", "aerogris-view-menu", "aerogris-style-button"]) {
    const el = doc.getElementById(id);
    if (el) {
      el.remove();
    }
  }
}

const AeroGrisManager = {
  DEFAULTS,
  PRESETS,
  getConfig,
  getActivePresetId,
  getTokens() {
    return tokensBundle;
  },
  setPref(key, value) {
    const full = PREF_PREFIX + key;
    if (key === "radius" || key === "glassOpacity") {
      Services.prefs.setIntPref(full, parseInt(value, 10));
    } else {
      Services.prefs.setStringPref(full, String(value));
    }
  },
  applyPreset(presetId) {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      return false;
    }
    batching = true;
    try {
      for (const [k, v] of Object.entries(preset.cfg)) {
        this.setPref(k, v);
      }
    } finally {
      batching = false;
    }
    applyTheme();
    return true;
  },
  resetDefaults() {
    batching = true;
    try {
      for (const [k, v] of Object.entries(DEFAULTS)) {
        this.setPref(k, v);
      }
    } finally {
      batching = false;
    }
    applyTheme();
  },
  openSettings() {
    try {
      Zotero.Utilities.Internal.openPreferences("aerogris-prefpane");
    } catch (e) {
      log("openSettings failed: " + e);
    }
  },
  applyTheme,
};

function install() {
  log("installed");
}

async function startup({ id, version, resourceURI, rootURI = resourceURI.spec }) {
  log(`starting v${version}`);
  extensionRootURI = rootURI;
  ensureDefaultPrefs();

  const aomStartup = Cc["@mozilla.org/addons/addon-manager-startup;1"].getService(
    Ci.amIAddonManagerStartup
  );
  const manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aomStartup.registerChrome(manifestURI, [
    ["content", "aerogris", "chrome/content/"],
  ]);

  tokensBundle = JSON.parse(
    Zotero.File.getContentsFromURL(rootURI + "chrome/content/tokens.json")
  );

  sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(
    Ci.nsIStyleSheetService
  );
  registerStaticSheet(BASE_CHROME_SHEET);
  registerStaticSheet(BASE_CONTENT_SHEET);

  Zotero.AeroGris = AeroGrisManager;
  applyTheme();

  for (const win of Services.wm.getEnumerator(null)) {
    injectWindowUI(win);
  }

  prefObserver = {
    observe() {
      if (!batching) {
        applyTheme();
      }
    },
  };
  Services.prefs.addObserver(PREF_PREFIX, prefObserver);

  registeredPaneId = await Zotero.PreferencePanes.register({
    pluginID: id || PLUGIN_ID,
    id: "aerogris-prefpane",
    label: "AeroGris",
    image: rootURI + "chrome/icons/aerogris.svg",
    src: rootURI + "preferences/prefs.xhtml",
    scripts: [rootURI + "preferences/prefs.js"],
    stylesheets: [rootURI + "preferences/prefs.css"],
    helpURL: "https://github.com/berndof/zotero-aerogris-theme",
  });
}

function onMainWindowLoad({ window }) {
  applyWindowAttrs(window, getConfig());
  injectWindowUI(window);
}

function onMainWindowUnload({ window }) {
  removeWindowUI(window);
  clearWindowAttrs(window);
}

function shutdown(_data, reason) {
  log(`shutting down (reason=${reason})`);

  if (prefObserver) {
    try {
      Services.prefs.removeObserver(PREF_PREFIX, prefObserver);
    } catch (_) {}
    prefObserver = null;
  }

  for (const win of Services.wm.getEnumerator(null)) {
    removeWindowUI(win);
    clearWindowAttrs(win);
  }

  if (sss) {
    if (dynamicSheetURI && sss.sheetRegistered(dynamicSheetURI, sss.USER_SHEET)) {
      sss.unregisterSheet(dynamicSheetURI, sss.USER_SHEET);
    }
    dynamicSheetURI = null;
    try {
      unregisterStaticSheet(BASE_CHROME_SHEET);
      unregisterStaticSheet(BASE_CONTENT_SHEET);
    } catch (_) {}
    sss = null;
  }

  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }

  registeredPaneId = null;
  tokensBundle = null;
  extensionRootURI = null;

  if (reason !== APP_SHUTDOWN_REASON) {
    try {
      Services.prefs.setIntPref("browser.theme.toolbar-theme", 2);
      Services.prefs.clearUserPref("ui.systemUsesDarkTheme");
    } catch (_) {}
  }

  try {
    delete Zotero.AeroGris;
  } catch (_) {}
}

function uninstall() {
  log("uninstalled");
}
