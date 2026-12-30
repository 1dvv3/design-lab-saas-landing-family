#!/usr/bin/env python3
"""Generate one 1200x630 OG card PNG per variant with Pillow.

Drawn from each skin's palette: slab block bottom left, berth grid top right,
headline in a system font. Committed to assets/ so sharing works offline.
"""
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"

SKINS = {
    "clean":      dict(bg="#12332c", ink="#f4efe2", slab="#e8c872", slab_ink="#1d2a26", cell="#1a4238", line="#3d6a5c", accent="#e8c872"),
    "enterprise": dict(bg="#0f2a4a", ink="#ffffff", slab="#ffffff", slab_ink="#0f2a4a", cell="#16365e", line="#3d5f86", accent="#7db3ec"),
    "playful":    dict(bg="#ff9fd6", ink="#1a1a2e", slab="#ffd400", slab_ink="#1a1a2e", cell="#fff0f8", line="#1a1a2e", accent="#0033cc"),
    "dark":       dict(bg="#0a0b0d", ink="#f2f3f5", slab="#2fbf8f", slab_ink="#06110c", cell="#15171d", line="#2a2c35", accent="#2fbf8f"),
    "editorial":  dict(bg="#f7f3ea", ink="#171512", slab="#b3352b", slab_ink="#ffffff", cell="#fdfaf2", line="#b3ab97", accent="#b3352b"),
}
LABELS = {
    "clean": "Clean modern skin",
    "enterprise": "Enterprise trust skin",
    "playful": "Playful tacky skin",
    "dark": "Dark techy skin",
    "editorial": "Editorial skin",
}

FONT_DIRS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
             "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
SERIF = "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"


def font(size, serif=False):
    paths = [SERIF] if serif else FONT_DIRS
    for path in paths:
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


for slug, c in SKINS.items():
    img = Image.new("RGB", (1200, 630), c["bg"])
    d = ImageDraw.Draw(img)
    serif = slug == "editorial"

    # Berth grid, top right
    gx, gy, cw, ch, gap = 760, 64, 84, 62, 12
    for row in range(3):
        for col in range(4):
            x = gx + col * (cw + gap)
            y = gy + row * (ch + gap)
            outline = c["accent"] if (row, col) == (1, 1) else c["line"]
            width = 4 if (row, col) == (1, 1) else 2
            d.rounded_rectangle([x, y, x + cw, y + ch], radius=8,
                                fill=c["cell"], outline=outline, width=width)
            d.text((x + 12, y + 10), f"B{row * 4 + col + 1}",
                   font=font(22), fill=c["ink"])

    # Brand + headline
    d.text((64, 64), "Berthline", font=font(40, serif), fill=c["ink"])
    d.text((64, 120), LABELS[slug] + "  ·  fictional demo",
           font=font(24), fill=c["accent"])
    headline = "Every berth,\nbooked once."
    if slug == "playful":
        headline = "EVERY BERTH,\nBOOKED ONCE!!"
    d.multiline_text((64, 210), headline,
                     font=font(76 if slug == "playful" else 88, serif),
                     fill=c["ink"], spacing=6)

    # Slab CTA, bottom left: label top left, arrow bottom right
    d.rounded_rectangle([64, 448, 640, 566], radius=14, fill=c["slab"])
    d.text((92, 472), "Start a 30 day trial", font=font(36, serif), fill=c["slab_ink"])
    d.text((92, 522), "No card needed", font=font(24), fill=c["slab_ink"])
    d.line([560, 532, 606, 532], fill=c["slab_ink"], width=5)
    d.line([588, 514, 608, 532], fill=c["slab_ink"], width=5)
    d.line([588, 550, 608, 532], fill=c["slab_ink"], width=5)

    path = OUT / f"og-{slug}.png"
    img.save(path, optimize=True)
    print(f"wrote {path.name} ({path.stat().st_size} bytes)")
