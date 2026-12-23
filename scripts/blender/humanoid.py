'''Parametric humanoid rig and gear library.

Shared by generate_npcs.py and generate_player.py so a fix to the humanoid
construction or the gear vocabulary lands in one place.

A character is described by a cfg dict (height, girth, shoulders, palette
indices) plus an archetype dict (gear, girth, shoulders, leg) exactly as the
roster in generate_npcs.py records its 26 NPCs. build_character() turns that
pair into meshes; callers only choose names, colours and the gear list.
'''

import math

from blender_kit import (
    box,
    clear_scene_objects,
    cone,
    cylinder,
    limb_segment,
    make_material,
    sphere,
)

# --- palettes ---------------------------------------------------------------
# Deliberately varied: neighbouring NPCs in the same region never share a
# primary, so a crowd reads as individuals rather than one recoloured mesh.

SKIN = (
    (0.86, 0.68, 0.55), (0.78, 0.58, 0.44), (0.68, 0.47, 0.33),
    (0.55, 0.36, 0.25), (0.42, 0.27, 0.19), (0.30, 0.19, 0.14),
)

CLOTH = (
    (0.32, 0.36, 0.44), (0.46, 0.30, 0.26), (0.26, 0.38, 0.33),
    (0.54, 0.46, 0.30), (0.30, 0.26, 0.42), (0.58, 0.50, 0.40),
    (0.22, 0.30, 0.44), (0.48, 0.38, 0.22), (0.36, 0.40, 0.34),
    (0.52, 0.24, 0.28), (0.24, 0.34, 0.50), (0.44, 0.30, 0.36),
)

LEATHER = (0.34, 0.22, 0.14), (0.26, 0.18, 0.12)
STEEL = (0.58, 0.60, 0.64)
BRASS = (0.68, 0.54, 0.24)
RIFT = (0.52, 0.26, 0.78)

# --- body -------------------------------------------------------------------


def rig(cfg, archetype):
    """Resolve one NPC's skeleton anchors. All values derive from height."""
    height = cfg["height"]
    girth = cfg.get("girth", archetype["girth"])
    shoulders = cfg.get("shoulders", archetype["shoulders"])
    leg_ratio = archetype["leg"]

    hip_z = height * leg_ratio
    knee_z = height * leg_ratio * 0.52
    waist_z = height * (leg_ratio + 0.12)
    chest_z = height * (leg_ratio + 0.24)
    shoulder_z = height * (leg_ratio + 0.30)
    neck_z = height * (leg_ratio + 0.33)
    head_z = height * (leg_ratio + 0.40)

    return dict(
        h=height,
        girth=girth,
        shoulder_w=height * 0.115 * shoulders,
        hip_w=height * 0.082 * girth,
        waist_w=height * 0.072 * girth,
        limb_r=height * 0.028 * girth,
        # 1.0 is the neutral A-pose every NPC uses; the player opens it up.
        arm_spread=cfg.get("arm_spread", 1.0),
        hip_z=hip_z, knee_z=knee_z, waist_z=waist_z, chest_z=chest_z,
        shoulder_z=shoulder_z, neck_z=neck_z, head_z=head_z,
        head_r=height * 0.062,
        robe=("robe" in archetype["gear"]),
    )


def build_body(name, rig_cfg, mats):
    skin, cloth, trim, leather, metal = (
        mats["skin"], mats["cloth"], mats["trim"], mats["leather"], mats["metal"],
    )
    h = rig_cfg["h"]
    r = rig_cfg["limb_r"]
    side = 1

    if not rig_cfg["robe"]:
        for s in (-1, 1):
            tag = "l" if s < 0 else "r"
            hip = (s * rig_cfg["hip_w"], 0.0, rig_cfg["hip_z"])
            knee = (s * rig_cfg["hip_w"] * 1.02, 0.01, rig_cfg["knee_z"])
            ankle = (s * rig_cfg["hip_w"] * 1.04, 0.0, h * 0.045)
            limb_segment("%s_thigh_%s" % (name, tag), hip, knee, r * 1.15, cloth)
            limb_segment("%s_shin_%s" % (name, tag), knee, ankle, r * 0.95, cloth)
            box("%s_boot_%s" % (name, tag),
                (s * rig_cfg["hip_w"] * 1.04, -h * 0.028, h * 0.028),
                (r * 2.3, h * 0.115, h * 0.056), leather, bevel=0.012)
    else:
        # A robe replaces the legs with one tapered skirt: the single biggest
        # silhouette break between robed and hatted archetypes.
        cone("%s_robe_skirt" % name, (0.0, 0.0, rig_cfg["hip_z"] * 0.62),
             rig_cfg["hip_w"] * 1.5, rig_cfg["hip_z"] * 1.24, cloth, vertices=10)

    box("%s_pelvis" % name, (0.0, 0.0, rig_cfg["hip_z"] + h * 0.02),
        (rig_cfg["hip_w"] * 2.05, rig_cfg["hip_w"] * 1.3, h * 0.07), cloth, bevel=0.02)

    # Torso tapers from hips to chest, then widens again at the shoulders.
    box("%s_waist" % name, (0.0, 0.0, rig_cfg["waist_z"]),
        (rig_cfg["waist_w"] * 2, rig_cfg["waist_w"] * 1.25, h * 0.10), cloth, bevel=0.03)
    box("%s_chest" % name, (0.0, 0.0, rig_cfg["chest_z"]),
        (rig_cfg["shoulder_w"] * 1.62, rig_cfg["waist_w"] * 1.35, h * 0.14), cloth, bevel=0.035)
    box("%s_shoulders" % name, (0.0, 0.0, rig_cfg["shoulder_z"]),
        (rig_cfg["shoulder_w"] * 1.92, rig_cfg["waist_w"] * 1.3, h * 0.05), cloth, bevel=0.03)

    cylinder("%s_neck" % name, (0.0, 0.0, rig_cfg["neck_z"]),
             rig_cfg["head_r"] * 0.42, h * 0.05, skin, vertices=8)

    head_r = rig_cfg["head_r"]
    sphere("%s_head" % name, (0.0, 0.0, rig_cfg["head_z"]),
           (head_r * 0.92, head_r, head_r * 1.12), skin, segments=14, rings=10)
    box("%s_nose" % name, (0.0, -head_r * 0.94, rig_cfg["head_z"] + head_r * 0.02),
        (head_r * 0.2, head_r * 0.24, head_r * 0.22), skin, bevel=0.004)

    # Arms hang in a relaxed A-pose so the silhouette stays readable top-down.
    spread = rig_cfg["arm_spread"]
    for s in (-1, 1):
        tag = "l" if s < 0 else "r"
        shoulder = (s * rig_cfg["shoulder_w"] * 0.94, 0.0, rig_cfg["shoulder_z"])
        elbow = (s * rig_cfg["shoulder_w"] * 1.16 * spread, -h * 0.012, rig_cfg["shoulder_z"] - h * 0.115)
        wrist = (s * rig_cfg["shoulder_w"] * 1.26 * spread, -h * 0.02, rig_cfg["shoulder_z"] - h * 0.225)
        limb_segment("%s_upperarm_%s" % (name, tag), shoulder, elbow, r, cloth)
        limb_segment("%s_forearm_%s" % (name, tag), elbow, wrist, r * 0.9, cloth)
        box("%s_hand_%s" % (name, tag), (wrist[0], wrist[1], wrist[2] - h * 0.018),
            (r * 1.7, r * 1.4, h * 0.032), skin, bevel=0.006)
    return side


# --- gear -------------------------------------------------------------------
# Each entry takes the rig anchors and adds one silhouette-defining piece.


def gear_helm(name, r, m, cfg):
    box("%s_helm" % name, (0.0, 0.0, r["head_z"] + r["head_r"] * 0.72),
        (r["head_r"] * 2.0, r["head_r"] * 2.1, r["head_r"] * 1.5), m["metal"], bevel=0.02)
    box("%s_helm_nasal" % name, (0.0, -r["head_r"] * 1.0, r["head_z"] + r["head_r"] * 0.15),
        (r["head_r"] * 0.18, r["head_r"] * 0.3, r["head_r"] * 0.9), m["metal"], bevel=0.004)


def gear_great_helm(name, r, m, cfg):
    gear_helm(name, r, m, cfg)
    box("%s_helm_crest" % name, (0.0, 0.02, r["head_z"] + r["head_r"] * 1.75),
        (r["head_r"] * 0.2, r["head_r"] * 2.0, r["head_r"] * 0.7), m["trim"], bevel=0.006)


def gear_hood(name, r, m, cfg):
    sphere("%s_hood" % name, (0.0, r["head_r"] * 0.18, r["head_z"] + r["head_r"] * 0.12),
           (r["head_r"] * 1.28, r["head_r"] * 1.4, r["head_r"] * 1.3), m["cloth"],
           segments=14, rings=10)
    box("%s_hood_cowl" % name, (0.0, r["head_r"] * 0.9, r["head_z"] - r["head_r"] * 0.75),
        (r["head_r"] * 1.9, r["head_r"] * 0.9, r["head_r"] * 0.7), m["cloth"], bevel=0.03)


def gear_brim_hat(name, r, m, cfg):
    cylinder("%s_hat_brim" % name, (0.0, 0.0, r["head_z"] + r["head_r"] * 1.05),
             r["head_r"] * 1.95, r["head_r"] * 0.16, m["leather"], vertices=12, bevel=0.006)
    cone("%s_hat_crown" % name, (0.0, 0.0, r["head_z"] + r["head_r"] * 1.42),
         r["head_r"] * 0.95, r["head_r"] * 0.8, m["cloth"], vertices=10)


def gear_pauldrons(name, r, m, cfg):
    for s in (-1, 1):
        sphere("%s_pauldron_%s" % (name, "l" if s < 0 else "r"),
               (s * r["shoulder_w"] * 1.0, 0.0, r["shoulder_z"] + r["h"] * 0.008),
               (r["h"] * 0.048, r["h"] * 0.052, r["h"] * 0.036), m["metal"],
               segments=10, rings=7)


def gear_breastplate(name, r, m, cfg):
    box("%s_breastplate" % name, (0.0, -r["waist_w"] * 0.72, r["chest_z"] + r["h"] * 0.01),
        (r["shoulder_w"] * 1.5, r["h"] * 0.05, r["h"] * 0.125), m["metal"], bevel=0.02)


def gear_mail_skirt(name, r, m, cfg):
    cone("%s_mail_skirt" % name, (0.0, 0.0, r["hip_z"] - r["h"] * 0.045),
         r["hip_w"] * 1.62, r["h"] * 0.15, m["metal"], vertices=10)


def gear_cape(name, r, m, cfg):
    box("%s_cape" % name, (0.0, r["waist_w"] * 0.95, r["chest_z"] - r["h"] * 0.03),
        (r["shoulder_w"] * 1.95, r["h"] * 0.022, r["h"] * 0.36), m["cloth"],
        rotation=(0.06, 0.0, 0.0), bevel=0.02)


def gear_heavy_cape(name, r, m, cfg):
    box("%s_heavy_cape" % name, (0.0, r["waist_w"] * 1.1, r["hip_z"] - r["h"] * 0.04),
        (r["shoulder_w"] * 2.15, r["h"] * 0.03, r["h"] * 0.52), m["trim"],
        rotation=(0.09, 0.0, 0.0), bevel=0.025)


def gear_short_cloak(name, r, m, cfg):
    box("%s_short_cloak" % name, (0.0, r["waist_w"] * 0.85, r["chest_z"] - r["h"] * 0.01),
        (r["shoulder_w"] * 1.8, r["h"] * 0.018, r["h"] * 0.17), m["trim"],
        rotation=(0.05, 0.0, 0.0), bevel=0.015)


def gear_robe(name, r, m, cfg):
    box("%s_robe_body" % name, (0.0, 0.0, r["chest_z"] - r["h"] * 0.01),
        (r["shoulder_w"] * 1.5, r["waist_w"] * 1.5, r["h"] * 0.24), m["cloth"], bevel=0.035)


def gear_officer_coat(name, r, m, cfg):
    box("%s_coat" % name, (0.0, 0.0, r["hip_z"] + r["h"] * 0.03),
        (r["shoulder_w"] * 1.7, r["waist_w"] * 1.55, r["h"] * 0.24), m["trim"], bevel=0.03)


def gear_work_coat(name, r, m, cfg):
    box("%s_work_coat" % name, (0.0, 0.0, r["hip_z"] + r["h"] * 0.02),
        (r["shoulder_w"] * 1.68, r["waist_w"] * 1.5, r["h"] * 0.2), m["trim"], bevel=0.03)


def gear_relay_coat(name, r, m, cfg):
    box("%s_relay_coat" % name, (0.0, 0.0, r["chest_z"] - r["h"] * 0.02),
        (r["shoulder_w"] * 1.6, r["waist_w"] * 1.4, r["h"] * 0.2), m["trim"], bevel=0.03)


def gear_belt(name, r, m, cfg):
    box("%s_belt" % name, (0.0, 0.0, r["waist_z"] - r["h"] * 0.045),
        (r["waist_w"] * 2.12, r["waist_w"] * 1.42, r["h"] * 0.032), m["leather"], bevel=0.006)
    box("%s_buckle" % name, (0.0, -r["waist_w"] * 0.74, r["waist_z"] - r["h"] * 0.045),
        (r["h"] * 0.026, r["h"] * 0.01, r["h"] * 0.026), m["metal"], bevel=0.004)


def gear_tool_belt(name, r, m, cfg):
    gear_belt(name, r, m, cfg)
    for i, s in enumerate((-1, 0, 1)):
        box("%s_tool_%d" % (name, i), (s * r["waist_w"] * 0.8, -r["waist_w"] * 0.8,
                                        r["waist_z"] - r["h"] * 0.075),
            (r["h"] * 0.016, r["h"] * 0.016, r["h"] * 0.05), m["metal"], bevel=0.004)


def gear_sash(name, r, m, cfg):
    box("%s_sash" % name, (0.0, -r["waist_w"] * 0.7, r["chest_z"] - r["h"] * 0.04),
        (r["h"] * 0.07, r["h"] * 0.02, r["h"] * 0.2), m["trim"],
        rotation=(0.0, 0.28, 0.0), bevel=0.006)


def gear_stole(name, r, m, cfg):
    box("%s_stole" % name, (0.0, -r["waist_w"] * 0.78, r["chest_z"] + r["h"] * 0.005),
        (r["h"] * 0.055, r["h"] * 0.014, r["h"] * 0.26), m["trim"],
        rotation=(0.0, 0.12, 0.0), bevel=0.006)


def gear_chest_strap(name, r, m, cfg):
    box("%s_chest_strap" % name, (0.0, -r["waist_w"] * 0.72, r["chest_z"] + r["h"] * 0.01),
        (r["h"] * 0.055, r["h"] * 0.016, r["h"] * 0.2), m["leather"],
        rotation=(0.0, 0.5, 0.0), bevel=0.006)


def gear_apron(name, r, m, cfg):
    box("%s_apron" % name, (0.0, -r["waist_w"] * 0.82, r["hip_z"] + r["h"] * 0.01),
        (r["waist_w"] * 1.7, r["h"] * 0.014, r["h"] * 0.24), m["leather"], bevel=0.01)


def gear_satchel(name, r, m, cfg):
    box("%s_satchel" % name, (r["hip_w"] * 1.25, -r["h"] * 0.01, r["hip_z"] - r["h"] * 0.02),
        (r["h"] * 0.075, r["h"] * 0.045, r["h"] * 0.06), m["leather"], bevel=0.012)


def gear_pack(name, r, m, cfg):
    box("%s_pack" % name, (0.0, r["waist_w"] * 1.15, r["chest_z"] - r["h"] * 0.03),
        (r["shoulder_w"] * 1.25, r["h"] * 0.085, r["h"] * 0.19), m["leather"], bevel=0.025)
    box("%s_pack_bedroll" % name, (0.0, r["waist_w"] * 1.15, r["chest_z"] + r["h"] * 0.08),
        (r["shoulder_w"] * 1.1, r["h"] * 0.06, r["h"] * 0.05), m["trim"],
        rotation=(0.0, 0.0, math.radians(90)), bevel=0.02)


def gear_quiver(name, r, m, cfg):
    cylinder("%s_quiver" % name, (-r["hip_w"] * 0.95, r["waist_w"] * 0.95, r["chest_z"] - r["h"] * 0.04),
             r["h"] * 0.033, r["h"] * 0.19, m["leather"],
             rotation=(0.22, 0.0, -0.26), vertices=8)
    for i in range(3):
        cylinder("%s_arrow_%d" % (name, i),
                 (-r["hip_w"] * 0.95 + (i - 1) * r["h"] * 0.012,
                  r["waist_w"] * 0.95, r["chest_z"] + r["h"] * 0.075),
                 r["h"] * 0.004, r["h"] * 0.06, m["metal"],
                 rotation=(0.22, 0.0, -0.26), vertices=5, bevel=0.0)


def gear_staff(name, r, m, cfg):
    cylinder("%s_staff" % name, (r["shoulder_w"] * 1.42, r["h"] * 0.01, r["h"] * 0.52),
             r["h"] * 0.011, r["h"] * 1.04, m["leather"], vertices=8, bevel=0.0)
    sphere("%s_staff_head" % name, (r["shoulder_w"] * 1.42, r["h"] * 0.01, r["h"] * 1.05),
           (r["h"] * 0.028, r["h"] * 0.028, r["h"] * 0.034), m["glow"],
           segments=10, rings=7)


def gear_spear(name, r, m, cfg):
    cylinder("%s_spear_shaft" % name, (r["shoulder_w"] * 1.5, r["h"] * 0.02, r["h"] * 0.62),
             r["h"] * 0.010, r["h"] * 1.4, m["leather"], vertices=8, bevel=0.0)
    cone("%s_spear_tip" % name, (r["shoulder_w"] * 1.5, r["h"] * 0.02, r["h"] * 1.39),
         r["h"] * 0.021, r["h"] * 0.12, m["metal"], vertices=8)


def gear_sword(name, r, m, cfg):
    box("%s_sword_blade" % name, (r["shoulder_w"] * 1.34, -r["h"] * 0.02, r["hip_z"] - r["h"] * 0.02),
        (r["h"] * 0.022, r["h"] * 0.09, r["h"] * 0.012), m["metal"], bevel=0.003)
    box("%s_sword_guard" % name, (r["shoulder_w"] * 1.34, -r["h"] * 0.02, r["hip_z"] + r["h"] * 0.008),
        (r["h"] * 0.05, r["h"] * 0.012, r["h"] * 0.014), m["leather"], bevel=0.003)


def gear_axe(name, r, m, cfg):
    cylinder("%s_axe_haft" % name, (r["shoulder_w"] * 1.44, r["h"] * 0.02, r["h"] * 0.56),
             r["h"] * 0.013, r["h"] * 0.86, m["leather"], vertices=8, bevel=0.0)
    box("%s_axe_head" % name, (r["shoulder_w"] * 1.44, r["h"] * 0.02, r["h"] * 0.96),
        (r["h"] * 0.018, r["h"] * 0.1, r["h"] * 0.09), m["metal"], bevel=0.012)


def gear_shield(name, r, m, cfg):
    box("%s_shield" % name, (-r["shoulder_w"] * 1.42, -r["h"] * 0.045, r["hip_z"] + r["h"] * 0.03),
        (r["h"] * 0.018, r["h"] * 0.11, r["h"] * 0.17), m["trim"], bevel=0.02)
    box("%s_shield_rim" % name, (-r["shoulder_w"] * 1.44, -r["h"] * 0.045, r["hip_z"] + r["h"] * 0.03),
        (r["h"] * 0.012, r["h"] * 0.13, r["h"] * 0.19), m["metal"], bevel=0.02)


def gear_short_bow(name, r, m, cfg):
    limb_segment("%s_bow" % name, (r["shoulder_w"] * 1.5, r["h"] * 0.02, r["h"] * 0.22),
                 (r["shoulder_w"] * 1.5, r["h"] * 0.02, r["h"] * 0.78),
                 r["h"] * 0.010, m["leather"], vertices=6)


def gear_beads(name, r, m, cfg):
    for i in range(7):
        angle = math.tau * i / 7.0
        sphere("%s_bead_%d" % (name, i),
               (math.sin(angle) * r["head_r"] * 0.8,
                -r["head_r"] * 0.5 + math.cos(angle) * r["head_r"] * 0.2,
                r["head_z"] - r["head_r"] * 0.95),
               (r["h"] * 0.009, r["h"] * 0.009, r["h"] * 0.009), m["metal"],
               segments=6, rings=4)


def gear_beard(name, r, m, cfg):
    cone("%s_beard" % name, (0.0, -r["head_r"] * 0.7, r["head_z"] - r["head_r"] * 1.05),
         r["head_r"] * 0.5, r["head_r"] * 1.1, m["trim"], vertices=8)


def gear_goggles(name, r, m, cfg):
    for s in (-1, 1):
        cylinder("%s_goggle_%s" % (name, "l" if s < 0 else "r"),
                 (s * r["head_r"] * 0.42, -r["head_r"] * 0.86, r["head_z"] + r["head_r"] * 0.72),
                 r["head_r"] * 0.24, r["h"] * 0.012, m["glow"],
                 rotation=(math.radians(90), 0.0, 0.0), vertices=8, bevel=0.0)
    box("%s_goggle_strap" % name, (0.0, 0.0, r["head_z"] + r["head_r"] * 0.74),
        (r["head_r"] * 1.9, r["head_r"] * 1.9, r["h"] * 0.012), m["leather"], bevel=0.0)


def gear_lantern(name, r, m, cfg):
    box("%s_lantern" % name, (r["hip_w"] * 1.3, -r["h"] * 0.02, r["hip_z"] - r["h"] * 0.05),
        (r["h"] * 0.032, r["h"] * 0.032, r["h"] * 0.042), m["glow"], bevel=0.006)
    box("%s_lantern_hook" % name, (r["hip_w"] * 1.3, -r["h"] * 0.02, r["hip_z"] - r["h"] * 0.005),
        (r["h"] * 0.006, r["h"] * 0.006, r["h"] * 0.03), m["metal"], bevel=0.0)


def gear_horn(name, r, m, cfg):
    cone("%s_horn" % name, (r["shoulder_w"] * 1.3, r["h"] * 0.03, r["hip_z"] - r["h"] * 0.06),
         r["h"] * 0.026, r["h"] * 0.17, m["leather"],
         rotation=(math.radians(72), 0.0, 0.0), vertices=8)


def gear_book(name, r, m, cfg):
    box("%s_book" % name, (r["hip_w"] * 1.18, -r["h"] * 0.03, r["hip_z"] - r["h"] * 0.01),
        (r["h"] * 0.055, r["h"] * 0.02, r["h"] * 0.075), m["trim"], bevel=0.004)


def gear_signal_flags(name, r, m, cfg):
    cylinder("%s_flag_pole" % name, (-r["hip_w"] * 1.15, r["waist_w"] * 0.9, r["chest_z"] - r["h"] * 0.02),
             r["h"] * 0.009, r["h"] * 0.3, m["leather"], vertices=6, bevel=0.0)
    for i, s in enumerate((-1, 1)):
        box("%s_flag_%d" % (name, i),
            (-r["hip_w"] * 1.15 + s * r["h"] * 0.035, r["waist_w"] * 0.9,
             r["chest_z"] + r["h"] * 0.08),
            (r["h"] * 0.045, r["h"] * 0.006, r["h"] * 0.035), m["trim"], bevel=0.0)


GEAR_FUNCTIONS = {name[len("gear_"):]: fn for name, fn in list(globals().items())
                  if name.startswith("gear_") and callable(fn)}


# --- assembly ---------------------------------------------------------------


def build_character(name, mats, cfg, archetype, extra_gear=None):
    """Build one humanoid. extra_gear adds caller-owned pieces to the vocabulary
    so a generator can keep a signature look without widening this module."""
    clear_scene_objects()
    rig_cfg = rig(cfg, archetype)
    build_body(name, rig_cfg, mats)
    available = dict(GEAR_FUNCTIONS)
    available.update(extra_gear or {})
    for piece in archetype["gear"]:
        fn = available.get(piece)
        if fn is None:
            raise KeyError("unknown gear piece %r for %s" % (piece, name))
        fn(name, rig_cfg, mats, cfg)
    return rig_cfg

