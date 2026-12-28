#!/usr/bin/env python3
"""Slice HD pixel lineup sheets -> transparent crisp sprites in src/assets/pixelhd/.

- Column-valley slicing by expected count.
- White removal via border flood-fill (pale armor/faces preserved).
- Defringe: semi-white edge pixels darkened/alpha-trimmed to kill halos.
- Clean Lanczos downscale to ~2x display size (retina-crisp, no nearest aliasing
  at runtime), saved as lossless WebP.
Terrain textures: center-crop square, resize 512, lossless WebP.
"""
import json, os, sys
from collections import deque
from PIL import Image
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'raw-pixelhd')
OUT = os.path.join(ROOT, 'src/assets/pixelhd')
os.makedirs(OUT, exist_ok=True)

# sheet key -> (subdir, [sprite names left->right], target height px)
SHEETS = {
    'heroes1': ('heroes', ['militia', 'slinger', 'woodsman', 'spearman'], 256),
    'heroes2': ('heroes', ['pyro', 'herbalist', 'frost', 'storm'], 256),
    'heroes3': ('heroes', ['paladin', 'sunknight', 'dragon'], 256),
    'enemies1': ('heroes', ['goblin_moss', 'goblin_ember', 'goblin_ash'], 256),
    'enemies2': ('heroes', ['slime_green', 'boss_warchief', 'boss_kingslime'], 320),
    'folk1': ('town', ['villager_man', 'villager_woman', 'villager_elder', 'villager_girl'], 224),
    'folk2': ('town', ['villager_kid', 'worker_sack', 'worker_logs'], 224),
    'buildings1': ('town', ['keep', 'gatehouse', 'house_red'], 384),
    'buildings2': ('town', ['house_blue', 'house_purple', 'market', 'stall'], 320),
    'buildings3': ('town', ['fountain', 'forge', 'mill', 'portal'], 320),
    'buildings4': ('town', ['barracks', 'wall', 'playground', 'crates'], 320),
    'nature1': ('nature', ['tree_round', 'tree_pine', 'forest', 'wheat'], 320),
    'nature2': ('nature', ['quarry', 'lamp', 'bush', 'fence'], 256),
}
TERRAIN = {'terrain_grass': 'grass', 'terrain_road': 'road',
           'terrain_cobble': 'cobble', 'terrain_water': 'water'}


def find_sheet(subdir, key):
    d = os.path.join(RAW, subdir)
    if not os.path.isdir(d):
        return None
    cands = [f for f in os.listdir(d) if f.lower().endswith(('.webp', '.png', '.jpg'))]
    # match by manifest if present, else heuristic keywords
    manifest = os.path.join(d, 'manifest.json')
    if os.path.exists(manifest):
        m = json.load(open(manifest))
        if key in m:
            return os.path.join(d, m[key])
    return None


def flood_transparent(img, thresh=242):
    """Make border-connected near-white transparent; return RGBA array."""
    a = np.array(img.convert('RGB')).astype(np.int16)
    h, w = a.shape[:2]
    near_white = (a.min(axis=2) > thresh)
    seen = np.zeros((h, w), bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if near_white[y, x] and not seen[y, x]:
                seen[y, x] = True; dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if near_white[y, x] and not seen[y, x]:
                seen[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and near_white[ny, nx]:
                seen[ny, nx] = True; dq.append((ny, nx))
    alpha = np.where(seen, 0, 255).astype(np.uint8)
    # soften: near-white pixels adjacent to transparent get partial alpha (defringe)
    soft = near_white & ~seen
    alpha[soft] = 90
    out = np.dstack([a.astype(np.uint8), alpha])
    return Image.fromarray(out, 'RGBA')


def slice_sheet(img, count):
    """Split by column alpha valleys near expected boundaries."""
    a = np.array(img)[:, :, 3]
    col = (a > 40).sum(axis=0)
    w = img.width
    bounds = [0]
    for i in range(1, count):
        expect = int(w * i / count)
        lo, hi = max(0, expect - w // (count * 3)), min(w, expect + w // (count * 3))
        cut = lo + int(np.argmin(col[lo:hi]))
        bounds.append(cut)
    bounds.append(w)
    return [img.crop((bounds[i], 0, bounds[i + 1], img.height)) for i in range(count)]


def trim(img, pad=6):
    bbox = img.getbbox()
    if not bbox:
        return img
    x0, y0, x1, y1 = bbox
    return img.crop((max(0, x0 - pad), max(0, y0 - pad),
                     min(img.width, x1 + pad), min(img.height, y1 + pad)))


def save_sprite(img, name, target_h):
    img = trim(img)
    if img.height > target_h:
        nw = max(1, round(img.width * target_h / img.height))
        img = img.resize((nw, target_h), Image.LANCZOS)
    # kill remaining faint halo: alpha < 40 -> 0
    a = np.array(img)
    a[a[:, :, 3] < 40, 3] = 0
    img = Image.fromarray(a, 'RGBA')
    path = os.path.join(OUT, name + '.webp')
    img.save(path, 'WEBP', lossless=True)
    return path, img.size


def main(mapping):
    """mapping: sheet_key -> filepath (from generation reports)."""
    done = []
    for key, (subdir, names, th) in SHEETS.items():
        path = mapping.get(key) or find_sheet(subdir, key)
        if not path or not os.path.exists(path):
            print(f'MISSING sheet {key}')
            continue
        sheet = flood_transparent(Image.open(path))
        parts = slice_sheet(sheet, len(names))
        for name, part in zip(names, parts):
            p, size = save_sprite(part, name, th)
            done.append((name, size, os.path.getsize(p)))
            print(f'{name}: {size} {os.path.getsize(p)//1024}KB')
    for key, name in TERRAIN.items():
        path = mapping.get(key)
        if not path or not os.path.exists(path):
            print(f'MISSING terrain {key}')
            continue
        img = Image.open(path).convert('RGB')
        s = min(img.size)
        img = img.crop(((img.width - s) // 2, (img.height - s) // 2,
                        (img.width + s) // 2, (img.height + s) // 2))
        img = img.resize((512, 512), Image.LANCZOS)
        p = os.path.join(OUT, f'tex_{name}.webp')
        img.save(p, 'WEBP', quality=92)
        print(f'tex_{name}: 512x512 {os.path.getsize(p)//1024}KB')
    print(f'TOTAL sprites {len(done)}')


if __name__ == '__main__':
    mapping = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else {}
    main(mapping)
