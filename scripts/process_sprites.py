#!/usr/bin/env python3
"""Sprite-processing pipeline for Four Gates!

Modes:
1. Default 2x2 unit mode:
   python3 scripts/process_sprites.py \
     --input raw.png --id hero_militia \
     --out-sheet src/assets/sprites/units/hero_militia.png \
     --out-json src/assets/sprites/units/hero_militia.json \
     --out-portrait src/assets/sprites/portraits/hero_militia.png [--tall]

2. Single static sprite mode (buildings, gatehouse, props):
   python3 scripts/process_sprites.py --single \
     --input raw.png --out src/assets/sprites/buildings/bldg_mill.png --size 128

3. Multi-background QA contact sheet mode:
   python3 scripts/process_sprites.py --contact \
     --inputs a.png b.png --out review.png [--scale 2]
"""

from __future__ import annotations

import argparse
import json
import os
from collections import deque
from pathlib import Path
from typing import Iterable

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage


OUTLINE_RGB = np.array([0x2B, 0x1E, 0x16], dtype=np.float32)


def is_bg_candidate(rgba: np.ndarray, rgb_thresh: int = 230, sat_thresh: int = 28) -> np.ndarray:
    """True for near-white, low-saturation background pixels."""
    r = rgba[..., 0].astype(np.int16)
    g = rgba[..., 1].astype(np.int16)
    b = rgba[..., 2].astype(np.int16)
    minc = np.minimum(np.minimum(r, g), b)
    maxc = np.maximum(np.maximum(r, g), b)
    sat = maxc - minc
    return (minc >= rgb_thresh) & (sat <= sat_thresh)


def strip_white_bg_floodfill(
    img: Image.Image,
    rgb_thresh: int = 230,
    sat_thresh: int = 28,
    fringe_passes: int = 2,
    halo_snap: bool = True,
) -> Image.Image:
    """Remove solid white background via border BFS flood-fill (4-connected).

    Preserves all interior whites (eyes, teeth, robes, highlights) that are not
    reachable from the image border. Follows with gentle boundary white-fringe
    cleanup against dark outlines.
    """
    rgba = np.array(img.convert("RGBA"), dtype=np.uint8)
    h, w, _ = rgba.shape

    cand = is_bg_candidate(rgba, rgb_thresh=rgb_thresh, sat_thresh=sat_thresh)
    visited = np.zeros((h, w), dtype=bool)
    queue: deque[tuple[int, int]] = deque()

    # Seed from all 4 image borders.
    for x in range(w):
        if cand[0, x] and not visited[0, x]:
            visited[0, x] = True
            queue.append((0, x))
        if cand[h - 1, x] and not visited[h - 1, x]:
            visited[h - 1, x] = True
            queue.append((h - 1, x))
    for y in range(1, h - 1):
        if cand[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            queue.append((y, 0))
        if cand[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            queue.append((y, w - 1))

    # Also treat already-transparent border pixels as background seeds.
    alpha0 = rgba[..., 3] == 0
    for y, x in np.argwhere(alpha0):
        yi, xi = int(y), int(x)
        if not visited[yi, xi]:
            visited[yi, xi] = True
            queue.append((yi, xi))

    while queue:
        y, x = queue.popleft()
        if y > 0 and not visited[y - 1, x] and cand[y - 1, x]:
            visited[y - 1, x] = True
            queue.append((y - 1, x))
        if y + 1 < h and not visited[y + 1, x] and cand[y + 1, x]:
            visited[y + 1, x] = True
            queue.append((y + 1, x))
        if x > 0 and not visited[y, x - 1] and cand[y, x - 1]:
            visited[y, x - 1] = True
            queue.append((y, x - 1))
        if x + 1 < w and not visited[y, x + 1] and cand[y, x + 1]:
            visited[y, x + 1] = True
            queue.append((y, x + 1))

    rgba[visited, 3] = 0

    # Gentle boundary white-fringe cleanup (anti-aliased pixels next to dark outlines).
    struct4 = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)
    struct8 = np.ones((3, 3), dtype=bool)

    for p in range(fringe_passes):
        opaque = rgba[..., 3] > 0
        bg = ~opaque
        border_opaque = opaque & ndimage.binary_dilation(bg, structure=struct4)

        r = rgba[..., 0].astype(np.float32)
        g = rgba[..., 1].astype(np.float32)
        b = rgba[..., 2].astype(np.float32)
        minc = np.minimum(np.minimum(r, g), b)
        maxc = np.maximum(np.maximum(r, g), b)
        sat = maxc - minc
        lum = 0.299 * r + 0.587 * g + 0.114 * b

        dark_mask = opaque & (lum < 105)
        near_dark = ndimage.binary_dilation(dark_mask, structure=struct8)

        # Peel bright near-white fringe pixels hugging the transparent exterior.
        if p == 0:
            peel = border_opaque & (
                ((minc >= 210) & (sat <= 32))
                | (near_dark & (minc >= 175) & (sat <= 36))
            )
        else:
            peel = border_opaque & near_dark & (minc >= 190) & (sat <= 30)

        rgba[peel, 3] = 0

    if halo_snap:
        # Clean residual 1px gray-brown anti-aliased fringe against dark outlines
        # so dark twilight backgrounds (#23354d) never show pale outline halos.
        opaque = rgba[..., 3] > 0
        bg = ~opaque
        border_opaque = opaque & ndimage.binary_dilation(bg, structure=struct4)

        r = rgba[..., 0].astype(np.float32)
        g = rgba[..., 1].astype(np.float32)
        b = rgba[..., 2].astype(np.float32)
        minc = np.minimum(np.minimum(r, g), b)
        maxc = np.maximum(np.maximum(r, g), b)
        sat = maxc - minc
        lum = 0.299 * r + 0.587 * g + 0.114 * b

        dark_mask = opaque & (lum < 95)
        near_dark = ndimage.binary_dilation(dark_mask, structure=struct8)

        # Check closeness to the white <-> dark-outline line segment.
        mid_fringe = border_opaque & near_dark & (lum >= 115) & (lum <= 215) & (sat <= 38)
        if np.any(mid_fringe):
            # Brighter than midpoint -> transparent; darker -> crisp outline color.
            remove_mask = mid_fringe & (lum >= 168)
            darken_mask = mid_fringe & (lum < 168)
            rgba[remove_mask, 3] = 0
            rgba[darken_mask, 0] = int(OUTLINE_RGB[0])
            rgba[darken_mask, 1] = int(OUTLINE_RGB[1])
            rgba[darken_mask, 2] = int(OUTLINE_RGB[2])
            rgba[darken_mask, 3] = 255

    return Image.fromarray(rgba, mode="RGBA")


def strip_white_pockets(
    rgba: np.ndarray,
    min_pocket_px: int = 300,
    rgb_thresh: int = 242,
    sat_thresh: int = 10,
) -> np.ndarray:
    """Opt-in removal of large enclosed pure-white background pockets (e.g. bowstrings)."""
    out = rgba.copy()
    op = out[..., 3] > 0
    r = out[..., 0].astype(np.int16)
    g = out[..., 1].astype(np.int16)
    b = out[..., 2].astype(np.int16)
    minc = np.minimum(np.minimum(r, g), b)
    maxc = np.maximum(np.maximum(r, g), b)
    pw = op & (minc >= rgb_thresh) & ((maxc - minc) <= sat_thresh)
    if not np.any(pw):
        return out
    labeled, num = ndimage.label(pw)
    if num == 0:
        return out
    counts = np.bincount(labeled.ravel())
    counts[0] = 0
    struct4 = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], dtype=bool)
    struct8 = np.ones((3, 3), dtype=bool)

    clear_mask = np.zeros(op.shape, dtype=bool)
    for cid in range(1, num + 1):
        if counts[cid] >= min_pocket_px:
            clear_mask |= labeled == cid

    if not np.any(clear_mask):
        return out

    out[clear_mask, 3] = 0
    # 1px fringe peel around newly cleared pocket edges.
    for _ in range(2):
        opaque = out[..., 3] > 0
        border = opaque & ndimage.binary_dilation(clear_mask, structure=struct4)
        rr = out[..., 0].astype(np.float32)
        gg = out[..., 1].astype(np.float32)
        bb = out[..., 2].astype(np.float32)
        mc = np.minimum(np.minimum(rr, gg), bb)
        xc = np.maximum(np.maximum(rr, gg), bb)
        lum = 0.299 * rr + 0.587 * gg + 0.114 * bb
        near_dark = ndimage.binary_dilation(opaque & (lum < 105), structure=struct8)
        peel = border & (((mc >= 210) & ((xc - mc) <= 30)) | (near_dark & (mc >= 175) & ((xc - mc) <= 36)))
        if not np.any(peel):
            break
        out[peel, 3] = 0
        clear_mask |= peel
    return out


def prune_specks(rgba: np.ndarray, min_speck_px: int = 35) -> np.ndarray:
    """Remove isolated connected components smaller than min_speck_px."""
    if min_speck_px <= 0:
        return rgba
    mask = rgba[..., 3] > 0
    if not np.any(mask):
        return rgba
    struct8 = np.ones((3, 3), dtype=int)
    labeled, num = ndimage.label(mask, structure=struct8)
    if num <= 1:
        return rgba
    counts = np.bincount(labeled.ravel())
    keep = counts >= min_speck_px
    keep[0] = False
    drop_mask = mask & ~keep[labeled]
    out = rgba.copy()
    out[drop_mask, 3] = 0
    return out


def drop_light_debris(rgba: np.ndarray, max_area_ratio: float = 0.08) -> np.ndarray:
    """Drop small disconnected pale/un-outlined floating debris (motion lines, dizzy swirls).

    Preserves the main character body as well as any bold dark-outlined or vividly
    colored detached props (e.g. flames, icicles, floating sparkles).
    """
    mask = rgba[..., 3] > 0
    if not np.any(mask):
        return rgba
    struct8 = np.ones((3, 3), dtype=int)
    labeled, num = ndimage.label(mask, structure=struct8)
    if num <= 1:
        return rgba

    counts = np.bincount(labeled.ravel())
    counts[0] = 0
    largest = int(counts.max())
    if largest <= 0:
        return rgba

    r = rgba[..., 0].astype(np.float32)
    g = rgba[..., 1].astype(np.float32)
    b = rgba[..., 2].astype(np.float32)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

    out = rgba.copy()
    for cid in range(1, num + 1):
        area = int(counts[cid])
        if area == 0 or area == largest:
            continue
        if area > largest * max_area_ratio:
            continue
        comp = labeled == cid
        mean_lum = float(lum[comp].mean())
        mean_sat = float(sat[comp].mean())
        dark_ratio = float((lum[comp] < 90).mean())
        # Faint gray/white motion arcs & dizzy swirls: mostly pale, low-sat, little/no dark outline.
        if (
            (mean_lum >= 145 and mean_sat <= 45 and dark_ratio < 0.20)
            or (dark_ratio < 0.12 and mean_lum >= 110 and mean_sat <= 40)
            or (mean_sat <= 12 and area <= largest * 0.015 and dark_ratio < 0.25)
        ):
            out[comp, 3] = 0
    return out


def find_valley_split(counts: np.ndarray, fallback: int) -> int:
    """Find best empty (or lowest-density) split index in [35%, 65%] of counts."""
    n = len(counts)
    lo = max(1, int(n * 0.35))
    hi = min(n - 1, int(n * 0.65))
    if hi <= lo:
        return fallback
    window = counts[lo:hi]
    zeros = np.where(window == 0)[0]
    if len(zeros) > 0:
        # Group contiguous zero runs and pick the run whose midpoint is best:
        # balance wide gap with closeness to image center.
        best_score = -1e9
        best_mid = fallback
        start = zeros[0]
        prev = zeros[0]
        runs = []
        for idx in zeros[1:]:
            if idx == prev + 1:
                prev = idx
            else:
                runs.append((start, prev))
                start = idx
                prev = idx
        runs.append((start, prev))
        for s, e in runs:
            width = e - s + 1
            mid = lo + (s + e) // 2
            dist = abs(mid - fallback)
            score = width * 2.0 - dist * 0.5
            if score > best_score:
                best_score = score
                best_mid = mid
        return int(best_mid)

    # No completely empty row/column: pick minimum count with gentle center tie-breaker.
    dists = np.abs(np.arange(lo, hi) - fallback)
    scores = window.astype(np.float64) + dists * 0.05
    return int(lo + np.argmin(scores))


def split_quadrants(rgba: np.ndarray) -> list[np.ndarray]:
    """Split a 2x2 sheet into [top_left, top_right, bottom_left, bottom_right]."""
    h, w, _ = rgba.shape
    mask = rgba[..., 3] > 0
    row_counts = mask.sum(axis=1)
    col_counts = mask.sum(axis=0)

    mid_y = find_valley_split(row_counts, h // 2)
    global_mid_x = find_valley_split(col_counts, w // 2)

    top_mask = mask[:mid_y, :]
    bot_mask = mask[mid_y:, :]

    if col_counts[global_mid_x] == 0:
        top_mid_x = global_mid_x
        bot_mid_x = global_mid_x
    else:
        top_mid_x = find_valley_split(top_mask.sum(axis=0), w // 2)
        bot_mid_x = find_valley_split(bot_mask.sum(axis=0), w // 2)

    return [
        rgba[:mid_y, :top_mid_x],
        rgba[:mid_y, top_mid_x:],
        rgba[mid_y:, :bot_mid_x],
        rgba[mid_y:, bot_mid_x:],
    ]


def tight_crop(rgba: np.ndarray) -> np.ndarray:
    """Crop RGBA array to its non-transparent bounding box."""
    ys, xs = np.where(rgba[..., 3] > 0)
    if len(ys) == 0:
        return np.zeros((1, 1, 4), dtype=np.uint8)
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    return rgba[y0:y1, x0:x1].copy()


def resize_crisp(
    rgba: np.ndarray,
    new_w: int,
    new_h: int,
    resample: str = "lanczos",
    alpha_thresh: int = 110,
) -> Image.Image:
    """Resize RGBA while keeping outlines sharp and preventing translucent halos."""
    new_w = max(1, int(new_w))
    new_h = max(1, int(new_h))
    if resample == "nearest":
        img = Image.fromarray(rgba, mode="RGBA").resize((new_w, new_h), Image.Resampling.NEAREST)
        out = np.array(img, dtype=np.uint8)
        out[..., 3] = np.where(out[..., 3] >= 128, 255, 0).astype(np.uint8)
        return Image.fromarray(out, mode="RGBA")

    # Premultiplied-alpha LANCZOS resize preserves thin outlines and single-pixel eyes.
    arr = rgba.astype(np.float32)
    alpha = arr[..., 3:4] / 255.0
    pm = np.concatenate([arr[..., :3] * alpha, arr[..., 3:4]], axis=2)
    pm_img = Image.fromarray(np.clip(np.round(pm), 0, 255).astype(np.uint8), mode="RGBA")
    resized = np.array(pm_img.resize((new_w, new_h), Image.Resampling.LANCZOS), dtype=np.float32)

    out_a = resized[..., 3]
    out_rgb = np.zeros_like(resized[..., :3])
    nz = out_a > 1.0
    out_rgb[nz] = np.clip(resized[..., :3][nz] / (out_a[nz, None] / 255.0), 0.0, 255.0)

    # Crisp binary alpha so sprites read like pixel art without blurry white fringes.
    bin_a = np.where(out_a >= alpha_thresh, 255, 0).astype(np.uint8)
    out_rgb[bin_a == 0] = 0

    out = np.concatenate([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), bin_a[..., None]], axis=2)
    return Image.fromarray(out, mode="RGBA")


def paste_bottom_center(
    canvas: Image.Image,
    sprite: Image.Image,
    dx: int = 0,
    dy: int = 0,
    bottom_margin: int = 2,
) -> Image.Image:
    """Paste sprite onto a transparent frame, bottom-center anchored, safely clamped."""
    fw, fh = canvas.size
    sw, sh = sprite.size
    x = (fw - sw) // 2 + dx
    y = fh - bottom_margin - sh + dy
    x = max(0, min(fw - sw, x))
    y = max(0, min(fh - sh, y))
    frame = canvas.copy()
    frame.alpha_composite(sprite, dest=(x, y))
    return frame


def make_squashed(sprite: Image.Image, dw: int = 1, dh: int = -1, max_w: int = 64) -> Image.Image:
    """Subtle pixel squash for idle frame 1."""
    w, h = sprite.size
    nw = max(1, min(max_w, w + dw))
    nh = max(1, h + dh)
    return sprite.resize((nw, nh), Image.Resampling.NEAREST)


def make_tilted(sprite: Image.Image, angle: float = 26.0, frame_w: int = 64, frame_h: int = 64) -> Image.Image:
    """Rotate pose backward for knockback/death transition while staying crisp."""
    rotated = sprite.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
    arr = np.array(rotated, dtype=np.uint8)
    arr[..., 3] = np.where(arr[..., 3] >= 120, 255, 0).astype(np.uint8)
    cropped = tight_crop(arr)
    ch, cw, _ = cropped.shape
    scale = min(1.0, (frame_w - 4) / max(1, cw), (frame_h - 4) / max(1, ch))
    if scale < 1.0:
        return resize_crisp(cropped, int(round(cw * scale)), int(round(ch * scale)), resample="lanczos")
    return Image.fromarray(cropped, mode="RGBA")


def build_portrait(idle_crop: np.ndarray, size: int = 64, resample: str = "lanczos") -> Image.Image:
    """Create a crisp 64x64 transparent portrait cropped around head & upper torso."""
    ih, iw, _ = idle_crop.shape
    # Focus on upper ~64% of standing height to frame face, helmet/hat, and shoulders.
    head_h = max(1, int(round(ih * 0.64)))
    head_slice = idle_crop[:head_h, :]
    ys, xs = np.where(head_slice[..., 3] > 0)
    if len(ys) > 0:
        head_crop = head_slice[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1]
    else:
        head_crop = idle_crop

    ch, cw, _ = head_crop.shape
    # Fit inside (size - 4) with slight breathing room, bottom-center aligned.
    avail = size - 4
    scale = min(avail / max(1, cw), avail / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = resize_crisp(head_crop, nw, nh, resample=resample, alpha_thresh=105)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = (size - nw) // 2
    py = size - 2 - nh
    canvas.alpha_composite(resized, dest=(max(0, px), max(0, py)))
    return canvas


def process_unit_sheet(
    input_path: str,
    unit_id: str,
    out_sheet: str,
    out_json: str,
    out_portrait: str | None = None,
    tall: bool = False,
    min_speck_px: int = 35,
    rgb_thresh: int = 230,
    sat_thresh: int = 28,
    resample: str = "lanczos",
    margin: int = 2,
    keep_debris: bool = False,
    strip_pockets_min: int = 0,
) -> dict:
    raw = Image.open(input_path)
    stripped = strip_white_bg_floodfill(raw, rgb_thresh=rgb_thresh, sat_thresh=sat_thresh)
    rgba = np.array(stripped, dtype=np.uint8)
    if strip_pockets_min > 0:
        rgba = strip_white_pockets(rgba, min_pocket_px=strip_pockets_min)
    rgba = prune_specks(rgba, min_speck_px=min_speck_px)

    quads = split_quadrants(rgba)
    cleaned_quads = [prune_specks(q, min_speck_px=min_speck_px) for q in quads]
    if not keep_debris:
        cleaned_quads = [drop_light_debris(q) for q in cleaned_quads]
    crops = [tight_crop(q) for q in cleaned_quads]

    frame_size = 96 if tall else 64
    # Leave room for horizontal attack lunge (dx=-2..+3) and vertical walk bob (dy=-2).
    fit_w = frame_size - 6
    fit_h = frame_size - margin - 2

    max_w = max(c.shape[1] for c in crops)
    max_h = max(c.shape[0] for c in crops)
    shared_scale = min(fit_w / max(1, max_w), fit_h / max(1, max_h))

    poses: list[Image.Image] = []
    for c in crops:
        ch, cw, _ = c.shape
        nw = max(1, int(round(cw * shared_scale)))
        nh = max(1, int(round(ch * shared_scale)))
        poses.append(resize_crisp(c, nw, nh, resample=resample))

    idle_img, walk_img, attack_img, death_img = poses
    blank = Image.new("RGBA", (frame_size, frame_size), (0, 0, 0, 0))

    idle_squash = make_squashed(idle_img, dw=1, dh=-1, max_w=frame_size)
    walk_tilt = make_tilted(walk_img, angle=26.0, frame_w=frame_size, frame_h=frame_size)

    frames = [
        # idle: 0-1
        paste_bottom_center(blank, idle_img, dx=0, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, idle_squash, dx=0, dy=0, bottom_margin=margin),
        # walk: 2-5
        paste_bottom_center(blank, idle_img, dx=0, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, walk_img, dx=0, dy=-2, bottom_margin=margin),
        paste_bottom_center(blank, idle_img, dx=0, dy=-1, bottom_margin=margin),
        paste_bottom_center(blank, walk_img, dx=0, dy=0, bottom_margin=margin),
        # attack: 6-9
        paste_bottom_center(blank, idle_img, dx=-2, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, attack_img, dx=3, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, attack_img, dx=2, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, idle_img, dx=0, dy=0, bottom_margin=margin),
        # death: 10-11
        paste_bottom_center(blank, walk_tilt, dx=-2, dy=0, bottom_margin=margin),
        paste_bottom_center(blank, death_img, dx=0, dy=0, bottom_margin=margin),
    ]

    strip = Image.new("RGBA", (frame_size * 12, frame_size), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        strip.alpha_composite(frame, dest=(i * frame_size, 0))

    Path(out_sheet).parent.mkdir(parents=True, exist_ok=True)
    strip.save(out_sheet, "PNG")

    meta = {
        "id": unit_id,
        "frameWidth": frame_size,
        "frameHeight": frame_size,
        "frameCount": 12,
        "anims": {
            "idle": {"start": 0, "end": 1, "frameRate": 4, "repeat": -1},
            "walk": {"start": 2, "end": 5, "frameRate": 9, "repeat": -1},
            "attack": {"start": 6, "end": 9, "frameRate": 12, "repeat": 0},
            "death": {"start": 10, "end": 11, "frameRate": 6, "repeat": 0},
        },
    }
    Path(out_json).parent.mkdir(parents=True, exist_ok=True)
    Path(out_json).write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

    if out_portrait:
        portrait = build_portrait(crops[0], size=64, resample=resample)
        Path(out_portrait).parent.mkdir(parents=True, exist_ok=True)
        portrait.save(out_portrait, "PNG")

    return {
        "id": unit_id,
        "sheet": out_sheet,
        "sheetSize": list(strip.size),
        "frameSize": frame_size,
        "poseSizes": [list(p.size) for p in poses],
        "cropSizes": [[int(c.shape[1]), int(c.shape[0])] for c in crops],
        "portrait": out_portrait,
    }


def process_single(
    input_path: str,
    out_path: str,
    size: int = 128,
    min_speck_px: int = 35,
    rgb_thresh: int = 230,
    sat_thresh: int = 28,
    resample: str = "lanczos",
    margin: int = 2,
    keep_debris: bool = False,
    strip_pockets_min: int = 0,
) -> dict:
    raw = Image.open(input_path)
    stripped = strip_white_bg_floodfill(raw, rgb_thresh=rgb_thresh, sat_thresh=sat_thresh)
    rgba = np.array(stripped, dtype=np.uint8)
    if strip_pockets_min > 0:
        rgba = strip_white_pockets(rgba, min_pocket_px=strip_pockets_min)
    rgba = prune_specks(rgba, min_speck_px=min_speck_px)
    if not keep_debris:
        rgba = drop_light_debris(rgba)
    crop = tight_crop(rgba)

    ch, cw, _ = crop.shape
    fit_w = size - 4
    fit_h = size - margin - 2
    scale = min(fit_w / max(1, cw), fit_h / max(1, ch))
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = resize_crisp(crop, nw, nh, resample=resample)

    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = (size - nw) // 2
    py = size - margin - nh
    canvas.alpha_composite(resized, dest=(max(0, px), max(0, py)))

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, "PNG")
    return {"out": out_path, "size": list(canvas.size), "contentSize": [nw, nh]}


def make_checkerboard(w: int, h: int, tile: int = 8) -> Image.Image:
    ys = np.arange(h)[:, None] // tile
    xs = np.arange(w)[None, :] // tile
    parity = (ys + xs) % 2
    arr = np.empty((h, w, 4), dtype=np.uint8)
    arr[parity == 0] = [0xDF, 0xD8, 0xC8, 255]
    arr[parity == 1] = [0xBF, 0xB6, 0xA4, 255]
    return Image.fromarray(arr, mode="RGBA")


def build_contact_sheet(
    inputs: Iterable[str],
    out_path: str,
    scale: int = 2,
    sample_frames: tuple[int, ...] = (0, 3, 7, 11),
) -> dict:
    """Render inputs onto checkerboard, sunny grass (#639e43), and twilight blue (#23354d)."""
    paths = [p for p in inputs if os.path.exists(p)]
    if not paths:
        raise ValueError("No valid input files found for contact sheet.")

    bg_specs = [
        ("CHECKER", None),
        ("GRASS", (0x63, 0x9E, 0x43, 255)),
        ("TWILIGHT", (0x23, 0x35, 0x4D, 255)),
    ]

    entries = []
    for p in paths:
        im = Image.open(p).convert("RGBA")
        w, h = im.size
        # Detect 12-frame horizontal strip
        if h > 0 and w == h * 12:
            fw = h
            shown = [im.crop((i * fw, 0, (i + 1) * fw, fw)) for i in sample_frames]
            entry_w = len(shown) * (fw * scale + 4) + 8
            entry_h = fw * scale + 8
            kind = f"strip 12x{fw}"
        else:
            shown = [im]
            draw_scale = scale if max(w, h) <= 96 else 1
            entry_w = w * draw_scale + 8
            entry_h = h * draw_scale + 8
            kind = f"single {w}x{h}"
        entries.append((Path(p).name, kind, im.size, shown, entry_w, entry_h))

    label_w = 240
    header_h = 26
    pad = 8
    col_w = max(e[4] for e in entries)
    total_w = label_w + len(bg_specs) * (col_w + pad) + pad
    total_h = header_h + sum(e[5] + pad for e in entries) + pad

    sheet = Image.new("RGBA", (total_w, total_h), (0x1D, 0x16, 0x12, 255))
    draw = ImageDraw.Draw(sheet)

    for ci, (bname, _) in enumerate(bg_specs):
        bx = label_w + ci * (col_w + pad)
        draw.text((bx + 8, 6), bname, fill=(245, 232, 200, 255))

    y = header_h
    for name, kind, orig_size, shown, ew, eh in entries:
        draw.text((8, y + 8), name, fill=(255, 240, 210, 255))
        draw.text((8, y + 26), f"{orig_size[0]}x{orig_size[1]}", fill=(195, 178, 152, 255))
        draw.text((8, y + 42), kind, fill=(160, 145, 125, 255))

        for ci, (_, bcol) in enumerate(bg_specs):
            bx = label_w + ci * (col_w + pad)
            if bcol is None:
                panel = make_checkerboard(col_w, eh, tile=10)
            else:
                panel = Image.new("RGBA", (col_w, eh), bcol)

            cx = 4
            for tile_img in shown:
                tw, th = tile_img.size
                ds = scale if max(tw, th) <= 96 else 1
                scaled_tile = tile_img.resize((tw * ds, th * ds), Image.Resampling.NEAREST)
                py = (eh - scaled_tile.height) // 2
                panel.alpha_composite(scaled_tile, dest=(cx, py))
                cx += scaled_tile.width + 4

            sheet.alpha_composite(panel, dest=(bx, y))
        y += eh + pad

    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, "PNG")
    return {"out": out_path, "count": len(entries), "size": list(sheet.size)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Four Gates! sprite processor")
    parser.add_argument("--input", help="Input raw sprite image (2x2 grid or single)")
    parser.add_argument("--id", dest="unit_id", help="Unit ID for JSON metadata")
    parser.add_argument("--out-sheet", help="Output 12-frame horizontal PNG strip path")
    parser.add_argument("--out-json", help="Output JSON metadata path")
    parser.add_argument("--out-portrait", help="Output 64x64 transparent portrait PNG path")
    parser.add_argument("--tall", action="store_true", help="Use 96x96 frames (1152x96 strip)")

    parser.add_argument("--single", action="store_true", help="Single static sprite mode")
    parser.add_argument("--out", help="Output PNG path for --single or --contact")
    parser.add_argument("--size", type=int, default=128, help="Output square size for --single")

    parser.add_argument("--contact", action="store_true", help="Build multi-bg QA contact sheet")
    parser.add_argument("--inputs", nargs="+", help="Input PNGs for --contact")
    parser.add_argument("--scale", type=int, default=2, help="Preview zoom scale for --contact")

    parser.add_argument("--min-speck", type=int, default=35, help="Drop components smaller than N px")
    parser.add_argument("--bg-thresh", type=int, default=230, help="RGB min threshold for white bg")
    parser.add_argument("--sat-thresh", type=int, default=28, help="Max RGB spread for white bg")
    parser.add_argument("--resample", choices=("lanczos", "nearest"), default="lanczos")
    parser.add_argument("--margin", type=int, default=2, help="Bottom margin in px")
    parser.add_argument("--keep-debris", action="store_true", help="Keep faint detached motion lines/swirls")
    parser.add_argument("--strip-pockets", type=int, default=0, help="Opt-in: strip enclosed pure-white pockets >= N px")

    args = parser.parse_args()

    if args.contact:
        if not args.inputs or not args.out:
            parser.error("--contact requires --inputs and --out")
        res = build_contact_sheet(args.inputs, args.out, scale=args.scale)
        print(json.dumps(res, indent=2))
        return

    if args.single:
        if not args.input or not args.out:
            parser.error("--single requires --input and --out")
        res = process_single(
            args.input,
            args.out,
            size=args.size,
            min_speck_px=args.min_speck,
            rgb_thresh=args.bg_thresh,
            sat_thresh=args.sat_thresh,
            resample=args.resample,
            margin=args.margin,
            keep_debris=args.keep_debris,
            strip_pockets_min=args.strip_pockets,
        )
        print(json.dumps(res, indent=2))
        return

    if not args.input or not args.unit_id or not args.out_sheet or not args.out_json:
        parser.error("Unit mode requires --input, --id, --out-sheet, --out-json")

    res = process_unit_sheet(
        input_path=args.input,
        unit_id=args.unit_id,
        out_sheet=args.out_sheet,
        out_json=args.out_json,
        out_portrait=args.out_portrait,
        tall=args.tall,
        min_speck_px=args.min_speck,
        rgb_thresh=args.bg_thresh,
        sat_thresh=args.sat_thresh,
        resample=args.resample,
        margin=args.margin,
        keep_debris=args.keep_debris,
        strip_pockets_min=args.strip_pockets,
    )
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
