#!/usr/bin/env python3
"""
Reusable CC0 real-world asset fetcher for "Back To The Race".

Downloads lean, crisp 1K CC0 photoscanned assets from the live Poly Haven API:
  - Pure Sky 1K HDRIs -> public/hdr/<name>.hdr
  - 1K PBR texture sets (Diffuse -> albedo.jpg, nor_gl -> normal.jpg,
    Rough -> rough.jpg) -> public/textures/cc0/<name>/
  - Writes public/textures/cc0/manifest.json

Uses Pillow (if available) to optimize JPEG compression while preserving full
1024x1024 resolution so the total download footprint stays lean (~10-14 MB)
for fast mobile loading.

Usage:
    python3 tools/fetch_cc0_assets.py
    python3 tools/fetch_cc0_assets.py --no-optimize
"""

from __future__ import annotations

import argparse
import io
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

API_BASE = "https://api.polyhaven.com"
USER_AGENT = "BackToTheRace-AssetFetcher/1.0 (CC0 asset downloader)"
LICENSE_NOTE = "CC0 1.0 Universal (Public Domain) via Poly Haven (https://polyhaven.com/license)"

REPO_ROOT = Path(__file__).resolve().parent.parent
HDR_DIR = REPO_ROOT / "public" / "hdr"
TEX_DIR = REPO_ROOT / "public" / "textures" / "cc0"
MANIFEST_PATH = TEX_DIR / "manifest.json"

# Verified Poly Haven Pure Sky HDRI IDs (checked against live /assets?t=hdris&categories=pure%20skies)
HDRIS: dict[str, dict[str, str]] = {
    "golden_coast": {
        "id": "citrus_orchard_road_puresky",
        "description": "Warm golden sunlit sky with soft scattered clouds",
    },
    "noon_clear": {
        "id": "kloofendal_48d_partly_cloudy_puresky",
        "description": "Bright blue daylight sky with crisp white clouds",
    },
    "alpine_crisp": {
        "id": "pizzo_pernice_puresky",
        "description": "Crisp high-altitude pale blue alpine sky",
    },
    "amber_dusk": {
        "id": "belfast_sunset_puresky",
        "description": "Warm natural amber sunset/dusk sky (no purple neon)",
    },
}

# Verified Poly Haven 1K photoscanned PBR texture IDs
TEXTURES: dict[str, dict[str, str]] = {
    "asphalt": {
        "id": "asphalt_02",
        "description": "Clean realistic granular asphalt road surface",
    },
    "cliff_rock": {
        "id": "rock_face_03",
        "description": "Stratified coastal/alpine rock cliff face",
    },
    "grass": {
        "id": "leafy_grass",
        "description": "Mediterranean/alpine meadow grass ground",
    },
    "gravel": {
        "id": "gravel_road",
        "description": "Packed dirt and gravel off-road path",
    },
    "concrete": {
        "id": "cracked_concrete_wall",
        "description": "Weathered concrete for prison, tunnel, and retaining walls",
    },
    "snow": {
        "id": "snow_02",
        "description": "Fresh sunlit alpine snow",
    },
    "bark": {
        "id": "pine_bark",
        "description": "Realistic furrowed pine bark",
    },
}

# Poly Haven API map key -> output filename, JPEG quality when optimizing
MAP_SPECS: list[tuple[str, str, int]] = [
    ("Diffuse", "albedo.jpg", 82),
    ("nor_gl", "normal.jpg", 84),
    ("Rough", "rough.jpg", 78),
]


def http_get_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def http_get_json(url: str, timeout: int = 25) -> dict[str, Any]:
    return json.loads(http_get_bytes(url, timeout=timeout).decode("utf-8"))


def verify_asset_exists(asset_id: str) -> dict[str, Any]:
    info = http_get_json(f"{API_BASE}/info/{asset_id}")
    if not info:
        raise RuntimeError(f"Poly Haven returned empty metadata for '{asset_id}'")
    return info


def optimize_jpeg(raw: bytes, quality: int, is_grayscale: bool = False) -> tuple[bytes, int, int]:
    """Re-encode a 1K JPEG with Pillow to keep crisp detail at lean mobile size."""
    if Image is None:
        return raw, 0, 0
    with Image.open(io.BytesIO(raw)) as img:
        width, height = img.size
        target_mode = "L" if is_grayscale else "RGB"
        if img.mode != target_mode:
            img = img.convert(target_mode)
        out = io.BytesIO()
        save_kwargs: dict[str, Any] = {
            "format": "JPEG",
            "quality": quality,
            "optimize": True,
            "progressive": True,
        }
        if not is_grayscale:
            # 4:2:0 for albedo saves big bytes with negligible perceptual loss;
            # keep higher chroma fidelity for tangent-space normal maps.
            save_kwargs["subsampling"] = 0 if quality >= 84 else 2
        img.save(out, **save_kwargs)
        optimized = out.getvalue()
        if len(optimized) < len(raw):
            return optimized, width, height
        return raw, width, height


def validate_hdr(path: Path) -> None:
    if not path.exists() or path.stat().st_size < 1024:
        raise RuntimeError(f"HDR file missing or unexpectedly small: {path}")
    with path.open("rb") as f:
        header = f.read(16)
    if not header.startswith(b"#?RADIANCE"):
        raise RuntimeError(f"Invalid HDR header in {path}: {header!r}")


def validate_jpg(path: Path) -> tuple[int, int]:
    if not path.exists() or path.stat().st_size < 1024:
        raise RuntimeError(f"JPG file missing or unexpectedly small: {path}")
    with path.open("rb") as f:
        magic = f.read(3)
    if magic != b"\xff\xd8\xff":
        raise RuntimeError(f"Invalid JPEG magic bytes in {path}: {magic!r}")
    if Image is None:
        return 0, 0
    with Image.open(path) as img:
        img.verify()
    with Image.open(path) as img:
        return img.size


def format_mb(num_bytes: int) -> str:
    return f"{num_bytes / (1024 * 1024):.2f} MB"


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch 1K CC0 HDRIs and PBR textures from Poly Haven.")
    parser.add_argument(
        "--no-optimize",
        action="store_true",
        help="Keep raw Poly Haven 1K JPGs without Pillow re-compression",
    )
    args = parser.parse_args()

    optimize = (not args.no_optimize) and (Image is not None)
    if not args.no_optimize and Image is None:
        print("[warn] Pillow not installed; keeping raw Poly Haven 1K JPGs.")

    HDR_DIR.mkdir(parents=True, exist_ok=True)
    TEX_DIR.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, Any] = {
        "source": "Poly Haven API (https://api.polyhaven.com)",
        "license": LICENSE_NOTE,
        "resolution": "1k",
        "optimized_jpeg": optimize,
        "hdris": {},
        "textures": {},
    }

    total_raw_bytes = 0
    total_saved_bytes = 0

    print("=== Fetching 1K Pure Sky HDRIs ===")
    for name, spec in HDRIS.items():
        asset_id = spec["id"]
        print(f"  [{name}] querying {asset_id} ...")
        verify_asset_exists(asset_id)
        files_meta = http_get_json(f"{API_BASE}/files/{asset_id}")
        hdr_entry = files_meta.get("hdri", {}).get("1k", {}).get("hdr")
        if not hdr_entry or "url" not in hdr_entry:
            raise RuntimeError(f"HDRI '{asset_id}' missing 1k hdr file entry")

        url = hdr_entry["url"]
        out_path = HDR_DIR / f"{name}.hdr"
        print(f"  [{name}] downloading {url} ...")
        data = http_get_bytes(url)
        out_path.write_bytes(data)
        validate_hdr(out_path)

        size = out_path.stat().st_size
        total_raw_bytes += size
        total_saved_bytes += size
        print(f"  [{name}] OK -> {out_path.relative_to(REPO_ROOT)} ({format_mb(size)})")

        manifest["hdris"][name] = {
            "asset_id": asset_id,
            "description": spec["description"],
            "license": LICENSE_NOTE,
            "source_url": f"https://polyhaven.com/a/{asset_id}",
            "file": f"/hdr/{name}.hdr",
            "bytes": size,
            "header_verified": "#?RADIANCE",
        }

    print("\n=== Fetching 1K Photoscanned PBR Textures ===")
    for name, spec in TEXTURES.items():
        asset_id = spec["id"]
        print(f"  [{name}] querying {asset_id} ...")
        verify_asset_exists(asset_id)
        files_meta = http_get_json(f"{API_BASE}/files/{asset_id}")
        out_dir = TEX_DIR / name
        out_dir.mkdir(parents=True, exist_ok=True)

        tex_files_manifest: dict[str, Any] = {}
        for api_key, out_name, quality in MAP_SPECS:
            entry = files_meta.get(api_key, {}).get("1k", {}).get("jpg")
            if not entry or "url" not in entry:
                raise RuntimeError(f"Texture '{asset_id}' missing 1k jpg map '{api_key}'")

            url = entry["url"]
            print(f"  [{name}/{out_name}] downloading {api_key} ...")
            raw = http_get_bytes(url)
            total_raw_bytes += len(raw)

            if optimize:
                final_bytes, w, h = optimize_jpeg(raw, quality=quality, is_grayscale=(api_key == "Rough"))
            else:
                final_bytes, w, h = raw, 0, 0

            out_path = out_dir / out_name
            out_path.write_bytes(final_bytes)
            vw, vh = validate_jpg(out_path)
            size = out_path.stat().st_size
            total_saved_bytes += size

            note = ""
            if optimize and size < len(raw):
                note = f" (optimized from {len(raw) / 1024:.0f} KB)"
            print(
                f"  [{name}/{out_name}] OK -> {out_path.relative_to(REPO_ROOT)} "
                f"({size / 1024:.0f} KB, {vw or w}x{vh or h}){note}"
            )

            tex_files_manifest[out_name.replace(".jpg", "")] = {
                "polyhaven_map": api_key,
                "file": f"/textures/cc0/{name}/{out_name}",
                "bytes": size,
                "width": vw or w,
                "height": vh or h,
            }

        manifest["textures"][name] = {
            "asset_id": asset_id,
            "description": spec["description"],
            "license": LICENSE_NOTE,
            "source_url": f"https://polyhaven.com/a/{asset_id}",
            "files": tex_files_manifest,
        }

    manifest["totals"] = {
        "raw_bytes": total_raw_bytes,
        "saved_bytes": total_saved_bytes,
        "saved_mb": round(total_saved_bytes / (1024 * 1024), 2),
        "hdri_count": len(manifest["hdris"]),
        "texture_set_count": len(manifest["textures"]),
    }

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\n=== Summary ===")
    print(f"Raw downloaded: {format_mb(total_raw_bytes)}")
    print(f"On-disk total:  {format_mb(total_saved_bytes)}")
    print(f"Manifest saved: {MANIFEST_PATH.relative_to(REPO_ROOT)}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except urllib.error.URLError as exc:
        print(f"[error] Network failure: {exc}", file=sys.stderr)
        raise SystemExit(1)
    except Exception as exc:
        print(f"[error] {exc}", file=sys.stderr)
        raise SystemExit(1)
