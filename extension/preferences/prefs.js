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

var AeroGrisPrefs = {
  _bound: false,

  _doc() {
    return window.document;
  },

  _manager() {
    return Zotero.AeroGris;
  },

  init() {
    const doc = this._doc();
    const root = doc.getElementById("aerogris-prefs-root");
    if (!root || !this._manager()) {
      return;
    }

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
    const doc = this._doc();
    const title = doc.getElementById("aerogris-preview-title");
    const sub = doc.getElementById("aerogris-preview-sub");
    const swatch = doc.getElementById("aerogris-preview-swatch");
    const preview = doc.getElementById("aerogris-preview");

    const modeLabel = cfg.mode === "light" ? "Light Frosted Alabaster" : "Dark Studio Glass";
    const fxLabel = EFFECT_LABELS[cfg.effect] || cfg.effect;

    if (title) {
      title.textContent = PALETTE_LABELS[cfg.palette] || cfg.palette;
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
