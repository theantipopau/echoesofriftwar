# Echoes of the Riftwar | Claude Code continuation pack

## Updated from the Long Acre screenshots

This edition preserves the complete lore catalogue and earlier planning, but moves the immediate work to the opening shown in the current build. Start with `docs/riftwar/VISUAL_POLISH.md`, `docs/riftwar/LOCAL_REFERENCE_WORKFLOW.md`, and the updated `PASTE_INTO_CLAUDE.txt`. Copy `tools/riftwar/reference-inventory.mjs` if you want the optional local inventory utility. Keep Crydee as a planned or existing region only if the active repo supports it; it is not a replacement opening. Do not overwrite current game files to adopt this documentation.

Purpose: continue the Three.js rebuild already in progress while turning the Crydee-to-Krondor campaign into a lore-grounded, traversable open-world RPG. This pack is additive. No repository, deployed game, Blender scene, or branch has been changed.

## Install without overwriting ongoing work

1. Unzip beside your checkout. Select the active Three.js integration branch/worktree, not public `main` by default. Do not assume the current Claude session is on the right branch.
2. Copy the supplied `docs/riftwar/` directory into the active checkout. If that directory already exists, compare individual files before copying.
3. If you already have root `CLAUDE.md`, preserve it and merge the applicable guidance from `CLAUDE.merge.md` after reviewing the diff. If not, use `CLAUDE.merge.md` as a starting root `CLAUDE.md`. Do not bulk-replace root documentation.
4. Paste `PASTE_INTO_CLAUDE.txt` into Claude Code. First checkpoint: an audited Long Acre polish ticket, not another scaffold. On approval use the specific LP prompt from `AGENT_PROMPTS.md`.

| Document | Use it for |
|---|---|
| `ROADMAP.md` | Continuation gates, priorities, dependency order, future regions |
| `CORE_AND_WORLD.md` | Migration boundary, streaming model, saves, content contracts, test plan |
| `LORE_BIBLE.md` | Era, source hierarchy, region dossier, cast, faction and creature constraints |
| `ART_BIBLE.md` | Palette, world look, modular kits, animation and VFX targets |
| `VERTICAL_SLICE.md` | Crydee to Culvert mission specification, state changes, NPCs, asset queue |
| `ENCOUNTERS_AND_NPC_SIM.md` | Actor behaviours, combat timing, civilian routines and encounter QA |
| `BLENDER_PIPELINE.md` | Existing MCP setup, export standards, asset verification and browser budgets |
| `AGENT_PROMPTS.md` | Copy-ready ASCII prompts for systems, visuals and integration |
| `REFERENCE_LIBRARY.md` | Image and gallery links indexed by stable ID, purpose and reuse status |
| `references.csv` | The same reference index for sorting, searching or importing |
| `BASELINE_AND_DOCS.md` | Confirmed public baseline, conflicts and how to reconcile older documentation |

The public repository shows the legacy Babylon.js baseline, not necessarily your active Three.js branch. All gameplay additions and numerical targets in this pack are proposals, not reports of completed work. The intended starting era is early First Riftwar, subject to your existing story decisions. No setting or image rights are implied by this pack. The reference library links to copyrighted artwork without bundling copies.
