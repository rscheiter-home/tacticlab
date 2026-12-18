"""Generate the TacticLab app icon, splash and Android adaptive icon layers.

The artwork is the Cburnett knight (BSD license, see docs/LICENSES.md) on the
app's green. Requires `rsvg-convert` (librsvg). Run from the repo root:

    python3 scripts/make_icons.py
"""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

GREEN = "#2F6F4E"
GREEN_DARK = "#24573D"
LIGHT_SQ = "#3A8360"

# Cburnett white knight, 45x45 viewBox.
KNIGHT = """
<g style="fill:none;fill-rule:evenodd;stroke:{stroke};stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round">
  <path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18" style="fill:{fill}"/>
  <path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" style="fill:{fill}"/>
  <path d="M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z" style="fill:{stroke}"/>
  <path d="M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z" transform="matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)" style="fill:{stroke}"/>
</g>
"""


def knight(size: float, x: float, y: float, fill: str = "#ffffff", stroke: str = "#1d1d1b") -> str:
    s = size / 45
    return f'<g transform="translate({x},{y}) scale({s})">{KNIGHT.format(fill=fill, stroke=stroke)}</g>'


def board_pattern(size: int, n: int) -> str:
    """A faint checkerboard in the lower-left corner, fading out."""
    sq = size / n
    cells = []
    for r in range(n):
        for c in range(n):
            if (r + c) % 2 == 0:
                cells.append(f'<rect x="{c * sq}" y="{r * sq}" width="{sq}" height="{sq}" fill="{LIGHT_SQ}"/>')
    return (
        '<defs><radialGradient id="fade" cx="0.2" cy="0.85" r="0.9">'
        '<stop offset="0" stop-color="#fff" stop-opacity="0.55"/>'
        '<stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
        '<mask id="m"><rect width="100%" height="100%" fill="url(#fade)"/></mask></defs>'
        f'<g mask="url(#m)">{"".join(cells)}</g>'
    )


def svg(size: int, body: str, bg: str | None) -> str:
    rect = f'<rect width="{size}" height="{size}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {size} {size}">{rect}{body}</svg>'


def render(svg_text: str, out: Path, size: int) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=".svg", delete=False) as f:
        f.write(svg_text)
        tmp = f.name
    subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), "-o", str(out), tmp], check=True)
    Path(tmp).unlink()
    print(f"wrote {out.relative_to(ROOT)}")


def flatten(png: Path) -> None:
    """Drop the alpha channel (App Store icons must be opaque). Uses macOS sips."""
    bmp = png.with_suffix(".bmp")
    subprocess.run(["sips", "-s", "format", "bmp", str(png), "--out", str(bmp)], check=True, capture_output=True)
    subprocess.run(["sips", "-s", "format", "png", str(bmp), "--out", str(png)], check=True, capture_output=True)
    bmp.unlink()


def main() -> None:
    # iOS icon: full bleed, no transparency (iOS applies the rounded mask).
    s = 1024
    body = board_pattern(s, 8) + knight(660, 182, 150)
    render(svg(s, body, GREEN), ASSETS / "icon.png", s)
    flatten(ASSETS / "icon.png")

    # Splash: green knight on transparent, readable on both the light and dark splash colours.
    render(svg(s, knight(520, 252, 252, fill=GREEN, stroke="#ffffff"), None), ASSETS / "splash-icon.png", s)

    # Android adaptive icon: background and foreground in the 66% safe zone.
    a = 512
    render(svg(a, board_pattern(a, 8), GREEN), ASSETS / "android-icon-background.png", a)
    render(svg(a, knight(300, 106, 96), None), ASSETS / "android-icon-foreground.png", a)
    m = 432
    render(svg(m, knight(260, 86, 80, fill="#ffffff", stroke="#ffffff"), None), ASSETS / "android-icon-monochrome.png", m)

    # Web favicon.
    render(svg(48, knight(40, 4, 3), GREEN), ASSETS / "favicon.png", 48)


if __name__ == "__main__":
    main()
