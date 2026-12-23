"""Take the interface's pictures: one of each thing that can be carried, one of each skill, and the metal round the panels.

    npm run assets:icons                (everything)
    npm run assets:icons -- a b --out folder

What is worn or wielded is the model the player wears. The rest is made here. Every design is our own.
Writes public/assets/ui/items/<id>.webp, skills/<id>.webp and frame.webp.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_characters import ball, blade, box, material, rod, solid  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..'))
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[args.index('--out') + 1] if '--out' in args else os.path.join(ROOT, 'public/assets/ui')
PART, PARTS = map(int, args[args.index('--part') + 1].split('/')) if '--part' in args else (0, 1)
ONLY = [a for i, a in enumerate(args) if not a.startswith('--') and (i == 0 or args[i - 1] not in ('--out', '--part'))]
load = lambda name: json.load(open(os.path.join(ROOT, 'src/data/content', name), encoding='utf8'))
linear = lambda text: tuple(((c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(text[i:i + 2], 16) / 255 for i in (1, 3, 5)))


# --- the studio -------------------------------------------------------------------------------------

def studio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 86
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.eevee.taa_render_samples = 48
    scene.eevee.use_raytracing = True
    world = scene.world = bpy.data.worlds.new('World')
    world.use_nodes = True
    # A dark room with one bright window: metal needs something to reflect.
    nodes, links = world.node_tree.nodes, world.node_tree.links
    back = next(n for n in nodes if n.type == 'BACKGROUND')
    coord, split, ramp = nodes.new('ShaderNodeTexCoord'), nodes.new('ShaderNodeSeparateXYZ'), nodes.new('ShaderNodeValToRGB')
    links.new(coord.outputs['Generated'], split.inputs[0])
    links.new(split.outputs['Z'], ramp.inputs[0])
    links.new(ramp.outputs[0], back.inputs['Color'])
    first, last = ramp.color_ramp.elements
    first.color, last.color = (0.05, 0.04, 0.035, 1), (0.30, 0.36, 0.45, 1)
    for at, color in ((0.45, (0.10, 0.10, 0.11, 1)), (0.62, (0.75, 0.70, 0.62, 1))):
        ramp.color_ramp.elements.new(at).color = color
    for at, energy, color, size in (((-2.6, -3.2, 3.6), 330, (1, 0.86, 0.66), 1.6), ((3.4, 1.2, 1.8), 420, (0.55, 0.72, 1), 1.4), ((0, -4, -2.4), 45, (1, 0.7, 0.45), 3)):
        light = bpy.data.lights.new('light', 'AREA')
        light.energy, light.color, light.size = energy, color, size
        lamp = bpy.data.objects.new('light', light)
        lamp.location = at
        lamp.rotation_euler = (-Vector(at)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(lamp)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.type = 'ORTHO'
    camera.location, camera.rotation_euler = (0, -8, 0), (math.pi / 2, 0, 0)
    scene.collection.objects.link(camera)
    scene.camera = camera


def grain(mat):
    """Bumps and wear, as the game's own shader adds them."""
    if not mat or not mat.use_nodes or mat.get('grained'):
        return
    mat['grained'] = 1
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    skin = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not skin or skin.inputs['Normal'].is_linked or skin.inputs['Emission Strength'].default_value > 0.5:
        return
    metal = skin.inputs['Metallic'].default_value > 0.5
    noise, bump, coord = nodes.new('ShaderNodeTexNoise'), nodes.new('ShaderNodeBump'), nodes.new('ShaderNodeTexCoord')
    noise.inputs['Scale'].default_value = 26 if metal else 90
    noise.inputs['Detail'].default_value = 6
    bump.inputs['Strength'].default_value = 0.10 if metal else 0.45
    bump.inputs['Distance'].default_value = 0.01
    links.new(coord.outputs['Object'], noise.inputs['Vector'])
    links.new(noise.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], skin.inputs['Normal'])
    if metal:
        spread = nodes.new('ShaderNodeMapRange')
        rough = skin.inputs['Roughness'].default_value
        spread.inputs['To Min'].default_value, spread.inputs['To Max'].default_value = max(0.12, rough - 0.2), min(1, rough + 0.25)
        links.new(noise.outputs['Fac'], spread.inputs['Value'])
        links.new(spread.outputs[0], skin.inputs['Roughness'])


def take(objects, path, size=160, fill=0.90, width=None, middle=None):
    """Fit the objects to the picture and take it."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        for slot in obj.material_slots:
            grain(slot.material)
        seen = obj.evaluated_get(deps)
        mesh = seen.to_mesh()
        points += [seen.matrix_world @ v.co for v in mesh.vertices]
        seen.to_mesh_clear()
    low, high = (Vector([pick(p[i] for p in points) for i in range(3)]) for pick in (min, max))
    camera = bpy.context.scene.camera
    camera.location = (middle.x, -8, middle.z) if middle else ((low.x + high.x) / 2, -8, (low.z + high.z) / 2)
    camera.data.ortho_scale = width or max(high.x - low.x, high.z - low.z) / fill
    scene = bpy.context.scene
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def place(objects, turn=0, tilt=0, lean=0, grow=1.0):
    """Turn about the upright, tip towards the eye, lean in the picture."""
    spin = Matrix.Rotation(math.radians(lean), 4, 'Y') @ Matrix.Rotation(math.radians(tilt), 4, 'X') @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(grow, 4)
    for obj in objects:
        obj.matrix_world = spin @ obj.matrix_world
    return objects


def clear(objects):
    for obj in objects:
        bpy.data.objects.remove(obj, do_unlink=True)


# --- what is worn ------------------------------------------------------------------------------------

def wardrobe():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public/assets/characters/man.glb'))
    kept = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for obj in [o for o in bpy.data.objects if o not in before]:
        family = obj if obj.name.startswith(('kit_', 'hat_', 'held_')) else obj.parent if obj.parent and obj.parent.name.startswith(('kit_', 'hat_', 'held_')) else None
        if obj.type == 'MESH' and family:
            mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
            mesh.transform(obj.matrix_world)
            kept.setdefault(family.name, []).append(mesh)
    for obj in [o for o in bpy.data.objects if o not in before]:
        bpy.data.objects.remove(obj, do_unlink=True)
    return kept


# What a dye is called when an item does not say, as in heroLook.ts.
DYES = {'Hat': '#5a3a2c', 'Cloak': '#5a3a2c', 'Gambeson': '#8a7a5c', 'Shield': '#6a3a2c', 'Plates': '#5a4a3a', 'Harness': '#8f9196', 'Glove': '#5a4230', 'Fur': '#8a7a66', 'Jerkin': '#4a5a5c', 'Robe': '#4a5a5c'}


def trim(mesh, away):
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if away(v.co.x)], context='VERTS')
    bm.to_mesh(mesh)
    bm.free()


def worn(item, kept):
    look = item['visual']
    dyes = {**DYES, **look.get('colors', {})}
    vary = random.Random(item['id'])
    if look['part'] == 'kit_gloves':
        return glove(linear(dyes['Glove']), item['id'])
    objects, own = [], {}
    for mesh in kept[look['part']]:
        copy = mesh.copy()
        if look['part'].startswith('kit_') and look['part'] not in ('kit_shield', 'kit_greaves'):
            # A coat is shown to the elbow, and as broad as a wearer fills it.
            trim(copy, lambda x: abs(x) > 0.36)
            copy.transform(Matrix.Diagonal((1.45 if look['part'] in ('kit_cloak', 'kit_mantle') else 1.22, 1, 1, 1)))
        for i, mat in enumerate(copy.materials):
            if not mat:
                continue
            if mat.name not in own:
                own[mat.name] = new = mat.copy()
                kind = mat.name.split('.')[0]
                skin = next(n for n in new.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
                color = skin.inputs['Base Color']
                if kind in dyes and color.is_linked:
                    # The weave is a pale picture, and the dye goes over it.
                    tree, weave = new.node_tree, color.links[0].from_socket
                    mix = tree.nodes.new('ShaderNodeMix')
                    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
                    mix.inputs[0].default_value = 1
                    mix.inputs[7].default_value = (*linear(dyes[kind]), 1)
                    tree.links.new(weave, mix.inputs[6])
                    tree.links.new(mix.outputs[2], color)
                elif kind in dyes:
                    color.default_value = (*linear(dyes[kind]), 1)
                elif kind in ('Wood', 'Leather') and not color.is_linked:
                    shade = vary.uniform(0.6, 1.5)
                    color.default_value = (*(min(1, c * shade) for c in color.default_value[:3]), 1)
                if look.get('glow') and kind in ('Steel', 'Iron', 'Wood'):
                    skin.inputs['Emission Color'].default_value = (*linear(look['glow']), 1)
                    skin.inputs['Emission Strength'].default_value = 0.35
            copy.materials[i] = own[mat.name]
        obj = bpy.data.objects.new(look['part'], copy)
        bpy.context.scene.collection.objects.link(obj)
        objects.append(obj)
    if look['part'].startswith('held_'):
        # Lay the long way up the picture from corner to corner, with the broad side to the eye.
        import numpy as np
        cloud = np.array([v.co for o in objects for v in o.data.vertices])
        middle = cloud.mean(0)
        _, _, axes = np.linalg.svd(cloud - middle, full_matrices=False)
        turn = Matrix([axes[0], axes[1], np.cross(axes[0], axes[1])]).to_4x4()
        along = (cloud - middle) @ axes[0]
        # The wide end of an axe is its head; the thin end of a blade is its point.
        axe = look['part'] in ('held_axe', 'held_mace', 'held_hammer')
        spread = lambda mask: np.ptp((cloud[mask] - middle) @ axes[1])
        first, last = spread(along < along.min() + np.ptp(along) * 0.3), spread(along > along.max() - np.ptp(along) * 0.3)
        up = last > first if axe or look['part'] in ('held_spear', 'held_staff') else last < first
        flat = Matrix(((0, -1, 0, 0), (0, 0, -1, 0), (1, 0, 0, 0), (0, 0, 0, 1))) if up else Matrix(((0, 1, 0, 0), (0, 0, -1, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))
        for obj in objects:
            obj.matrix_world = flat @ turn @ Matrix.Translation(-Vector(middle))
        # A long shaft would be a thread at this size, so it runs out of the picture.
        heights = [(obj.matrix_world @ v.co).z for obj in objects for v in obj.data.vertices]
        low, long = min(heights), max(heights) - min(heights)
        reach = {'held_spear': 0.42, 'held_staff': 0.40, 'held_axe': 0.62, 'held_longsword': 0.72, 'held_sword': 0.82, 'held_mace': 0.72, 'held_falchion': 0.85}.get(look['part'], 1.0)
        keep = low if look['part'] in ('held_longsword', 'held_sword', 'held_falchion') else low + long * (1 - reach)
        place(objects, 16, 0, 42)
        spin = Matrix.Rotation(math.radians(42), 4, 'Y')
        middle = spin @ Vector((0, 0, keep + long * reach / 2))
        return objects, middle, long * reach * 0.78
    if look['part'] == 'kit_shield':
        import numpy as np
        cloud = np.array([v.co for o in objects for v in o.data.vertices])
        middle = cloud.mean(0)
        _, _, axes = np.linalg.svd(cloud - middle, full_matrices=False)
        flat = Matrix([axes[0], axes[2], axes[1]]).to_4x4()
        for obj in objects:
            obj.matrix_world = flat @ Matrix.Translation(-Vector(middle))
        # The boss should look at us.
        near = min((obj.matrix_world @ v.co).y for obj in objects for v in obj.data.vertices)
        far = max((obj.matrix_world @ v.co).y for obj in objects for v in obj.data.vertices)
        return place(objects, 20 if -near > far else 200, 8, 0)
    turns = {'kit_cloak': 152, 'kit_mantle': 24, 'kit_greaves': 22}
    return place(objects, turns.get(look['part'], 26), 6, 0)


def glove(color, name):
    """The one on the hero's hand is only a cuff over the hand's own shape, so the picture has its own."""
    hide = material(f'Hide{name}', color, 0, 0.6)
    parts = [ball((0, 0, 0), (0.46, 0.20, 0.52), hide, 28), turned([(0.34, -0.42), (0.36, -0.55), (0.50, -1.15), (0.53, -1.18), (0.50, -1.2), (0.44, -1.15)], hide), ring(0.365, 0.045, leather(), (0, 0, -0.52))]
    for x, lean, long in ((-0.33, -0.16, 0.50), (-0.11, -0.05, 0.62), (0.12, 0.05, 0.59), (0.33, 0.17, 0.44)):
        base, tip = Vector((x, 0, 0.30)), Vector((x + math.sin(lean) * long, -0.06, 0.30 + long))
        parts += [rod(base, tip, 0.125, 0.105, hide, 18), ball(tip, (0.107, 0.107, 0.107), hide, 18), cord([(x * 0.7, -0.19, -0.1), (x * 0.85, -0.19, 0.12), (x, -0.13, 0.32)], 0.014, leather())]
    parts += [rod((0.36, 0, -0.18), (0.68, -0.08, 0.22), 0.14, 0.11, hide, 18), ball((0.68, -0.08, 0.22), (0.112, 0.112, 0.112), hide, 18), ball((0.36, 0, -0.18), (0.145, 0.145, 0.145), hide, 18)]
    return place(parts, 16, 6, 14)


# --- everything else ---------------------------------------------------------------------------------

def ring(r, thick, mat, at=(0, 0, 0), flat=1.0, turn=None, sides=40):
    def build(bm):
        rows = []
        for i in range(sides):
            a = i / sides * math.tau
            rows.append([bm.verts.new((math.cos(a) * (r + math.cos(b) * thick), math.sin(a) * (r + math.cos(b) * thick), math.sin(b) * thick * flat)) for b in (k / 10 * math.tau for k in range(10))])
        for i in range(sides):
            for k in range(10):
                bm.faces.new((rows[i][k], rows[(i + 1) % sides][k], rows[(i + 1) % sides][(k + 1) % 10], rows[i][(k + 1) % 10]))
        bm.transform(Matrix.Translation(at) @ (turn or Matrix.Identity(4)))
    return solid('ring', build, mat)


def turned(profile, mat, at=(0, 0, 0), sides=36):
    """A shape off the lathe or the wheel, from (radius, height) pairs."""
    def build(bm):
        rows = [[bm.verts.new((math.cos(a) * max(r, 0.001) + at[0], math.sin(a) * max(r, 0.001) + at[1], z + at[2])) for a in (k / sides * math.tau for k in range(sides))] for r, z in profile]
        for low, high in zip(rows, rows[1:]):
            for k in range(sides):
                bm.faces.new((low[k], low[(k + 1) % sides], high[(k + 1) % sides], high[k]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
    return solid('turned', build, mat)


def cord(points, r, mat):
    curve = bpy.data.curves.new('cord', 'CURVE')
    curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', r, 4
    line = curve.splines.new('NURBS')
    line.points.add(len(points) - 1)
    for spot, at in zip(line.points, points):
        spot.co = (*at, 1)
    line.use_endpoint_u, line.order_u = True, 4
    curve.materials.append(mat)
    obj = bpy.data.objects.new('cord', curve)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lump(size, mat, seed, rough=0.18, cuts=0):
    pick = random.Random(seed)
    push = [Vector((pick.gauss(0, 1), pick.gauss(0, 1), pick.gauss(0, 1))).normalized() for _ in range(9)]
    def shape(co):
        co *= 1 + rough * sum(max(0, co.dot(p)) ** 6 for p in push) - rough * 0.6
    obj = ball((0, 0, 0), size, mat, 8 if cuts else 28, shape)
    if cuts:
        for poly in obj.data.polygons:
            poly.use_smooth = False
    return obj


def clear_glass(name, color, glow=0.0):
    mat = material(name, color, 0, 0.05, glow)
    skin = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    skin.inputs['Alpha'].default_value = 0.24
    skin.inputs['Coat Weight'].default_value = 1
    mat.surface_render_method = 'BLENDED'
    return mat


silver = lambda: material('Silver', (0.72, 0.72, 0.70), 1, 0.24)
gold = lambda: material('OldBrass', (0.62, 0.41, 0.15), 1, 0.30)
iron = lambda: material('ForgedIron', (0.20, 0.20, 0.21), 1, 0.45)
wood = lambda: material('TurnedWood', (0.24, 0.12, 0.05), 0, 0.55)
leather = lambda: material('OldLeather', (0.16, 0.075, 0.035), 0, 0.6)
paper = lambda: material('Paper', (0.70, 0.60, 0.42), 0, 0.95)
wax = lambda: material('SealWax', (0.42, 0.03, 0.025), 0, 0.32)
stoneish = lambda: material('GreyStone', (0.27, 0.28, 0.29), 0, 0.95)
twine = lambda: material('Twine', (0.38, 0.28, 0.15), 0, 0.95)
crust = lambda: material('Crust', (0.46, 0.20, 0.055), 0, 0.7)
loop = lambda drop=1.0, w=0.55, h=1.9: [(0, 0, drop), (-w * 0.6, 0, drop + 0.35), (-w, 0.05, h), (0, 0.1, h + 0.5), (w, 0.05, h), (w * 0.6, 0, drop + 0.35), (0, 0, drop)]
bezel = Matrix.Rotation(math.pi / 2, 4, 'X')


def finger_ring(metal, stone=None, band=0.13):
    parts = [ring(1, band, metal, flat=1.9)]
    if stone:
        parts += [turned([(0.44, 0), (0.50, 0.12), (0.42, 0.2)], metal), ball((0, 0, 0.2), (0.38, 0.38, 0.22), stone, 24)]
        for part in parts[1:]:
            part.matrix_world = Matrix.Translation((0, -1.05, 0)) @ bezel
    return place(parts, 28, 26, 0)


def seal_ring():
    parts = finger_ring(silver(), None, 0.16)
    face = [turned([(0.58, 0), (0.62, 0.16), (0.52, 0.22)], silver(), sides=8), box((0, 0, 0.24), (0.10, 0.72, 0.05), iron()), box((0, 0.1, 0.24), (0.55, 0.10, 0.05), iron())]
    for part in face:
        part.matrix_world = Matrix.Translation((0, -1.05, 0)) @ bezel
    return parts + place(face, 28, 26, 0)


def millstone_ring():
    parts = [turned([(1.0, -0.25), (1.08, 0), (1.0, 0.25), (0.55, 0.25), (0.50, 0), (0.55, -0.25)], stoneish())]
    parts += [box((math.cos(a) * 0.78, math.sin(a) * 0.78, 0.25), (0.42, 0.05, 0.05), iron(), turn=Matrix.Rotation(a + 0.5, 4, 'Z')) for a in (k / 10 * math.tau for k in range(10))]
    return place(parts, 20, 48, 0)


def medallion(metal, rays=True):
    parts = [turned([(0.9, -0.07), (1.0, -0.04), (1.0, 0.04), (0.92, 0.08), (0.86, 0.04), (0.0, 0.05)], metal, sides=48)]
    if rays:
        parts += [box((math.cos(a) * 0.5, math.sin(a) * 0.5, 0.06), (0.34, 0.07, 0.06), metal, 0.5, Matrix.Rotation(a, 4, 'Z')) for a in (k / 9 * math.tau for k in range(9))]
        parts.append(ball((0, 0, 0.05), (0.2, 0.2, 0.1), metal))
    parts.append(ring(0.12, 0.035, metal, (0, 1.1, 0)))
    for part in parts:
        part.matrix_world = bezel @ part.matrix_world
    return place(parts + [cord(loop(1.12), 0.035, leather())], 24, 8)


def vial():
    juice = material('RedJuice', (0.38, 0.004, 0.006), 0, 0.15, 0.35)
    shell = [(0.12, -0.9), (0.62, -0.88), (0.74, -0.6), (0.70, -0.2), (0.36, 0.22), (0.22, 0.4), (0.22, 0.75), (0.32, 0.8), (0.32, 0.9), (0.2, 0.92)]
    parts = [turned(shell, clear_glass('VialGlass', (0.75, 0.85, 0.82))), turned([(r * 0.9, z) for r, z in shell[:4]] + [(0.5, 0.0)], juice), turned([(0.17, 0.78), (0.2, 1.12), (0.15, 1.16)], crust()), ring(0.25, 0.045, twine(), (0, 0, 0.44)), ring(0.25, 0.045, twine(), (0, 0, 0.52))]
    return place(parts, 0, 10, 10)


def resin():
    amber = clear_glass('Amber', (0.75, 0.24, 0.02), 0.12)
    next(n for n in amber.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value = 0.88
    parts = []
    for i, at in enumerate(((-0.45, 0, 0), (0.4, -0.2, -0.05), (0.02, 0.1, 0.5))):
        piece = lump((0.5, 0.45, 0.42), amber, i, 0.3)
        piece.location = at
        parts.append(piece)
    leaf = material('Leaf', (0.07, 0.17, 0.035), 0, 0.6)
    return place(parts + [ball((x, 0.1, -0.4), (0.75, 0.5, 0.10), leaf, 16) for x in (-0.5, 0.5)], 0, 14)


def loaf(mat, long=1.0, seeds=None, slashes=3):
    parts = [ball((0, 0, 0), (long, 0.62, 0.48), mat, 32, lambda co: setattr(co, 'z', max(co.z, -0.55)))]
    pale = material('Crumb', (0.72, 0.50, 0.24), 0, 0.95)
    for i in range(slashes):
        x = (i - (slashes - 1) / 2) * 0.46 * long
        parts.append(ball((x, -0.06, 0.40 - abs(x) * 0.22), (0.08, 0.34, 0.09), pale, 14))
    if seeds:
        pick = random.Random(4)
        for _ in range(46):
            a, b = pick.uniform(0, math.tau), pick.uniform(0.15, 1.2)
            parts.append(ball((math.cos(a) * math.sin(b) * long, math.sin(a) * math.sin(b) * 0.62, math.cos(b) * 0.48), (0.045, 0.03, 0.03), seeds, 8))
    return place(parts, -24, 28)


def pie():
    parts = [turned([(0.75, -0.35), (1.0, 0.1), (1.08, 0.14), (1.05, 0.22), (0.8, 0.3), (0.0, 0.42)], crust())]
    parts += [ball((math.cos(a) * 1.02, math.sin(a) * 1.02, 0.18), (0.13, 0.13, 0.08), crust(), 10) for a in (k / 22 * math.tau for k in range(22))]
    parts += [box((s * 0.16, 0, 0.42), (0.08, 0.55, 0.06), wood(), turn=Matrix.Rotation(s * 0.45, 4, 'Z')) for s in (-1, 1)]
    return place(parts, 10, 34)


def cake():
    honey = material('Honey', (0.72, 0.32, 0.03), 0, 0.12)
    pick = random.Random(8)
    parts = [turned([(0.8, -0.22), (0.9, 0), (0.82, 0.2), (0, 0.26)], crust()), turned([(0.7, 0.2), (0.62, 0.28), (0, 0.31)], honey)]
    parts += [ball((pick.uniform(-0.55, 0.55), pick.uniform(-0.55, 0.55), 0.29), (0.10, 0.05, 0.03), paper(), 10) for _ in range(22)]
    return place(parts, 0, 36)


def rations():
    cloth = material('Sacking', (0.40, 0.31, 0.19), 0, 1)
    parts = [ball((0, 0, 0), (0.95, 0.7, 0.55), cloth, 28), cord([(-0.95, -0.1, 0.1), (-0.4, -0.68, 0.2), (0.4, -0.68, 0.2), (0.95, -0.1, 0.1)], 0.05, twine()), ball((0, 0, 0.62), (0.2, 0.2, 0.2), cloth), ball((-0.18, 0, 0.8), (0.28, 0.08, 0.16), cloth), ball((0.18, 0, 0.8), (0.28, 0.08, 0.16), cloth), ring(0.16, 0.05, twine(), (0, 0, 0.55))]
    return place(parts, 12, 10)


def book(cover, clasp):
    parts = [box((0, 0, 0), (1.3, 0.36, 1.75), paper()), box((0, -0.21, 0), (1.42, 0.07, 1.88), cover), box((0, 0.21, 0), (1.42, 0.07, 1.88), cover), box((-0.70, 0, 0), (0.08, 0.46, 1.88), cover)]
    parts += [box((x, -0.25, z), (0.2, 0.05, 0.2), clasp, turn=None) for x in (-0.58, 0.58) for z in (-0.8, 0.8)]
    parts += [box((0.62, -0.02, 0.1), (0.28, 0.50, 0.16), clasp)]
    face = ring(0.28, 0.035, clasp, (0, -0.26, 0), turn=bezel)
    return place(parts + [face, ball((0, -0.26, 0), (0.09, 0.05, 0.09), clasp)], 24, 10, 6)


def satchel():
    parts = [box((0, 0, -0.1), (1.7, 0.5, 1.15), leather()), box((0, -0.28, 0.12), (1.76, 0.08, 0.78), leather(), 1.0), box((0, 0.02, 0.5), (1.76, 0.62, 0.07), leather()), box((0, -0.33, -0.2), (0.18, 0.06, 0.5), gold()), ball((0, -0.37, -0.08), (0.24, 0.07, 0.24), wax(), 18)]
    parts += [box((-0.35, 0.02, 0.72), (0.6, 0.06, 0.5), paper(), turn=Matrix.Rotation(0.12, 4, 'Y')), cord([(-0.85, 0, 0.45), (-0.9, 0.1, 1.2), (0, 0.15, 1.6), (0.9, 0.1, 1.2), (0.85, 0, 0.45)], 0.06, leather())]
    return place(parts, 20, 12)


def tally():
    lacquer = material('RedLacquer', (0.30, 0.025, 0.015), 0, 0.12)
    parts = [box((0, 0, 0), (0.62, 0.12, 2.1), lacquer)]
    pick = random.Random(3)
    for i in range(9):
        z = 0.8 - i * 0.2
        parts += [box((pick.uniform(-0.12, 0.12), -0.07, z), (pick.uniform(0.18, 0.42), 0.04, 0.045), gold(), turn=Matrix.Rotation(pick.uniform(-0.5, 0.5), 4, 'Y'))]
    return place(parts + [cord([(0, 0, 1.0), (0.1, -0.05, 1.3), (0.35, -0.05, 1.25), (0.5, -0.05, 0.9)], 0.04, twine())], 24, 8, 16)


def badge():
    parts = [turned([(0.0, -0.06), (0.95, -0.05), (1.0, 0.04), (0.9, 0.07), (0.86, 0.03), (0, 0.04)], gold(), sides=6)]
    parts += [box((x, y, 0.08), (0.5, 0.12, 0.09), silver(), turn=Matrix.Rotation(a, 4, 'Z')) for x, y, a in ((-0.18, 0.24, 0.7), (0.18, 0.24, -0.7), (-0.18, -0.12, 0.7), (0.18, -0.12, -0.7))]
    for part in parts:
        part.matrix_world = bezel @ part.matrix_world
    return place(parts, 26, 8)


def knots():
    parts = [cord([(-1.1, 0, 0.75), (-0.3, 0, 1.0), (0.7, 0, 0.7), (0.75, 0, 0.15), (-0.5, 0, 0.1), (-0.8, 0, -0.45), (0.1, 0, -0.75), (1.05, 0, -0.6)], 0.075, twine())]
    for x, z in ((-0.75, 0.86), (-0.25, 0.93), (0.25, 0.83), (0.62, 0.45), (0.1, 0.16), (-0.42, 0.02), (-0.55, -0.38), (-0.12, -0.62), (0.4, -0.7)):
        parts.append(ball((x, 0, z), (0.17, 0.17, 0.15), twine(), 14))
    return place(parts, 0, 0, -8)


def scales():
    parts = [rod((0, 0, -0.95), (0, 0, 0.85), 0.05, 0.05, gold()), turned([(0.5, -1.02), (0.45, -0.92), (0.1, -0.85)], gold()), rod((-0.95, 0, 0.66), (0.95, 0, 0.9), 0.045, 0.045, gold()), ball((0, 0, 0.9), (0.1, 0.1, 0.1), gold())]
    for x, top, tip in ((-0.92, 0.66, 0), (0.92, 0.88, 0.35)):
        low = top - 0.95
        parts += [rod((x, 0, top), (x + dx, dy, low), 0.012, 0.012, gold(), 6) for dx, dy in ((-0.36, 0), (0.36, 0), (0, -0.36))]
        pan = turned([(0.05, -0.16), (0.3, -0.1), (0.42, 0.02), (0.38, 0.02), (0.0, -0.08)], gold())
        pan.matrix_world = Matrix.Translation((x, 0, low)) @ Matrix.Rotation(tip, 4, 'Y')
        parts.append(pan)
    return place(parts, 14, 12)


def cup():
    green = material('GreenSilver', (0.34, 0.52, 0.42), 1, 0.25)
    parts = [turned([(0.55, -1.0), (0.5, -0.92), (0.12, -0.8), (0.09, -0.45), (0.17, -0.35), (0.1, -0.25), (0.45, -0.05), (0.62, 0.35), (0.66, 0.85), (0.60, 0.85), (0.54, 0.4), (0, 0.1)], green)]
    parts += [ring(0.645, 0.03, silver(), (0, 0, 0.5)), ring(0.67, 0.035, silver(), (0, 0, 0.84))]
    return place(parts, 0, 16, 6)


def bead(color, spark=None):
    parts = [ball((0, 0, 0), (1, 1, 1), clear_glass(f'Bead{color}', color), 40), ball((0.25, -0.2, 0.2), (0.17, 0.17, 0.17), clear_glass('Bubble', (0.95, 0.98, 1)), 18)]
    if spark:
        parts += [ball((0, 0, -0.05), (0.26, 0.26, 0.34), material(f'Spark{spark}', spark, 0, 0.4, 14), 18), ball((0, 0, 0), (0.5, 0.5, 0.55), clear_glass(f'Halo{spark}', spark, 1.2), 24)]
    return place(parts + [turned([(0.3, 0.92), (0.32, 1.04), (0.2, 1.12)], gold()), cord(loop(1.1, 0.4, 1.55), 0.035, leather())], 0, 6)


def seedlight():
    husk = material('Husk', (0.33, 0.17, 0.06), 0, 0.7)
    glow = material('SeedGlow', (1, 0.62, 0.2), 0, 0.4, 9)
    parts = [ball((0, 0, 0.05), (0.42, 0.42, 0.62), glow, 24)]
    for k in range(6):
        a = k / 6 * math.tau + 0.3
        petal = ball((0, 0, 0), (0.30, 0.07, 0.95), husk, 18, lambda co: setattr(co, 'y', co.y - co.z * co.z * 2.5))
        petal.matrix_world = Matrix.Rotation(a, 4, 'Z') @ Matrix.Translation((0, 0.62, -0.05)) @ Matrix.Rotation(-0.12, 4, 'X')
        parts.append(petal)
    return place(parts, 12, 10, 8)


def penny():
    parts = [turned([(0.94, -0.05), (1, -0.02), (1, 0.03), (0.94, 0.06), (0.88, 0.03), (0, 0.04)], silver(), sides=56), box((0, 0, 0.05), (1.5, 0.14, 0.05), silver()), box((0, 0, 0.05), (0.14, 1.5, 0.05), silver())]
    parts += [ball((x * 0.42, y * 0.42, 0.05), (0.09, 0.09, 0.05), silver(), 12) for x in (-1, 1) for y in (-1, 1)]
    for part in parts:
        part.matrix_world = bezel @ part.matrix_world
    return place(parts, 30, 14)


def buckle():
    square = [(-0.8, 0, -0.9), (0.8, 0, -0.9), (0.8, 0, 0.9), (-0.8, 0, 0.9)]
    parts = [rod(a, b, 0.13, 0.13, iron(), 12) for a, b in zip(square, square[1:] + square[:1])] + [ball(at, (0.15, 0.15, 0.15), iron()) for at in square]
    return place(parts + [rod((-0.8, 0, 0), (0.95, -0.2, 0.05), 0.09, 0.06, gold(), 12), ring(0.16, 0.05, gold(), (-0.8, 0, 0)), box((-1.1, 0.1, 0), (1.2, 0.1, 1.2), leather())], 24, 8, 12)


def heron_foot():
    horn = material('Horn', (0.20, 0.19, 0.13), 0, 0.5)
    parts = [rod((0, 0, 0.9), (0, 0, -0.1), 0.09, 0.08, horn)]
    for dx, dy, dz in ((-0.65, -0.1, -0.75), (0, -0.3, -1.0), (0.65, -0.1, -0.75), (0.15, 0.5, -0.45)):
        knee = (dx * 0.55, dy * 0.5, -0.1 + (dz + 0.1) * 0.45)
        parts += [rod((0, 0, -0.1), knee, 0.08, 0.06, horn), rod(knee, (dx, dy, dz), 0.06, 0.012, horn), ball(knee, (0.075, 0.075, 0.075), horn)]
    parts += [ring(0.115, 0.022, silver(), (0, 0, z / 10)) for z in range(1, 9)]
    return place(parts + [cord(loop(0.9, 0.4, 1.4), 0.03, silver())], 10, 4)


def small_bell():
    parts = [turned([(0.86, -0.8), (0.9, -0.72), (0.66, -0.45), (0.54, 0.1), (0.44, 0.45), (0.2, 0.62), (0.05, 0.66)], gold()), ball((0, -0.1, -0.86), (0.16, 0.16, 0.18), iron()), ring(0.17, 0.055, gold(), (0, 0, 0.78), turn=bezel), ring(0.565, 0.03, gold(), (0, 0, 0.0)), ring(0.70, 0.03, gold(), (0, 0, -0.5))]
    return place(parts, 0, 10, 10)


def standing_stone():
    parts = [lump((0.62, 0.45, 1.15), stoneish(), 12, 0.25, 1)]
    parts += [box((0, -0.44, z), (0.34, 0.05, 0.06), iron(), turn=Matrix.Rotation(0.2, 4, 'Y')) for z in (0.3, 0.05, -0.2)]
    return place(parts, 20, 6, 12)


def candle():
    tallow = material('PaleWax', (0.80, 0.78, 0.70), 0, 0.35, 0.06)
    parts = [turned([(0.34, -1), (0.36, -0.9), (0.33, 0.5), (0.25, 0.52), (0.0, 0.46)], tallow), rod((0, 0, 0.45), (0.02, 0, 0.72), 0.025, 0.02, iron()), ball((0.02, 0, 0.98), (0.12, 0.12, 0.32), material('MoonFlame', (0.62, 0.80, 1), 0, 0.4, 12), 20, lambda co: setattr(co, 'x', co.x * (1 - max(0, co.z) * 0.7)))]
    parts += [ball((math.cos(a) * 0.33, math.sin(a) * 0.33, z), (0.07, 0.07, h), tallow, 12) for a, z, h in ((-1.2, 0.2, 0.35), (-2.2, 0.32, 0.22), (-0.4, 0.0, 0.5))]
    return place(parts + [turned([(0.75, -1.12), (0.8, -1.0), (0.7, -1.04), (0, -1.05)], gold())], 0, 12)


def salt():
    parts = [lump((0.8, 0.7, 0.85), material('Salt', (0.82, 0.76, 0.74), 0, 0.3), 21, 0.35, 1)]
    return place(parts + [ring(0.72, 0.04, leather(), (0, 0, 0.1)), cord(loop(0.8, 0.45, 1.5), 0.045, leather())], 12, 8)


def horseshoe():
    points = [(-0.62, 0, -0.95), (-0.95, 0, -0.2), (-0.8, 0, 0.6), (0, 0, 1.05), (0.8, 0, 0.6), (0.95, 0, -0.2), (0.62, 0, -0.95)]
    shoe = cord(points, 0.16, iron())
    shoe.scale = (1, 0.6, 1)
    return place([shoe] + [ball((x, -0.1, z), (0.05, 0.05, 0.05), silver(), 10) for x, z in ((-0.84, 0.0), (-0.72, 0.45), (-0.4, 0.78), (0.4, 0.78), (0.72, 0.45), (0.84, 0.0))], 18, 8)


def pack_saddle():
    parts = rations()
    return parts + place([box((0, 0, -0.62), (2.0, 0.9, 0.12), wood()), box((-0.8, 0, 0.0), (0.12, 0.1, 1.3), wood()), box((0.8, 0, 0.0), (0.12, 0.1, 1.3), wood())], 12, 10)


THINGS = {
    'healing_potion': vial, 'ritual_dust': resin, 'traveler_rations': rations, 'old_ring': lambda: finger_ring(gold(), wax()), 'tarnished_medallion': lambda: medallion(gold()), 'watch_token': lambda: medallion(material('Lead', (0.19, 0.20, 0.21), 0.7, 0.55)),
    'crydee_horse': horseshoe, 'pack_mule': pack_saddle, 'rift_crystal': tally, 'lesser_path_grimoire': lambda: book(leather(), gold()), 'wardens_seal': seal_ring, 'krondor_dispatches': satchel,
    'roadwarden_relay': badge, 'honey_cake': cake, 'wardens_cord': knots, 'saffron_loaf': lambda: loaf(material('Saffron', (0.75, 0.38, 0.03), 0, 0.6)), 'salt_charm': salt, 'tallymans_scale': scales,
    'clerks_ring': lambda: finger_ring(silver()), 'courts_cup': cup, 'millstone_ring': millstone_ring, 'seed_bread': lambda: loaf(material('Rye', (0.20, 0.09, 0.03), 0, 0.8), 0.95, paper(), 1),
    'glass_bead': lambda: bead((0.55, 0.85, 0.80)), 'seedlight': seedlight, 'true_penny': penny, 'harness_buckle': buckle, 'stillwater_charm': heron_foot, 'merrythought_pie': pie,
    'ember_glass': lambda: bead((0.9, 0.6, 0.45), (1, 0.28, 0.04)), 'fog_bell': small_bell, 'tenth_stone': standing_stone, 'moonwick_candle': candle,
}


# --- skills: a mark raised on a forged disc -------------------------------------------------------------

def roundel(path, color):
    folder = bpy.app.tempdir
    source = os.path.join(folder, 'mark.svg')
    with open(source, 'w') as handle:
        handle.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="{path}" fill="none" stroke="#000"/></svg>')
    before = set(bpy.data.objects)
    bpy.ops.import_curve.svg(filepath=source)
    lines = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    corners = [o.matrix_world @ Vector(c) for o in lines for c in o.bound_box]
    low, high = (Vector([pick(c[i] for c in corners) for i in range(3)]) for pick in (min, max))
    scale = 1.18 / max(high.x - low.x, high.y - low.y)
    glow = color is not None
    metal = material(f'Mark{color}', color or (0.80, 0.58, 0.26), 0.0 if glow else 1.0, 0.25, 0.7 if glow else 0)
    for line in lines:
        curve = line.data
        curve.dimensions, curve.fill_mode, curve.extrude = '3D', 'FULL', 0
        curve.bevel_depth = 0.058 / (scale * line.matrix_world.to_scale().x)
        curve.bevel_resolution = 4
        curve.use_fill_caps = True
        curve.materials.clear()
        curve.materials.append(metal)
        line.matrix_world = bezel @ Matrix.Translation((0, 0, 0.07)) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-(low + high) / 2) @ line.matrix_world
    ground = material('Roundel', (0.055, 0.060, 0.066), 1, 0.5)
    disc = [turned([(1.0, -0.12), (1.06, -0.04), (1.04, 0.08), (0.97, 0.13), (0.90, 0.10), (0.86, 0.02), (0.45, -0.03), (0, -0.05)], ground, sides=72), ring(0.965, 0.030, gold(), (0, 0, 0.115), sides=72)]
    disc += [ball((math.cos(a) * 1.0, math.sin(a) * 1.0, 0.10), (0.055, 0.055, 0.05), gold(), 12) for a in (math.pi / 4 + k * math.pi / 2 for k in range(4))]
    for part in disc:
        part.matrix_world = bezel @ part.matrix_world
    return disc + lines


# --- the frame round a panel --------------------------------------------------------------------------

def frame():
    """A square of forged iron with a brass inlay. Each corner is cut off and pinned with a split lozenge. Cut in nine by the page."""
    half, cut = 1.0, 0.26
    black, brass = material('FrameIron', (0.075, 0.080, 0.086), 1, 0.42), gold()
    def loop_at(inset, r, mat, squash=1.0):
        h, c = half - inset, cut + inset * 0.2
        corners = [(-h + c, h), (h - c, h), (h, h - c), (h, -h + c), (h - c, -h), (-h + c, -h), (-h, -h + c), (-h, h - c)]
        out = []
        for a, b in zip(corners, corners[1:] + corners[:1]):
            bar = rod((a[0], a[1], 0), (b[0], b[1], 0), r, r, mat, 8)
            out += [bar, ball((a[0], a[1], 0), (r, r, r), mat, 12)]
        for part in out:
            part.matrix_world = Matrix.Diagonal((1, 1, squash, 1)) @ part.matrix_world
        return out
    parts = loop_at(0.045, 0.040, black, 0.8) + loop_at(0.052, 0.014, brass) + loop_at(0.125, 0.008, brass)
    for part in parts[len(parts) // 3:2 * len(parts) // 3]:
        part.location.z += 0.032
    for sx in (-1, 1):
        for sy in (-1, 1):
            at = Vector((sx, sy, 0)) * (half - cut / 2 - 0.045)
            turn = Matrix.Rotation(math.atan2(sy, sx), 4, 'Z')
            plate = box((0, 0, 0.02), (0.15, 0.30, 0.09), black)
            halves = [box((0, s * 0.052, 0.075), (0.085, 0.085, 0.05), brass, 0.45, Matrix.Rotation(math.pi / 4, 4, 'Z')) for s in (-1, 1)]
            pins = [ball((0, s * 0.125, 0.065), (0.016, 0.016, 0.014), brass, 10) for s in (-1, 1)]
            for part in [plate, *halves, *pins]:
                part.matrix_world = Matrix.Translation(at) @ turn @ part.matrix_world
                parts.append(part)
    for part in parts:
        part.matrix_world = bezel @ part.matrix_world
    return parts


def main():
    studio()
    items = load('items.json')
    skills = load('skills.json')['skills']
    spells = load('spells.json')
    spells = {spell['id']: spell for spell in (spells if isinstance(spells, list) else spells['spells'])}
    jobs = [('items', item['id'], item) for item in items] + [('skills', skill['id'], skill) for skill in skills] + [('', 'frame', None)]
    jobs = [job for job in jobs if not ONLY or job[1] in ONLY or job[0] in ONLY][PART::PARTS]
    kept = wardrobe() if any(kind == 'items' and 'part' in (thing.get('visual') or {}) for kind, _, thing in jobs) else {}
    for kind, name, thing in jobs:
        path = os.path.join(OUT, kind, f'{name}.webp')
        if kind == 'items':
            objects = worn(thing, kept) if thing.get('visual', {}).get('part') else THINGS[name]()
            objects, middle, width = objects if isinstance(objects, tuple) else (objects, None, None)
            take(objects, path, 160, 0.92, width, middle)
        elif kind == 'skills':
            spell = spells.get(thing.get('spell'))
            objects = roundel((spell or thing)['icon'], linear(spell['color']) if spell else None)
            take(objects, path, 160, width=2.2)
        else:
            objects = frame()
            take(objects, path, 384, width=2.0)
        clear(objects)
        print('ICON', name, flush=True)


main()
