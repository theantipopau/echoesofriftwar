'''Procedural creature generator for Echoes of the Riftwar.

Builds low-poly stylised creatures from primitives and exports each as a
glTF 2.0 model into public/models/creatures/.

Run through the launcher:

    node scripts/blender.mjs --background --python scripts/blender/generate_creatures.py -- --apply

Without --apply the script only reports what it would write.

Shared Blender plumbing lives in blender_kit.py; see that module for the
authoring conventions every generator here follows.
'''

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blender_kit import (  # noqa: E402
    add_bevel,
    box,
    clear_scene_objects,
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
    shade_smooth,
    sphere,
    wants_apply,
    write_detail_texture,
)

APPLY = wants_apply()
PROJECT_ROOT = script_project_root()
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "creatures")

# Shared grayscale detail map, multiplied by each creature's base colour so
# hides read as fur/scale rather than flat plastic.
HIDE_DETAIL = "Creature_HideDetail.png"
HIDE_DETAIL_PATH = os.path.join(OUTPUT_DIR, HIDE_DETAIL)

# --- creature builders ------------------------------------------------------


def build_quadruped(name, body, eye, cfg):
    """A four-legged beast built from a shared skeleton of primitives."""
    clear_scene_objects()

    length = cfg["length"]
    height = cfg["leg_height"]
    width = cfg["width"]
    body_z = height + cfg["body_radius"] * 0.9

    # Torso: a tapered chain of segments reads better than one flat box.
    sphere("%s_chest" % name, (0.0, -length * 0.18, body_z),
           (width, length * 0.34, cfg["body_radius"]), body)
    sphere("%s_abdomen" % name, (0.0, length * 0.22, body_z - cfg["body_radius"] * 0.12),
           (width * 0.86, length * 0.32, cfg["body_radius"] * 0.92), body)

    # Neck and head, angled forward and slightly down.
    neck_angle = math.radians(cfg["neck_angle"])
    neck_len = cfg["neck_length"]
    neck_mid = (0.0, -length * 0.42 - math.cos(neck_angle) * neck_len * 0.5,
                body_z + math.sin(neck_angle) * neck_len * 0.5)
    cylinder("%s_neck" % name, neck_mid, width * 0.42, neck_len, body,
             rotation=(neck_angle, 0.0, 0.0), vertices=8)

    head_z = body_z + math.sin(neck_angle) * neck_len
    head_y = -length * 0.42 - math.cos(neck_angle) * neck_len
    sphere("%s_skull" % name, (0.0, head_y, head_z),
           (width * 0.52, cfg["skull_length"] * 0.5, cfg["skull_length"] * 0.46), body)
    box("%s_snout" % name, (0.0, head_y - cfg["skull_length"] * 0.5, head_z - cfg["snout_drop"]),
        (width * 0.34, cfg["snout_length"], cfg["snout_length"] * 0.42), body, bevel=0.015)
    box("%s_jaw" % name, (0.0, head_y - cfg["skull_length"] * 0.32, head_z - cfg["snout_drop"] - 0.03),
        (width * 0.3, cfg["snout_length"] * 0.8, 0.035), eye, bevel=0.008)

    for side in (-1, 1):
        sphere("%s_eye_%s" % (name, "l" if side < 0 else "r"),
               (side * width * 0.32, head_y - cfg["skull_length"] * 0.18, head_z + 0.03),
               (0.045, 0.055, 0.045), eye, segments=8, rings=6)
        cone("%s_ear_%s" % (name, "l" if side < 0 else "r"),
             (side * width * 0.3, head_y + cfg["skull_length"] * 0.12, head_z + cfg["skull_length"] * 0.42),
             cfg["ear_size"], cfg["ear_size"] * 2.0, body,
             rotation=(0.0, side * math.radians(18.0), 0.0), vertices=6)

    # Legs: upper and lower segments with a paw at the ground.
    for side in (-1, 1):
        for index, (ly, lz) in enumerate((
            (-length * 0.30, body_z),
            (length * 0.24, body_z - cfg["body_radius"] * 0.1),
        )):
            tag = "%s%s" % ("f" if index == 0 else "b", "l" if side < 0 else "r")
            hip = (side * width * 0.82, ly, lz)
            cylinder("%s_upperleg_%s" % (name, tag), hip, cfg["leg_radius"], cfg["thigh"], body,
                     vertices=8)
            knee = (side * width * 0.86, ly + 0.02, cfg["knee_height"])
            cylinder("%s_lowerleg_%s" % (name, tag), knee, cfg["leg_radius"] * 0.8, height, body,
                     vertices=8)
            box("%s_paw_%s" % (name, tag), (side * width * 0.86, ly - 0.05, 0.045),
                (cfg["paw_width"], cfg["paw_length"], 0.09), body, bevel=0.012)

    # Tail: a tapering chain of cones sweeping up and back.
    tail_segments = cfg["tail_segments"]
    for i in range(tail_segments):
        t = i / max(1, tail_segments - 1)
        radius = cfg["tail_base"] * (1.0 - 0.75 * t)
        y = length * 0.50 + cfg["tail_length"] * t * 0.7
        z = body_z + math.sin(t * cfg["tail_arc"]) * cfg["tail_length"] * 0.35
        cone("%s_tail_%d" % (name, i), (0.0, y, z), radius, cfg["tail_length"] * 0.55, body,
             rotation=(math.radians(120.0 - t * 30.0), 0.0, 0.0), vertices=6)

    # Dorsal ridge, the main silhouette difference between the variants.
    for i in range(cfg["spikes"]):
        t = i / max(1, cfg["spikes"] - 1)
        y = -length * 0.30 + length * 0.72 * t
        z = body_z + cfg["body_radius"] * 0.86
        spike_h = cfg["spike_height"] * (0.55 + 0.45 * math.sin(t * math.pi))
        cone("%s_spike_%d" % (name, i), (0.0, y, z + spike_h * 0.35), spike_h * 0.22, spike_h,
             eye if cfg["spike_glows"] else body, vertices=5)


def build_spider(name, body, eye, cfg):
    """A low, wide arachnid with eight jointed legs."""
    clear_scene_objects()

    lift = cfg["body_height"]
    sphere("%s_abdomen" % name, (0.0, cfg["abdomen_offset"], lift + 0.04),
           (cfg["abdomen_radius"], cfg["abdomen_radius"] * 1.25, cfg["abdomen_radius"] * 0.92), body)
    sphere("%s_thorax" % name, (0.0, -cfg["thorax_offset"], lift),
           (cfg["thorax_radius"], cfg["thorax_radius"], cfg["thorax_radius"] * 0.8), body)

    # Fangs
    for side in (-1, 1):
        cone("%s_fang_%s" % (name, "l" if side < 0 else "r"),
             (side * cfg["thorax_radius"] * 0.45, -cfg["thorax_offset"] - cfg["thorax_radius"] * 0.7,
              lift - 0.02),
             cfg["fang_size"], cfg["fang_size"] * 2.2, eye,
             rotation=(math.radians(200.0), 0.0, 0.0), vertices=6)

    # Eye cluster
    for i in range(cfg["eye_count"]):
        angle = (i / cfg["eye_count"]) * math.tau
        radius = cfg["thorax_radius"] * 0.62
        sphere("%s_eye_%d" % (name, i),
               (math.cos(angle) * radius, -cfg["thorax_offset"] - cfg["thorax_radius"] * 0.78,
                lift + 0.06 + (i % 2) * 0.03),
               (0.028, 0.028, 0.028), eye, segments=6, rings=4)

    # Eight legs: femur angled up and out, tibia angled down to the ground.
    for i in range(cfg["leg_count"]):
        side = -1 if i % 2 == 0 else 1
        pair = i // 2
        base_angle = math.radians(cfg["leg_spread"] * (0.45 + 0.55 * pair / 3.0))
        yaw = base_angle * side * (1 if pair < 2 else -1)
        reach = cfg["leg_reach"] * (1.0 - 0.12 * pair)

        hip = (side * cfg["thorax_radius"] * 0.75, -cfg["thorax_offset"] + pair * cfg["thorax_radius"] * 0.75,
               lift)
        knee = (hip[0] + math.sin(yaw) * reach * 0.55,
                hip[1] - math.cos(yaw) * reach * 0.55,
                lift + cfg["knee_lift"])
        foot = (knee[0] + math.sin(yaw) * reach * 0.75,
                knee[1] - math.cos(yaw) * reach * 0.75,
                0.03)

        limb_segment("%s_femur_%d" % (name, i), hip, knee, cfg["leg_radius"], body)
        limb_segment("%s_tibia_%d" % (name, i), knee, foot, cfg["leg_radius"] * 0.72, body)


def build_golem(name, body, eye, cfg):
    """A towering bipedal Rift construct."""
    clear_scene_objects()

    leg_h = cfg["leg_height"]
    torso_z = leg_h + cfg["torso_height"] * 0.5

    box("%s_hips" % name, (0.0, 0.0, leg_h), (cfg["width"] * 1.15, cfg["depth"] * 0.9, 0.22), body)
    box("%s_torso" % name, (0.0, 0.0, torso_z),
        (cfg["width"], cfg["depth"], cfg["torso_height"]), body, bevel=0.04)
    box("%s_chest_crystal" % name, (0.0, -cfg["depth"] * 0.5, torso_z + cfg["torso_height"] * 0.12),
        (cfg["crystal_size"], cfg["crystal_size"] * 0.5, cfg["crystal_size"] * 1.4), eye, bevel=0.01)

    # Shoulder pauldrons
    for side in (-1, 1):
        box("%s_pauldron_%s" % (name, "l" if side < 0 else "r"),
            (side * cfg["width"] * 0.78, 0.0, torso_z + cfg["torso_height"] * 0.34),
            (cfg["pauldron_size"], cfg["pauldron_size"] * 1.1, cfg["pauldron_size"] * 0.7),
            body, rotation=(0.0, side * math.radians(12.0), 0.0), bevel=0.03)

    # Arms reach below the hips, giving a heavy silhouette.
    arm_z = torso_z + cfg["torso_height"] * 0.3
    for side in (-1, 1):
        shoulder = (side * cfg["width"] * 0.85, 0.0, arm_z)
        hand = (side * cfg["width"] * 0.95, -cfg["depth"] * 0.15, leg_h * 0.42)
        limb_segment("%s_upperarm_%s" % (name, "l" if side < 0 else "r"), shoulder,
                      ((shoulder[0] + hand[0]) / 2, 0.0, (shoulder[2] + hand[2]) / 2 + 0.1),
                      cfg["arm_radius"], body)
        limb_segment("%s_forearm_%s" % (name, "l" if side < 0 else "r"),
                      ((shoulder[0] + hand[0]) / 2, 0.0, (shoulder[2] + hand[2]) / 2 + 0.1),
                      hand, cfg["arm_radius"] * 0.85, body)
        box("%s_fist_%s" % (name, "l" if side < 0 else "r"), hand,
            (cfg["arm_radius"] * 2.1, cfg["arm_radius"] * 2.1, cfg["arm_radius"] * 2.1), body)

    # Head, sunk between the shoulders.
    head_z = torso_z + cfg["torso_height"] * 0.5 + cfg["head_size"] * 0.55
    box("%s_skull" % name, (0.0, -cfg["depth"] * 0.12, head_z),
        (cfg["head_size"], cfg["head_size"] * 0.9, cfg["head_size"] * 0.95), body, bevel=0.02)
    box("%s_visor" % name, (0.0, -cfg["depth"] * 0.12 - cfg["head_size"] * 0.5, head_z),
        (cfg["head_size"] * 0.8, cfg["head_size"] * 0.3, cfg["head_size"] * 0.16), eye, bevel=0.005)

    # Legs
    for side in (-1, 1):
        hip = (side * cfg["width"] * 0.55, 0.0, leg_h)
        foot = (side * cfg["width"] * 0.6, 0.0, 0.12)
        limb_segment("%s_thigh_%s" % (name, "l" if side < 0 else "r"), hip,
                      (hip[0], hip[1], leg_h * 0.5), cfg["leg_radius"], body)
        limb_segment("%s_shin_%s" % (name, "l" if side < 0 else "r"),
                      (hip[0], hip[1], leg_h * 0.5), foot, cfg["leg_radius"] * 0.85, body)
        box("%s_foot_%s" % (name, "l" if side < 0 else "r"),
            (foot[0], foot[1] - cfg["foot_length"] * 0.3, 0.06),
            (cfg["leg_radius"] * 2.2, cfg["foot_length"], 0.12), body, bevel=0.015)

    # Floating shards orbiting the torso, the clearest "Rift" signal.
    for i in range(cfg["shard_count"]):
        angle = (i / cfg["shard_count"]) * math.tau
        radius = cfg["shard_orbit"]
        box("%s_shard_%d" % (name, i),
            (math.cos(angle) * radius, math.sin(angle) * radius * 0.6,
             torso_z + math.sin(angle * 1.7) * cfg["shard_orbit"] * 0.35),
            (0.09, 0.05, 0.22), eye,
            rotation=(angle * 0.6, angle, 0.0), bevel=0.005)



# --- creature definitions ---------------------------------------------------

RIFT_VIOLET = (0.48, 0.22, 0.66)
RIFT_BRIGHT = (0.72, 0.40, 0.95)
SICKLY_GREEN = (0.34, 0.46, 0.28)
SICKLY_BRIGHT = (0.62, 0.86, 0.40)
SPIDER_CHITIN = (0.25, 0.22, 0.28)
SPIDER_GLOW = (0.80, 0.26, 0.42)
SIEGE_PLATE = (0.40, 0.37, 0.43)
SIEGE_GLOW = (1.0, 0.62, 0.22)
GUARDIAN_STONE = (0.42, 0.40, 0.46)
GUARDIAN_GLOW = (0.66, 0.34, 0.92)

HOUND = dict(
    length=1.05, leg_height=0.62, width=0.30, body_radius=0.20, neck_length=0.26,
    neck_angle=18.0, skull_length=0.24, snout_length=0.20, snout_drop=0.03,
    ear_size=0.05, leg_radius=0.045, thigh=0.22, knee_height=0.33,
    paw_width=0.09, paw_length=0.14, tail_base=0.07, tail_length=0.5,
    tail_segments=4, tail_arc=0.9, spikes=5, spike_height=0.14, spike_glows=True,
)

# WOLF and SIEGE_HOUND only override what differs from HOUND; the remaining
# eighteen keys are shared via the dict expansion below.
WOLF = dict(
    HOUND,
    length=1.15, leg_height=0.70, width=0.36, body_radius=0.25, neck_length=0.22,
    neck_angle=12.0, skull_length=0.28, snout_length=0.26, snout_drop=0.04,
    ear_size=0.055, leg_radius=0.055, thigh=0.26, knee_height=0.38,
    paw_width=0.11, paw_length=0.17, tail_base=0.085, tail_length=0.55,
    tail_arc=0.7, spikes=7, spike_height=0.11,
)

SIEGE_HOUND = dict(
    HOUND,
    length=1.25, leg_height=0.66, width=0.42, body_radius=0.28, neck_length=0.20,
    neck_angle=6.0, skull_length=0.30, snout_length=0.24, snout_drop=0.02,
    ear_size=0.04, leg_radius=0.065, thigh=0.28, knee_height=0.34,
    paw_width=0.13, paw_length=0.19, tail_base=0.09, tail_length=0.42,
    tail_segments=3, tail_arc=0.5, spikes=6, spike_height=0.20,
)

SPIDER = dict(
    body_height=0.34, abdomen_radius=0.26, thorax_radius=0.17, abdomen_offset=0.26,
    thorax_offset=0.12, fang_size=0.035, eye_count=8, leg_count=8, leg_spread=62.0,
    leg_reach=0.46, knee_lift=0.17, leg_radius=0.028,
)

GUARDIAN = dict(
    leg_height=1.05, torso_height=0.86, width=0.52, depth=0.34, head_size=0.30,
    pauldron_size=0.28, crystal_size=0.17, arm_radius=0.095, leg_radius=0.10,
    foot_length=0.30, shard_count=6, shard_orbit=0.72,
)

CREATURES = (
    dict(
        name="Rift_Hound", label="Rift Hound",
        build=build_quadruped, cfg=HOUND,
        body_color=RIFT_VIOLET, eye_color=RIFT_BRIGHT,
        roughness=0.62, detail=7.0,
    ),
    dict(
        name="Corrupted_Wolf", label="Corrupted Wolf",
        build=build_quadruped, cfg=WOLF,
        body_color=SICKLY_GREEN, eye_color=SICKLY_BRIGHT,
        roughness=0.85, detail=9.0,
    ),
    dict(
        name="Forest_Spider", label="Forest Spider",
        build=build_spider, cfg=SPIDER,
        body_color=SPIDER_CHITIN, eye_color=SPIDER_GLOW,
        roughness=0.45, detail=11.0,
    ),
    dict(
        name="Siege_Hound", label="Siege Hound",
        build=build_quadruped, cfg=SIEGE_HOUND,
        body_color=SIEGE_PLATE, eye_color=SIEGE_GLOW,
        roughness=0.35, detail=5.0,
    ),
    dict(
        name="Rift_Guardian", label="Rift Guardian",
        build=build_golem, cfg=GUARDIAN,
        body_color=GUARDIAN_STONE, eye_color=GUARDIAN_GLOW,
        roughness=0.72, detail=4.0,
    ),
)


# --- export -----------------------------------------------------------------


def main():
    log("")
    log("Blender %s | creature generator" % bpy.app.version_string)
    log("  mode  : %s" % ("APPLY" if APPLY else "DRY RUN"))
    log("  output: %s" % os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/"))
    log("")

    reset_scene()
    if APPLY:
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        write_detail_texture(HIDE_DETAIL_PATH)

    results = []
    for creature in CREATURES:
        body = make_material(
            "%s_body" % creature["name"], creature["body_color"],
            roughness=creature["roughness"], detail_uv_scale=creature["detail"],
            detail_path=HIDE_DETAIL_PATH,
        )
        eye = make_material(
            "%s_glow" % creature["name"], creature["eye_color"],
            roughness=0.3, emission=creature["eye_color"], emission_strength=3.2,
        )

        creature["build"](creature["name"], body, eye, creature["cfg"])

        if APPLY:
            triangles, size = export_model(OUTPUT_DIR, creature["name"])
            results.append((creature["label"], triangles, size))
            log("  wrote %-18s %6d tris  %8s" % (
                creature["name"], triangles, human_bytes(size)))
        else:
            triangles = count_triangles()
            results.append((creature["label"], triangles, 0))
            log("  build %-18s %6d tris  (not written, dry run)" % (
                creature["name"], triangles))

    total_tris = sum(r[1] for r in results)
    log("")
    log("%d creatures, %d triangles total" % (len(results), total_tris))
    if APPLY:
        log("Wrote %d models to %s" % (
            len(results), os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/")))
    else:
        log("Dry run only. Re-run with --apply to write the models.")
    log("")


if __name__ == "__main__":
    main()
