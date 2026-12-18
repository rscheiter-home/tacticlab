"""Generate the TacticLab app icon, splash and Android adaptive icon layers.

The artwork is the Cburnett knight (BSD license, see docs/LICENSES.md) under a
soft green spotlight with gold sparkles. Requires `rsvg-convert` (librsvg). Run from the repo root:

    python3 scripts/make_icons.py
"""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"

GREEN = "#2F6F4E"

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


GOLD = "#F2B544"
GLOW = "#2F6F4E"
DEEP = "#0F2219"


def sparkle(cx: float, cy: float, r: float, opacity: float = 1.0) -> str:
    """Four-point star, r = tip distance from centre."""
    w = r * 0.4
    pts = [(cx, cy - r), (cx + w, cy - w), (cx + r, cy), (cx + w, cy + w), (cx, cy + r), (cx - w, cy + w), (cx - r, cy), (cx - w, cy - w)]
    d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
    return f'<path d="{d}" fill="{GOLD}" opacity="{opacity}"/>'


def spotlight(size: int) -> str:
    """Dark green background with a soft glow behind the knight."""
    return (
        '<defs><radialGradient id="glow" cx="0.45" cy="0.4" r="0.75">'
        f'<stop offset="0" stop-color="{GLOW}"/><stop offset="1" stop-color="{DEEP}"/></radialGradient></defs>'
        f'<rect width="{size}" height="{size}" fill="url(#glow)"/>'
    )


def shadowed(inner: str, scale: float) -> str:
    return (
        f'<defs><filter id="sh" x="-20%" y="-20%" width="140%" height="140%">'
        f'<feDropShadow dx="0" dy="{20 * scale:.1f}" stdDeviation="{26 * scale:.1f}" flood-color="#000" flood-opacity="0.5"/>'
        f'</filter></defs><g filter="url(#sh)">{inner}</g>'
    )


def mark(size: int) -> str:
    """The icon artwork (knight and sparkles) on a size x size canvas, without background."""
    f = size / 1024
    return (
        shadowed(knight(900 * f, 40 * f, 80 * f, fill="#ffffff", stroke=DEEP).replace("stroke-width:1.5", "stroke-width:1.05"), f)
        + sparkle(830 * f, 195 * f, 105 * f)
        + sparkle(930 * f, 345 * f, 45 * f, 0.85)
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
    render(svg(s, spotlight(s) + mark(s), None), ASSETS / "icon.png", s)
    flatten(ASSETS / "icon.png")

    # Splash: green knight on transparent, readable on both the light and dark splash colours.
    render(svg(s, knight(520, 252, 252, fill=GREEN, stroke="#ffffff"), None), ASSETS / "splash-icon.png", s)

    # Android adaptive icon: background layer, and the artwork shrunk into the 66% safe zone.
    a = 512
    render(svg(a, spotlight(a), None), ASSETS / "android-icon-background.png", a)
    render(svg(a, f'<g transform="translate({a * 0.17},{a * 0.17}) scale(0.66)">{mark(a)}</g>', None), ASSETS / "android-icon-foreground.png", a)
    m = 432
    render(svg(m, knight(260, 86, 80, fill="#ffffff", stroke="#ffffff"), None), ASSETS / "android-icon-monochrome.png", m)

    # Web favicon.
    render(svg(48, spotlight(48) + knight(44, 1, 2, stroke=DEEP), None), ASSETS / "favicon.png", 48)


if __name__ == "__main__":
    main()
