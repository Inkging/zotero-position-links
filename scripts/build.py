#!/usr/bin/env python3
"""Deterministic XPI builder for zotero-position-links using Python stdlib only."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT / "dist"
XPI_PATH = DIST_DIR / "zotero-position-links.xpi"

INCLUDED_FILES = [
    "manifest.json",
    "bootstrap.js",
    "src/relations.js",
    "src/history.js",
    "src/zotero-adapter.js",
    "src/reader-ui.js",
    "README.md",
    "CHANGELOG.md",
    "LICENSE",
]

FORBIDDEN_SUBSTRINGS = (
    ".map",
    ".env",
    "secret",
    "credential",
    "token",
    ".runtime/",
    "tests/",
    "node_modules/",
)

DETERMINISTIC_ZIP_DATE = (2026, 1, 1, 0, 0, 0)


def validate_manifest_and_package() -> dict:
    manifest_path = ROOT / "manifest.json"
    pkg_path = ROOT / "package.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    pkg = json.loads(pkg_path.read_text(encoding="utf-8"))

    if manifest.get("version") != pkg.get("version"):
        raise ValueError(
            f"Version mismatch: manifest.json={manifest.get('version')} vs package.json={pkg.get('version')}"
        )

    zotero_app = manifest.get("applications", {}).get("zotero", {})
    if not zotero_app.get("id"):
        raise ValueError("manifest.json missing applications.zotero.id")
    if not zotero_app.get("update_url"):
        raise ValueError("manifest.json missing applications.zotero.update_url")
    if not zotero_app.get("strict_min_version") or "*" in zotero_app.get("strict_min_version", ""):
        raise ValueError("manifest.json invalid applications.zotero.strict_min_version")
    if not zotero_app.get("strict_max_version"):
        raise ValueError("manifest.json invalid applications.zotero.strict_max_version")

    return manifest


def build_xpi() -> Path:
    manifest = validate_manifest_and_package()
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    tmp_xpi = DIST_DIR / "zotero-position-links.xpi.tmp"

    for rel in INCLUDED_FILES:
        norm = rel.replace("\\", "/")
        if any(bad in norm.lower() for bad in FORBIDDEN_SUBSTRINGS):
            raise ValueError(f"Refusing to include forbidden path in XPI: {norm}")
        src_path = ROOT / rel
        if not src_path.is_file():
            raise FileNotFoundError(f"Required XPI entry missing: {src_path}")

    with zipfile.ZipFile(tmp_xpi, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for rel in INCLUDED_FILES:
            arcname = rel.replace("\\", "/")
            data = (ROOT / rel).read_bytes()
            info = zipfile.ZipInfo(filename=arcname, date_time=DETERMINISTIC_ZIP_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, data)

    os.replace(tmp_xpi, XPI_PATH)
    digest = hashlib.sha256(XPI_PATH.read_bytes()).hexdigest()
    print(
        json.dumps(
            {
                "ok": True,
                "xpi": str(XPI_PATH),
                "id": manifest["applications"]["zotero"]["id"],
                "version": manifest["version"],
                "entries": INCLUDED_FILES,
                "sha256": digest,
            },
            ensure_ascii=False,
        )
    )
    return XPI_PATH


if __name__ == "__main__":
    try:
        build_xpi()
    except Exception as exc:
        print(f"[build.py] ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
