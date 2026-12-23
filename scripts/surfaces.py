"""Fetch the photographed surfaces and pack them for the game.

    python scripts/surfaces.py

From Poly Haven (https://polyhaven.com), CC0. Originals are kept in build/logs/surfaces
(not in git) and only fetched when missing. Needs numpy and Pillow.
"""
import hashlib
import json
import os
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'build', 'logs', 'surfaces')
OUT = os.path.join(ROOT, 'public', 'assets', 'surfaces')

# name in the game: (name at Poly Haven, pixels, how far to even out broad patches, saturation)
SURFACES = {
    'grass': ('leafy_grass', 2048, 0.85, 0.9),
    'meadow': ('sparse_grass', 2048, 0.75, 0.75),
    'litter': ('forest_leaves_02', 2048, 0.6, 0.8),
    'mud': ('brown_mud_03', 2048, 0.7, 1),
    'dirt': ('dirt_floor', 2048, 0.7, 0.9),
    'sand': ('coast_sand_01', 2048, 0.7, 1),
    'rock': ('rock_face_03', 2048, 0.5, 0.35),
    'snow': ('snow_02', 2048, 0.8, 1),
    'bark': ('bark_brown_02', 1024, 0.4, 0.7),
    'pinebark': ('pine_bark', 1024, 0.2, 0.8),
    'thatch': ('thatch_roof_angled', 2048, 0.3, 1),
    'slates': ('castle_wall_slates', 2048, 0.3, 0.9),
    'stone': ('rustic_stone_wall_02', 2048, 0.3, 0.65),
    'plaster': ('plastered_wall', 1024, 0, 1),
    'planks': ('weathered_brown_planks', 2048, 0.2, 0.8),
    'tiles': ('clay_roof_tiles_02', 2048, 0.2, 0.7),
    'linen': ('rough_linen', 1024, 1, 0),
    'leather': ('brown_leather', 1024, 0.8, 0),
}


def fetch(name, kind):
    path = os.path.join(RAW, f'{name}_{kind}.jpg')
    if os.path.exists(path):
        return
    def get(url):
        return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'asset-browser/1.0'}), timeout=60).read()
    info = json.loads(get(f'https://api.polyhaven.com/files/{name}'))[kind]['2k']['jpg']
    data = get(info['url'])
    assert hashlib.md5(data).hexdigest() == info['md5'], f'{name} {kind}: damaged download'
    with open(path, 'wb') as handle:
        handle.write(data)


def smooth(image, radius):
    """Blur that wraps at the edges, so the result still tiles."""
    small = image.resize((256, 256), Image.BOX)
    wide = Image.fromarray(np.pad(np.asarray(small), ((128, 128), (128, 128), (0, 0)), 'wrap'))
    wide = wide.filter(ImageFilter.GaussianBlur(radius)).crop((128, 128, 384, 384))
    return np.asarray(wide.resize(image.size, Image.BICUBIC), np.float32)


def pack(item):
    game, (name, size, even, vivid) = item
    for kind in ('Diffuse', 'nor_gl', 'arm'):
        fetch(name, kind)
    source = lambda kind: Image.open(os.path.join(RAW, f'{name}_{kind}.jpg')).convert('RGB')
    colour = source('Diffuse')
    pixels = np.asarray(colour, np.float32)
    if even:  # broad patches are what give a repeating picture away
        broad = smooth(colour, 26)
        pixels *= 1 + even * (broad.mean((0, 1)) / np.maximum(broad, 8) - 1)
    grey = pixels @ np.array([0.30, 0.59, 0.11], np.float32)
    pixels = grey[..., None] + (pixels - grey[..., None]) * vivid
    pixels *= 0.35 + 0.65 * np.asarray(source('arm').resize(colour.size), np.float32)[..., :1] / 255  # shade in the cracks
    result = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    result.save(os.path.join(OUT, f'{game}.webp'), quality=76, method=5)
    source('nor_gl').resize((1024, 1024), Image.LANCZOS).save(os.path.join(OUT, f'{game}_n.webp'), quality=82, method=5)
    return game, [os.path.getsize(os.path.join(OUT, f'{game}{end}.webp')) // 1024 for end in ('', '_n')]


if __name__ == '__main__':
    os.makedirs(RAW, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        done = list(pool.map(pack, SURFACES.items()))
    for game, sizes in done:
        print(game, sizes, 'KB')
    print('TOTAL', sum(a + b for _, (a, b) in done) // 1024, 'MB')
