# Recommended Next Slice: Re-Entry Lifecycle Validation (IN PROGRESS)

## Status

**Current Phase**: COMPLETE — validation executed and passing (2026-09-17)

### Work Completed This Session
1. ✅ Created `src/utils/sceneInspection.ts` with scene state inspection utilities
   - `inspectScene()`: captures mesh, transform, material, texture, light, camera, particle, collider counts
   - `logSceneInspection()`: human-readable console logging
   - `compareInspectionReports()`: detects scene stat changes between regions
   - `logInspectionComparison()`: formatted delta output for debugging

2. ✅ Integrated scene inspection into `WorldManager.generateWorld()`
   - Logs scene state after each region loads
   - Provides baseline for comparing re-entry consistency

3. ✅ Created comprehensive browser validation guide (`docs/RE_ENTRY_VALIDATION_GUIDE.md`)
   - Phase-by-phase manual testing procedure
   - Crydee → Forest → Crydee round-trip (twice)
   - Scene stat comparison methodology
   - Acceptance criteria checklist
   - Troubleshooting and issue identification patterns

### Browser Validation (COMPLETE — PASS)
- [x] Dev server + scripted round trips via `window.rift` diagnostics bridge (`debugBridge.ts`, dev builds only)
- [x] Crydee → Forest → Crydee executed twice with scene stats captured both directions
- [x] Geometry: re-entry counts within ±1.2% of first entry, zero growth after first return
- [x] Materials/textures: exactly flat across repeated re-entries (272/310 pinned) after leak fixes
- [x] Results and three leak fixes recorded in `RE_ENTRY_VALIDATION_GUIDE.md` ("Validated Session — 2026-09-17")

Leaks found and fixed during validation:
1. Per-visit materials/textures never disposed → `WorldManager.disposeTransientResources()` reference-tracked sweep
2. `ParticleSystem.dispose()` leaks `particleTexture` → explicit disposal in all `RiftParticleEffects.ts` dispose paths
3. Sky overlay texture re-created per biome swap → per-biome `skyOverlayTextureCache` in `GameManager`

---

## Objective

Make Crydee and Forest region re-entry deterministic and observable, with a focused lifecycle check for environment disposal, model-template reuse, and transition collision placement. This follows the completed SVG asset-loading fix and addresses the one remaining validation gap from the previous slice.

## Specific Files Involved

- `src/systems/world/EnvironmentBuilder.ts` (no changes needed; caching logic already present)
- `src/systems/world/WorldManager.ts` (inspection logging added)
- `src/systems/world/RegionEnvironments.ts` (no changes needed)
- `src/data/content/regions.json` (no changes needed)
- `src/utils/assetDiagnostics.ts` (no changes; SVG fix complete)
- `src/utils/sceneInspection.ts` (NEW - provides diagnostic utilities)
- `docs/RE_ENTRY_VALIDATION_GUIDE.md` (NEW - manual validation procedure)

## Acceptance Criteria

- A new game can enter Crydee, travel to Forest Outskirts, return to Crydee, repeat the transition once, and complete each transition.
- The player is not trapped by the keep/start collision layout while following the documented route.
- Re-entry produces one active keep environment per visit, with no duplicate environment nodes, stale scene references, or retained disposed terrain.
- Model templates remain cached and failed model loads are not retried every transition.
- Development and production preview launches report no page errors or WebGL warnings.
- `npm run typecheck`, `npm run validate:content`, and `npm run build` pass.
- The existing quest, combat, transition, save, and UI behavior remains unchanged.
- Scene inspection logs show mesh/transformNode/collider counts within ±5% of first entry when re-entering same region.

## Validation Procedure

See `docs/RE_ENTRY_VALIDATION_GUIDE.md` for detailed step-by-step procedure. Quick summary:

1. Start development server and open http://127.0.0.1:5173/
2. Create new game, enter Crydee, record scene stats
3. Navigate east to East Watch Road, transition to Forest Outskirts
4. Navigate to Ranger Post, return transition to Crydee
5. Repeat the round-trip once
6. Inspect console logs for duplicate asset failures
7. Compare scene stats to verify no growth on re-entry (±5% tolerance)
8. Run production build and repeat validation

## Risks

- Adjusting collision bounds or transition positions can change navigation around authored buildings.
- Scene-count assertions may be sensitive to Babylon template instances and shared materials.
- Adding a browser harness may expose existing input timing assumptions without being a gameplay feature.

## Explicitly Deferred

- Broad environment art replacement or new assets.
- Combat abilities, status effects, boss phases, and advanced AI.
- Merchant economy, trainer progression, voice, music, and authored combat audio.
- New regions, quests, or narrative content.
- Save migrations, performance budgets, mobile quality settings, and Phaser-file cleanup.
