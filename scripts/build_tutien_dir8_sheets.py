#!/usr/bin/env python3
"""
Reusable 8-Directional Sprite Atlas Builder for Tu Tien Open World.

Usage:
    python scripts/build_tutien_dir8_sheets.py

Reads all `dir8_*.png` (4 columns x 8 rows on white background) from:
    client/public/images/tutien_world/dir8_raw/

Uses whole-sheet flood-fill background removal + valley-seeking 4x8 grid detection
so sheets with ANY outer margins slice 100% cleanly without ever cutting a character!

Outputs clean, transparent, foot-aligned uniform atlases into:
    client/public/images/tutien_world/dir8/<name>.png
and automatically generates:
    client/public/images/tutien_world/dir8/manifest.json

Row order (standard 8-directional):
    0=S, 1=SE, 2=E, 3=NE, 4=N, 5=NW, 6=W, 7=SW
"""

import collections
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "client" / "public" / "images" / "tutien_world" / "dir8_raw"
OUT_DIR = ROOT / "client" / "public" / "images" / "tutien_world" / "dir8"

COLS = 4
ROWS = 8

# Flying entities are vertically centered (centerY) instead of foot-aligned (bottomY = cellH - 12)
FLYING_ENTITIES = {
    "boss_thunder_roc",
    "mob_crane",
    "mob_sword_ghost",
    "mob_thunder_guard",
    "mob_dark_cultivator",
}


def erase_corner_gemini_star(arr: np.ndarray) -> np.ndarray:
    """Erase Gemini 4-point star watermark in the bottom-right corner if present."""
    h, w, _ = arr.shape
    cy0 = max(0, h - 260)
    cx0 = max(0, w - 260)
    sub = arr[cy0:, cx0:, :3].astype(np.int16)
    mn = sub.min(axis=2)
    mx = sub.max(axis=2)
    sat = mx - mn
    # Neutral light-gray/silver star pixels (leaves dark outlines & colorful sprites untouched)
    star_mask = (mn >= 165) & (sat <= 20)
    out = arr.copy()
    sub_out = out[cy0:, cx0:, :]
    sub_out[star_mask, :3] = 255
    sub_out[star_mask, 3] = 0
    return out


def remove_white_bg_floodfill(rgba: np.ndarray) -> np.ndarray:
    """
    Border flood-fill background removal with anti-halo edge feathering.
    Handles BOTH white-background sheets and pre-transparent RGBA sheets!
    Preserves 100% of interior white robes, white hair, white fur, and bright highlights.
    """
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3].astype(np.int16)
    alpha = rgba[:, :, 3]
    mn = rgb.min(axis=2)
    mx = rgb.max(axis=2)
    sat = mx - mn
    is_bg_cand = (alpha <= 24) | ((mn >= 228) & (sat <= 20))

    visited = np.zeros((h, w), dtype=bool)
    q = collections.deque()

    for x in range(w):
        if is_bg_cand[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        if cy > 0 and not visited[cy - 1, cx] and is_bg_cand[cy - 1, cx]:
            visited[cy - 1, cx] = True
            q.append((cy - 1, cx))
        if cy + 1 < h and not visited[cy + 1, cx] and is_bg_cand[cy + 1, cx]:
            visited[cy + 1, cx] = True
            q.append((cy + 1, cx))
        if cx > 0 and not visited[cy, cx - 1] and is_bg_cand[cy, cx - 1]:
            visited[cy, cx - 1] = True
            q.append((cy, cx - 1))
        if cx + 1 < w and not visited[cy, cx + 1] and is_bg_cand[cy, cx + 1]:
            visited[cy, cx + 1] = True
            q.append((cy, cx + 1))

    out = rgba.copy()
    out[visited, 3] = 0

    touch = np.zeros((h, w), dtype=bool)
    touch[1:, :] |= visited[:-1, :]
    touch[:-1, :] |= visited[1:, :]
    touch[:, 1:] |= visited[:, :-1]
    touch[:, :-1] |= visited[:, 1:]

    fringe = (~visited) & touch & (mn >= 196) & (sat <= 26)
    alpha_scale = np.clip((242.0 - mn[fringe]) / 46.0, 0.0, 1.0)
    out[fringe, 3] = (out[fringe, 3] * alpha_scale).astype(np.uint8)
    out[fringe, :3] = np.clip(out[fringe, :3].astype(np.float32) * 0.86, 0, 255).astype(np.uint8)
    return out


def find_grid_cuts(density: np.ndarray, count: int) -> list:
    """
    Given a 1D ink-density projection and number of cells `count`,
    locate tight outer content bounds [start, end] and exact zero/minimum valley cuts
    between the `count` sprites so wide or uneven sheet margins NEVER clip a sprite.
    """
    n = len(density)
    non_zero = np.where(density > 0)[0]
    if len(non_zero) == 0:
        return [round(i * n / count) for i in range(count + 1)]

    start = max(0, int(non_zero[0]) - 6)
    end = min(n, int(non_zero[-1]) + 7)
    span = max(1, end - start)

    cuts = [start]
    for i in range(1, count):
        expected = start + i * span / count
        win = max(12, int(span / count * 0.24))
        lo = max(cuts[-1] + 8, int(expected - win))
        hi = min(end - 8, int(expected + win))
        if hi <= lo:
            cuts.append(round(expected))
            continue
        seg = density[lo:hi]
        min_val = seg.min()
        # Pick the center of the deepest zero/min valley!
        min_indices = np.where(seg == min_val)[0]
        best_offset = int(round(float(min_indices.mean())))
        cuts.append(lo + best_offset)
    cuts.append(end)
    return cuts


def parse_entity_meta(stem: str):
    body = stem[len("dir8_") :]
    if body.startswith("boss_"):
        return "boss", body, body, 256
    if body.startswith("hero_"):
        return "hero", body, body[len("hero_") :], 192
    if body.startswith("npc_"):
        return "npc", body, body, 192
    if body.startswith("mob_"):
        return "mob", body, body, 192
    return "other", body, body, 192


def process_sheet(src_path: Path):
    category, key, entity_id, cell_sz = parse_entity_meta(src_path.stem)
    is_flying = key in FLYING_ENTITIES

    img = Image.open(src_path).convert("RGBA")
    raw_arr = erase_corner_gemini_star(np.array(img))
    # Clean the ENTIRE sheet first so valley detection sees exact sprite silhouettes!
    cleaned_full = remove_white_bg_floodfill(raw_arr)
    mask_full = cleaned_full[:, :, 3] > 30

    # Auto-detect exact 8 row cuts & 4 column cuts inside tight outer bounds!
    row_density = mask_full.sum(axis=1)
    row_cuts = find_grid_cuts(row_density, ROWS)

    crops = [[None for _ in range(COLS)] for _ in range(ROWS)]
    max_w = 1
    max_h = 1

    # Global col_density across all 8 rows gives 100% consistent 4 column bands even on row 7!
    global_col_cuts = find_grid_cuts(mask_full.sum(axis=0), COLS)

    for r in range(ROWS):
        y0, y1 = row_cuts[r], row_cuts[r + 1]
        for c in range(COLS):
            x0, x1 = global_col_cuts[c], global_col_cuts[c + 1]
            cell = cleaned_full[y0:y1, x0:x1]
            cmask = cell[:, :, 3] > 28
            ys, xs = np.where(cmask)
            if len(xs) == 0:
                continue
            bx0, bx1 = int(xs.min()), int(xs.max()) + 1
            by0, by1 = int(ys.min()), int(ys.max()) + 1
            crop = Image.fromarray(cell[by0:by1, bx0:bx1], "RGBA")
            crops[r][c] = crop
            max_w = max(max_w, crop.width)
            max_h = max(max_h, crop.height)

    # Single unified scale across all 32 frames -> zero size jitter when rotating 8 directions!
    pad_x = 10 if cell_sz == 192 else 14
    bottom_margin = 12
    top_margin = 10
    usable_w = cell_sz - pad_x * 2
    usable_h = cell_sz - bottom_margin - top_margin
    scale = min(usable_w / max_w, usable_h / max_h)

    atlas_w = cell_sz * COLS
    atlas_h = cell_sz * ROWS
    atlas = Image.new("RGBA", (atlas_w, atlas_h), (0, 0, 0, 0))

    for r in range(ROWS):
        for c in range(COLS):
            crop = crops[r][c]
            if crop is None:
                continue
            nw = max(1, round(crop.width * scale))
            nh = max(1, round(crop.height * scale))
            resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

            cell_x = c * cell_sz
            cell_y = r * cell_sz
            paste_x = cell_x + (cell_sz - nw) // 2
            if is_flying:
                paste_y = cell_y + (cell_sz - nh) // 2
            else:
                paste_y = cell_y + (cell_sz - bottom_margin - nh)

            atlas.paste(resized, (paste_x, paste_y), resized)

    out_path = OUT_DIR / src_path.name
    atlas.save(out_path, "PNG", optimize=True)
    return {
        "key": key,
        "category": category,
        "id": entity_id,
        "file": f"/images/tutien_world/dir8/{src_path.name}",
        "cols": COLS,
        "rows": ROWS,
        "cellW": cell_sz,
        "cellH": cell_sz,
        "atlasW": atlas_w,
        "atlasH": atlas_h,
        "flying": is_flying,
        "bytes": out_path.stat().st_size,
    }


def main():
    if not RAW_DIR.exists():
        print(f"ERROR: Raw folder not found: {RAW_DIR}")
        sys.exit(1)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(RAW_DIR.glob("dir8_*.png"))
    if not files:
        print(f"No dir8_*.png files found in {RAW_DIR}")
        sys.exit(1)

    entries = {}
    for f in files:
        info = process_sheet(f)
        entries[info["key"]] = {
            "category": info["category"],
            "id": info["id"],
            "file": info["file"],
            "cols": info["cols"],
            "rows": info["rows"],
            "cellW": info["cellW"],
            "cellH": info["cellH"],
            "flying": info["flying"],
        }
        print(
            f"OK {f.name:34s} -> {info['atlasW']}x{info['atlasH']} "
            f"({info['cellW']}x{info['cellH']} x 32, {info['bytes']//1024} KB)"
        )

    manifest = {
        "version": 1,
        "dirOrder": ["S", "SE", "E", "NE", "N", "NW", "W", "SW"],
        "sheets": entries,
    }
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nManifest saved: {manifest_path} ({len(entries)} 8-dir atlases)")


if __name__ == "__main__":
    main()
