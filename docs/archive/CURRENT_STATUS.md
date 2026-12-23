# Current Repository Status

**Audit date:** 2026-09-09  
**Branch basis:** checked-out repository source and executable commands  
**Authority:** source code and runtime checks take precedence over older documentation

## Executive Summary

This branch is an active Babylon.js and TypeScript prototype. It boots a Babylon engine and scene, loads JSON-driven content, generates playable regions and a dungeon runtime, supports movement, melee combat, NPC dialogue, quests, inventory/equipment, world-state progression, UI overlays, procedural ambience, and versioned local save data.

The branch is not a production-ready vertical slice. The largest verified gaps are visual fallback usage, limited combat and AI depth, absent automated tests, and documentation that still describes removed Phaser architecture or earlier feature states.

## Verification Baseline

| Check | Result |
| --- | --- |
| `npm ci` | Passed; installed from `package-lock.json` |
| `npm run typecheck` | Passed when run with a process-local correction to the malformed Node PATH |
| `npm run validate:content` | Passed: 4 regions, 26 NPCs, 18 enemies, 18 items, 11 quests, 2 dungeons |
| `npm run build` | Passed; Vite produced `dist/` |
| `npm run dev -- --host 127.0.0.1` | Started at `http://127.0.0.1:5173/`; `/index.html` served and reached playable Crydee |
| `npm test` | Not available; `package.json` has no `test` script |
| Browser launch | Development and production preview reached playable Crydee with no page exceptions or WebGL console warnings after the asset-loader fix |

The shell PATH contains a malformed quoted Node entry. The audit commands were rerun with `C:\Program Files\nodejs` corrected for that process only; no machine or repository configuration was changed.

The production build emits a chunk-size warning. The generated Babylon core chunk was approximately 1.81 MB minified and 429 KB gzip in this run. The bare dev-server `/` request returned 404 in the shell check, while `/index.html` served successfully and is the URL that was browser-tested.

## Active Runtime Entry Points

1. `index.html` owns the HTML shell, loading screen, canvas with id `game`, and module reference to `src/main.ts`.
2. `src/main.ts` creates the Babylon `Engine`, constructs `GameManager`, prompts for new/continue mode through `SaveManager`, starts the game, installs resize handling, and runs the render loop.
3. `src/systems/game/GameManager.ts` creates the Babylon `Scene`, lights, sky, fog, post-processing, content managers, UI, progression, persistence, soundscape, and `WorldManager`.
4. `src/systems/world/WorldManager.ts` creates/clears region and dungeon runtime objects, updates entities, handles interactions, transitions, combat events, dialogue effects, and dungeon entry/exit.

## Active Architecture Map

### Babylon boot and scene creation

- `src/main.ts` is the only active application bootstrap found.
- `GameManager` creates one Babylon `Scene`, enables collisions, creates hemisphere/directional lighting, shadows, sky, fog, glow, bloom, chromatic aberration, grain, and region atmosphere changes.
- `WorldManager.generateWorld()` creates terrain, POI markers, regional props, ambient effects, environment models, player, NPCs, enemies, and camera target.
- There is no active Phaser scene boot path in the included TypeScript build. The old Phaser directories remain as excluded/archival files.

### Regions and transitions

- Content is loaded by `RegionManager` from `src/data/content/regions.json`.
- `RegionProgression` is the active unlock/state service. It tracks unlocked regions, completed quests, discovered POIs, resolved encounters, cleared dungeons, claimed rewards, world-state tags, and current region.
- `GameManager.travelToRegion()` checks unlocks, generates the target region, applies atmosphere and soundscape, and saves a checkpoint.
- `WorldManager` resolves nearby transition POIs and calls the travel callback. Dungeon entry and exit are handled separately by `DungeonManager` and `WorldManager`.
- The content validator reports four regions. Current content includes Crydee, Forest Outskirts, Warfront Approach, and Outer Roads to Krondor. The two dungeons are data-driven through `dungeons.json`.

### Player, NPC, and enemy entities

- `Player3D` owns movement, dodge, health/mana, melee attack windup/cooldown, experience/level, inventory, equipment, stat calculation, loot pickup, and save snapshot data.
- `NPC3D` owns stationary presentation, name/role markers, focus/talk visuals, and conversation state. Dialogue selection and effects are coordinated by `WorldManager` and `UIManager`.
- `Enemy3D` owns health, behavior profiles, patrol/aggro/follow/attack behavior, attack telegraphs, health bars, hit feedback, defeat state, loot source data, and optional detailed model loading.
- All three entities create primitive fallback meshes. Detailed glTF model loading is asynchronous; optional character model failures now report a deduplicated contextual warning before using the primitive fallback.

### Combat

- Combat is real-time melee. `Player3D` produces an attack after a windup; `WorldManager` applies the hit to nearby/locked enemies and advances quest kill objectives.
- Enemies have type-based behavior profiles, aggro, attack windup/cooldown, damage, hit flash, telegraph markers, stagger/knockback behavior, and death/loot handling.
- Dodge supplies movement burst and invulnerability. There is no verified active ability tree, status-effect system, ranged combat, combo system, or bespoke boss phase system in the active path.

### Quests and objectives

- `QuestManager` loads `quests.json`; `QuestJournal` tracks active/completed/rewarded quests and objective progress.
- Active objective types are kill, visit, and talk. Prerequisite ordering is enforced by `QuestJournal`.
- `WorldManager` forwards enemy defeat, POI visits, dungeon visits, and dialogue talk events into the journal. Rewards grant XP and item data to `Player3D`.
- Content validation checks cross-file quest, enemy, item, NPC, POI, dungeon, and environment model references and passed in this audit.

### Dialogue and world-state conditions

- NPC dialogue trees live in `src/data/content/npcs.json` and are selected by `WorldManager` using quest, inventory, and world-state conditions.
- Dialogue options can start quests, complete talk objectives, consume items, set world-state tags, and produce notifications/progression updates.
- `renderDialoguePanel.ts` and `UIManager` provide the active HTML dialogue surface. Subtitle text is present; no shipped voice-line asset pipeline was found.
- `RegionProgression.setWorldStateTag()` reevaluates region unlocks. Region state variants can add NPCs, props, and transition points.

### Inventory and equipment

- `Player3D` stores `ItemData[]`, equipment by `EquipmentSlot`, consumable use, equip/unequip, item removal, stat bonuses, and snapshot restoration.
- `UIManager` and `renderInventoryPanel.ts` provide the active inventory/equipment overlay with equip, consume, and unequip handlers.
- There is no verified merchant stock/checkout flow or trainer progression flow. These remain roadmap items despite NPC roles and configuration entries.

### UI

- `UIManager` builds the HTML overlay and updates HUD health, mana, level, experience, combat status, tutorial, quest journal, region routes, field map, interaction prompt, dialogue, inventory, notifications, and world map.
- UI panels are dynamically imported from `src/systems/ui/panels/` and styled by `src/styles/shell.css`.
- Browser launch verified the loading sequence, HUD, tutorial, journal, field map, and Crydee world state. Full quest/dungeon UI flow was not automated in this audit.

### Audio

- `src/systems/visual/RegionalSoundscape.ts` creates procedural Web Audio oscillators/noise after user interaction and changes gains/frequencies by region danger, biome, and Rift POIs.
- No external music, voice, or sound-effect asset playback path was found in the active source.
- The master direction's future voice/audio pipeline is not implemented.

### Save and persistence

- `SaveManager` stores version 2 snapshots in browser `localStorage` under `echoes_of_riftwar_save`.
- Snapshots include player, quest journal, region progression, current region, and dungeon runtime state.
- `GameManager` saves on startup/new-game checkpoints, region transitions, dungeon entry/exit, relevant rewards, and keyboard shortcuts exposed by the active input path. Continue/new/corrupt/version-mismatch states are handled in `main.ts`.
- Save migration functions for future schema versions are not present; unsupported versions are rejected.

### Asset loading

- `assetPath()` prefixes paths with Vite `BASE_URL`.
- `EnvironmentBuilder` loads and caches building/prop glTF templates with `SceneLoader.ImportMeshAsync`, instantiates them, and supplies primitive fallbacks when loading fails. Model failures now report the resolved path, configured reference, region/object owner, required/optional status, reason, and selected fallback once per failure key.
- Character model loading is cached by `characterModelRegistry.ts`; player, NPC, and enemy classes retain primitive fallback bodies and combat readability overlays.
- Runtime content validation passed all checked JSON and building-model references. Browser network capture observed no HTTP 4xx responses during the Crydee launch.
- Direct SVG textures used by Crydee terrain, decals, and banners are rasterized into Babylon `DynamicTexture` instances before upload. This is required for the browser/WebGL path used by this branch; direct PNG/model texture loading remains unchanged.

## Documentation Contradictions and Obsolete Material

- `CODEBASE_ANALYSIS.md` is explicitly a Phaser-era artifact. Its Phaser scenes, sprites, tilemaps, `GameState`, old entity classes, and old manager architecture do not describe the active build.
- `BABYLON_MIGRATION.md` is a historical migration log, but its pending-file lists and “new Babylon” tree are stale: it refers to old files that are absent from the active source and says dialogue/inventory/world-generation work remains that is now partly implemented.
- `MIGRATION_COMPLETE.md` correctly records the engine transition but contains obsolete “not yet” claims for dialogue UI, sound, and inventory UI.
- `COMPLETION_SUMMARY.md` and `QUEST_TESTING_GUIDE.md` describe Outer Roads and consequence chains, but their “save/load pending” and similar next-phase statements conflict with the active `SaveManager`, UI panels, and runtime browser state.
- `ROADMAP.md` is the most useful current priority document, but its statement that the core loop is playable remains a documented claim beyond the narrow browser smoke check performed here.
- `docs/world_design.md`, `docs/GUI_IMPROVEMENTS.md`, and `docs/VISUAL_TRANSFORMATION.md` are ideas/design material, not implementation snapshots, as `ROADMAP.md` notes.

## Verified Features Versus Gaps

### Verified in source and/or smoke-tested

- Babylon boot and playable Crydee startup.
- JSON content loading and reference validation.
- Region generation, route unlocking data, POIs, NPC/enemy spawning, and dungeon runtime code.
- Player movement, dodge, melee combat path, enemy patrol/aggro/telegraphs, loot structures.
- Quest kill/visit/talk tracking and reward handling.
- Conditional dialogue and world-state effects.
- Inventory/equipment UI handlers and stat persistence structures.
- HTML HUD, tutorial, journal, field map, notifications, dialogue/inventory panel surfaces.
- Versioned local save/continue/new-game flow.
- Procedural regional ambience.

### Broken, incomplete, or risky

- No automated test script or visible test suite. Quest, dialogue, save, progression, and content behavior are therefore mainly manually validated.
- Primitive fallback geometry remains part of the player, NPC, enemy, vegetation, environment-prop, and building failure paths. The keep entrance now loads its authored building models in development and production smoke tests; no accidental keep model fallback was reported.
- Combat remains melee-only with basic enemy behavior; advanced abilities, status effects, ranged attacks, pathfinding/group tactics, and bespoke boss mechanics are not established.
- Merchant and trainer interactions are not full gameplay systems.
- Voice, authored music, combat SFX, dialogue barks, and sound-state transitions beyond procedural ambience are absent.
- Save rejection has no migration path for older versions.
- The Babylon chunk is large, and the scene uses shadows, bloom, chromatic aberration, grain, particle effects, many generated meshes, and periodic shadow-list rebuilding. These are performance risks that have not been benchmarked.
- `RegionTransitionManager` and `src/config/regions.ts` remain alongside the active `RegionProgression`/JSON path. Their relationship is not used by the active bootstrap and is architectural duplication/legacy surface.
- The old Phaser directories remain in the repository even though `tsconfig.json` excludes them. This increases confusion and can hide stale assumptions.

## Validation Gaps

- No unit, integration, end-to-end, or visual-regression test command is configured.
- No deterministic playthrough was completed for the dispatch turn-in, Outer Roads quest chain, Rift Harbinger, or save restoration inside a dungeon.
- No performance capture was taken for FPS, draw calls, triangles, texture memory, or frame time.
- No complete asset provenance/licence register was found for all shipped runtime assets.
- No browser check was performed at mobile or low-end quality settings.

## Implementation Record

- Added `src/utils/assetDiagnostics.ts` for contextual, deduplicated model and texture diagnostics.
- Routed environment, terrain, vegetation, and prop texture creation through the diagnostic helper; model preload failures defer reporting until the concrete building or prop fallback is selected.
- Rasterized SVG textures through `DynamicTexture`; development and production preview Crydee launches then produced no `texImage2D` or zero-size mipmap warnings.
- Verified the Crydee keep model references and external PNG payloads from repository files. The keep entrance did not trigger a model fallback in either smoke test.
- Attempted movement-based Crydee/Forest re-entry. Browser input reached the East Watch Road, but the transition interaction did not complete reliably in automation, so repeated transition lifecycle behavior is not claimed as fully verified.

## Rolling Changelog

### 2026-09-17

- Fixed the five TypeScript errors in `src/utils/sceneInspection.ts` (Babylon 6 exposes `scene.meshes`, `scene.transformNodes`, and `scene.rootNodes` as properties, not getter methods); `npm run typecheck` is green again after the 2026-09-12 additions broke it.
- Repository hygiene: deleted the tracked Phaser-era `play/` build-artifact directory, removed stale local `dist/` and `.deploy-gh-pages/` outputs, and extended `.gitignore` to cover `play/`, `pages/`, and `.deploy-gh-pages/`.
- Archived Phaser-era documents (`CODEBASE_ANALYSIS.md`, `BABYLON_MIGRATION.md`, `MIGRATION_COMPLETE.md`) into `docs/archive/` so top-level docs describe the active Babylon build.
- Removed dead Phaser-era entries from `tsconfig.json` `exclude` and excluded the new `tests/` directory and Vitest config from the production typecheck.
- Added Vitest and the project's first automated test suite (24 tests across `tests/questJournal.test.ts`, `tests/regionProgression.test.ts`, `tests/saveManager.test.ts`), covering objective chaining and prerequisite gating, region unlock rules and snapshot restore filtering, and save round-trip/corruption/version-mismatch handling. New scripts: `npm test`, `npm run test:watch`.
- Verified: typecheck, content validation, tests, and production build all pass.
- Added GitHub Actions CI (`.github/workflows/ci.yml`) running typecheck, content validation, tests, and build on push/PR.
- Added the `window.rift` diagnostics bridge (`src/utils/debugBridge.ts`, installed in development builds only) exposing scene snapshots, namespace-grouped material/texture reports, synthetic key input, teleport shortcuts, and an explicit `pump()` frame-stepper for deterministic validation when rAF is throttled.
- Executed the Crydee ↔ Forest Outskirts re-entry validation from `docs/RE_ENTRY_VALIDATION_GUIDE.md` via scripted round trips. Geometry was already stable (±1.2%, zero growth after first return), but re-entry leaked **+273 materials / +148 textures per visit**. Three fixes:
  - `WorldManager.disposeTransientResources()`: reference-tracked material sweep on `clearWorld` (disposes materials no live mesh references; protects `prop_cached_*`, `veg_mat_*`, template `MI_*`, `player*`, `skybox*`/`skyOverlay*`).
  - `RiftParticleEffects.ts`: all dispose paths now free `particleTexture`, which Babylon's `ParticleSystem.dispose()` leaks.
  - `GameManager.updateSkyOverlay()`: per-biome sky texture cache replaces per-swap texture creation.
  - Post-fix result: materials/textures exactly flat across repeated re-entries (272/310 pinned). Full results in `RE_ENTRY_VALIDATION_GUIDE.md`.
- Updated `NEXT_SLICE.md`: re-entry validation slice is complete and passing.
- Verified: typecheck, 24 tests, content validation, and production build all pass.
- Re-validated the leak fixes against the **production build** (`npm run preview` + scripted round trips): materials/textures pinned at 272/310 across re-entries, identical to dev.
- Debug bridge is now opt-in outside dev builds via the `?rift` query parameter (still a separate dynamic chunk; regular players never fetch it). Added `rift.enemies()` for combat validation.
- **WorldManager decomposition, phase 1** (3,759 → 3,445 lines):
  - Extracted `src/systems/combat/CombatTargeting.ts` — enemy lock-on state, front-arc candidate selection, lock cycling/validation, attack-range targeting, HUD combat status. Consumes a minimal `CombatWorldAccess` view of the world; unit-testable without a scene.
  - Extracted `src/systems/dialogue/DialogueController.ts` — conversation state machine, conditional start nodes, the world-state/quest/inventory condition evaluator, dialogue-action dispatch (quests, world-state tags, item consumption), merchant stock grants, trainer sessions, quest-result presentation, and region-unlock announcements. Consumes a minimal `DialogueWorldAccess` view.
  - Both controllers verified under live scripted gameplay: full NPC conversation (start node → option → action → close) and a complete enemy kill (lock → attack → defeat → quest event forwarding).
- Verified after refactor: typecheck, 24 tests, content validation, and production build all pass.
- **Locked the extracted controllers with unit tests** (suite 24 → 58 tests):
  - `tests/combatTargeting.test.ts` (13 tests) — front-arc candidate filtering (alignment/radius boundaries), nearest-first ordering, lock cycling with wrap-around, "no target in front arc" warning path, lock release on enemy removal and on drift past 1.5× aggro radius, locked-target-priority vs all-in-range fallback for attack targets, no-player guards. Uses real Babylon `Vector3` math and the real `gameBalance` constants.
  - `tests/dialogueController.test.ts` (21 tests) — conversation open/navigate/close (option, exit-callback, and terminal-option paths), conditional start-node selection against real quest/region state (completed quests, active quests, blocked world-state tags, inventory requirements), action dispatch through the real `QuestJournal` (`startQuest:`, the rift-rumor alias, idempotent `setWorldState:` with autosave-once, `consumeItem:`, unknown-action talk fallback), merchant stock grants with real `progressionBalance` profiles (owned-item exclusion, road-gated rare tiers, exhausted/no-profile/no-player paths), once-per-NPC trainer XP with the training tag, and quest-result presentation (display-name notifications, reward lines, region-unlock announcements, autosave on completion).
  - Both suites follow the established convention: real JSON content managers, minimal typed stand-ins for Babylon entities and the UI.
- Verified: typecheck, 58 tests, content validation, and production build all pass.

### 2026-09-12

- Created `src/utils/sceneInspection.ts` with utilities for monitoring scene state during transitions.
  - `inspectScene()`: captures mesh, transform, material, texture, light, camera, particle, and collider counts
  - `logSceneInspection()`: formats detailed scene state into console table
  - `compareInspectionReports()`: detects changes in scene metrics between regions
  - `logInspectionComparison()`: formats delta report for debugging re-entry issues
- Integrated scene inspection logging into `WorldManager.generateWorld()` to print state after each region loads.
- Created comprehensive `docs/RE_ENTRY_VALIDATION_GUIDE.md` for manual browser-based validation of Crydee↔Forest re-entry lifecycle.
  - Phase-by-phase procedure with expected outcomes
  - Scene stat comparison methodology for detecting disposal/cache issues
  - Troubleshooting guide for common re-entry problems
  - Session results template for recording validation findings
- Updated `NEXT_SLICE.md` status to reflect diagnostic infrastructure complete, validation guide ready, next action is manual browser testing.

### 2026-09-09

- Established the repository status baseline and bounded asset-loading slice.
- Added contextual asset diagnostics and failed-model deduplication.
- Fixed Babylon/WebGL warnings caused by direct SVG texture upload by rasterizing SVGs before texture upload.
- Confirmed typecheck, content validation, production build, development smoke launch, and production preview smoke launch.
