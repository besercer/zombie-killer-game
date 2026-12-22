#!/usr/bin/env python3
"""Turn a generated texture into a seamlessly tiling one via min-cut seam blending.

Sprint 70 produced the six floor textures with a pipeline like this, but it was
never checked in — it lived only in that session, so the next texture had to
re-derive it. It lives here now.

## How it works

To make an image tile along one axis, the last `overlap` columns and the first
`overlap` columns describe the *same* seam region from two sides. Rather than
cross-fading them (which smears detail into a visible band), we find the
cheapest per-row crossover — a min-cost vertical seam through the difference
surface — and take one side left of it and the other side right of it. Detail
stays sharp; the cut hides in places where the two sides already agree.

The seam is constrained away from both edges of the band, which is what makes
the wrap continuous: column 0 of the output is always taken from the trailing
side, so it stays adjacent to the column that preceded it in the source.

## The seam ratio

`docs/design/asset-prompts.md` requires a seam error <= 1.3 before a texture is
released. Defined here as:

    ratio = (mean abs difference across the wrap boundary)
          / (mean abs difference between neighbouring interior columns)

A ratio of 1.0 means the wrap is exactly as smooth as ordinary internal
variation — invisible. Above ~1.3 the boundary starts to read as a line. The
metric is relative on purpose: a noisy texture tolerates a rougher cut than a
flat one, and an absolute pixel threshold would reject good noisy textures while
passing bad flat ones.

Usage:
    python scripts/make-seamless.py <in> <out> [size] [--double-pass]
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

#: Fraction of the edge used as the blend band.
OVERLAP_FRAC = 0.18
#: Release threshold from asset-prompts.md.
SEAM_RATIO_LIMIT = 1.3


def _min_cost_seam(cost: np.ndarray) -> np.ndarray:
    """Cheapest top-to-bottom path through `cost` (H, W). Returns one x per row.

    Constrained to x in [1, W-2] so the wrap stays continuous — see module doc.
    """
    h, w = cost.shape
    if w < 4:
        raise SystemExit('overlap band too narrow for a constrained seam')
    acc = cost.copy()
    acc[:, 0] = np.inf
    acc[:, -1] = np.inf
    back = np.zeros((h, w), dtype=np.int32)

    for y in range(1, h):
        for x in range(1, w - 1):
            lo = max(1, x - 1)
            hi = min(w - 2, x + 1)
            window = acc[y - 1, lo:hi + 1]
            k = int(np.argmin(window))
            back[y, x] = lo + k
            acc[y, x] += window[k]

    seam = np.zeros(h, dtype=np.int32)
    seam[-1] = int(np.argmin(acc[-1]))
    for y in range(h - 1, 0, -1):
        seam[y - 1] = back[y, seam[y]]
    return seam


def _blend_axis(arr: np.ndarray) -> np.ndarray:
    """Make `arr` (H, W, C) tile horizontally. Transpose to handle the other axis."""
    h, w = arr.shape[:2]
    o = max(6, int(w * OVERLAP_FRAC))
    lead = arr[:, :o].astype(np.int32)
    trail = arr[:, w - o:].astype(np.int32)

    cost = np.abs(lead - trail).sum(axis=2).astype(np.float64)
    seam = _min_cost_seam(cost)

    band = np.empty_like(arr[:, :o])
    for y in range(h):
        s = seam[y]
        band[y, :s] = arr[y, w - o:w - o + s]
        band[y, s:] = arr[y, s:o]
    return np.concatenate([band, arr[:, o:w - o]], axis=1)


def seam_ratio(arr: np.ndarray) -> tuple[float, float]:
    """(horizontal, vertical) wrap roughness relative to interior roughness."""
    a = arr.astype(np.float64)

    wrap_h = np.abs(a[:, 0] - a[:, -1]).mean()
    inner_h = np.abs(np.diff(a, axis=1)).mean()
    wrap_v = np.abs(a[0, :] - a[-1, :]).mean()
    inner_v = np.abs(np.diff(a, axis=0)).mean()

    return (
        float(wrap_h / inner_h) if inner_h > 0 else float('inf'),
        float(wrap_v / inner_v) if inner_v > 0 else float('inf'),
    )


def make_seamless(arr: np.ndarray) -> np.ndarray:
    arr = _blend_axis(arr)
    arr = _blend_axis(np.transpose(arr, (1, 0, 2)))
    return np.transpose(arr, (1, 0, 2))


def main() -> None:
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    double = '--double-pass' in sys.argv
    if len(args) < 2:
        raise SystemExit(__doc__)
    src, dst = Path(args[0]), Path(args[1])
    size = int(args[2]) if len(args) > 2 else 512

    # Resize BEFORE cutting, not after.
    #
    # The first version of this script cut the seam at source resolution and
    # then resized to the target — and a LANCZOS resample runs its kernel
    # across the wrap boundary, undoing part of the cut. The printed ratio then
    # described an intermediate array that was never written to disk: measured
    # 1.27 in the log, 1.77 in the actual file. Cutting at the final resolution
    # makes the reported number describe the artifact that ships.
    img = Image.open(src).convert('RGB')
    if img.size != (size, size):
        img = img.resize((size, size), Image.LANCZOS)
    arr = np.array(img)

    out = make_seamless(arr)

    if double:
        # Roll by half so the previous cut moves into the interior, then cut
        # again — the fallback asset-prompts.md prescribes for ratios > 1.3.
        # Note: not monotonic. A third pass measured worse than the second
        # (1.31 -> 1.90), because every pass crops the overlap and re-cuts.
        # Two passes maximum; beyond that, regenerate the source instead.
        rolled = np.roll(np.roll(out, out.shape[1] // 2, axis=1), out.shape[0] // 2, axis=0)
        out = make_seamless(rolled)

    rh, rv = seam_ratio(out)
    Image.fromarray(out).save(dst, optimize=True)

    worst = max(rh, rv)
    verdict = 'OK' if worst <= SEAM_RATIO_LIMIT else 'OVER LIMIT — rerun with --double-pass'
    print(
        f'{dst.name}: seam_h={rh:.2f} seam_v={rv:.2f} worst={worst:.2f} '
        f'limit={SEAM_RATIO_LIMIT} {verdict}'
    )
    if worst > SEAM_RATIO_LIMIT:
        sys.exit(1)


if __name__ == '__main__':
    main()
