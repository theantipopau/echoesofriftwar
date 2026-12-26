"""The title, cut and lit: RIFT in steel, WAR in lacquered wood, and the rift between them.

Every letter is drawn here as strokes and used from no typeface. Run with `npm run assets:logo`.
Pass a folder to write a trial there instead of into `public/brand` and `site`.
"""
import sys
from math import cos, pi, radians, sin
from pathlib import Path

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[3]
STEP = 0.25  # one point of the carved surface, in units of a hundredth of a capital's height
PIXELS = 4  # to a unit, before shrinking
THICK, THIN = 18.5, 8.5


# --- strokes -------------------------------------------------------------------------------------------------------

def bezier(*p, n=28):
    p = np.array(p, float)
    t = np.linspace(0, 1, n)[:, None]
    if len(p) == 2:
        return p[0] * (1 - t) + p[1] * t
    return p[0] * (1 - t) ** 3 + 3 * p[1] * t * (1 - t) ** 2 + 3 * p[2] * t**2 * (1 - t) + p[3] * t**3


def stroke(line, width, clip=(-60, 160)):
    """A line given a width at each point, as an outline. `clip` cuts it level at foot and head."""
    line = np.asarray(line, float)
    along = np.gradient(line, axis=0)
    along /= np.linalg.norm(along, axis=1)[:, None]
    side = np.stack([-along[:, 1], along[:, 0]], 1) * (np.broadcast_to(width, len(line)) / 2)[:, None]
    return np.concatenate([line + side, (line - side)[::-1]]), clip


def flared(a, b, width, flare=0.62, ends=(1, 1), clip=(0, 100)):
    """A straight stroke that opens at its ends, as a chisel leaves it."""
    t = np.linspace(-1, 1, 60)
    grow = np.where(t < 0, ends[0], ends[1]) * flare * np.abs(t) ** 7
    return stroke(bezier(a, b, n=60), width * (1 + grow), clip)


def curved(line, thick=THICK, thin=THIN, clip=(-60, 160)):
    along = np.gradient(line, axis=0)
    upright = np.abs(along[:, 1]) / np.linalg.norm(along, axis=1)
    return stroke(line, thin + (thick - thin) * upright**1.5, clip)


def arc(cx, cy, rx, ry, start, end, n=70):
    a = np.radians(np.linspace(start, end, n))
    return np.stack([cx + rx * np.cos(a), cy + ry * np.sin(a)], 1)


def stem(x, low=0, high=100, w=THICK):
    return flared((x, low), (x, high), w, clip=(low, high))


def arm(x0, x1, y, w=THIN, flare=1.5):
    """A thin level stroke with a heavy beak at its free end."""
    return flared((x0, y), (x1, y), w, flare, (0, 1), clip=(-60, 160))


def letter(name, sweep=0):
    """Strokes and width."""
    if name == 'I':
        return [stem(14)], 28
    if name == 'H':
        return [stem(14), stem(64), flared((14, 51), (64, 51), THIN, 0)], 78
    if name == 'F':
        return [stem(14), arm(12, 57, 95.5), arm(12, 47, 53)], 58
    if name == 'FT':
        # One bar runs across both.
        return [stem(14), stem(77), flared((12, 95.5), (111, 95.5), THIN, 1.5, (0, 1), clip=(-60, 100)), arm(12, 46, 53)], 112
    if name == 'E':
        return [stem(14), arm(12, 56, 95.5), arm(12, 48, 52), arm(12, 59, 4.5)], 61
    if name == 'T':
        return [stem(35), flared((1, 95.5), (69, 95.5), THIN, 1.5, clip=(-60, 100))], 70
    if name == 'O':
        return [curved(arc(42, 50, 34, 47, 80, 280)), curved(arc(42, 50, 34, 47, -100, 100))], 84
    if name == 'C':
        return [curved(arc(42, 50, 34, 47, 48, 312)), flared((60, 84), (69, 74), 9, 1.2, clip=(-60, 160))], 74
    if name == 'S':
        spine = np.concatenate([bezier((46, 76), (44, 104), (8, 102), (9, 73)), bezier((9, 73), (10, 48), (47, 54), (48, 27))[1:], bezier((48, 27), (49, -4), (10, -3), (6, 24))[1:]])
        t = np.linspace(-1, 1, len(spine))
        return [stroke(spine, 8 + 10.5 * np.exp(-(t / 0.36) ** 2) + 5 * np.abs(t) ** 10)], 56
    if name == 'A':
        return [flared((40, 104), (5, -4), 9.5, 0.9, (0, 1)), flared((36, 106), (73, -4), THICK, 0.45, (0, 1)), flared((16, 34), (60, 34), 7.5, 0)], 80
    if name == 'W':
        return [flared((6, 104), (32, -6), THICK, 0.45, (1, 0)), flared((54, 104), (31, -6), 9.5, 0, (1, 0)), flared((50, 104), (78, -6), THICK, 0.3, (1, 0)), flared((104, 104), (77, -6), 9.5, 0.9, (1, 0))], 108
    if name == 'R':
        bowl = np.concatenate([bezier((12, 95.5), (34, 95.5), n=8), bezier((34, 95.5), (68, 95.5), (68, 49), (32, 49))[1:], bezier((32, 49), (12, 49), n=6)[1:]])
        leg = bezier((29, 49), (46, 40), (48, 6), (74 + sweep, 1 - sweep * 0.5), n=60)
        t = np.linspace(0, 1, 60)
        return [stem(14), curved(bowl), stroke(leg, 3 + 16.5 * np.sin(pi * np.minimum(t * 1.25, 1 - (1 - t) * 0.62)) ** 0.8 * (1 - 0.75 * t**5), (-60, 160))], 70
    raise KeyError(name)


def word(text, x, y, size, track, sweep=0):
    out = []
    names = text.replace('FT', '*')
    for i, name in enumerate(names):
        if name == ' ':
            x += 46 * size
            continue
        strokes, width = letter('FT' if name == '*' else name, sweep if i == len(names) - 1 else 0)
        for outline, clip in strokes:
            out.append((outline * size + (x, y), (clip[0] * size + y, clip[1] * size + y)))
        # Slanted neighbours stand closer.
        pair = names[i:i + 2]
        x += (width + track + {'WA': -21, 'AR': -4, 'RI': 5}.get(pair, 0)) * size
    return out, x - track * size


def tracking(text, width, size):
    """The space between letters that sets a small line to a given width."""
    return (width - word(text, 0, 0, size, 0)[1]) / (len(text) - 1) / size


# --- the carved surface --------------------------------------------------------------------------------------------

def depth(outline, clip, X, Y):
    """How far inside an outline each point is; below nought outside it."""
    best = np.full(X.shape, 1e9)
    inside = np.zeros(X.shape, bool)
    for (ax, ay), (bx, by) in zip(outline, np.roll(outline, -1, 0)):
        dx, dy = bx - ax, by - ay
        size = dx * dx + dy * dy
        if size < 1e-12:
            continue
        t = np.clip(((X - ax) * dx + (Y - ay) * dy) / size, 0, 1)
        best = np.minimum(best, (X - ax - t * dx) ** 2 + (Y - ay - t * dy) ** 2)
        if ay != by:
            inside ^= ((ay > Y) != (by > Y)) & (X < dx * (Y - ay) / dy + ax)
    return np.minimum(np.where(inside, 1, -1) * np.sqrt(best), np.minimum(Y - clip[0], clip[1] - Y))


def carve(strokes, X, Y):
    """The deepest cut at each point, so that strokes meet along clean ridges and valleys."""
    out = np.full(X.shape, -9.0)
    for outline, clip in strokes:
        low, high = outline.min(0) - 3, outline.max(0) + 3
        i0, i1 = np.searchsorted(X[0], (low[0], high[0]))
        j0, j1 = np.searchsorted(Y[:, 0], (max(low[1], clip[0] - 2), min(high[1], clip[1] + 2)))
        part = np.s_[j0:j1, i0:i1]
        out[part] = np.maximum(out[part], depth(outline, clip, X[part], Y[part]))
    return out


def sheet(name, d, X, Y, rise, material):
    keep = d > -STEP * 1.6
    cell = keep[:-1, :-1] & keep[1:, :-1] & keep[:-1, 1:] & keep[1:, 1:]
    used = np.zeros(d.shape, bool)
    for a in (np.s_[:-1, :-1], np.s_[1:, :-1], np.s_[:-1, 1:], np.s_[1:, 1:]):
        used[a] |= cell
    index = np.cumsum(used).reshape(d.shape) - 1
    z = np.maximum(d, -0.5) * rise
    faces = np.stack([index[:-1, :-1][cell], index[:-1, 1:][cell], index[1:, 1:][cell], index[1:, :-1][cell]], 1)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.stack([X[used], Y[used], z[used]], 1).tolist(), [], faces.tolist())
    mesh.shade_smooth()
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(thing)


# --- what it is made of --------------------------------------------------------------------------------------------

def surface(name, build):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')

    def add(kind, inputs=None, **settings):
        node = nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            if isinstance(value, bpy.types.NodeSocket):
                links.new(value, node.inputs[key])
            else:
                node.inputs[key].default_value = value
        return node.outputs[0]

    build(add, shader, links)
    return material


def ramp(add, value, *stops):
    out = add('ShaderNodeValToRGB', {0: value})
    band = out.node.color_ramp
    while len(band.elements) < len(stops):
        band.elements.new(0.5)
    for element, (at, colour) in zip(band.elements, stops):
        element.position, element.color = at, (*colour, 1)
    return out


def polished(add, shader, links):
    """The same steel for small letters: brighter and plainer, so that they can be read."""
    shader.inputs['Base Color'].default_value = (0.92, 0.94, 0.96, 1)
    shader.inputs['Metallic'].default_value = 0.55
    shader.inputs['Roughness'].default_value = 0.42


def steel(add, shader, links):
    """Forged and then filed: broad hammer marks, fine scratches, and soot in the low places."""
    at = add('ShaderNodeNewGeometry')
    hammer = add('ShaderNodeTexNoise', {'Vector': at, 'Scale': 0.16, 'Detail': 3.0})
    fine = add('ShaderNodeTexNoise', {'Vector': add('ShaderNodeVectorMath', {0: at, 1: (0.25, 2.2, 1)}, operation='MULTIPLY'), 'Scale': 1.0, 'Detail': 4.0})
    links.new(ramp(add, hammer, (0.30, (0.34, 0.37, 0.41)), (0.62, (0.62, 0.66, 0.70))), shader.inputs['Base Color'])
    links.new(add('ShaderNodeMapRange', {0: fine, 3: 0.20, 4: 0.36}), shader.inputs['Roughness'])
    shader.inputs['Metallic'].default_value = 1
    bump = add('ShaderNodeBump', {'Strength': 0.22, 'Distance': 1.2, 'Height': hammer})
    links.new(add('ShaderNodeBump', {'Strength': 0.10, 'Distance': 0.2, 'Height': fine, 'Normal': bump}), shader.inputs['Normal'])


def lacquer(add, shader, links):
    """Thin layers glued and carved through, so each slope shows its laminations under dark red lacquer."""
    at = add('ShaderNodeNewGeometry')
    split = nodes_split(add, at)
    warp = add('ShaderNodeTexNoise', {'Vector': at, 'Scale': 0.05, 'Detail': 2.0})
    height = add('ShaderNodeMath', {0: split.outputs['Z'], 1: add('ShaderNodeMath', {0: warp, 1: 1.6}, operation='MULTIPLY')}, operation='ADD')
    layer = add('ShaderNodeMath', {0: add('ShaderNodeMath', {0: height, 1: 0.62}, operation='MULTIPLY')}, operation='FRACT')
    grain = add('ShaderNodeTexNoise', {'Vector': add('ShaderNodeVectorMath', {0: at, 1: (0.12, 1.8, 1)}, operation='MULTIPLY'), 'Scale': 0.9, 'Detail': 5.0})
    bands = ramp(add, layer, (0.0, (0.030, 0.004, 0.003)), (0.16, (0.13, 0.010, 0.006)), (0.80, (0.23, 0.020, 0.009)), (1.0, (0.36, 0.070, 0.020)))
    links.new(add('ShaderNodeMixRGB', {0: 0.45, 1: bands, 2: ramp(add, grain, (0.35, (0.35, 0.3, 0.3)), (0.65, (1.0, 1.0, 1.0)))}, blend_type='MULTIPLY'), shader.inputs['Base Color'])
    shader.inputs['Roughness'].default_value = 0.42
    shader.inputs['Coat Weight'].default_value = 0.5
    shader.inputs['Coat Roughness'].default_value = 0.16
    links.new(add('ShaderNodeBump', {'Strength': 0.35, 'Distance': 0.35, 'Height': layer}), shader.inputs['Normal'])


def nodes_split(add, at):
    return add('ShaderNodeSeparateXYZ', {0: at}).node


# --- putting it together -------------------------------------------------------------------------------------------

def tear(x, low, high):
    """The rift: a split with hard corners, widest a little below the middle and gone to nothing at each end."""
    left = [(0, 0), (-2.5, 0.13), (-1, 0.17), (-6.5, 0.36), (-4.2, 0.40), (-8.5, 0.55), (-3.5, 0.68), (-4.2, 0.74), (0.5, 0.88), (1.5, 1)]
    right = [(1.5, 1), (3.2, 0.84), (1.6, 0.80), (5.2, 0.63), (3.2, 0.59), (7.5, 0.43), (3.4, 0.27), (3.8, 0.22), (0.8, 0.10)]
    return np.array([(x + across, low + (high - low) * up) for across, up in left + right])


def light(at, look, size, power, colour):
    data = bpy.data.lights.new('light', 'AREA')
    data.shape, data.size, data.size_y, data.energy, data.color = 'RECTANGLE', size[0], size[1], power, colour
    thing = bpy.data.objects.new('light', data)
    thing.location = at
    from mathutils import Vector
    thing.rotation_euler = (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.collection.objects.link(thing)


def blur(image, radius):
    fy, fx = np.fft.fftfreq(image.shape[0])[:, None], np.fft.rfftfreq(image.shape[1])[None]
    return np.fft.irfft2(np.fft.rfft2(image) * np.exp(-2 * (pi * radius) ** 2 * (fx**2 + fy**2)), image.shape)


def main(folders):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    gap = 17
    rift_word, end = word('RIFT', 0, 0, 1, 3)
    middle = end + gap
    war_word, last = word('WAR', middle + gap - 2, 0, 1, 3, sweep=12)
    small = 0.235
    track = tracking('ECHOES', end - 10, small)
    # The small line is steel all the way: dark red is lost at this size.
    line = word('ECHOES', 4, 119, small, track)[0] + word('OF THE', middle + gap + 5, 119, small, track)[0]
    parts = [('rift', rift_word, steel), ('war', war_word, lacquer), ('line', line, polished)]
    split = tear(middle, -26, 156)

    x0, x1, y0, y1 = -22, last + 30, -34, 162
    X, Y = np.meshgrid(np.arange(x0, x1, STEP), np.arange(y0, y1, STEP))
    for name, strokes, look in parts:
        sheet(name, carve(strokes, X, Y), X, Y, 0.95, surface(name, look))

    scene = bpy.context.scene
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.type, camera.data.ortho_scale = 'ORTHO', x1 - x0
    camera.location, camera.data.clip_end = ((x0 + x1) / 2, (y0 + y1) / 2, 400), 900
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    world = scene.world = bpy.data.worlds.new('world')
    world.use_nodes = True
    next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0.035, 0.045, 0.06, 1)
    cx = (x0 + x1) / 2
    light((cx - 160, 420, 260), (cx, 50, 0), (520, 120), 2.6e6, (0.93, 0.96, 1.0))
    light((cx + 420, 160, 160), (cx, 50, 0), (60, 300), 5e5, (1.0, 0.86, 0.7))
    light((cx - 460, 20, 140), (cx, 50, 0), (60, 300), 4e5, (0.7, 0.85, 1.0))
    for side in (-1, 1):
        light((middle, 58, 16), (middle + side * 60, 58, 0), (150, 6), 7e4, (0.45, 0.88, 1.0))

    wide, tall = round((x1 - x0) * PIXELS), round((y1 - y0) * PIXELS)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = 40, True
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = wide, tall
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = next((i.identifier for i in type(scene.view_settings).bl_rna.properties['look'].enum_items if 'High Contrast' in i.identifier and 'Very' not in i.identifier), scene.view_settings.look)
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    shot = Path(bpy.app.tempdir) / 'logo.png'
    scene.render.filepath = str(shot)
    bpy.ops.render.render(write_still=True)

    image = bpy.data.images.load(str(shot))
    pixels = np.array(image.pixels[:], np.float32).reshape(tall, wide, 4)
    PX, PY = np.meshgrid(x0 + (np.arange(wide) + 0.5) / PIXELS, y0 + (np.arange(tall) + 0.5) / PIXELS)
    solid = np.clip(carve([one for _, strokes, _ in parts for one in strokes], PX, PY) * PIXELS + 0.5, 0, 1)
    colour = pixels[..., :3] * solid[..., None]

    # The light itself, white in the middle, and what it spills on the air. Both are laid under the letters.
    d = depth(split, (-99, 199), PX, PY)
    core = np.clip(d * PIXELS + 0.5, 0, 1)
    hot = np.clip(d / 4.5, 0, 1)[..., None]
    glow = np.clip(blur(core, 12) * 0.8 + blur(core, 46) * 0.9, 0, 0.8)
    edge = np.minimum(np.minimum(PY - y0, y1 - PY) / 26, 1).clip(0, 1)
    glow *= edge * edge * (3 - 2 * edge)
    # The colour of the Seams in the game.
    cold = np.array([0.42, 0.86, 0.95])
    under = cold * glow[..., None] * (1 - core[..., None]) + (cold * (1 - hot) + np.array([0.95, 1.0, 1.0]) * hot) * core[..., None]
    cover = np.maximum(core, glow)
    # A dark edge keeps the letters readable on a bright sky.
    shade = np.clip(blur(solid, 8) * 1.3, 0, 0.72) * (1 - cover)
    under_alpha = cover + shade
    colour += under * (1 - solid[..., None])
    alpha = solid + under_alpha * (1 - solid)
    out = np.dstack([np.where(alpha[..., None] > 1e-4, colour / np.maximum(alpha, 1e-4)[..., None], 0), alpha]).clip(0, 1)

    done = bpy.data.images.new('title', wide, tall, alpha=True)
    done.pixels = out.astype(np.float32).ravel()
    done.scale(1600, round(1600 * tall / wide))
    scene.view_settings.view_transform = 'Standard'
    for folder in folders:
        done.filepath_raw, done.file_format = str(folder / 'title.webp'), 'WEBP'
        done.save(quality=90)
        print('LOGO', folder, done.size[0], done.size[1], (folder / 'title.webp').stat().st_size)


trial = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
main([Path(trial[0])] if trial else [ROOT / 'public/brand', ROOT / 'site'])
