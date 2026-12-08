#!/usr/bin/env python3
"""Build public/downloads/shadows-source.zip.

The archive is the clean project exactly as it should be pushed to a repository:
source, public assets, configuration and docs. It never contains dependencies,
build output, local environment files or a previous copy of itself.

Usage:  python3 scripts/package_source.py
"""
from __future__ import annotations

import pathlib
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "downloads" / "shadows-source.zip"
PREFIX = "shadows"

INCLUDE_DIRS = ["src", "public", "scripts"]
INCLUDE_FILES = [
    ".env.example",
    ".gitignore",
    "README.md",
    "DEPLOY.md",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "next.config.ts",
    "postcss.config.mjs",
    "eslint.config.mjs",
    "drizzle.config.json",
]
SKIP_DIRS = {"node_modules", ".next", "downloads", "__pycache__"}
SKIP_FILES = {".DS_Store", "Thumbs.db"}


def collect() -> list[pathlib.Path]:
    files: list[pathlib.Path] = []
    for name in INCLUDE_FILES:
        path = ROOT / name
        if path.is_file():
            files.append(path)
    for name in INCLUDE_DIRS:
        base = ROOT / name
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*")):
            if not path.is_file() or path.name in SKIP_FILES:
                continue
            if any(part in SKIP_DIRS for part in path.relative_to(ROOT).parts):
                continue
            files.append(path)
    return files


def main() -> None:
    files = collect()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            archive.write(path, f"{PREFIX}/{path.relative_to(ROOT).as_posix()}")
    size_kb = OUT.stat().st_size / 1024
    print(f"wrote {OUT.relative_to(ROOT)}  ({len(files)} files, {size_kb:.0f} KB)")


if __name__ == "__main__":
    main()
