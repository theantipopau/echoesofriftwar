"""Protagonist player model for Echoes of the Riftwar.

The player is the one character on screen constantly and at the closest camera
distance, so this is not an NPC archetype with a new palette. The silhouette is
authored here: taller and leaner than any villager, broader through the
shoulders, a longer-legged stance, and a set of signature pieces no NPC wears —
a split travelling cloak, a rift circlet, a single asymmetric rune pauldron and
a glowing pendant.

    node scripts/blender.mjs --background --python scripts/blender/generate_player.py -- --apply

Reuses the humanoid rig and gear vocabulary in humanoid.py, adding only the
player-specific pieces, so a fix to the shared construction lands in one place.

The body deliberately carries NO weapon: the player's sword, attack arc and
movement pulse are primitive meshes in Player3D driven by combat state, and a
baked blade would render as a second weapon.
"""

import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blender_kit import (  # noqa: E402
    box,
    cone,
    count_triangles,
    cylinder,
    export_model,
    human_bytes,
    log,
    make_material,
    reset_scene,
    script_project_root,
    sphere,
    wants_apply,
    write_detail_texture,
)
from humanoid import SKIN, STEEL, build_character  # noqa: E402

APPLY = wants_apply()
PROJECT_ROOT = script_project_root()
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "player")

MODEL_NAME = "Riftwarden"
DETAIL = "Player_ClothDetail.png"
DETAIL_PATH = os.path.join(OUTPUT_DIR, DETAIL)

# Player-only palette. Deliberately not drawn from the NPC cloth set: the
# protagonist is the one figure the player never has to identify from a nameplate.
VOYAGER_CLOTH = (0.13, 0.17, 0.26)      # deep storm blue
VOYAGER_TRIM = (0.86, 0.72, 0.38)       # warm gold
VOYAGER_LEATHER = (0.20, 0.13, 0.09)
RIFT_GLOW = (0.44, 0.72, 0.98)          # cold rift light, unlike the warm lanterns


# --- player-specific gear ---------------------------------------------------
# Each piece is named so it can be listed in PLAYER_ARCHETYPE["gear"].


def gear_split_cloak(name, r, m, cfg):
    """A long travelling cloak, split into two tails so it reads while walking."""
    z = r["chest_z"] - r["h"] * 0.04
    box("%s_cloak_upper" % name, (0.0, r["waist_w"] * 1.05, z),
        (r["shoulder_w"] * 2.05, r["h"] * 0.026, r["h"] * 0.3), m["trim"],
        rotation=(0.07, 0.0, 0.0), bevel=0.02)
    for s in (-1, 1):
        box("%s_cloak_tail_%s" % (name, "l" if s < 0 else "r"),
            (s * r["shoulder_w"] * 0.46, r["waist_w"] * 1.18, z - r["h"] * 0.24),
            (r["shoulder_w"] * 1.0, r["h"] * 0.022, r["h"] * 0.3), m["trim"],
            rotation=(0.11, 0.0, s * 0.05), bevel=0.018)
    # Collar standing up behind the neck.
    box("%s_cloak_collar" % name, (0.0, r["waist_w"] * 0.5, r["shoulder_z"] + r["h"] * 0.035),
        (r["head_r"] * 1.9, r["h"] * 0.02, r["h"] * 0.06), m["trim"], bevel=0.015)


def gear_rune_pauldron(name, r, m, cfg):
    """One oversized rune-etched pauldron. Asymmetry is the signature read."""
    side = 1
    sphere("%s_rune_pauldron" % name,
           (side * r["shoulder_w"] * 1.02, 0.0, r["shoulder_z"] + r["h"] * 0.02),
           (r["h"] * 0.062, r["h"] * 0.066, r["h"] * 0.048), m["metal"],
           segments=12, rings=8)
    for i in range(3):
        box("%s_rune_notch_%d" % (name, i),
            (side * r["shoulder_w"] * 1.02, -r["h"] * 0.03 + i * r["h"] * 0.026,
             r["shoulder_z"] + r["h"] * 0.062),
            (r["h"] * 0.05, r["h"] * 0.008, r["h"] * 0.006), m["glow"], bevel=0.0)
    # Spiked crest, the highest point of the silhouette.
    cone("%s_pauldron_crest" % name,
         (side * r["shoulder_w"] * 1.04, r["h"] * 0.01, r["shoulder_z"] + r["h"] * 0.085),
         r["h"] * 0.018, r["h"] * 0.075, m["metal"],
         rotation=(0.0, side * math.radians(14), 0.0), vertices=6)


def gear_rift_circlet(name, r, m, cfg):
    """A thin band with a floating rift shard, instead of a helmet."""
    cylinder("%s_circlet" % name, (0.0, 0.0, r["head_z"] + r["head_r"] * 0.78),
             r["head_r"] * 1.02, r["h"] * 0.012, m["metal"],
             vertices=14, bevel=0.0)
    cone("%s_circlet_shard" % name,
         (0.0, -r["head_r"] * 0.95, r["head_z"] + r["head_r"] * 0.95),
         r["head_r"] * 0.2, r["head_r"] * 0.85, m["glow"],
         rotation=(math.radians(-90), 0.0, 0.0), vertices=6)


def gear_rift_pendant(name, r, m, cfg):
    box("%s_pendant_chain" % name, (0.0, -r["waist_w"] * 0.78, r["chest_z"] + r["h"] * 0.005),
        (r["h"] * 0.008, r["h"] * 0.006, r["h"] * 0.1), m["metal"], bevel=0.0)
    box("%s_pendant" % name, (0.0, -r["waist_w"] * 0.86, r["chest_z"] - r["h"] * 0.045),
        (r["h"] * 0.026, r["h"] * 0.014, r["h"] * 0.038), m["glow"], bevel=0.005)


def gear_vambraces(name, r, m, cfg):
    """Bracers on the forearms, breaking up the arm silhouette."""
    for s in (-1, 1):
        box("%s_vambrace_%s" % (name, "l" if s < 0 else "r"),
            (s * r["shoulder_w"] * 1.21 * r["arm_spread"],
             -r["h"] * 0.016,
             r["shoulder_z"] - r["h"] * 0.175),
            (r["h"] * 0.05, r["h"] * 0.05, r["h"] * 0.075), m["metal"],
            rotation=(0.0, 0.0, s * math.radians(6)), bevel=0.012)


def gear_greaves(name, r, m, cfg):
    """Shin plates that make leg motion legible during the stride cycle."""
    for s in (-1, 1):
        box("%s_greave_%s" % (name, "l" if s < 0 else "r"),
            (s * r["hip_w"] * 1.02, -r["h"] * 0.012, r["knee_z"] - r["h"] * 0.03),
            (r["h"] * 0.062, r["h"] * 0.06, r["h"] * 0.13), m["metal"],
            rotation=(0.0, 0.0, s * math.radians(3)), bevel=0.012)


def gear_tassets(name, r, m, cfg):
    """Hanging belt plates, the second-lowest point of the silhouette."""
    box("%s_tasset_belt" % name, (0.0, 0.0, r["waist_z"] - r["h"] * 0.04),
        (r["waist_w"] * 2.1, r["waist_w"] * 1.45, r["h"] * 0.028), m["leather"], bevel=0.006)
    for i in range(3):
        box("%s_tasset_%d" % (name, i),
            ((i - 1) * r["waist_w"] * 0.72, -r["waist_w"] * 0.72,
             r["waist_z"] - r["h"] * 0.1),
            (r["h"] * 0.05, r["h"] * 0.014, r["h"] * 0.11), m["metal"], bevel=0.008)
    box("%s_tasset_buckle" % name, (0.0, -r["waist_w"] * 0.78, r["waist_z"] - r["h"] * 0.04),
        (r["h"] * 0.03, r["h"] * 0.012, r["h"] * 0.03), m["glow"], bevel=0.004)


PLAYER_GEAR = {
    "split_cloak": gear_split_cloak,
    "rune_pauldron": gear_rune_pauldron,
    "rift_circlet": gear_rift_circlet,
    "rift_pendant": gear_rift_pendant,
    "vambraces": gear_vambraces,
    "greaves": gear_greaves,
    "tassets": gear_tassets,
}

# Deliberately unlike any NPC archetype: broad, long-legged, no robe, and the
# only silhouette in the game carrying a one-sided shoulder piece.
PLAYER_ARCHETYPE = dict(
    gear=("split_cloak", "rune_pauldron", "rift_circlet", "rift_pendant",
          "vambraces", "greaves", "tassets"),
    girth=0.94,
    shoulders=1.30,
    leg=0.545,
)

PLAYER_CFG = dict(
    id=MODEL_NAME,
    height=1.86,
    girth=0.95,
    shoulders=1.30,
    arm_spread=1.18,
    skin=1,
    cloth=0,
    trim=0,
    metal=STEEL,
)


def materials_for(cfg):
    return {
        "skin": make_material("%s_skin" % cfg["id"], SKIN[cfg["skin"]],
                              roughness=0.76, detail_uv_scale=5.0, detail_path=DETAIL_PATH),
        "cloth": make_material("%s_cloth" % cfg["id"], VOYAGER_CLOTH,
                               roughness=0.9, detail_uv_scale=7.0, detail_path=DETAIL_PATH),
        "trim": make_material("%s_cloak" % cfg["id"], VOYAGER_TRIM,
                              roughness=0.78, detail_uv_scale=8.0, detail_path=DETAIL_PATH),
        "leather": make_material("%s_leather" % cfg["id"], VOYAGER_LEATHER,
                                 roughness=0.7, detail_uv_scale=9.0, detail_path=DETAIL_PATH),
        "metal": make_material("%s_metal" % cfg["id"], STEEL, roughness=0.3, metallic=0.9),
        "glow": make_material("%s_rift" % cfg["id"], RIFT_GLOW, roughness=0.2,
                              emission=RIFT_GLOW, emission_strength=3.0),
    }


def main():
    log("")
    log("Blender %s | player generator" % bpy.app.version_string)
    log("  mode  : %s" % ("APPLY" if APPLY else "DRY RUN"))
    log("  output: %s" % os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/"))
    log("  model : %s  h=%.2f  shoulders=%.2f  arm_spread=%.2f" % (
        MODEL_NAME, PLAYER_CFG["height"], PLAYER_CFG["shoulders"], PLAYER_CFG["arm_spread"]))
    log("")

    reset_scene()
    if APPLY:
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        write_detail_texture(DETAIL_PATH)

    mats = materials_for(PLAYER_CFG)
    rig_cfg = build_character(MODEL_NAME, mats, PLAYER_CFG, PLAYER_ARCHETYPE, PLAYER_GEAR)

    # Every NPC shares this neutral A-pose; confirm the player does not.
    log("  gear   : %s" % ", ".join(PLAYER_ARCHETYPE["gear"]))
    log("  height : %.2f m   shoulder span %.2f m   arm spread x%.2f" % (
        rig_cfg["h"], rig_cfg["shoulder_w"] * 2, rig_cfg["arm_spread"]))
    log("  robe   : %s" % rig_cfg["robe"])

    if APPLY:
        triangles, size = export_model(OUTPUT_DIR, MODEL_NAME)
        log("  wrote %-14s %5d tris  %8s" % (MODEL_NAME, triangles, human_bytes(size)))
    else:
        log("  build %-14s %5d tris  (dry run)" % (MODEL_NAME, count_triangles()))

    log("")
    log("No weapon is baked: Player3D drives a primitive sword from combat state.")
    if APPLY:
        log("Wrote %s to %s" % (
            MODEL_NAME, os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/")))
    else:
        log("Dry run only. Re-run with --apply to write the model.")
    log("")


if __name__ == "__main__":
    main()
