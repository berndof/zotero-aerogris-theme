# zotero-aerogris-theme

Token-First **AeroGris** (`#496785` / `#769cc2` slate-blue) & **AeroGris Sol** (`#874864` / `#c484a1` plum-burgundy) Studio Glass theme for **Zotero 11** (Gecko 153 ESR), packaged as a native bootstrap `.xpi` extension with a live **AeroGris Style** menu and **Edit → Settings → AeroGris**.

Matches `aerogris-theme`, `firefox-aerogris-theme`, `agy-aerogris-theme`, and `ytmusic-aerogris-theme`.

## Quick Style Menu & 1-Click Presets
Switch styles instantly from any Library or Reader tab via the **prism button on the tab bar**, **View → AeroGris Style**, or **Edit → Settings → AeroGris**:
- **Sol Obsidian** (Dark · Obsidian Caustics · 4px · 52%)
- **Sol Aurora** (Dark · Fluted Aurora · 4px · 48%)
- **Sol Traces** (Dark · Optical Traces · 4px · 50%)
- **Sol Alabaster** (Light Frosted Alabaster · 4px · 58%)
- **Slate Studio** (Dark · Slate-Blue · Obsidian Caustics · 4px · 52%)
- **Slate Alabaster** (Light Frosted Alabaster · Slate-Blue · 4px · 58%)
- **Eco Sharp (0% CPU)** (Dark · Static Glass · 0px · 68%)

## Fine-Tuning (`Edit → Settings → AeroGris`)
Changes apply immediately without restarting Zotero and stay synced across the quick menu and Settings pane:
- **Palette:** `AeroGris Sol` / `AeroGris Slate`
- **Appearance Mode:** `Dark — Oxygen Studio Glass` / `Light — Frosted Alabaster`
- **Header Optical Effect:** `Obsidian Caustics`, `Fluted Aurora`, `Optical Traces`, `Static Glass (0% CPU)`, `None`
- **Corner Radius:** `4px (Smooth Studio Glass)` / `0px (Sharp Commonality 90°)`
- **Smoked-Glass Opacity:** `15%–95%` live slider

PDF/EPUB reader pages are never inverted or altered.

## Source of Truth
`scripts/tokens_sync.py` reads `~/workspace/aerogris-theme/presets/{aerogris,aerogris-sol}.toml` (with an embedded v2.0.0 fallback snapshot) and exports both standalone CSS tokens and `chrome/content/tokens.json` inside `dist/aerogris@berndof.dev.xpi`.

## Commands
```bash
make build         # build dist/aerogris@berndof.dev.xpi + standalone CSS artifacts
make check         # verify CSS, tokens, XML fragment, JS syntax, .xpi entries & PDF safety
make install       # install .xpi into active Zotero profile & clean legacy manual CSS/user.js
make status        # check installation state
make revert        # remove .xpi and any legacy CSS / managed user.js block
make apply-legacy  # optional fallback: install manual userChrome.css / userContent.css
```

Restart Zotero once after `make install` so the bootstrap extension activates; subsequent style switches apply live.
