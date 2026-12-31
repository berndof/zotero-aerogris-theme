#!/usr/bin/env python3
"""Install, revert, or inspect the AeroGris Zotero 11 extension (.xpi) or legacy CSS."""

from __future__ import annotations

import argparse
import configparser
import pathlib
import re
import shutil

from tokens_sync import load_zotero_config

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "dist"
XPI_NAME = "aerogris@berndof.dev.xpi"

BEGIN_MARKER = "// BEGIN AEROGRIS-ZOTERO"
END_MARKER = "// END AEROGRIS-ZOTERO"

PROFILE_ROOT_CANDIDATES = [
    pathlib.Path.home() / ".config" / "zotero" / "zotero",
    pathlib.Path.home() / ".zotero" / "zotero",
]


def discover_profile(explicit: str | None = None) -> pathlib.Path:
    if explicit:
        p = pathlib.Path(explicit).expanduser().resolve()
        if not p.is_dir():
            raise SystemExit(f"Profile directory not found: {p}")
        return p

    for root in PROFILE_ROOT_CANDIDATES:
        ini = root / "profiles.ini"
        if not ini.exists():
            continue
        cp = configparser.ConfigParser()
        cp.read(ini, encoding="utf-8")

        for section in cp.sections():
            if section.startswith("Install") and cp.has_option(section, "Default"):
                rel = cp.get(section, "Default")
                cand = root / rel
                if cand.is_dir():
                    return cand

        profiles: list[pathlib.Path] = []
        for section in cp.sections():
            if section.startswith("Profile") and cp.has_option(section, "Path"):
                is_rel = cp.get(section, "IsRelative", fallback="1") == "1"
                raw_path = cp.get(section, "Path")
                cand = (root / raw_path) if is_rel else pathlib.Path(raw_path)
                if cand.is_dir():
                    profiles.append(cand)
                    if cp.get(section, "Default", fallback="0") == "1":
                        return cand

        if profiles:
            return profiles[0]

    raise SystemExit(
        "No Zotero profile found in ~/.config/zotero/zotero or ~/.zotero/zotero."
    )


def update_user_js(user_js: pathlib.Path, block: str | None) -> None:
    existing = user_js.read_text(encoding="utf-8") if user_js.exists() else ""
    pattern = re.compile(
        rf"\n?{re.escape(BEGIN_MARKER)}.*?{re.escape(END_MARKER)}\n?",
        flags=re.S,
    )
    cleaned = pattern.sub("\n", existing).strip()

    if block is None:
        if cleaned:
            user_js.write_text(cleaned + "\n", encoding="utf-8")
        elif user_js.exists():
            user_js.unlink()
        return

    parts = [p for p in (cleaned, block.strip()) if p]
    user_js.write_text("\n\n".join(parts) + "\n", encoding="utf-8")


def build_user_js_block() -> str:
    cfg = load_zotero_config()
    scheme = cfg.get("theme", {}).get("color_scheme", "dark")
    lines = [
        BEGIN_MARKER,
        'user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);',
    ]
    if scheme == "dark":
        lines.append('user_pref("ui.systemUsesDarkTheme", 1);')
        lines.append('user_pref("browser.theme.toolbar-theme", 2);')
    elif scheme == "light":
        lines.append('user_pref("ui.systemUsesDarkTheme", 0);')
        lines.append('user_pref("browser.theme.toolbar-theme", 1);')
    lines.append(END_MARKER)
    return "\n".join(lines)


def remove_legacy_css(profile: pathlib.Path) -> list[str]:
    removed: list[str] = []
    chrome_dir = profile / "chrome"
    for fname in ("userChrome.css", "userContent.css"):
        p = chrome_dir / fname
        if p.exists():
            p.unlink()
            removed.append(str(p))
    effects_dir = chrome_dir / "effects"
    if effects_dir.exists():
        shutil.rmtree(effects_dir)
        removed.append(str(effects_dir))

    user_js = profile / "user.js"
    if user_js.exists() and BEGIN_MARKER in user_js.read_text(encoding="utf-8"):
        update_user_js(user_js, None)
        removed.append(f"{user_js} (managed block)")
    return removed


def cmd_install_xpi(profile: pathlib.Path) -> None:
    src = DIST_DIR / XPI_NAME
    if not src.is_file():
        raise SystemExit(f"Missing {src} — run `make build` first.")

    ext_dir = profile / "extensions"
    ext_dir.mkdir(parents=True, exist_ok=True)
    dst = ext_dir / XPI_NAME
    shutil.copy2(src, dst)

    removed = remove_legacy_css(profile)
    print(f"installed {dst} ({dst.stat().st_size} B)")
    for item in removed:
        print(f"cleaned legacy: {item}")


def cmd_apply_legacy_css(profile: pathlib.Path) -> None:
    chrome_dir = profile / "chrome"
    chrome_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("userChrome.css", "userContent.css"):
        src = DIST_DIR / fname
        if not src.exists():
            raise SystemExit(f"Missing {src} — run `make build` first.")
        shutil.copy2(src, chrome_dir / fname)

    dst_effects = chrome_dir / "effects"
    src_effects = DIST_DIR / "effects"
    if dst_effects.exists():
        for stale in dst_effects.glob("active.*"):
            stale.unlink()
    if src_effects.is_dir():
        effect_files = [p for p in src_effects.iterdir() if p.is_file()]
        if effect_files:
            dst_effects.mkdir(parents=True, exist_ok=True)
            for p in effect_files:
                shutil.copy2(p, dst_effects / p.name)
        elif dst_effects.exists():
            shutil.rmtree(dst_effects)
    elif dst_effects.exists():
        shutil.rmtree(dst_effects)

    update_user_js(profile / "user.js", build_user_js_block())
    print(f"applied legacy CSS AeroGris theme to {profile}")


def cmd_revert(profile: pathlib.Path) -> None:
    xpi = profile / "extensions" / XPI_NAME
    if xpi.exists():
        xpi.unlink()
        print(f"removed {xpi}")
    removed = remove_legacy_css(profile)
    for item in removed:
        print(f"removed {item}")
    print(f"reverted AeroGris in {profile}")


def cmd_status(profile: pathlib.Path) -> None:
    xpi = profile / "extensions" / XPI_NAME
    chrome_dir = profile / "chrome"
    uc = chrome_dir / "userChrome.css"
    uco = chrome_dir / "userContent.css"
    effects_dir = chrome_dir / "effects"
    uj = profile / "user.js"
    has_block = uj.exists() and BEGIN_MARKER in uj.read_text(encoding="utf-8")
    if effects_dir.is_dir():
        effs = sorted(p for p in effects_dir.iterdir() if p.is_file())
        eff_str = ", ".join(f"{p.name} ({p.stat().st_size} B)" for p in effs) or "empty"
    else:
        eff_str = "none"

    print(f"profile:     {profile}")
    print(f"extension:   {'installed' if xpi.exists() else 'missing'}" + (f" ({xpi.stat().st_size} B)" if xpi.exists() else ""))
    print(f"userChrome:  {'installed (legacy)' if uc.exists() else 'absent'}")
    print(f"userContent: {'installed (legacy)' if uco.exists() else 'absent'}")
    print(f"effects:     {eff_str}")
    print(f"user.js:     {'managed block present (legacy)' if has_block else 'clean'}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", help="Explicit Zotero profile directory")
    parser.add_argument("--legacy-css", action="store_true", help="Install manual userChrome/userContent CSS instead of .xpi")
    parser.add_argument("--revert", action="store_true")
    parser.add_argument("--status", action="store_true")
    args = parser.parse_args()

    profile = discover_profile(args.profile)
    if args.revert:
        cmd_revert(profile)
    elif args.status:
        cmd_status(profile)
    elif args.legacy_css:
        cmd_apply_legacy_css(profile)
    else:
        cmd_install_xpi(profile)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
