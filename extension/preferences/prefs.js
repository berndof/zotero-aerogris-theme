/* AeroGris live preferences controller for Zotero 11 Settings pane */

const EFFECT_LABELS = {
  "obsidian-caustics": "Obsidian Caustics",
  "fluted-aurora": "Fluted Aurora",
  "optical-traces": "Optical Traces",
  "static-glass": "Static Glass",
  "none": "None",
};

const PALETTE_LABELS = {
  "aerogris-sol": "AeroGris Sol",
  "aerogris": "AeroGris Slate",
};

const PREF_PREFIX = "extensions.aerogris.";

var AeroGrisPrefs = {
  _bound: false,
  _prefObserver: null,

  _doc() {
    return window.document;
  },

  _manager() {
    return Zotero.AeroGris;
  },

  _buildPresetsGrid() {
    const doc = this._doc();
    const mgr = this._manager();
    const grid = doc.getElementById("aerogris-presets-grid");
    if (!grid || !mgr || !Array.isArray(mgr.PRESETS) || grid.children.length > 0) {
      return;
    }

    for (const preset of mgr.PRESETS) {
      const btn = doc.createElementNS("http://www.w3.org/1999/xhtml", "button");
      btn.type = "button";
      btn.className = "aerogris-preset-btn";
      btn.setAttribute("data-preset-id", preset.id);

      const dot = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
      dot.className = "aerogris-preset-dot";
      dot.style.background = `linear-gradient(135deg, ${preset.swatchTop} 0%, ${preset.swatchBottom} 100%)`;

      const label = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
      label.className = "aerogris-preset-label";
      label.textContent = preset.label;

      btn.appendChild(dot);
      btn.appendChild(label);
      btn.addEventListener("click", () => {
        mgr.applyPreset(preset.id);
        this.syncUI();
      });
      grid.appendChild(btn);
    }
  },

  init() {
    const doc = this._doc();
    const root = doc.getElementById("aerogris-prefs-root");
    if (!root || !this._manager()) {
      return;
    }

    this._buildPresetsGrid();
    this.syncUI();

    if (this._bound) {
      return;
    }
    this._bound = true;

    const paletteGroup = doc.getElementById("aerogris-palette");
    if (paletteGroup) {
      paletteGroup.addEventListener("command", () => {
        if (paletteGroup.value) {
          this._manager().setPref("palette", paletteGroup.value);
          this.updatePreview();
        }
      });
    }

    const modeGroup = doc.getElementById("aerogris-mode");
    if (modeGroup) {
      modeGroup.addEventListener("command", () => {
        if (modeGroup.value) {
          this._manager().setPref("mode", modeGroup.value);
          this.updatePreview();
        }
      });
    }

    const effectMenu = doc.getElementById("aerogris-effect");
    if (effectMenu) {
      effectMenu.addEventListener("command", () => {
        if (effectMenu.value) {
          this._manager().setPref("effect", effectMenu.value);
          this.updatePreview();
        }
      });
    }

    const radiusGroup = doc.getElementById("aerogris-radius");
    if (radiusGroup) {
      radiusGroup.addEventListener("command", () => {
        if (radiusGroup.value !== "") {
          this._manager().setPref("radius", parseInt(radiusGroup.value, 10));
          this.updatePreview();
        }
      });
    }

    const opacitySlider = doc.getElementById("aerogris-opacity");
    if (opacitySlider) {
      const onSlide = () => {
        const val = parseInt(opacitySlider.value, 10);
        const label = doc.getElementById("aerogris-opacity-value");
        if (label) {
          label.textContent = `${val}%`;
        }
        this._manager().setPref("glassOpacity", val);
        this.updatePreview();
      };
      opacitySlider.addEventListener("input", onSlide);
      opacitySlider.addEventListener("change", onSlide);
    }

    // Keep Settings pane in sync when toggled from View -> AeroGris Style or toolbar button
    this._prefObserver = {
      observe: () => {
        this.syncUI();
      },
    };
    Services.prefs.addObserver(PREF_PREFIX, this._prefObserver);
    window.addEventListener("unload", () => {
      if (this._prefObserver) {
        try {
          Services.prefs.removeObserver(PREF_PREFIX, this._prefObserver);
        } catch (_) {}
        this._prefObserver = null;
      }
    }, { once: true });
  },

  syncUI() {
    const mgr = this._manager();
    if (!mgr) {
      return;
    }
    const cfg = mgr.getConfig();
    const doc = this._doc();

    const paletteGroup = doc.getElementById("aerogris-palette");
    if (paletteGroup) paletteGroup.value = cfg.palette;

    const modeGroup = doc.getElementById("aerogris-mode");
    if (modeGroup) modeGroup.value = cfg.mode;

    const effectMenu = doc.getElementById("aerogris-effect");
    if (effectMenu) effectMenu.value = cfg.effect;

    const radiusGroup = doc.getElementById("aerogris-radius");
    if (radiusGroup) radiusGroup.value = String(cfg.radius);

    const opacitySlider = doc.getElementById("aerogris-opacity");
    if (opacitySlider) opacitySlider.value = String(cfg.glassOpacity);

    const opacityLabel = doc.getElementById("aerogris-opacity-value");
    if (opacityLabel) opacityLabel.textContent = `${cfg.glassOpacity}%`;

    this.updatePreview(cfg);
  },

  updatePreview(cfgArg) {
    const mgr = this._manager();
    if (!mgr) {
      return;
    }
    const cfg = cfgArg || mgr.getConfig();
    const activePresetId = mgr.getActivePresetId ? mgr.getActivePresetId(cfg) : null;
    const doc = this._doc();
    const title = doc.getElementById("aerogris-preview-title");
    const sub = doc.getElementById("aerogris-preview-sub");
    const swatch = doc.getElementById("aerogris-preview-swatch");
    const preview = doc.getElementById("aerogris-preview");

    const modeLabel = cfg.mode === "light" ? "Light Frosted Alabaster" : "Dark Studio Glass";
    const fxLabel = EFFECT_LABELS[cfg.effect] || cfg.effect;
    const presetObj = activePresetId && mgr.PRESETS
      ? mgr.PRESETS.find((p) => p.id === activePresetId)
      : null;

    if (title) {
      title.textContent = presetObj
        ? `${presetObj.label}`
        : `${PALETTE_LABELS[cfg.palette] || cfg.palette} (Custom)`;
    }
    if (sub) {
      sub.textContent = `${modeLabel} · ${fxLabel} · ${cfg.radius}px · ${cfg.glassOpacity}%`;
    }
    if (swatch) {
      const tokens = mgr.getTokens();
      const preset = tokens && tokens[cfg.palette];
      const top = preset ? preset.aurorae.active_top : "#8c4a67";
      const deep = preset ? preset.aurorae.active_deep : "#4c2536";
      swatch.style.background = `linear-gradient(135deg, ${top} 0%, ${deep} 100%)`;
      swatch.style.borderRadius = `${cfg.radius}px`;
    }
    if (preview) {
      preview.style.borderRadius = `${cfg.radius > 0 ? cfg.radius + 2 : 0}px`;
    }

    for (const btn of doc.querySelectorAll(".aerogris-preset-btn")) {
      const isMatch = btn.getAttribute("data-preset-id") === activePresetId;
      btn.classList.toggle("is-active", isMatch);
    }
  },

  reset() {
    const mgr = this._manager();
    if (!mgr) {
      return;
    }
    mgr.resetDefaults();
    this.syncUI();
  },
};

window.AeroGrisPrefs = AeroGrisPrefs;
