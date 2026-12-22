#!/usr/bin/env python3
"""Post-process a background-removed AI sprite into a game-ready PNG.

Why this exists: `zombie-renderer.ts` draws every entity sprite with
`anchor.set(0.5)` and a size derived from the entity's gameplay radius, so the
*visual* centre of the PNG has to be the entity's centre. The generator does not
guarantee that — the first zombie came back with its body left of centre and its
arms reaching into empty frame, which would make the whole body sit visibly off
its hitbox. It also wasted ~40 % of the texture on transparent margin.

So: find the alpha bounding box, centre it in a square canvas with a small
uniform margin, and downscale to the target size. Deterministic, no eyeballing.

Usage:
    python scripts/process-sprite.py <in.png> <out.png> [size]

Reports the alpha coverage and the pre-crop offset so a bad generation is
visible in the log rather than only on screen.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image

# Fraction of the output edge left as transparent margin on the tightest side.
MARGIN = 0.04
# Alpha at or below this counts as empty when finding the bounding box; the
# background remover leaves faint noise rather than a hard zero.
ALPHA_FLOOR = 8


def process(src: Path, dst: Path, size: int) -> dict[str, object]:
    img = Image.open(src).convert('RGBA')
    alpha = img.getchannel('A')

    # Bounding box of everything above the alpha floor.
    mask = alpha.point(lambda a: 255 if a > ALPHA_FLOOR else 0)
    box = mask.getbbox()
    if box is None:
        raise SystemExit(f'{src.name}: fully transparent — generation unusable')

    left, top, right, bottom = box
    content_w = right - left
    content_h = bottom - top

    # Square side that fits the content plus the margin on its tightest side.
    side = int(max(content_w, content_h) * (1 + 2 * MARGIN))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(
        img.crop(box),
        ((side - content_w) // 2, (side - content_h) // 2),
        img.crop(box),
    )
    canvas.resize((size, size), Image.LANCZOS).save(dst, optimize=True)

    # How far the original content centre sat from the frame centre, as a
    # fraction of the frame — this is the error the recentring removed.
    orig_cx = (left + right) / 2
    orig_cy = (top + bottom) / 2
    return {
        'source_px': f'{img.width}x{img.height}',
        'content_px': f'{content_w}x{content_h}',
        'coverage_pct': round(100 * content_w * content_h / (img.width * img.height), 1),
        'offset_pct': (
            round(100 * (orig_cx - img.width / 2) / img.width, 1),
            round(100 * (orig_cy - img.height / 2) / img.height, 1),
        ),
        'out': f'{size}x{size}',
    }


def main() -> None:
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2])
    size = int(sys.argv[3]) if len(sys.argv) > 3 else 256
    info = process(src, dst, size)
    print(f'{dst.name}: ' + ' '.join(f'{k}={v}' for k, v in info.items()))


if __name__ == '__main__':
    main()
