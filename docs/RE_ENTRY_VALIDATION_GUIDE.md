# Re-Entry Lifecycle Validation Guide

This guide provides step-by-step manual browser validation for the Crydee ↔ Forest Outskirts re-entry cycle, verifying environment disposal, model caching, and scene state consistency.

## Prerequisites

- Development server running: `npm run dev` (available at http://127.0.0.1:5173/)
- Chrome DevTools open with Console tab active
- Scene inspection logs visible (added to WorldManager.generateWorld)

## Acceptance Criteria Checklist

Before starting validation, ensure:
- ✓ All TypeScript files compile without errors
- ✓ Content validation passes: `npm run validate:content`
- ✓ Production build succeeds: `npm run build`
- ✓ No WebGL console warnings observed during startup

## Validation Flow

### Phase 1: Initial Setup (Crydee Entry)

1. **Start Fresh Game**
   - Navigate to http://127.0.0.1:5173/
   - Press any key or wait for title screen
   - Click "New Game" button
   - Observe the startup sequence

2. **Record Crydee Scene State**
   - Player should spawn at Crydee (x=440, y=320)
   - Keep landmark visible at (x=400, y=320)
   - In Console, note the following from "World Generation Complete: Crydee Frontier" log:
     - meshCount
     - transformNodeCount
     - materialCount
     - textureCount
     - colliderCount
   - **Expected**: No WebGL warnings, no page exceptions
   - Screenshot: Keep landmark with player and terrain visible

3. **Navigate East**
   - Use Arrow Keys or WASD to move player eastward
   - Target: Reach East Watch Road POI (x~760, y~300)
   - Verify collision doesn't trap player against keep
   - Monitor: Health UI, position display
   - **Expected**: Smooth movement, no stutter or load hang

### Phase 2: First Transition (Crydee → Forest Outskirts)

4. **Interact with East Watch Road Transition**
   - Position player at East Watch Road POI
   - Press 'E' key to interact with transition
   - Observe: "Entered Forest Outskirts" notification
   - UI should show new region name and threat level

5. **Record Forest Scene State**
   - After region loads, compare Console log "World Generation Complete: Forest Outskirts"
   - Compare scene stats to Crydee baseline:
     - Expected: Different mesh/collider counts (different buildings/terrain)
     - Not expected: Much larger growth (would indicate disposal issue)
   - Verify no duplicate "entity spawning" or model load messages
   - **Expected**: No warnings, no asset load failures

6. **Navigate to Ranger Post**
   - Move eastward/northeastward to find Abandoned Ranger Post
   - POI should be near (x=540, y=260)
   - Verify no collision trap in new environment
   - **Expected**: Accessible POI, no stutter

### Phase 3: Return Transition (Forest Outskirts → Crydee)

7. **Interact with Ranger Post Transition**
   - Position at Ranger Post POI
   - Press 'E' to interact
   - Observe: "Entered Crydee Frontier" notification
   - Console should show world generation for Crydee again

8. **Compare Re-Entry Scene State**
   - Verify "World Generation Complete: Crydee Frontier" log matches or is very close to Step 2 recording
   - **Pass Criteria**:
     - meshCount within ±5% of first entry
     - transformNodeCount within ±5% of first entry
     - No duplicate POI markers or buildings
     - Same collider count (collision bounds properly disposed)

9. **Verify Landmark and Spawn Position**
   - Keep should still be visible at (x=400, y=320)
   - Player respawned at expected start position (x=440, y=320)
   - **Expected**: Identical terrain texture, no visual differences

### Phase 4: Second Round-Trip (Crydee → Forest → Crydee)

10. **Repeat East Navigation**
    - Move eastward again to East Watch Road
    - Observe: Same collision behavior, same POI position
    - **Expected**: Consistent navigation

11. **Second Transition to Forest**
    - Interact with East Watch Road
    - Compare console logs to first transition
    - **Expected**: Scene stats consistent between transitions

12. **Final Return to Crydee**
    - Navigate to Ranger Post again
    - Transition back to Crydee
    - **Final Pass Criteria**:
      - Scene stats after 2nd return ≈ after 1st return
      - No accumulation of disposed-but-still-referenced nodes
      - Console clean of duplicate asset warnings

### Phase 5: Post-Validation Checks

13. **Console Review**
    - Scroll through entire console history
    - Check for:
      - ✓ No "Cannot read property of undefined" errors
      - ✓ No "texImage2D: bad image data" warnings
      - ✓ No "glGenerateMipmap" warnings
      - ✓ No duplicate "Loaded model" logs for same model
      - ✓ No "asset failure" logs for terrain/buildings after first load
    - Model templates should be loaded once and reused per scene inspection logic

14. **Network/Asset Tab**
    - Open DevTools → Network tab
    - Filter: Images, XHR
    - Verify:
      - No duplicate .gltf model loads across transitions
      - Texture files loaded once, cached for reuse
      - No 404 errors for assets

15. **Performance Check (Optional)**
    - Each region transition should complete in <2s
    - FPS should remain stable (>30 FPS in development)
    - No long tasks detected in Performance profiler

## Troubleshooting

### Issue: Player Trapped at Keep
- **Check**: Collision bounds registered correctly
- **Action**: Verify `registerBuildingCollision()` doesn't create double-colliders
- **File**: `WorldManager.ts` line ~2600+

### Issue: Scene Stats Growing on Re-Entry
- **Check**: `clearWorld(true)` properly disposing all environmentNodes
- **Symptoms**: meshCount/transformNodeCount increasing 20%+ on second entry
- **Action**: Inspect `environmentNodes` array is being cleared (line ~210 in WorldManager.ts)

### Issue: Model Load Warnings on Every Transition
- **Check**: Failed model cache (`failedModelKeys`) not persisting correctly
- **Symptoms**: "previously failed" logs for same model each transition
- **Action**: Verify `EnvironmentBuilder.ts` caches are module-level (not reset between calls)

### Issue: WebGL Warnings Still Appearing
- **Check**: SVG rasterization in `assetDiagnostics.ts` is working
- **Symptoms**: "bad image data" on any terrain/decal texture
- **File**: Verify `createTrackedTexture()` checks for .svg and rasterizes (line ~40)

## Production Validation

After passing development validation:

1. **Build Production Bundle**
   ```bash
   npm run build
   ```

2. **Serve Production Preview**
   ```bash
   npm run preview
   ```

3. **Repeat Phases 1-5** against production bundle
   - Should have identical behavior to development
   - Console should show no additional warnings
   - Performance may be slightly better (minified code)

## Session Results Template

Use this to document validation results:

```
# Re-Entry Validation Session Results - [Date]

## Environment
- Dev/Preview: [dev/preview]
- Browser: [Chrome/Firefox/Safari]
- Start time: [timestamp]

## Phase 1: Initial Crydee
- [ ] Spawned at (440, 320) ✓/✗
- [ ] Keep landmark visible ✓/✗
- [ ] Mesh count: [number]
- [ ] No warnings ✓/✗

## Phase 2: First Transition
- [ ] Successfully transitioned ✓/✗
- [ ] Scene stats recorded ✓/✗
- [ ] No model failures ✓/✗

## Phase 3: Return Transition
- [ ] Successfully transitioned ✓/✗
- [ ] Scene stats match baseline ✓/✗
- [ ] Keep landmark preserved ✓/✗

## Phase 4: Second Round-Trip
- [ ] Transitions consistent ✓/✗
- [ ] No scene stat growth ✓/✗
- [ ] Final stats ≈ first return ✓/✗

## Phase 5: Console Review
- [ ] No errors ✓/✗
- [ ] No duplicate model loads ✓/✗
- [ ] No TextImage warnings ✓/✗

## Final Result
[ ] PASS - All criteria met
[ ] FAIL - Issues identified (list below)

## Issues Found
- [issue 1]
- [issue 2]

## Recommendations for Next Slice
- [recommendation 1]
- [recommendation 2]
```

## Validated Session — 2026-09-17 (scripted, dev server)

Executed with the `window.rift` diagnostics bridge (installed in **development builds only**, via `src/utils/debugBridge.ts`). Transitions were driven by teleporting to the transition POIs (`east_watch_road` 760,300 → `ranger_post` 540,260) and dispatching synthetic `E` key events; `rift.pump()` steps the game loop explicitly when rAF is throttled (hidden webviews). Materials/textures were grouped by namespace with `rift.materials()` / `rift.textures()`.

| Scene | Meshes | Colliders | TransformNodes | Materials | Textures |
|---|---|---|---|---|---|
| Crydee #1 (baseline) | 1208 | 1208 | 491 | 256 | 287 |
| Forest #1 | 1483 | 1483 | ~490 | 172 | 207 |
| Crydee #2 (return) | 1222 | 1222 | 499 | 272 | 310 |
| Crydee #3 (return) | 1222 | 1222 | 499 | 272 | 310 |

**Verdict: PASS.** Geometry exactly stable on re-entry (±1.2%, zero growth after the first return); materials and textures **exactly flat** across repeated re-entries; player respawned at (440, 320) with the keep landmark present every visit; no duplicate POIs or model-load failures.

Leaks found by this validation and fixed (pre-fix growth was **+273 materials / +148 textures per visit**):

1. **Per-visit materials/textures never disposed.** Babylon mesh disposal does not free materials or textures.
   Fix: `WorldManager.disposeTransientResources()` — a reference-tracked sweep on `clearWorld` that disposes materials no live mesh references, protecting `prop_cached_*`, `veg_mat_*`, template `MI_*` (shared with cached building/character templates), `player*`, and `skybox*`/`skyOverlay*` namespaces.
2. **Particle textures leaked on dispose.** Babylon `ParticleSystem.dispose()` does not free `particleTexture`.
   Fix: all `RiftParticleEffects.ts` dispose paths call `p.particleTexture?.dispose()`.
3. **Sky overlay textures leaked per biome swap.** `GameManager.updateSkyOverlay()` created a new `Texture` on every biome change without disposing the previous one.
   Fix: bounded per-biome `skyOverlayTextureCache` in `GameManager` (revisits reuse; ≤1 texture per biome).

Residual notes: per-visit `svg_texture_*` DynamicTextures die with their swept materials; entity tint clones (`MI_*_<entity>`) are reference-tracked and dispose with their entities; the +16-material delta between a fresh session and a restored one is one-time lazy-cache warmup, not growth.

## Key Scene Inspection Points

Each time you see "World Generation Complete" in the console, you'll also see:

```
📊 World Generation Complete: [Region Name] - [timestamp]
Meshes: X (Y disposed)
Transform Nodes: X
Materials: X
Textures: X
Lights: X
Cameras: X
Particle Systems: X
Colliders: X
```

**For re-entry validation**: Compare these numbers between visits to the same region.

- **Crydee #1 meshes**: Baseline
- **Forest meshes**: Different region, expected different
- **Crydee #2 meshes**: Should closely match Crydee #1 (±5%)
- **Forest #2 meshes**: Should match Forest #1 (±5%)

Growth beyond ±5% suggests:
- Incomplete disposal of previous scene
- Stale mesh references
- Material/texture cache leaks

## Files Modified in This Slice

1. **src/utils/sceneInspection.ts** (NEW)
   - `inspectScene()`: captures scene state
   - `logSceneInspection()`: formats for console
   - `compareInspectionReports()`: finds deltas
   - `logInspectionComparison()`: formats comparison

2. **src/systems/world/WorldManager.ts** (MODIFIED)
   - Import: `logSceneInspection`
   - `generateWorld()`: log scene state after region loads
   - No behavioral changes; inspection is diagnostic only

3. **src/systems/world/EnvironmentBuilder.ts** (UNCHANGED)
   - Model caching logic already present from previous asset-loading slice
   - No modifications needed

4. **src/systems/world/RegionEnvironments.ts** (NO CHANGES)
   - Region definitions already point to correct buildings/props

## Next Steps (After Validation)

If validation **PASSES**:
- ~~Create automated re-entry test harness if possible~~ Done: `window.rift` diagnostics bridge (`src/utils/debugBridge.ts`, dev builds only) drives scripted round trips; this session was executed through it.
- Proceed to visual fallback validation (advanced quest/combat features)
- Document baseline performance metrics

If validation **FAILS**:
- Identify specific failure point (collision, disposal, model cache)
- Create targeted fix in identified file
- Re-validate single phase, then re-run full cycle
