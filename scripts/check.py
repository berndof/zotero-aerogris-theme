#!/usr/bin/env python3
"""Static sanity checks for standalone CSS outputs and Zotero 11 .xpi package."""

from __future__ import annotations

import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "dist"
XPI_PATH = DIST_DIR / "aerogris@berndof.dev.xpi"

REQUIRED_XPI_ENTRIES = [
    "manifest.json",
    "prefs.js",
    "bootstrap.js",
    "chrome/icons/aerogris.svg",
    "chrome/content/tokens.json",
    "chrome/content/aerogris-chrome.css",
    "chrome/content/aerogris-content.css",
    "preferences/prefs.xhtml",
    "preferences/prefs.js",
    "preferences/prefs.css",
]

FORBIDDEN_CANVAS_SELECTORS = (
    r"(?<!\w)\.page(?!\w)",
    r"(?<!\w)canvas(?!\w)",
    r"(?<!\w)\.textLayer(?!\w)",
)


def strip_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def check_css(
    label: str,
    raw: str,
    defined_ag: set[str],
    effect_exists,
    errors: list[str],
    enforce_reader_canvas: bool = False,
) -> None:
    cleaned = strip_comments(raw)

    opens = cleaned.count("{")
    closes = cleaned.count("}")
    if opens != closes:
        errors.append(f"{label}: unbalanced braces ({opens} '{{' vs {closes} '}}')")

    if "-moz-bool-pref" in cleaned:
        errors.append(f"{label}: forbidden -moz-bool-pref usage")

    if re.search(r"/home/[a-zA-Z0-9_-]+/", raw):
        errors.append(f"{label}: hardcoded /home/<user>/ path found")

    file_defined = defined_ag | set(re.findall(r"(--ag-[a-zA-Z0-9_-]+)\s*:", cleaned))
    referenced = set(re.findall(r"var\(\s*(--ag-[a-zA-Z0-9_-]+)", cleaned))
    missing = sorted(referenced - file_defined)
    if missing:
        errors.append(f"{label}: undefined --ag-* tokens: {', '.join(missing)}")

    for eff_rel in sorted(
        set(re.findall(r'url\(\s*["\']?(effects/[^"\')\s]+)["\']?\s*\)', cleaned))
    ):
        if not effect_exists(eff_rel):
            errors.append(f"{label}: missing or empty effect asset {eff_rel}")

    if enforce_reader_canvas:
        if re.search(r"\binvert\s*\(", cleaned, flags=re.I):
            errors.append(f"{label}: forbidden invert() filter found")
        selectors_only = re.sub(r"\{[^{}]*\}", "\n", cleaned)
        for forbidden_sel in FORBIDDEN_CANVAS_SELECTORS:
            if re.search(forbidden_sel, selectors_only):
                errors.append(
                    f"{label}: forbidden PDF canvas selector matching {forbidden_sel}"
                )


def check_xpi(defined_ag: set[str], errors: list[str]) -> None:
    if not XPI_PATH.is_file() or XPI_PATH.stat().st_size == 0:
        errors.append(f"missing or empty xpi artifact: {XPI_PATH.name}")
        return

    with zipfile.ZipFile(XPI_PATH, "r") as zf:
        infos = {info.filename: info for info in zf.infolist()}

        for entry in REQUIRED_XPI_ENTRIES:
            if entry not in infos or infos[entry].file_size == 0:
                errors.append(f"{XPI_PATH.name}: missing or empty entry {entry}")

        if "manifest.json" in infos:
            try:
                manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
                zotero_app = manifest.get("applications", {}).get("zotero", {})
                if zotero_app.get("id") != "aerogris@berndof.dev":
                    errors.append(f"{XPI_PATH.name}: unexpected addon id {zotero_app.get('id')!r}")
                if zotero_app.get("strict_max_version") != "11.*":
                    errors.append(
                        f"{XPI_PATH.name}: unexpected strict_max_version {zotero_app.get('strict_max_version')!r}"
                    )
                update_url = zotero_app.get("update_url", "")
                if not isinstance(update_url, str) or not update_url.startswith("https://"):
                    errors.append(
                        f"{XPI_PATH.name}: applications.zotero.update_url must be a non-empty https:// URL (required by Zotero 11)"
                    )
            except Exception as exc:
                errors.append(f"{XPI_PATH.name}: invalid manifest.json: {exc}")

        if "chrome/content/tokens.json" in infos:
            try:
                tokens = json.loads(zf.read("chrome/content/tokens.json").decode("utf-8"))
                for slug in ("aerogris", "aerogris-sol"):
                    if slug not in tokens:
                        errors.append(f"{XPI_PATH.name}: tokens.json missing preset {slug!r}")
            except Exception as exc:
                errors.append(f"{XPI_PATH.name}: invalid tokens.json: {exc}")

        if "preferences/prefs.xhtml" in infos:
            raw_xhtml = zf.read("preferences/prefs.xhtml").decode("utf-8")
            wrapped = (
                '<box xmlns="http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul" '
                'xmlns:html="http://www.w3.org/1999/xhtml">'
                f"{raw_xhtml}</box>"
            )
            try:
                ET.fromstring(wrapped)
            except ET.ParseError as exc:
                errors.append(f"{XPI_PATH.name}: invalid prefs.xhtml XML fragment: {exc}")

        def xpi_effect_exists(eff_rel: str) -> bool:
            arc = f"chrome/content/{eff_rel}"
            return arc in infos and infos[arc].file_size > 0

        if "chrome/content/aerogris-chrome.css" in infos:
            raw = zf.read("chrome/content/aerogris-chrome.css").decode("utf-8")
            check_css(
                f"{XPI_PATH.name}:aerogris-chrome.css",
                raw,
                defined_ag,
                xpi_effect_exists,
                errors,
            )

        if "chrome/content/aerogris-content.css" in infos:
            raw = zf.read("chrome/content/aerogris-content.css").decode("utf-8")
            check_css(
                f"{XPI_PATH.name}:aerogris-content.css",
                raw,
                defined_ag,
                xpi_effect_exists,
                errors,
                enforce_reader_canvas=True,
            )

        if shutil.which("node"):
            with tempfile.TemporaryDirectory() as tmp:
                for js_entry in ("bootstrap.js", "preferences/prefs.js"):
                    if js_entry not in infos:
                        continue
                    out = pathlib.Path(tmp) / pathlib.Path(js_entry).name
                    out.write_bytes(zf.read(js_entry))
                    proc = subprocess.run(
                        ["node", "--check", str(out)],
                        capture_output=True,
                        text=True,
                    )
                    if proc.returncode != 0:
                        errors.append(
                            f"{XPI_PATH.name}: JS syntax error in {js_entry}: {proc.stderr.strip()}"
                        )

        # Ensure zero /home/<user>/ leaks in text entries
        for name, info in infos.items():
            if name.endswith((".js", ".json", ".xhtml", ".css", ".svg")):
                txt = zf.read(name).decode("utf-8", errors="ignore")
                if re.search(r"/home/[a-zA-Z0-9_-]+/", txt):
                    errors.append(f"{XPI_PATH.name}:{name}: hardcoded /home/<user>/ path found")


def main() -> int:
    errors: list[str] = []

    tokens_path = DIST_DIR / "tokens.generated.css"
    chrome_path = DIST_DIR / "userChrome.css"
    content_path = DIST_DIR / "userContent.css"

    for p in (tokens_path, chrome_path, content_path):
        if not p.exists() or p.stat().st_size == 0:
            errors.append(f"missing or empty build artifact: {p.name}")

    if errors:
        for e in errors:
            print("ERROR:", e, file=sys.stderr)
        return 1

    tokens_css = strip_comments(tokens_path.read_text(encoding="utf-8"))
    defined_ag = set(re.findall(r"(--ag-[a-zA-Z0-9_-]+)\s*:", tokens_css))
    # Standalone CSS references all 16 fx files inside #main-window[data-ag-header-fx=...];
    # check against assets/effects/ for inactive fx names and dist/effects/ for active.*.
    assets_effects_dir = REPO_ROOT / "assets" / "effects"

    def standalone_effect_exists(eff_rel: str) -> bool:
        p = DIST_DIR / eff_rel
        if p.is_file() and p.stat().st_size > 0:
            return True
        fname = pathlib.Path(eff_rel).name
        if not fname.startswith("active."):
            alt = assets_effects_dir / fname
            return alt.is_file() and alt.stat().st_size > 0
        return False

    check_css(
        "userChrome.css",
        chrome_path.read_text(encoding="utf-8"),
        defined_ag,
        standalone_effect_exists,
        errors,
    )
    check_css(
        "userContent.css",
        content_path.read_text(encoding="utf-8"),
        defined_ag,
        standalone_effect_exists,
        errors,
        enforce_reader_canvas=True,
    )

    check_xpi(defined_ag, errors)

    if errors:
        for e in errors:
            print("ERROR:", e, file=sys.stderr)
        return 1

    node_note = "JS checked" if shutil.which("node") else "JS check skipped (node absent)"
    print(
        "check OK: balanced braces, 0 -moz-bool-pref, 0 /home leaks, "
        f"all --ag-* tokens defined, effects verified, PDF canvas untouched, .xpi valid ({node_note})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
