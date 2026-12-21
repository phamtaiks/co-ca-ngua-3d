#!/usr/bin/env python3
"""
Reusable 8-Directional Sprite Atlas Builder for Tu Tien Open World.

Usage:
    python scripts/build_tutien_dir8_sheets.py

Reads all sprite sheets (4 columns x 8 rows on white background) from:
    client/public/images/tutien_world/dir8_raw/

Step 0 - name normalisation:
    * Files already named `dir8_<category>_<id>.png` are used as-is.
    * Any other PNG (e.g. `Gemini_Generated_Image_xxx.png`) is renamed using
      `dir8_raw/rename_map.json` ({"<original file name>": "dir8_mob_wolf.png", ...})
      or, failing that, by keyword matching on the file name.
      Unmapped files are reported and skipped (never deleted).

Pipeline per sheet:
    1. Erase the faint Gemini corner star watermark.
    2. Remove the white background with a border flood-fill (fast run-length
       propagation, no scipy needed) + soft anti-halo feathering. Interior whites
       (robes, hair, fur, highlights) are kept because they are not connected to the border.
    3. Drop isolated dust specks.
    4. Detect the 4x8 grid via density valleys (robust to uneven margins).
    5. Anchor every frame on its BODY CORE (dense columns, ignoring thin swords/tails)
       instead of its bounding box -> no sideways jitter between walk frames when
       a weapon / tail swings. Feet are pinned to `bottomY = cellH - 12`; flying
       entities share one vertically-centred baseline per sheet.
    6. One uniform scale per sheet (zero size pop when rotating through 8 directions).

Outputs:
    client/public/images/tutien_world/dir8/<name>.png
    client/public/images/tutien_world/dir8/manifest.json

Row order (standard 8-directional):
    0=S, 1=SE, 2=E, 3=NE, 4=N, 5=NW, 6=W, 7=SW
"""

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
BOTTOM_MARGIN = 12
TOP_MARGIN = 10

# Expected roster (Đợt 1 + Đợt 2 + Đợt 3)
EXPECTED = [
    # Đợt 1: 6 Hero + 4 Boss
    "hero_knight", "hero_swordmage", "hero_archer", "hero_lancer", "hero_assassin", "hero_berserker",
    "boss_fox_empress", "boss_sword_sovereign", "boss_thunder_roc", "boss_blood_emperor",
    # Đợt 2: 6 NPC + 3 Mob
    "npc_thai_at", "npc_tran_ma", "npc_duoc_su", "npc_linh_nhi", "npc_thiet_tuong", "npc_thuong_nhan",
    "mob_wolf", "mob_fox", "mob_treant",
    # Đợt 3: 9 Mob
    "mob_sword_ghost", "mob_golem", "mob_serpent", "mob_crane", "mob_thunder_guard",
    "mob_blood_brute", "mob_dark_cultivator", "mob_ice_tiger", "mob_void_beast",
]

# Keyword hints used to auto-map raw files that still carry their original names
KEYWORD_HINTS = {
    "thai_at": ["thai_at", "thaiat", "thai-at"],
    "tran_ma": ["tran_ma", "tranma", "elder"],
    "duoc_su": ["duoc_su", "duocsu", "alchemist", "herbal"],
    "linh_nhi": ["linh_nhi", "linhnhi", "beast_tamer", "tamer"],
    "thiet_tuong": ["thiet_tuong", "thiettuong", "smith", "forge"],
    "thuong_nhan": ["thuong_nhan", "thuongnhan", "merchant"],
    "wolf": ["wolf"],
    "fox": ["mob_fox", "spirit_fox"],
    "treant": ["treant", "tree"],
    "sword_ghost": ["sword_ghost", "swordghost", "ghost"],
    "golem": ["golem"],
    "serpent": ["serpent", "snake"],
    "crane": ["crane"],
    "thunder_guard": ["thunder_guard", "thunderguard"],
    "blood_brute": ["blood_brute", "bloodbrute", "brute"],
    "dark_cultivator": ["dark_cultivator", "darkcultivator", "cultivator"],
    "ice_tiger": ["ice_tiger", "icetiger", "tiger"],
    "void_beast": ["void_beast", "voidbeast", "void"],
}

# Flying entities are vertically centred instead of foot-aligned (bottomY = cellH - 12)
FLYING_ENTITIES = {
    "boss_thunder_roc",
    "mob_crane",
    "mob_sword_ghost",
    "mob_thunder_guard",
    "mob_dark_cultivator",
}


# --------------------------------------------------------------------------------------
# Step 0: file name normalisation
# --------------------------------------------------------------------------------------
def normalise_raw_names():
    rename_map = {}
    map_path = RAW_DIR / "rename_map.json"
    if map_path.exists():
        try:
            rename_map = json.loads(map_path.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            print(f"WARN: cannot parse {map_path.name}: {exc}")

    for f in sorted(RAW_DIR.glob("*.png")):
        if f.name.startswith("dir8_"):
            continue
        target = rename_map.get(f.name)
        if not target:
            low = f.stem.lower()
            for key in EXPECTED:
                short = key.split("_", 1)[1]
                if any(k in low for k in KEYWORD_HINTS.get(short, [short])):
                    target = f"dir8_{key}.png"
                    break
        if not target:
            print(f"UNMAPPED raw file (add it to rename_map.json): {f.name}")
            continue
        dst = RAW_DIR / target
        if dst.exists():
            print(f"SKIP rename {f.name} -> {target} (target already exists)")
            continue
        f.rename(dst)
        print(f"RENAMED {f.name} -> {target}")


# --------------------------------------------------------------------------------------
# Image helpers
# --------------------------------------------------------------------------------------
def erase_corner_gemini_star(arr: np.ndarray) -> np.ndarray:
    """Erase the faint Gemini 4-point star watermark in the bottom-right corner if present."""
    h, w, _ = arr.shape
    cy0 = max(0, h - 260)
    cx0 = max(0, w - 260)
    sub = arr[cy0:, cx0:, :3].astype(np.int16)
    mn = sub.min(axis=2)
    sat = sub.max(axis=2) - mn
    star_mask = (mn >= 165) & (sat <= 20)
    out = arr.copy()
    sub_out = out[cy0:, cx0:, :]
    sub_out[star_mask, :3] = 255
    sub_out[star_mask, 3] = 0
    return out


def _propagate_runs(cand: np.ndarray, reached: np.ndarray) -> np.ndarray:
    """Mark every horizontal run of `cand` pixels that touches a `reached` pixel."""
    h, w = cand.shape
    prev = np.zeros_like(cand)
    prev[:, 1:] = cand[:, :-1]
    starts = cand & ~prev
    run_id = np.cumsum(starts.ravel()).reshape(h, w)
    run_id[~cand] = 0
    hit = np.zeros(int(run_id.max()) + 1, dtype=bool)
    hit[run_id[reached & cand]] = True
    hit[0] = False
    return hit[run_id]


def border_flood_fill(cand: np.ndarray) -> np.ndarray:
    """4-connected flood fill of `cand` seeded from the image border (vectorised)."""
    reached = np.zeros_like(cand)
    reached[0, :] = cand[0, :]
    reached[-1, :] = cand[-1, :]
    reached[:, 0] = cand[:, 0]
    reached[:, -1] = cand[:, -1]
    while True:
        before = int(reached.sum())
        reached = _propagate_runs(cand, reached)
        reached = _propagate_runs(cand.T, reached.T).T
        if int(reached.sum()) == before:
            return reached


def remove_white_bg_floodfill(rgba: np.ndarray) -> np.ndarray:
    """
    Border flood-fill background removal + anti-halo edge feathering.
    Works on white-background sheets and on already-transparent RGBA sheets.
    Interior whites are preserved (not connected to the border).
    """
    rgb = rgba[:, :, :3].astype(np.int16)
    alpha = rgba[:, :, 3]
    mn = rgb.min(axis=2)
    sat = rgb.max(axis=2) - mn
    is_bg_cand = (alpha <= 24) | ((mn >= 228) & (sat <= 20))
    visited = border_flood_fill(is_bg_cand)

    out = rgba.copy()
    out[visited, 3] = 0

    touch = np.zeros_like(visited)
    touch[1:, :] |= visited[:-1, :]
    touch[:-1, :] |= visited[1:, :]
    touch[:, 1:] |= visited[:, :-1]
    touch[:, :-1] |= visited[:, 1:]

    # Light white-fringe removal on the outer silhouette only
    fringe = (~visited) & touch & (mn >= 196) & (sat <= 26)
    alpha_scale = np.clip((242.0 - mn[fringe]) / 46.0, 0.0, 1.0)
    out[fringe, 3] = (out[fringe, 3] * alpha_scale).astype(np.uint8)
    out[fringe, :3] = np.clip(out[fringe, :3].astype(np.float32) * 0.86, 0, 255).astype(np.uint8)
    return out


def remove_specks(rgba: np.ndarray, box: int = 7, min_count: int = 6) -> np.ndarray:
    """Remove isolated dust specks (opaque pixels with almost no opaque neighbours)."""
    mask = (rgba[:, :, 3] > 30).astype(np.int32)
    pad = box // 2
    p = np.pad(mask, pad + 1)
    ii = p.cumsum(0).cumsum(1)
    h, w = mask.shape
    y0, x0 = 0, 0
    y1, x1 = box, box
    cnt = (
        ii[y1 + 1 : y1 + 1 + h, x1 + 1 : x1 + 1 + w]
        - ii[y0 + 1 : y0 + 1 + h, x1 + 1 : x1 + 1 + w]
        - ii[y1 + 1 : y1 + 1 + h, x0 + 1 : x0 + 1 + w]
        + ii[y0 + 1 : y0 + 1 + h, x0 + 1 : x0 + 1 + w]
    )
    out = rgba.copy()
    speck = (mask == 1) & (cnt < min_count)
    out[speck, 3] = 0
    return out


def find_grid_cuts(density: np.ndarray, count: int) -> list:
    """Locate outer content bounds and the deepest valley between each of `count` cells."""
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
        min_indices = np.where(seg == seg.min())[0]
        cuts.append(lo + int(round(float(min_indices.mean()))))
    cuts.append(end)
    return cuts


def frame_anchor(cell_rgba: np.ndarray):
    """
    Return (bbox, anchor_x, foot_y) for one frame, or None if empty.
    anchor_x = density-weighted centre of the BODY CORE columns (columns holding
    >= 45% of the tallest column), so a swinging sword / tail / sleeve does not
    shift the character sideways between frames.
    foot_y = lowest opaque pixel inside the core column span.
    """
    mask = cell_rgba[:, :, 3] > 40
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None
    bx0, bx1 = int(xs.min()), int(xs.max()) + 1
    by0, by1 = int(ys.min()), int(ys.max()) + 1

    col_d = mask.sum(axis=0).astype(np.float64)
    thr = col_d.max() * 0.45
    core = np.where(col_d >= thr)[0]
    weights = col_d[core]
    anchor_x = float((core * weights).sum() / max(1.0, weights.sum()))

    c0, c1 = int(core.min()), int(core.max()) + 1
    core_rows = np.where(mask[:, c0:c1].any(axis=1))[0]
    foot_y = int(core_rows.max()) + 1 if len(core_rows) else by1
    return (bx0, by0, bx1, by1), anchor_x, foot_y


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
    cleaned_full = remove_specks(remove_white_bg_floodfill(raw_arr))
    mask_full = cleaned_full[:, :, 3] > 30

    row_cuts = find_grid_cuts(mask_full.sum(axis=1), ROWS)
    col_cuts = find_grid_cuts(mask_full.sum(axis=0), COLS)

    frames = [[None] * COLS for _ in range(ROWS)]
    max_half_w = 1.0
    max_up = 1.0
    for r in range(ROWS):
        y0, y1 = row_cuts[r], row_cuts[r + 1]
        for c in range(COLS):
            x0, x1 = col_cuts[c], col_cuts[c + 1]
            cell = cleaned_full[y0:y1, x0:x1]
            info = frame_anchor(cell)
            if info is None:
                continue
            (bx0, by0, bx1, by1), ax, fy = info
            crop = cell[by0:by1, bx0:bx1]
            ax_local = ax - bx0
            fy_local = fy - by0
            frames[r][c] = (crop, ax_local, fy_local)
            max_up = max(max_up, fy_local)

    # Per-row horizontal offset: every frame of a row is pinned on its body core (zero
    # sideways jitter inside the walk cycle), and the whole row is shifted by the median
    # (bbox-centre - core) offset so a weapon held consistently to one side stays in frame.
    row_shift = [0.0] * ROWS
    for r in range(ROWS):
        offs = [fr[0].shape[1] / 2 - fr[1] for fr in frames[r] if fr is not None]
        row_shift[r] = float(np.median(offs)) if offs else 0.0
        for fr in frames[r]:
            if fr is None:
                continue
            crop, ax_local, _ = fr
            # anchor sits at (centre - row_shift); extents measured from the cell centre
            max_half_w = max(max_half_w, ax_local + row_shift[r], crop.shape[1] - ax_local - row_shift[r])

    # One uniform scale for all 32 frames (no size pop while rotating)
    usable_half_w = cell_sz / 2 - 3
    usable_h = cell_sz - BOTTOM_MARGIN - TOP_MARGIN
    scale = min(usable_half_w / max_half_w, usable_h / max_up)

    if is_flying:
        baseline = int(round(cell_sz / 2 + (max_up * scale) / 2))
        baseline = min(cell_sz - 4, baseline)
    else:
        baseline = cell_sz - BOTTOM_MARGIN

    atlas = Image.new("RGBA", (cell_sz * COLS, cell_sz * ROWS), (0, 0, 0, 0))
    for r in range(ROWS):
        for c in range(COLS):
            fr = frames[r][c]
            if fr is None:
                continue
            crop, ax_local, fy_local = fr
            pil = Image.fromarray(crop, "RGBA")
            nw = max(1, round(pil.width * scale))
            nh = max(1, round(pil.height * scale))
            resized = pil.resize((nw, nh), Image.Resampling.LANCZOS)
            # Paste into an isolated cell canvas so nothing bleeds into neighbour cells
            cell_img = Image.new("RGBA", (cell_sz, cell_sz), (0, 0, 0, 0))
            px = int(round(cell_sz / 2 - (row_shift[r] + ax_local) * scale))
            py = int(round(baseline - fy_local * scale))
            sx0, sy0 = max(0, -px), max(0, -py)
            sx1, sy1 = min(nw, cell_sz - px), min(nh, cell_sz - py)
            if sx1 > sx0 and sy1 > sy0:
                part = resized.crop((sx0, sy0, sx1, sy1))
                cell_img.alpha_composite(part, (max(0, px), max(0, py)))

            atlas.paste(cell_img, (c * cell_sz, r * cell_sz))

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
        "atlasW": cell_sz * COLS,
        "atlasH": cell_sz * ROWS,
        "flying": is_flying,
        "bytes": out_path.stat().st_size,
        "scale": scale,
    }


def main():
    if not RAW_DIR.exists():
        print(f"ERROR: Raw folder not found: {RAW_DIR}")
        sys.exit(1)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    normalise_raw_names()

    only = set(sys.argv[1:])
    files = sorted(RAW_DIR.glob("dir8_*.png"))
    if not files:
        print(f"No dir8_*.png files found in {RAW_DIR}")
        sys.exit(1)

    manifest_path = OUT_DIR / "manifest.json"
    entries = {}
    if only and manifest_path.exists():
        entries = json.loads(manifest_path.read_text(encoding="utf-8")).get("sheets", {})

    for f in files:
        key = f.stem[len("dir8_") :]
        if only and key not in only:
            continue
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
            f"({info['cellW']}x{info['cellH']} x 32, scale {info['scale']:.3f}, {info['bytes'] // 1024} KB)"
        )

    missing = [k for k in EXPECTED if k not in entries]
    manifest = {
        "version": 2,
        "dirOrder": ["S", "SE", "E", "NE", "N", "NW", "W", "SW"],
        "sheets": dict(sorted(entries.items())),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\nManifest saved: {manifest_path} ({len(entries)} 8-dir atlases)")
    if missing:
        print(f"MISSING ({len(missing)}): {', '.join(missing)}")
    else:
        print(f"All {len(EXPECTED)} expected atlases present.")


if __name__ == "__main__":
    main()
