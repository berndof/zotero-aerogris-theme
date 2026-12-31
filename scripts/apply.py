#!/usr/bin/env python3
"""Apply, revert, or inspect the AeroGris Zotero theme on the active profile."""

from __future__ import annotations

import argparse
import configparser
import pathlib
import re
import shutil
import sys

from tokens_sync import load_zotero_config

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "dist"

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

        # 1. Prefer [Install*] Default=
        for section in cp.sections():
            if section.startswith("Install") and cp.has_option(section, "Default"):
                rel = cp.get(section, "Default")
                cand = root / rel
                if cand.is_dir():
                    return cand

        # 2. Fall back to Profile* with Default=1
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


def cmd_apply(profile: pathlib.Path) -> None:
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
    print(f"applied AeroGris theme to {profile}")


def cmd_revert(profile: pathlib.Path) -> None:
    chrome_dir = profile / "chrome"
    for fname in ("userChrome.css", "userContent.css"):
        p = chrome_dir / fname
        if p.exists():
            p.unlink()
            print(f"removed {p}")
    effects_dir = chrome_dir / "effects"
    if effects_dir.exists():
        shutil.rmtree(effects_dir)
        print(f"removed {effects_dir}")
    update_user_js(profile / "user.js", None)
    print(f"reverted AeroGris user.js block in {profile}")


def cmd_status(profile: pathlib.Path) -> None:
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
    print(f"userChrome:  {'installed' if uc.exists() else 'missing'}" + (f" ({uc.stat().st_size} B)" if uc.exists() else ""))
    print(f"userContent: {'installed' if uco.exists() else 'missing'}" + (f" ({uco.stat().st_size} B)" if uco.exists() else ""))
    print(f"effects:     {eff_str}")
    print(f"user.js:     {'managed block present' if has_block else 'no managed block'}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", help="Explicit Zotero profile directory")
    parser.add_argument("--revert", action="store_true")
    parser.add_argument("--status", action="store_true")
    args = parser.parse_args()

    profile = discover_profile(args.profile)
    if args.revert:
        cmd_revert(profile)
    elif args.status:
        cmd_status(profile)
    else:
        cmd_apply(profile)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
