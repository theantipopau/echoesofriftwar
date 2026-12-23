"""Parametric scenery-prop generator for Echoes of the Riftwar.

Replaces the flat PNG vegetation billboards the regions were scattered with.
Every prop is one joined mesh, because scenery is instanced 55-220 times per
region and a multi-mesh hierarchy per placement is not affordable.

    node scripts/blender.mjs --background --python scripts/blender/generate_props.py -- --apply

The set is derived from what the regions actually place, not from a wish list.
Counting the vegetation arrays in src/systems/world/RegionEnvironments.ts and the
scatter tiers in WorldManager.createDimensionalVegetation gives:

    bush        ~50% of scatter, 110/region in forest, 12 authored
    tree        ~30% of scatter,  66/region in forest, 17 authored
    fallen_log  ~20% of scatter,  44/region in forest,  2 authored
    grass        0 placements

`grass` has no authored placement anywhere, so it keeps the billboard path
rather than being modelled speculatively. Each covered kind gets two variants so
a forest of 110 bushes does not read as 110 copies of one object.

Follows the conventions in blender_kit.py: stands on z = 0, faces -Y, bakes
colour into the material, and carries no `tint`.
"""

import math
import os
import random
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blender_kit import (  # noqa: E402
    bake_grounding,
    box,
    cone,
    count_triangles,
    cylinder,
    export_model,
    human_bytes,
    limb_segment,
    log,
    make_material,
    reset_scene,
    script_project_root,
    sphere,
    wants_apply,
    write_detail_texture,
)

APPLY = wants_apply()
PROJECT_ROOT = script_project_root()
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "props")
DETAIL_PATH = os.path.join(OUTPUT_DIR, "prop_detail.png")

# Placements per region, measured from RegionEnvironments.ts and the scatter
# tiers in WorldManager. Logged so the choice of set stays auditable.
PLACEMENT_COUNTS = {
    "bush": {"scatter_per_region": "~110 (50% of the scatter tier)", "authored": 12},
    "tree": {"scatter_per_region": "~66 (30% of the scatter tier)", "authored": 17},
    "fallen_log": {"scatter_per_region": "~44 (20% of the scatter tier)", "authored": 2},
    "grass": {"scatter_per_region": "0", "authored": 0},
}

# Palettes are per-biome-tempered rather than per-region, so one set of models
# serves all four regions the way the single billboard texture pair did.
FOLIAGE = {
    "bright": (0.19, 0.34, 0.15),
    "deep": (0.13, 0.26, 0.13),
    "olive": (0.22, 0.30, 0.14),
    "dry": (0.29, 0.29, 0.16),
}
BARK = (0.20, 0.14, 0.09)
BARK_PALE = (0.28, 0.22, 0.15)
BARK_DEAD = (0.24, 0.21, 0.17)
WOOD_END = (0.38, 0.30, 0.20)
MOSS = (0.18, 0.28, 0.13)


def foliage_material(name, color, detail_path):
    return make_material(name, color, roughness=0.86,
                         detail_uv_scale=2.4, detail_path=detail_path)


def bark_material(name, color, detail_path, roughness=0.9):
    return make_material(name, color, roughness=roughness,
                         detail_uv_scale=3.0, detail_path=detail_path)


def build_bush(name, seed, mats, sprawl):
    """A shrub built from overlapping canopy blobs over short woody stems.

    `sprawl` widens the footprint and flattens the profile, which is what
    separates variant B from A at a glance.
    """
    rng = random.Random(seed)
    parts = []
    height = 1.55 if sprawl else 1.15
    width = 1.95 if sprawl else 1.35

    # Stems first so the canopy overlaps them and hides the joint.
    stem_count = 4 if sprawl else 3
    for index in range(stem_count):
        angle = (math.tau / stem_count) * index + rng.uniform(-0.3, 0.3)
        reach = width * rng.uniform(0.16, 0.3)
        base = (math.cos(angle) * reach, 0.0, math.sin(angle) * reach)
        top = (base[0] * 1.5, height * 0.42, base[2] * 1.5)
        parts.append(limb_segment("%s_stem_%d" % (name, index), base, top,
                                  0.045, mats["bark"], vertices=6))

    # Canopy: a few squashed spheres, wider than tall, sunk onto the stems.
    blob_count = 6 if sprawl else 5
    for index in range(blob_count):
        angle = (math.tau / blob_count) * index + rng.uniform(-0.25, 0.25)
        radius = width * rng.uniform(0.2, 0.31)
        if sprawl:
            location = (math.cos(angle) * width * 0.26, height * rng.uniform(0.32, 0.62),
                        math.sin(angle) * width * 0.26)
            scale = (radius * 1.35, radius * 0.72, radius * 1.35)
        else:
            location = (math.cos(angle) * width * 0.2, height * rng.uniform(0.5, 0.78),
                        math.sin(angle) * width * 0.2)
            scale = (radius, radius * 0.92, radius)
        parts.append(sphere("%s_leaf_%d" % (name, index), location, scale,
                            mats["foliage"], segments=8, rings=5))

    # A low skirt of foliage hides the stem bases so the prop reads as rooted.
    for index in range(3):
        angle = (math.tau / 3) * index + 0.4
        radius = width * 0.24
        parts.append(sphere("%s_skirt_%d" % (name, index),
                            (math.cos(angle) * width * 0.3, height * 0.16,
                             math.sin(angle) * width * 0.3),
                            (radius * 1.2, radius * 0.6, radius * 1.2),
                            mats["foliage_dark"], segments=7, rings=4))
    return parts


def build_tree(name, seed, mats, narrow):
    """A trunk with a branch armature under a stacked canopy.

    `narrow` trades canopy width for height so the two variants differ in
    silhouette, not just in scale.
    """
    rng = random.Random(seed)
    parts = []
    trunk_h = 3.1 if narrow else 2.4
    canopy_r = 1.5 if narrow else 2.1

    parts.append(cone("%s_trunk" % name, (0.0, trunk_h * 0.5, 0.0),
                      0.30, trunk_h, mats["bark"], vertices=8))

    # Root flare, so the trunk meets the ground instead of being planted in it.
    parts.append(cone("%s_flare" % name, (0.0, 0.16, 0.0),
                      0.46, 0.34, mats["bark"], vertices=8))

    branch_count = 4
    for index in range(branch_count):
        angle = (math.tau / branch_count) * index + rng.uniform(-0.2, 0.2)
        start = (0.0, trunk_h * rng.uniform(0.62, 0.86), 0.0)
        reach = canopy_r * rng.uniform(0.45, 0.68)
        end = (math.cos(angle) * reach, trunk_h + reach * 0.55, math.sin(angle) * reach)
        parts.append(limb_segment("%s_branch_%d" % (name, index), start, end,
                                  0.075, mats["bark"], vertices=6))

    # Canopy layers: a wide low mass, then a smaller cap, which is what gives a
    # tree its read from below rather than a single ball.
    parts.append(sphere("%s_canopy_low" % name, (0.0, trunk_h + canopy_r * 0.42, 0.0),
                        (canopy_r, canopy_r * 0.66, canopy_r),
                        mats["foliage"], segments=9, rings=6))
    parts.append(sphere("%s_canopy_mid" % name,
                        (canopy_r * 0.22, trunk_h + canopy_r * 0.78, -canopy_r * 0.16),
                        (canopy_r * 0.74, canopy_r * 0.56, canopy_r * 0.74),
                        mats["foliage_bright"], segments=8, rings=5))
    parts.append(sphere("%s_canopy_top" % name,
                        (-canopy_r * 0.18, trunk_h + canopy_r * 1.16, canopy_r * 0.14),
                        (canopy_r * 0.5, canopy_r * 0.42, canopy_r * 0.5),
                        mats["foliage"], segments=7, rings=4))

    # Bark ridges, and moss on the shaded side.
    for index in range(3):
        angle = (math.tau / 3) * index + 0.7
        parts.append(limb_segment("%s_ridge_%d" % (name, index),
                                  (math.cos(angle) * 0.24, 0.1, math.sin(angle) * 0.24),
                                  (math.cos(angle) * 0.19, trunk_h * 0.9, math.sin(angle) * 0.19),
                                  0.05, mats["bark_pale"], vertices=5))
    parts.append(sphere("%s_moss" % name, (canopy_r * 0.5, trunk_h * 0.2, canopy_r * 0.42),
                        (0.3, 0.22, 0.26), mats["moss"], segments=6, rings=4))
    return parts


def build_fallen_log(name, seed, mats, hollow):
    """A downed trunk lying along X, with sawn ends, bark ridges and stubs.

    `hollow` opens one end, which is the detail that makes a log read as a log
    when the camera is down at ground level.
    """
    rng = random.Random(seed)
    parts = []
    length = 2.9
    radius = 0.34

    # Three stacked segments with slight bends read as one bent trunk rather
    # than a single extruded cylinder.
    for index, (x_offset, z_offset, tilt) in enumerate(
            ((-length * 0.34, 0.0, 0.0), (0.0, 0.05, 0.05), (length * 0.34, 0.0, -0.04))):
        parts.append(cylinder("%s_seg_%d" % (name, index),
                              (x_offset, radius * 0.94, z_offset), radius,
                              length * 0.4, mats["bark"], vertices=9,
                              rotation=(0.0, 0.0, tilt)))

    # Sawn ends, lighter than the bark, so the log has visible termination.
    for index, x_end in enumerate((-length * 0.52, length * 0.52)):
        parts.append(cylinder("%s_end_%d" % (name, index), (x_end, radius * 0.94, 0.0),
                              radius * 0.93, 0.05, mats["wood_end"], vertices=9,
                              rotation=(0.0, math.pi / 2, 0.0)))

    if hollow:
        parts.append(cylinder("%s_hollow" % name, (length * 0.47, radius * 0.94, 0.0),
                              radius * 0.52, 0.09, mats["hollow"], vertices=8,
                              rotation=(0.0, math.pi / 2, 0.0)))

    # Broken branch stubs.
    for index in range(3):
        x = (index - 1) * length * 0.26
        side = -1 if index % 2 == 0 else 1
        parts.append(cone("%s_stub_%d" % (name, index),
                          (x, radius * 0.9, side * radius * 0.7),
                          0.085, 0.42, mats["bark_dead"], vertices=6,
                          rotation=(side * 0.9, 0.0, rng.uniform(-0.2, 0.2))))

    # Moss along the top, and a couple of bark ridges.
    for index in range(4):
        x = (index - 1.5) * length * 0.2
        parts.append(sphere("%s_moss_%d" % (name, index), (x, radius * 1.72, 0.0),
                            (0.26, 0.1, 0.24), mats["moss"], segments=6, rings=4))
    for index in range(3):
        angle = (math.tau / 3) * index + 0.3
        parts.append(limb_segment("%s_ridge_%d" % (name, index),
                                  (-length * 0.3, radius * 0.94 + math.cos(angle) * radius * 0.92,
                                   math.sin(angle) * radius * 0.92),
                                  (length * 0.3, radius * 0.94 + math.cos(angle) * radius * 0.86,
                                   math.sin(angle) * radius * 0.86),
                                  0.045, mats["bark_pale"], vertices=5))
    return parts


def materials_for(kind, variant, detail_path):
    """Palette per kind and variant; `grass` has none because it is not built."""
    if kind == "bush":
        base = FOLIAGE["olive"] if variant == "a" else FOLIAGE["deep"]
        return {
            "foliage": foliage_material("bush_%s_leaf" % variant, base, detail_path),
            "foliage_dark": foliage_material("bush_%s_shade" % variant,
                                             FOLIAGE["deep"], detail_path),
            "bark": bark_material("bush_%s_stem" % variant, BARK, detail_path),
        }
    if kind == "tree":
        base = FOLIAGE["bright"] if variant == "a" else FOLIAGE["olive"]
        return {
            "foliage": foliage_material("tree_%s_leaf" % variant, base, detail_path),
            "foliage_bright": foliage_material("tree_%s_leaf_hi" % variant,
                                               FOLIAGE["bright"], detail_path),
            "bark": bark_material("tree_%s_bark" % variant, BARK, detail_path),
            "bark_pale": bark_material("tree_%s_ridge" % variant, BARK_PALE, detail_path),
            "moss": foliage_material("tree_%s_moss" % variant, MOSS, detail_path),
        }
    return {
        "bark": bark_material("log_bark", BARK, detail_path),
        "bark_pale": bark_material("log_ridge", BARK_PALE, detail_path),
        "bark_dead": bark_material("log_stub", BARK_DEAD, detail_path),
        "wood_end": make_material("log_end", WOOD_END, roughness=0.82,
                                  detail_uv_scale=2.0, detail_path=detail_path),
        "hollow": make_material("log_hollow", (0.06, 0.05, 0.04), roughness=0.95),
        "moss": foliage_material("log_moss", MOSS, detail_path),
    }


# (kind, variant, builder, kwargs) — the delivered set.
PROPS = [
    ("bush", "a", build_bush, {"sprawl": False}),
    ("bush", "b", build_bush, {"sprawl": True}),
    ("tree", "a", build_tree, {"narrow": False}),
    ("tree", "b", build_tree, {"narrow": True}),
    ("fallen_log", "a", build_fallen_log, {"hollow": False}),
    ("fallen_log", "b", build_fallen_log, {"hollow": True}),
]


def main():
    log("")
    log("Blender %s | scenery prop generator" % bpy.app.version_string)
    log("  mode  : %s" % ("APPLY" if APPLY else "DRY RUN"))
    log("  output: %s" % os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/"))
    log("")
    for kind, counts in PLACEMENT_COUNTS.items():
        log("  %-11s %-34s authored %d" % (kind, counts["scatter_per_region"], counts["authored"]))
    log("")

    reset_scene()
    if APPLY:
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        write_detail_texture(DETAIL_PATH)

    results = []
    for index, (kind, variant, builder, kwargs) in enumerate(PROPS):
        name = "%s_%s" % (kind, variant)
        mats = materials_for(kind, variant, DETAIL_PATH)
        parts = builder(name, 1000 + index, mats, **kwargs)
        merged = bake_grounding(parts, name)
        if merged is None:
            log("  SKIP %-16s builder produced no geometry" % name)
            continue

        if APPLY:
            triangles, size = export_model(OUTPUT_DIR, name)
            results.append((name, triangles, size))
            log("  wrote %-16s %5d tris  %8s  (1 draw call)" % (
                name, triangles, human_bytes(size)))
        else:
            triangles = count_triangles()
            results.append((name, triangles, 0))
            log("  build %-16s %5d tris  (dry run)" % (name, triangles))

        # Clear the prop so the next one starts from an empty scene.
        bpy.ops.object.select_all(action="SELECT")
        bpy.ops.object.delete(use_global=False)

    log("")
    log("%d props, %d triangles total" % (len(results), sum(r[1] for r in results)))
    covered = {r[0].rsplit("_", 1)[0] for r in results}
    uncovered = [k for k, c in PLACEMENT_COUNTS.items()
                 if (c["scatter_per_region"] != "0" or c["authored"]) and k not in covered]
    if uncovered:
        log("WARNING: placed kinds with no model: %s" % uncovered)
    log("kinds left on the billboard fallback: %s" % (
        [k for k in covered if k not in {r[0].rsplit("_", 1)[0] for r in results}] or "none"))

    if APPLY:
        log("Wrote %d models to %s" % (
            len(results), os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/")))
    else:
        log("Dry run only. Re-run with --apply to write the models.")
    log("")


if __name__ == "__main__":
    main()
