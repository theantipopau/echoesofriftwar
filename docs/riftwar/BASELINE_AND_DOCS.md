# Public baseline and document reconciliation

**Current screenshot evidence:** The supplied shots show a Long Acre opening and dialogue, Millbrook discovery/pack, night scenes, rooms and character variants. The public Babylon baseline is historical; verify branch and feature state locally. Stills do not prove animation behaviour or performance trends.

## Facts to verify against the active branch

[Public repository](https://github.com/theantipopau/echoesofriftwar) describes a Babylon.js action RPG, Vite and TypeScript, with JSON in `src/data/content/` and types in `src/data/types.ts`. The documented regions are Crydee, Forest Outskirts, Warfront Approach, Culvert Breach, and Outer Roads to Krondor. Documented systems include `GameManager`, `WorldManager`, `RegionProgression`, `QuestJournal`, `DungeonManager`, UI and player/NPC/enemy entities. These names are discovery anchors, not requirements for the current code to keep the same structure.

[Public package.json](https://github.com/theantipopau/echoesofriftwar/blob/main/package.json) lists `dev`, `build`, `preview`; it does not list `test` or `typecheck`. Use `npm run` in the active checkout and record actual scripts. An absent test script is not a passing test. If TypeScript exists locally, a proposed typecheck is `npm exec -- tsc --noEmit`, subject to actual config. Add Vitest and Playwright only after checking existing tooling and obtaining the normal implementation go-ahead.

[Public roadmap](https://github.com/theantipopau/echoesofriftwar/blob/main/ROADMAP.md) says save/load exists; [public quest guide](https://github.com/theantipopau/echoesofriftwar/blob/main/QUEST_TESTING_GUIDE.md) also lists persistence as a limitation or future target and uses ambiguous expected NPC counts. Test save/load behaviour directly and check exact stable actor IDs, not a count. The quest guide also describes both a cache and a boss drop for dispatch acquisition. Verify active branch behaviour before changing acquisition.

Matt reports the Three.js rebuild is underway. No local branch or Blender MCP connection was available to this documentation delivery. Do not mark any Three.js gate passed without fresh local evidence.

## Reconcile, do not overwrite

| Existing file | Recommended action after the audit |
|---|---|
| `README.md` | Update renderer, actual run scripts, controls, playable scope and link to pack; distinguish public build from local branch. |
| `ROADMAP.md` | Point to the new gates or selectively merge them. Preserve active branch tickets and ownership. |
| `CONTENT_REFERENCE.md` | Update only from actual JSON/schema; add `loreStatus` as a documented authoring field or sidecar, not an untested runtime schema change. |
| `QUEST_TESTING_GUIDE.md` | Record validated IDs, cache/drop behaviour, turn-in assertions, reload matrix and evidence locations. |
| `DEPLOYMENT.md` | Validate hosting path, base URL, GLBs, decoder and worker paths, cold browser load and rollback. Do not publish during a doc task. |
| `BABYLON_MIGRATION.md`, `MIGRATION_COMPLETE.md`, `COMPLETION_SUMMARY.md`, `CODEBASE_ANALYSIS.md` | Keep as history; label renderer/era accurately. Archive only after checking live links and noting the original path. |
| `docs/world_design.md`, `docs/GUI_IMPROVEMENTS.md`, `docs/VISUAL_TRANSFORMATION.md` | Treat as historical ideas; reconcile confirmed decisions and avoid presenting as current build evidence. |

Suggested evidence packet: branch, `git rev-parse HEAD`, `git status --short`, `git worktree list`, recent commits, base and renderer entry path, script list, smoke commands, cache and save checks, and screenshot paths. Check lockfile/Node version before choosing packages. Do not create redundant scaffolding or reset active worktrees to match these docs.
