from io import BytesIO
from pathlib import Path
from PIL import Image
from rembg import remove

SRC_DIR = Path(r"D:\CO CA NGUA 3D\client\public\images\tutien_world\dir8")
DST_DIR = SRC_DIR / "out"
DST_DIR.mkdir(parents=True, exist_ok=True)

files = list(SRC_DIR.glob("*_atk.*"))
for f in files:
    if f.suffix.lower() not in {".png", ".jpg", ".jpeg", ".webp"}:
        continue
    data = f.read_bytes()
    out_bytes = remove(data)
    img = Image.open(BytesIO(out_bytes)).convert("RGBA")
    out_path = DST_DIR / f"{f.stem}.png"
    img.save(out_path, "PNG")
    print("DONE:", out_path.name)