#!/usr/bin/env python3
"""Static sanity checks for zotero-aerogris-theme build outputs."""

from __future__ import annotations

import pathlib
import re
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = REPO_ROOT / "dist"


def strip_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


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

    for p in (chrome_path, content_path):
        raw = p.read_text(encoding="utf-8")
        cleaned = strip_comments(raw)

        # Balanced braces
        opens = cleaned.count("{")
        closes = cleaned.count("}")
        if opens != closes:
            errors.append(f"{p.name}: unbalanced braces ({opens} '{{' vs {closes} '}}')")

        # No legacy -moz-bool-pref
        if "-moz-bool-pref" in cleaned:
            errors.append(f"{p.name}: forbidden -moz-bool-pref usage")

        # No hardcoded /home/<user>/ paths
        if re.search(r"/home/[a-zA-Z0-9_-]+/", raw):
            errors.append(f"{p.name}: hardcoded /home/<user>/ path found")

        # Verify every var(--ag-...) is defined
        file_defined = defined_ag | set(re.findall(r"(--ag-[a-zA-Z0-9_-]+)\s*:", cleaned))
        referenced = set(re.findall(r"var\(\s*(--ag-[a-zA-Z0-9_-]+)", cleaned))
        missing = sorted(referenced - file_defined)
        if missing:
            errors.append(f"{p.name}: undefined --ag-* tokens: {', '.join(missing)}")

        # Verify every url("effects/...") asset exists in dist/effects/ and is non-empty
        for eff_rel in sorted(set(re.findall(r'url\(\s*["\']?(effects/[^"\')\s]+)["\']?\s*\)', cleaned))):
            eff_path = DIST_DIR / eff_rel
            if not eff_path.is_file() or eff_path.stat().st_size == 0:
                errors.append(f"{p.name}: missing or empty effect asset {eff_rel}")

    # Enforce PDF/EPUB canvas safety invariant in userContent.css
    content_cleaned = strip_comments(content_path.read_text(encoding="utf-8"))
    if re.search(r"\binvert\s*\(", content_cleaned, flags=re.I):
        errors.append("userContent.css: forbidden invert() filter found")
    # Inspect selectors only (outside declaration blocks)
    selectors_only = re.sub(r"\{[^{}]*\}", "\n", content_cleaned)
    for forbidden_sel in (r"(?<!\w)\.page(?!\w)", r"(?<!\w)canvas(?!\w)", r"(?<!\w)\.textLayer(?!\w)"):
        if re.search(forbidden_sel, selectors_only):
            errors.append(f"userContent.css: forbidden PDF canvas selector matching {forbidden_sel}")

    if errors:
        for e in errors:
            print("ERROR:", e, file=sys.stderr)
        return 1

    print(
        "check OK: balanced braces, 0 -moz-bool-pref, 0 /home leaks, "
        "all --ag-* tokens defined, effects verified, PDF canvas untouched"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
