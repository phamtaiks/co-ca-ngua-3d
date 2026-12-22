from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

COLS = 4
ROWS = 8

def clean_sheet(src_path: Path, dst_path: Path, black_floor: float = 22.0, soft_ceiling: float = 54.0, feather_px: int = 6):
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    cw, ch = w // COLS, h // ROWS

    # Tạo mặt nạ mờ dần ở rìa từng ô để triệt đường cắt ô vuông
    cell_mask = Image.new("L", (cw, ch), 255)
    if feather_px > 0:
        draw_img = Image.new("L", (cw, ch), 0)
        from PIL import ImageDraw
        d = ImageDraw.Draw(draw_img)
        d.rectangle([feather_px, feather_px, cw - feather_px, ch - feather_px], fill=255)
        cell_mask = draw_img.filter(ImageFilter.GaussianBlur(radius=feather_px))
    cell_mask_np = np.asarray(cell_mask, dtype=np.float32) / 255.0

    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out_np = np.asarray(out, dtype=np.uint8).copy()
    src_np = np.asarray(img, dtype=np.float32)

    for r in range(ROWS):
        for c in range(COLS):
            y0, y1 = r * ch, (r + 1) * ch
            x0, x1 = c * cw, (c + 1) * cw
            tile = src_np[y0:y1, x0:x1]

            rgb = tile[:, :, :3]
            alpha_orig = tile[:, :, 3] / 255.0

            # Độ sáng lớn nhất của kênh R/G/B (tốt cho nền đen + tia lửa/kiếm khí)
            lum = np.max(rgb, axis=2)

            # Unmultiply nhẹ nền đen để giữ độ trong của vệt sáng/tia lửa
            alpha_lum = np.clip((lum - black_floor) / max(1.0, soft_ceiling - black_floor), 0.0, 1.0)
            alpha = np.minimum(alpha_orig, alpha_lum)

            # Áp feather nhẹ theo từng ô (nhưng giữ vùng sáng rực ở tâm không bị đứt)
            edge_factor = np.maximum(cell_mask_np, (lum > 140).astype(np.float32))
            alpha = alpha * edge_factor

            # Khử premultiply giả khi xuất PNG thẳng
            safe_a = np.where(alpha > 0.02, alpha, 1.0)
            rgb_straight = np.where(alpha[:, :, None] > 0.02, np.clip(rgb / safe_a[:, :, None] * alpha[:, :, None], 0, 255), 0)

            out_np[y0:y1, x0:x1, :3] = rgb_straight.astype(np.uint8)
            out_np[y0:y1, x0:x1, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(out_np, mode="RGBA").save(dst_path, "PNG", optimize=True)

def main():
    base_dir = Path(__file__).resolve().parent
    out_dir = base_dir / "cleaned"
    targets = [
        "hero_lancer_atk.jpg",
        "hero_lancer_atk.png",
    ]
    for name in targets:
        p = base_dir / name
        if p.exists():
            dst = out_dir / (p.stem + ".png")
            clean_sheet(p, dst)
            print(f"OK: {p.name} -> {dst}")

if __name__ == "__main__":
    main()