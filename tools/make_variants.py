#!/usr/bin/env python3
"""Generate the four variant pages from index.html.

One source page, shared css/js components. Each generated page differs only
in data-variant, title suffix, theme colour and OG image, so the five skins
can never drift apart in structure or copy.
"""
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = (ROOT / "index.html").read_text(encoding="utf-8")

VARIANTS = {
    "enterprise": ("Enterprise trust", "#0f2a4a"),
    "playful": ("Playful tacky", "#ff9fd6"),
    "dark": ("Dark techy", "#0a0b0d"),
    "editorial": ("Editorial", "#f7f3ea"),
}

for slug, (label, theme) in VARIANTS.items():
    page = SOURCE
    page = page.replace('data-variant="clean"', f'data-variant="{slug}"', 1)
    page = page.replace(
        "<title>Berthline: berth and roster planning for small marinas</title>",
        f"<title>Berthline ({label}): berth and roster planning for small marinas</title>",
        1,
    )
    page = page.replace('content="assets/og-clean.png"', f'content="assets/og-{slug}.png"', 1)
    page = re.sub(r'<meta name="theme-color" content="[^"]+">',
                  f'<meta name="theme-color" content="{theme}">', page, count=1)
    out = ROOT / f"{slug}.html"
    out.write_text(page, encoding="utf-8")
    print(f"wrote {out.name} ({len(page)} bytes)")
