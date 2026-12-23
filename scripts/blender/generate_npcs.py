"""Parametric NPC generator for Echoes of the Riftwar.

Builds one humanoid per named NPC in src/data/content/npcs.json and exports each
as a glTF 2.0 model into public/models/npcs/, named after the NPC id so the
registry can resolve it directly.

    node scripts/blender.mjs --background --python scripts/blender/generate_npcs.py -- --apply

Why one model per NPC rather than one per archetype: the previous setup pointed
all 26 NPCs at four purchased outfit meshes and told them apart with a tint, so
a roadwarden and a merchant shared a silhouette. Here the archetype selects gear
and stance, and every NPC carries its own height, girth and shoulder values, so
no two named NPCs read as the same mesh.

Follows the conventions in blender_kit.py: stands on z = 0, faces -Y, bakes
colour into the material, and is registered without a `tint`.
"""

import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from blender_kit import (  # noqa: E402
    count_triangles,
    export_model,
    human_bytes,
    log,
    make_material,
    reset_scene,
    script_project_root,
    wants_apply,
    write_detail_texture,
)
from humanoid import BRASS, CLOTH, LEATHER, RIFT, SKIN, STEEL, build_character  # noqa: E402

APPLY = wants_apply()
PROJECT_ROOT = script_project_root()
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "npcs")

DETAIL = "Npc_ClothDetail.png"
DETAIL_PATH = os.path.join(OUTPUT_DIR, DETAIL)




# --- archetypes -------------------------------------------------------------
# `gear` drives the silhouette; `build` carries the body-mass defaults that
# individual NPCs then override.

ARCHETYPES = {
    "guard": dict(
        gear=("helm", "pauldrons", "breastplate", "mail_skirt", "shield", "spear"),
        girth=1.18, shoulders=1.16, leg=0.50,
    ),
    "roadwarden": dict(
        gear=("hood", "pauldrons", "mail_skirt", "shield", "spear"),
        girth=1.10, shoulders=1.10, leg=0.51,
    ),
    "captain": dict(
        gear=("great_helm", "pauldrons", "breastplate", "mail_skirt", "cape", "sword"),
        girth=1.16, shoulders=1.22, leg=0.52,
    ),
    "ranger": dict(
        gear=("hood", "quiver", "cape", "chest_strap", "short_bow"),
        girth=0.94, shoulders=1.00, leg=0.53,
    ),
    "scout": dict(
        gear=("chest_strap", "short_cloak", "satchel", "horn"),
        girth=0.90, shoulders=0.96, leg=0.54,
    ),
    "mage": dict(
        gear=("hood", "robe", "staff"),
        girth=0.92, shoulders=0.94, leg=0.44,
    ),
    "priest": dict(
        gear=("robe", "stole", "beads"),
        girth=1.06, shoulders=0.98, leg=0.45,
    ),
    "elder": dict(
        gear=("robe", "staff", "beard"),
        girth=1.10, shoulders=0.96, leg=0.42,
    ),
    "chronicler": dict(
        gear=("robe", "sash", "book"),
        girth=0.94, shoulders=0.95, leg=0.45,
    ),
    "merchant": dict(
        gear=("brim_hat", "apron", "satchel", "belt"),
        girth=1.14, shoulders=1.00, leg=0.47,
    ),
    "caravan": dict(
        gear=("brim_hat", "apron", "pack", "belt"),
        girth=1.10, shoulders=1.04, leg=0.48,
    ),
    "marshal": dict(
        gear=("officer_coat", "sash", "sword", "belt"),
        girth=1.06, shoulders=1.12, leg=0.52,
    ),
    "engineer": dict(
        gear=("work_coat", "tool_belt", "goggles", "lantern"),
        girth=1.02, shoulders=1.08, leg=0.50,
    ),
    "relay_scout": dict(
        gear=("hood", "signal_flags", "satchel", "short_cloak"),
        girth=0.92, shoulders=0.98, leg=0.53,
    ),
    "veteran": dict(
        gear=("great_helm", "pauldrons", "breastplate", "heavy_cape", "axe"),
        girth=1.30, shoulders=1.30, leg=0.50,
    ),
    "dispatcher": dict(
        gear=("hood", "short_cloak", "satchel", "belt"),
        girth=0.98, shoulders=1.02, leg=0.52,
    ),
    "signalmaster": dict(
        gear=("officer_coat", "relay_coat", "lantern", "belt"),
        girth=1.04, shoulders=1.10, leg=0.52,
    ),
}


# --- the roster -------------------------------------------------------------
# One entry per npcs.json id. height/girth/shoulders are authored, not random,
# so the models are reproducible and a named NPC keeps the same build forever.

NPCS = (
    dict(id="crydee_guard", name="Crydee Guard", archetype="guard",
         height=1.86, girth=1.16, shoulders=1.15, skin=2, cloth=6, trim=2, metal=STEEL),
    dict(id="larat_merchant", name="Larat Merchant", archetype="merchant",
         height=1.68, girth=1.16, shoulders=1.02, skin=1, cloth=7, trim=3, metal=BRASS),
    dict(id="apprentice_mage", name="Apprentice Mage", archetype="mage",
         height=1.62, girth=0.86, shoulders=0.90, skin=0, cloth=4, trim=1, metal=BRASS),
    dict(id="village_elder", name="Village Elder", archetype="elder",
         height=1.58, girth=1.12, shoulders=0.98, skin=3, cloth=5, trim=3, metal=BRASS),
    dict(id="beren_thal", name="Beren Thal", archetype="ranger",
         height=1.79, girth=0.95, shoulders=1.02, skin=1, cloth=2, trim=7, metal=STEEL),
    dict(id="elira_voss", name="Elira Voss", archetype="mage",
         height=1.74, girth=0.92, shoulders=0.94, skin=0, cloth=1, trim=4, metal=BRASS),
    dict(id="torvin_hale", name="Torvin Hale", archetype="merchant",
         height=1.76, girth=1.26, shoulders=1.16, skin=2, cloth=3, trim=6, metal=STEEL),
    dict(id="mara_kethryn", name="Mara Kethryn", archetype="merchant",
         height=1.70, girth=1.04, shoulders=0.98, skin=0, cloth=11, trim=8, metal=BRASS),
    dict(id="brother_caldus", name="Brother Caldus", archetype="priest",
         height=1.77, girth=1.08, shoulders=1.00, skin=1, cloth=5, trim=0, metal=BRASS),
    dict(id="lost_scout", name="Lost Scout", archetype="scout",
         height=1.66, girth=0.88, shoulders=0.94, skin=1, cloth=8, trim=2, metal=STEEL),
    dict(id="herbalist_myla", name="Herbalist Myla", archetype="herbalist",
         height=1.64, girth=0.96, shoulders=0.96, skin=0, cloth=2, trim=8, metal=BRASS),
    dict(id="captain_rennic", name="Captain Rennic Vale", archetype="captain",
         height=1.88, girth=1.18, shoulders=1.24, skin=2, cloth=0, trim=3, metal=STEEL),
    dict(id="scout_tavia", name="Scout Tavia Dorn", archetype="ranger",
         height=1.72, girth=0.90, shoulders=0.97, skin=0, cloth=2, trim=4, metal=STEEL),
    dict(id="camp_marshal_iona", name="Marshal Iona Vex", archetype="marshal",
         height=1.80, girth=1.08, shoulders=1.14, skin=4, cloth=0, trim=1, metal=BRASS),
    dict(id="relay_engineer_ves", name="Engineer Ves Marr", archetype="engineer",
         height=1.75, girth=1.04, shoulders=1.10, skin=1, cloth=3, trim=6, metal=STEEL),
    dict(id="roadwarden_hal", name="Roadwarden Hal Reeve", archetype="roadwarden",
         height=1.83, girth=1.12, shoulders=1.12, skin=3, cloth=0, trim=4, metal=STEEL),
    dict(id="quartermaster_sella", name="Quartermaster Sella Dorn", archetype="merchant",
         height=1.71, girth=1.00, shoulders=0.99, skin=0, cloth=6, trim=3, metal=BRASS),
    dict(id="roadwarden_serik", name="Roadwarden Serik Vale", archetype="roadwarden",
         height=1.78, girth=1.02, shoulders=1.04, skin=1, cloth=0, trim=7, metal=STEEL),
    dict(id="caravan_handler_lysa", name="Caravan Handler Lysa Marr", archetype="caravan",
         height=1.69, girth=1.08, shoulders=1.06, skin=0, cloth=7, trim=8, metal=BRASS),
    dict(id="relay_scout_miren", name="Relay Scout Miren Sahl", archetype="relay_scout",
         height=1.67, girth=0.90, shoulders=0.96, skin=0, cloth=4, trim=6, metal=STEEL),
    dict(id="veteran_kess", name="Veteran Kess Cormack", archetype="veteran",
         height=1.90, girth=1.32, shoulders=1.32, skin=5, cloth=9, trim=0, metal=STEEL),
    dict(id="merchant_aldric", name="Merchant Aldric Thorne", archetype="merchant",
         height=1.73, girth=1.18, shoulders=1.08, skin=2, cloth=3, trim=1, metal=BRASS),
    dict(id="dispatcher_galt", name="Dispatcher Galt Herek", archetype="dispatcher",
         height=1.74, girth=0.99, shoulders=1.03, skin=1, cloth=10, trim=5, metal=BRASS),
    dict(id="warden_thorne", name="Warden Thorne Kess", archetype="roadwarden",
         height=1.81, girth=1.06, shoulders=1.08, skin=2, cloth=6, trim=2, metal=STEEL),
    dict(id="chronicler_nara", name="Chronicler Nara Venn", archetype="chronicler",
         height=1.68, girth=0.95, shoulders=0.96, skin=0, cloth=1, trim=7, metal=BRASS),
    dict(id="signalmaster_oren", name="Signalmaster Oren Vale", archetype="signalmaster",
         height=1.76, girth=1.06, shoulders=1.12, skin=3, cloth=0, trim=5, metal=BRASS),
)

# Archetypes referenced by the roster but not shared with other generators.
ARCHETYPES["herbalist"] = dict(
    gear=("hood", "apron", "satchel", "quiver"),
    girth=0.96, shoulders=0.96, leg=0.50,
)



def materials_for(npc, archetype):
    glow = RIFT if archetype == "herbalist" else (0.85, 0.62, 0.28)
    return {
        "skin": make_material("%s_skin" % npc["id"], SKIN[npc["skin"]],
                              roughness=0.78, detail_uv_scale=5.0, detail_path=DETAIL_PATH),
        "cloth": make_material("%s_cloth" % npc["id"], CLOTH[npc["cloth"]],
                               roughness=0.88, detail_uv_scale=7.0, detail_path=DETAIL_PATH),
        "trim": make_material("%s_trim" % npc["id"], CLOTH[npc["trim"]],
                              roughness=0.8, detail_uv_scale=7.0, detail_path=DETAIL_PATH),
        "leather": make_material("%s_leather" % npc["id"], LEATHER[npc["skin"] % 2],
                                 roughness=0.72, detail_uv_scale=9.0, detail_path=DETAIL_PATH),
        "metal": make_material("%s_metal" % npc["id"], npc["metal"], roughness=0.34,
                               metallic=0.85),
        "glow": make_material("%s_glow" % npc["id"], glow, roughness=0.25,
                              emission=glow, emission_strength=2.6),
    }


def main():
    log("")
    log("Blender %s | NPC generator" % bpy.app.version_string)
    log("  mode  : %s" % ("APPLY" if APPLY else "DRY RUN"))
    log("  output: %s" % os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/"))
    log("")

    reset_scene()
    if APPLY:
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        write_detail_texture(DETAIL_PATH)

    results = []
    heights = []
    for npc in NPCS:
        archetype = ARCHETYPES[npc["archetype"]]
        mats = materials_for(npc, archetype)
        rig_cfg = build_character(npc["id"], mats, npc, archetype)
        heights.append((npc["id"], rig_cfg["h"]))

        if APPLY:
            triangles, size = export_model(OUTPUT_DIR, npc["id"])
            results.append((npc, triangles, size))
            log("  wrote %-22s %-11s h=%.2f  %5d tris  %8s" % (
                npc["id"], npc["archetype"], rig_cfg["h"], triangles, human_bytes(size)))
        else:
            triangles = count_triangles()
            results.append((npc, triangles, 0))
            log("  build %-22s %-11s h=%.2f  %5d tris  (dry run)" % (
                npc["id"], npc["archetype"], rig_cfg["h"], triangles))

    log("")
    log("%d NPCs, %d archetypes, %d triangles total" % (
        len(results), len({n["archetype"] for n, _, _ in results}),
        sum(r[1] for r in results)))

    # Distinctness is the whole point, so surface it rather than assume it.
    unique_heights = {h for _, h in heights}
    log("distinct heights: %d of %d NPCs" % (len(unique_heights), len(heights)))
    if len(heights) != len(unique_heights):
        shared = sorted({h for h in unique_heights
                         if sum(1 for _, other in heights if other == h) > 1})
        log("NOTE: shared heights %s are differentiated by build and gear" % shared)
    log("archetypes in use: %d" % len({n["archetype"] for n, _, _ in results}))

    if APPLY:
        log("Wrote %d models to %s" % (
            len(results), os.path.relpath(OUTPUT_DIR, PROJECT_ROOT).replace("\\", "/")))
    else:
        log("Dry run only. Re-run with --apply to write the models.")
    log("")


if __name__ == "__main__":
    main()
