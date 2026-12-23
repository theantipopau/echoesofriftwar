"""Shared Blender helpers for the Echoes of the Riftwar asset generators.

Both generate_creatures.py and generate_npcs.py build on this module so the
Blender boilerplate — argument parsing, material setup, primitive wrappers and
the glTF exporter — exists in exactly one place.

Conventions every generator in this folder must follow, because
CharacterModelRegistry re-grounds instances by bounding box on load:

  * author each model standing on z = 0 with the origin under its centre, so a
    spec can drop it in with a plain scale of 1
  * bake colour into the exported material and do NOT register a `tint` on the
    spec, because a tint overwrites albedoColor instead of modulating it
  * face -Y, which the glTF Y-up conversion maps to +Z, the game's forward axis
"""

import math
import os
import sys

import bpy
from mathutils import Vector


# --- arguments and paths ----------------------------------------------------


def wants_apply(argv=None):
    """True when the generator was invoked with --apply after the `--` separator."""
    argv = list(sys.argv) if argv is None else list(argv)
    if "--" in argv:
        return "--apply" in argv[argv.index("--") + 1:]
    return False


def script_project_root():
    return os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def log(message):
    print(message, flush=True)


# --- scene ------------------------------------------------------------------


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    return scene


def clear_scene_objects():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def set_input(node, names, value):
    """Set the first Principled socket that exists, tolerating renames."""
    for name in names:
        socket = node.inputs.get(name)
        if socket is not None:
            socket.default_value = value
            return True
    return False


# --- materials --------------------------------------------------------------


def make_material(name, color, roughness=0.75, metallic=0.0,
                  emission=None, emission_strength=0.0,
                  detail_uv_scale=0.0, detail_path=None):
    """A PBR material, optionally multiplied by a shared grayscale detail map."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf is None:
        return material

    set_input(bsdf, ["Base Color"], (color[0], color[1], color[2], 1.0))
    set_input(bsdf, ["Roughness"], roughness)
    set_input(bsdf, ["Metallic"], metallic)

    if emission is not None:
        set_input(bsdf, ["Emission Color", "Emission"], (emission[0], emission[1], emission[2], 1.0))
        set_input(bsdf, ["Emission Strength"], emission_strength)

    if detail_uv_scale:
        attach_detail_map(material, detail_uv_scale, detail_path)
    return material


def attach_detail_map(material, uv_scale, detail_path):
    """Multiply the base colour by a grayscale detail texture.

    Silently no-ops when the texture is absent, so callers should generate the
    map before building materials rather than relying on this to report it.
    """
    if not detail_path or not os.path.exists(detail_path):
        return

    try:
        image = bpy.data.images.load(detail_path, check_existing=False)
    except RuntimeError:
        return

    nodes = material.node_tree.nodes
    links = material.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if bsdf is None:
        return

    texcoord = nodes.new("ShaderNodeTexCoord")
    texcoord.location = (-820, -60)
    mapping = nodes.new("ShaderNodeMapping")
    mapping.location = (-640, -60)
    mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    tex = nodes.new("ShaderNodeTexImage")
    tex.location = (-440, -60)
    tex.image = image
    tex.interpolation = "Linear"
    tex.extension = "REPEAT"
    multiply = nodes.new("ShaderNodeMixRGB")
    multiply.location = (-240, 40)
    multiply.blend_type = "MULTIPLY"
    multiply.inputs["Fac"].default_value = 1.0
    multiply.inputs["Color2"].default_value = (1.0, 1.0, 1.0, 1.0)

    links.new(texcoord.outputs["UV"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    links.new(tex.outputs["Color"], multiply.inputs["Color1"])
    links.new(multiply.outputs["Color"], bsdf.inputs["Base Color"])


def write_detail_texture(path, width=256, height=256):
    """A tileable grayscale mottle that modulates rather than darkens colour.

    Values sit just under 1.0 on purpose: the map multiplies the base colour, so
    a mean of 0.5 would halve the brightness of every material that uses it.
    """
    image = bpy.data.images.new("detail", width=width, height=height, alpha=False)
    pixels = [0.0] * (width * height * 4)
    for y in range(height):
        for x in range(width):
            u = x / width * math.tau
            v = y / height * math.tau
            value = (
                0.90
                + 0.06 * math.sin(u * 3.0) * math.cos(v * 2.0)
                + 0.04 * math.sin(u * 7.0 + 1.1) * math.cos(v * 5.0)
                + 0.03 * math.sin(u * 13.0 + 2.3)
            )
            index = (y * width + x) * 4
            pixels[index] = value
            pixels[index + 1] = value
            pixels[index + 2] = value
            pixels[index + 3] = 1.0

    image.pixels.foreach_set(pixels)
    image.filepath_raw = path
    image.file_format = "PNG"
    image.save()


# --- primitives -------------------------------------------------------------


def add_bevel(obj, width=0.02, segments=2):
    modifier = obj.modifiers.new(name="Bevel", type="BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"
    return modifier


def shade_smooth(obj, smooth=True):
    for polygon in obj.data.polygons:
        polygon.use_smooth = smooth


def box(name, location, scale, material, rotation=(0.0, 0.0, 0.0), bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material is not None:
        obj.data.materials.append(material)
    if bevel:
        add_bevel(obj, bevel)
    return obj


def sphere(name, location, scale, material, segments=12, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=1.0, location=location
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material is not None:
        obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def cylinder(name, location, radius, depth, material, rotation=(0.0, 0.0, 0.0),
             vertices=10, bevel=0.015):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=location, rotation=rotation
    )
    obj = bpy.context.object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    if bevel:
        add_bevel(obj, bevel)
    shade_smooth(obj)
    return obj


def cone(name, location, radius, depth, material, rotation=(0.0, 0.0, 0.0), vertices=8):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=radius, radius2=0.0, depth=depth,
        location=location, rotation=rotation,
    )
    obj = bpy.context.object
    obj.name = name
    if material is not None:
        obj.data.materials.append(material)
    shade_smooth(obj)
    return obj


def limb_segment(name, start, end, radius, material, vertices=8):
    """A strut spanning two points, used for arms, legs and straps."""
    start_v = Vector(start)
    end_v = Vector(end)
    delta = end_v - start_v
    length = delta.length
    if length < 1e-5:
        return None
    midpoint = (start_v + end_v) * 0.5
    direction = delta.normalized()

    obj = cylinder(name, midpoint, radius, length, material,
                   vertices=vertices, bevel=radius * 0.4)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    return obj


# --- export -----------------------------------------------------------------


def count_triangles():
    """Base-mesh triangle count; modifiers are applied at export, so this is a floor."""
    total = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.data.calc_loop_triangles()
            total += len(obj.data.loop_triangles)
    return total


def export_model(output_dir, name):
    """Write <name>.gltf + <name>.bin. Returns (triangles, bytes on disk)."""
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            obj.select_set(True)
    bpy.context.view_layer.objects.active = bpy.context.scene.objects[0]

    filepath = os.path.join(output_dir, "%s.gltf" % name)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLTF_SEPARATE",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )

    total = 0
    for suffix in (".gltf", ".bin"):
        candidate = filepath.replace(".gltf", suffix)
        if os.path.exists(candidate):
            total += os.path.getsize(candidate)
    return count_triangles(), total


def human_bytes(num_bytes):
    return "%.1f KB" % (num_bytes / 1024.0)


def join_parts(name, parts):
    """Merge a prop's parts into one mesh so a placement costs a single draw call.

    Prop scenery is instanced 55-220 times per region, which rules out a
    multi-mesh hierarchy per placement. Joining keeps material slots intact,
    and the glTF exporter splits those slots back into primitives on load.

    Parts still parented to something, or with no geometry, are skipped, and a
    join that would fail returns None rather than leaving a partial prop.
    """
    bpy.ops.object.select_all(action="DESELECT")
    joinable = []
    for part in parts:
        if part is None or part.type != "MESH":
            continue
        if part.parent is not None:
            part.parent = None
        part.select_set(True)
        joinable.append(part)

    if not joinable:
        return None

    bpy.context.view_layer.objects.active = joinable[0]
    if len(joinable) > 1:
        bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    # Join keeps the active object's modifiers, so a bevel authored on one stem
    # would silently bevel every sphere in the prop at export -- an eight-fold
    # triangle count. Modifiers are a per-part authoring detail, so drop them.
    merged.modifiers.clear()
    merged.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return merged


def bake_grounding(parts, name="prop"):
    """Join a prop's parts and park its base on z=0, centred on the origin.

    Baking the offset here means the registry does not recompute a bounding box
    for each of a region's instances; instances drop in at scale 1.
    """
    merged = join_parts(name, parts)
    if merged is None:
        return None

    bpy.ops.object.select_all(action="DESELECT")
    merged.select_set(True)
    bpy.context.view_layer.objects.active = merged
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    corners = [merged.matrix_world @ Vector(corner) for corner in merged.bound_box]
    shift = Vector((
        (min(c.x for c in corners) + max(c.x for c in corners)) * -0.5,
        -min(c.z for c in corners),
        (min(c.y for c in corners) + max(c.y for c in corners)) * -0.5,
    ))
    merged.location += shift
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    return merged
