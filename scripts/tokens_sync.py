#!/usr/bin/env python3
"""Sync AeroGris / AeroGris Sol tokens from ~/workspace/aerogris-theme presets.

Reads sibling ~/workspace/aerogris-theme/presets/{aerogris,aerogris-sol}.toml
(supporting TOML inheritance via `extends`), with an embedded v2.0.0 fallback
snapshot so builds stay reproducible even if the sibling repo is absent.
"""

from __future__ import annotations

import pathlib
import tomllib
from typing import Any

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
ZOTERO_TOML = REPO_ROOT / "presets" / "zotero.toml"
AEROGRIS_PRESETS_DIR = pathlib.Path.home() / "workspace" / "aerogris-theme" / "presets"

FALLBACK_PRESETS: dict[str, dict[str, Any]] = {
    "aerogris": {
        "meta": {"name": "AeroGris", "slug": "aerogris", "version": "2.0.0"},
        "palette": {
            "window": "#50545a",
            "window_alt": "#44484f",
            "view": "#363b42",
            "view_alt": "#3c4148",
            "button": "#52565c",
            "button_alt": "#585c62",
            "tooltip": "#30343a",
            "tooltip_alt": "#383c43",
            "accent": "#496785",
            "accent_alt": "#425e7c",
            "accent_hover": "#577899",
            "accent_pressed": "#355e87",
            "accent_focus": "#547292",
            "text": "#e0e4ea",
            "text_bright": "#f4f7fa",
            "text_muted": "#a6acb4",
            "text_disabled": "#9fa5ad",
            "border_outer": "#171a20",
            "highlight_rim": "#8b9ab0",
            "link": "#769cc2",
            "visited": "#9a8aba",
            "positive": "#6ea880",
            "neutral": "#c4a068",
            "negative": "#c46864",
        },
        "plasma": {
            "surface_top": "#3b434f",
            "surface_upper": "#29303a",
            "surface_mid": "#1b2028",
            "surface_deep": "#13171d",
            "surface_bottom": "#232a35",
            "dialog_top": "#343b46",
            "dialog_mid": "#1d222a",
            "dialog_deep": "#161a21",
            "dialog_bottom": "#212731",
            "specular_color": "#e0eeff",
            "rim_top": "#9db4cf",
            "rim_side": "#6d7d91",
            "rim_bot": "#4f5e70",
            "border_outer": "#0e1116",
        },
        "aurorae": {
            "active_top": "#616a78",
            "active_upper": "#4e5663",
            "active_mid": "#3f4651",
            "active_deep": "#363c46",
            "active_bottom": "#444c58",
            "active_outer": "#1c2026",
            "active_rim": "#8a95a6",
            "active_groove": "#262b33",
        },
    },
    "aerogris-sol": {
        "meta": {"name": "AeroGrisSol", "slug": "aerogris-sol", "version": "2.0.0"},
        "palette": {
            "accent": "#874864",
            "accent_alt": "#753c56",
            "accent_hover": "#9e5877",
            "accent_pressed": "#633048",
            "accent_focus": "#965371",
            "link": "#c484a1",
            "visited": "#a08aba",
        },
        "aurorae": {
            "active_top": "#8c4a67",
            "active_upper": "#753b54",
            "active_mid": "#5e2f44",
            "active_deep": "#4c2536",
            "active_bottom": "#66334a",
            "active_rim": "#bf8ca2",
            "active_groove": "#361a26",
        },
    },
}

EFFECT_ASSET_MAP: dict[tuple[str, bool, bool], tuple[str, str]] = {
    ("obsidian-caustics", True, False): ("obsidian-caustics-sol.webp", "active.webp"),
    ("obsidian-caustics", False, False): ("obsidian-caustics.webp", "active.webp"),
    ("obsidian-caustics", True, True): ("alabaster-caustics-sol.webp", "active.webp"),
    ("obsidian-caustics", False, True): ("alabaster-caustics.webp", "active.webp"),
    ("fluted-aurora", True, False): ("fluted-aurora-sol.webp", "active.webp"),
    ("fluted-aurora", False, False): ("fluted-aurora.webp", "active.webp"),
    ("fluted-aurora", True, True): ("alabaster-flutes-sol.webp", "active.webp"),
    ("fluted-aurora", False, True): ("alabaster-flutes.webp", "active.webp"),
    ("optical-traces", True, False): ("optical-traces-sol.webp", "active.webp"),
    ("optical-traces", False, False): ("optical-traces.webp", "active.webp"),
    ("optical-traces", True, True): ("alabaster-moire-sol.webp", "active.webp"),
    ("optical-traces", False, True): ("alabaster-moire.webp", "active.webp"),
    ("static-glass", True, False): ("static-glass-sol.svg", "active.svg"),
    ("static-glass", False, False): ("static-glass.svg", "active.svg"),
    ("static-glass", True, True): ("static-glass-sol-dia.svg", "active.svg"),
    ("static-glass", False, True): ("static-glass-dia.svg", "active.svg"),
}

VALID_EFFECTS = ("obsidian-caustics", "fluted-aurora", "optical-traces", "static-glass", "none")


def deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    out = dict(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def load_preset_toml(slug: str) -> dict[str, Any]:
    fallback = FALLBACK_PRESETS["aerogris"]
    if slug in FALLBACK_PRESETS and slug != "aerogris":
        fallback = deep_merge(fallback, FALLBACK_PRESETS[slug])

    path = AEROGRIS_PRESETS_DIR / f"{slug}.toml"
    if not path.exists():
        return fallback

    with path.open("rb") as fh:
        data = tomllib.load(fh)
    parent = data.get("extends")
    if parent:
        parent_slug = pathlib.Path(parent).stem
        base = load_preset_toml(parent_slug)
        data = deep_merge(base, {k: v for k, v in data.items() if k != "extends"})
    return deep_merge(fallback, data)


def load_zotero_config() -> dict[str, Any]:
    with ZOTERO_TOML.open("rb") as fh:
        return tomllib.load(fh)


def resolve_effect_asset(
    effect: str,
    slug: str = "aerogris-sol",
    scheme: str = "dark",
) -> tuple[str | None, str | None]:
    """Return (source filename in assets/effects, active filename in dist/effects)."""
    if effect == "none":
        return None, None
    if effect not in VALID_EFFECTS:
        raise ValueError(
            f"Unknown theme effect {effect!r}; expected one of: {', '.join(VALID_EFFECTS)}"
        )
    is_sol = slug == "aerogris-sol"
    is_light = scheme == "light"
    return EFFECT_ASSET_MAP[(effect, is_sol, is_light)]


def export_tokens_bundle() -> dict[str, dict[str, Any]]:
    """Export resolved AeroGris and AeroGris Sol presets for the .xpi runtime."""
    bundle: dict[str, dict[str, Any]] = {}
    for slug in ("aerogris", "aerogris-sol"):
        preset = load_preset_toml(slug)
        is_sol = slug == "aerogris-sol"
        bundle[slug] = {
            "meta": {
                "name": preset["meta"]["name"],
                "slug": slug,
                "version": preset["meta"]["version"],
            },
            "palette": dict(preset["palette"]),
            "plasma": dict(preset["plasma"]),
            "aurorae": dict(preset["aurorae"]),
            "light_accent": "#7c3b58" if is_sol else "#3e5f80",
            "light_link": "#733451" if is_sol else "#2f5375",
        }
    return bundle


def generate_tokens_css(
    cfg: dict[str, Any] | None = None,
    use_active_alias: bool = True,
) -> str:
    if cfg is None:
        cfg = load_zotero_config()
    theme_cfg = cfg.get("theme", {})
    slug = theme_cfg.get("name", "aerogris-sol")
    radius_px = int(theme_cfg.get("radius_px", 4))
    scheme = theme_cfg.get("color_scheme", "dark")
    effect = theme_cfg.get("effect", "obsidian-caustics")
    src_effect_file, active_effect_file = resolve_effect_asset(effect, slug=slug, scheme=scheme)
    chosen_effect_file = active_effect_file if use_active_alias else src_effect_file
    header_image = f'url("effects/{chosen_effect_file}")' if chosen_effect_file else "none"

    preset = load_preset_toml(slug)
    pal = preset["palette"]
    pls = preset["plasma"]
    aur = preset["aurorae"]

    is_sol = slug == "aerogris-sol"
    light_accent = "#7c3b58" if is_sol else "#3e5f80"
    light_link = "#733451" if is_sol else "#2f5375"

    lines = [
        "/* AUTO-GENERATED by scripts/tokens_sync.py — do not edit manually.",
        f" * Source: aerogris-theme/presets/{slug}.toml + presets/zotero.toml",
        f" * Color scheme: {scheme} | Radius: {radius_px}px | Effect: {effect}",
        " */",
        ":root {",
        f"  --ag-window: {pal['window']};",
        f"  --ag-window-alt: {pal['window_alt']};",
        f"  --ag-view: {pal['view']};",
        f"  --ag-view-alt: {pal['view_alt']};",
        f"  --ag-button: {pal['button']};",
        f"  --ag-button-alt: {pal['button_alt']};",
        f"  --ag-tooltip: {pal['tooltip']};",
        f"  --ag-tooltip-alt: {pal['tooltip_alt']};",
        f"  --ag-accent: {pal['accent']};",
        f"  --ag-accent-alt: {pal['accent_alt']};",
        f"  --ag-accent-hover: {pal['accent_hover']};",
        f"  --ag-accent-pressed: {pal['accent_pressed']};",
        f"  --ag-accent-focus: {pal['accent_focus']};",
        f"  --ag-text: {pal['text']};",
        f"  --ag-text-bright: {pal['text_bright']};",
        f"  --ag-text-muted: {pal['text_muted']};",
        f"  --ag-text-disabled: {pal['text_disabled']};",
        f"  --ag-border-outer: {pal['border_outer']};",
        f"  --ag-highlight-rim: {pal['highlight_rim']};",
        f"  --ag-link: {pal['link']};",
        f"  --ag-visited: {pal['visited']};",
        f"  --ag-positive: {pal['positive']};",
        f"  --ag-neutral: {pal['neutral']};",
        f"  --ag-negative: {pal['negative']};",
        f"  --ag-plasma-surface-top: {pls['surface_top']};",
        f"  --ag-plasma-surface-upper: {pls['surface_upper']};",
        f"  --ag-plasma-surface-mid: {pls['surface_mid']};",
        f"  --ag-plasma-surface-deep: {pls['surface_deep']};",
        f"  --ag-plasma-surface-bottom: {pls['surface_bottom']};",
        f"  --ag-plasma-dialog-top: {pls['dialog_top']};",
        f"  --ag-plasma-dialog-mid: {pls['dialog_mid']};",
        f"  --ag-plasma-dialog-deep: {pls['dialog_deep']};",
        f"  --ag-plasma-dialog-bottom: {pls['dialog_bottom']};",
        f"  --ag-plasma-specular: {pls['specular_color']};",
        f"  --ag-plasma-rim-side: {pls['rim_side']};",
        f"  --ag-plasma-rim-top: {pls['rim_top']};",
        f"  --ag-plasma-rim-bot: {pls['rim_bot']};",
        f"  --ag-plasma-border-outer: {pls['border_outer']};",
        f"  --ag-title-active-top: {aur['active_top']};",
        f"  --ag-title-active-upper: {aur['active_upper']};",
        f"  --ag-title-active-mid: {aur['active_mid']};",
        f"  --ag-title-active-deep: {aur['active_deep']};",
        f"  --ag-title-active-bottom: {aur['active_bottom']};",
        f"  --ag-title-active-rim: {aur['active_rim']};",
        f"  --ag-title-active-groove: {aur['active_groove']};",
        f"  --ag-zotero-radius: {radius_px}px;",
        f"  --ag-zotero-panel-radius: {max(radius_px + 2, 0) if radius_px > 0 else 0}px;",
        f"  --ag-zotero-header-image: {header_image};",
        "  --ag-ubuntu-plum: #8f3b72;",
        "  --ag-ubuntu-terracotta: #df6636;",
        "  --ag-ubuntu-amber: #ea8648;",
        "  --ag-light-surface-top: #fafbfd;",
        "  --ag-light-surface-upper: #f3f6fa;",
        "  --ag-light-surface-mid: #edf1f6;",
        "  --ag-light-surface-deep: #e4e9f0;",
        "  --ag-light-dialog-top: #ffffff;",
        "  --ag-light-dialog-mid: #f5f7fb;",
        "  --ag-light-dialog-deep: #eaeff6;",
        "  --ag-light-border-outer: #bcc6d4;",
        "  --ag-light-text: #1e2530;",
        "  --ag-light-text-bright: #11161d;",
        "  --ag-light-text-muted: #4d5868;",
        f"  --ag-light-accent: {light_accent};",
        f"  --ag-light-link: {light_link};",
        "  --ag-light-view: #f7f9fc;",
        "}",
        "",
    ]
    return "\n".join(lines)


def main() -> None:
    dist = REPO_ROOT / "dist"
    dist.mkdir(parents=True, exist_ok=True)
    out = dist / "tokens.generated.css"
    out.write_text(generate_tokens_css(), encoding="utf-8")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
