#!/usr/bin/env python3
"""Generate repo.json with sha256 hashes from plugins/<category>/*.js and extractors/*.js."""

import argparse
import hashlib
import json
import os
import re
from pathlib import Path


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def extract_block(text: str, marker: str) -> str:
    idx = text.find(marker)
    if idx == -1:
        return ""
    start = text.find("{", idx)
    if start == -1:
        return ""
    depth = 0
    in_str = None
    escaped = False
    for i in range(start, len(text)):
        ch = text[i]
        if in_str:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == in_str:
                in_str = None
            continue
        if ch in ('"', "'", "`"):
            in_str = ch
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    return ""


def parse_string_field(block: str, key: str, default: str = "") -> str:
    m = re.search(rf'\b{re.escape(key)}\s*:\s*(["\'])(.*?)\1', block)
    return m.group(2).strip() if m else default


def parse_int_field(block: str, key: str, default: int = 1) -> int:
    m = re.search(rf"\b{re.escape(key)}\s*:\s*(\d+)", block)
    return int(m.group(1)) if m else default


def parse_array_field(block: str, key: str) -> list[str]:
    m = re.search(rf"\b{re.escape(key)}\s*:\s*\[(.*?)\]", block, re.DOTALL)
    if not m:
        return []
    return [val.strip() for _, val in re.findall(r'(["\'])(.*?)\1', m.group(1)) if val.strip()]


def parse_description(text: str) -> str:
    m = re.search(r"//\s*@description\s+(.+)", text)
    return m.group(1).strip() if m else ""


def build_repo(root: Path, base_url_override: str | None = None) -> dict:
    cfg_path = root / "repo.config.json"
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    base_url = (base_url_override or os.environ.get("REPO_BASE_URL") or cfg.get("baseUrl", "")).rstrip("/")

    plugins: list[dict] = []
    plugins_dir = root / "plugins"
    if plugins_dir.is_dir():
        for js_path in sorted(plugins_dir.rglob("*.js")):
            rel = js_path.relative_to(root).as_posix()
            text = js_path.read_text(encoding="utf-8")
            block = extract_block(text, "plugin.register")
            if not block:
                raise ValueError(f"{rel}: missing plugin.register({{...}})")

            folder_cat = js_path.parent.name if js_path.parent != plugins_dir else "other"
            cats = parse_array_field(block, "categories") or [folder_cat]
            plugin_id = parse_string_field(block, "id", js_path.stem)
            entry = {
                "apiVersion": parse_int_field(block, "apiVersion", 1),
                "id": plugin_id,
                "name": parse_string_field(block, "name", plugin_id),
                "version": parse_string_field(block, "version", "1.0.0"),
                "lang": parse_string_field(block, "lang", "en"),
                "categories": cats,
                "description": parse_description(text) or f"{folder_cat} provider",
                "url": f"{base_url}/{rel}" if base_url else rel,
                "sha256": sha256_file(js_path),
            }
            plugins.append(entry)

    extractors: list[dict] = []
    extractors_dir = root / "extractors"
    if extractors_dir.is_dir():
        for js_path in sorted(extractors_dir.rglob("*.js")):
            rel = js_path.relative_to(root).as_posix()
            text = js_path.read_text(encoding="utf-8")
            block = extract_block(text, "extractor.register")
            if not block:
                raise ValueError(f"{rel}: missing extractor.register({{...}})")

            ext_id = parse_string_field(block, "id", js_path.stem)
            extractors.append(
                {
                    "apiVersion": parse_int_field(block, "apiVersion", 1),
                    "id": ext_id,
                    "name": parse_string_field(block, "name", ext_id),
                    "version": parse_string_field(block, "version", "1.0.0"),
                    "url": f"{base_url}/{rel}" if base_url else rel,
                    "sha256": sha256_file(js_path),
                }
            )

    return {
        "name": cfg.get("name", "mov-tui Repository"),
        "description": cfg.get("description", ""),
        "manifestVersion": int(cfg.get("manifestVersion", 1)),
        "plugins": plugins,
        "extractors": extractors,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build repo.json for mov-tui plugin repository")
    parser.add_argument("--base-url", default=None, help="Override baseUrl from repo.config.json")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent
    manifest = build_repo(root, args.base_url)
    out_path = root / "repo.json"
    out_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Generated {out_path} ({len(manifest['plugins'])} plugins, {len(manifest['extractors'])} extractors)")


if __name__ == "__main__":
    main()
