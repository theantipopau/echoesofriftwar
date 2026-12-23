# Echoes of the Riftwar Playability Audit and Production To-Do

Date: 2026-04-28

This document audits the current game as a playable RPG prototype and lists the work required to make it visually appealing, functionally coherent, and shippable as a first public playtest. It is intentionally broad: visuals, assets, animation, interaction, content, backend systems, performance, and QA are all included.

## Executive Summary

The project already has a solid technical base: Babylon.js rendering, region data, content managers, quests, saves, basic combat, dungeons, UI panels, procedural terrain, GLTF loading, regional atmosphere, and authored region layouts. The main gap is not lack of code; it is that the runtime still behaves like systems stitched together rather than a polished game loop.

## Progress Checklist

### 2026-04-28

- [x] Started P0 interaction pass.
- [x] Split broad interaction range into NPC, route, and dungeon ranges in `src/config/gameBalance.ts`.
- [x] Added active `E` interaction prompt UI through `UIManager`.
- [x] Added facing/proximity requirements before NPC dialogue can open.
- [x] Changed `WorldManager` interaction handling to resolve one active target instead of selecting any NPC in a large bubble.
- [x] Added NPC role markers and nameplates in `NPC3D`.
- [x] Kept a subtle NPC fallback body visible after detailed model load so NPCs remain readable if GLTF scale/offset is poor.
- [x] Adjusted procedural audio setup to resume the `AudioContext` before starting oscillators.
- [x] Pulled Crydee's first NPC cast into the starting courtyard and added legacy starter NPCs to the active Crydee pool.
- [x] Added an F2 NPC visibility debug dump with position, distance, model-load state, mesh visibility, and bounds.
- [x] Added a first-step HUD hint telling players to face a named character and wait for the `E` prompt.
- [x] Added `npm run validate:content` with checks for region pools, transitions, quest refs, dungeon refs, loot tables, item rewards, and environment model paths.
- [x] Fixed a real validation failure: `rift_harbinger` now drops `wardens_seal` instead of missing `warden_seal`.
- [x] Added a HUD tutorial checklist driven by real player actions: move, talk, inventory, map, attack, dodge, and loot pickup.
- [x] Added an animated in-world focus ring for the active NPC interaction target.
- [x] Fixed the Babylon `DynamicTexture` canvas typing issue that showed up in VS Code/TypeScript.
- [x] Added `npm run typecheck` so editor diagnostics are reproducible from the terminal.
- [x] Refactored active interactions into one sorted resolver path shared by prompts, focus rings, and `E` activation.
- [x] Added generated unique SVG dialogue portraits per NPC id so the cast no longer shares the same portrait.
- [x] Added biome-specific terrain texture plates for forest, coast, wilderness, and warfront ground.
- [x] Switched Babylon terrain material selection to use biome-specific authored ground textures.
- [x] Normalized imported character model instances to center and ground them before animation.
- [x] Kept player and enemy model parents subtly visible instead of fully hidden so imported models remain readable.
- [x] Fixed warfront prop flow so special warfront scatter no longer skips roads, vegetation, and terrain decals.
- [x] Added visible NPC talk bubble/pulse animation while dialogue is open.
- [x] Added player movement/dodge ground pulse feedback.
- [x] Added enemy attack warning circles and overhead windup markers.
- [x] Added outdoor terrain following and soft collision around major authored buildings.
- [x] Added Babylon glow/bloom/FXAA/grain/chromatic-aberration rendering pipeline for a less flat scene.
- [x] Added richer NPC fallback silhouettes with head, hood, shoulders, and arms.
- [x] Added dimensional 3D ground-cover clusters around POIs and starting spaces.
- [x] Upgraded POI markers from plain poles to signposts with glow panels and specular crystals.
- [x] Kept player/enemy animated overlay rigs visible after GLTF load so movement, attacks, and windups read clearly.
- [x] Strengthened player procedural walk, attack, dodge, cape, arm, and leg motion.
- [x] Added NPC talk/idle gesture animation for fallback arms, hood, and shoulders.
- [x] Added role-specific NPC dressing: merchant stalls, trainer rings/dummies, quest plinths, and story banners.
- [x] Verified with `npm run build`, `npm run typecheck`, and `npm run validate:content`.

## Changelog

### 2026-04-28

- P0 interaction targeting now uses explicit active-target resolution for NPCs, region travel, dungeon entry, and dungeon interactables.
- NPCs now have stronger visual readability through nameplates, role markers, focus rings, visible fallback bodies, and an F2 visibility debug dump.
- Crydee's starting NPC cast has been staged closer to the player spawn so the opening scene is easier to test.
- The HUD now has an `E` interaction prompt and a lightweight tutorial checklist driven by actual player actions.
- Content validation is now available through `npm run validate:content`, and one broken enemy loot reference has been fixed.
- TypeScript/editor validation is now available through `npm run typecheck`.
- Active interaction selection now has a registry-style resolver so the UI prompt and actual `E` behavior cannot drift apart as easily.
- Dialogue portraits are now generated uniquely per NPC id with role-colored framing, so characters are immediately easier to distinguish.
- Terrain now uses biome-specific texture plates and warfront regions correctly receive roads and ground decals.
- Imported character models are grounded and centered on load, with subtle readable parent meshes retained for player/enemy visibility.
- NPC conversations now show an in-world speech bubble/pulse, player movement/dodge has ground feedback, and enemy windups show warning zones.
- Outdoor regions now keep the player aligned to sampled terrain and push them around major building collision bounds.
- Scene rendering now has bloom/glow, antialiasing, light grain, and region-tuned rift intensity.
- NPCs and POIs have stronger silhouettes, and playable areas have more dimensional ground cover instead of relying only on flat decals.
- Character animation readability no longer depends on static imported GLTFs: visible overlay rigs now carry walk, attack, dodge, talk, and enemy windup motion.
- NPCs now have role-based environmental dressing so conversations happen inside small authored scenes instead of empty ground.

The highest-priority blockers are:

1. NPC interaction is too permissive. Pressing `E` can open dialogue from far away because `WORLD_SETTINGS.interactionRange` is 35 world units and does not require facing, proximity prompt, raycast, or explicit target lock.
2. NPC visibility is not reliable. NPCs are spawned, but they may be too far from the player, too small, hidden by model-loading fallback behavior, or visually lost in the environment.
3. Character animation is procedural only. There are no authored walk, idle, attack, hit, dodge, death, talk, or NPC ambient animation clips.
4. Audio initialization logs browser warnings. The procedural WebAudio graph is created on first key/pointer event, but startup flow still needs a clean "audio unlock" moment tied to the actual start/continue button.
5. The world lacks gameplay readability. There are buildings, props, decals, and particles, but not enough collision, signposting, silhouettes, interaction prompts, landmarking, or affordance feedback.
6. Backend progression is present but under-validated. Quests, save/restore, region unlocks, dungeon rewards, and world-state variants need tests and debug tooling before more content is layered on top.

## Current Console Findings

Observed console dump:

```text
Babylon.js v6.49.0 - WebGL2 - Parallel shader compilation
RegionalSoundscape.ts: AudioContext was not allowed to start...
Game initialized with Babylon.js
Items loaded: 18
NPCs loaded: 26
Enemies loaded: 18
Regions loaded: 4
Dungeons loaded: 2
Loaded environment for Crydee Frontier (50 buildings, 19 props)
Generated world: Crydee Frontier
NPC3D.ts: Elira Voss: An eager apprentice experimenting with Rift energy.
```

Interpretation:

- Babylon boot is healthy.
- Content loading is healthy at a high level.
- Crydee environment loading is healthy.
- Audio needs a cleaner unlock lifecycle.
- `NPC3D.ts` logging Elira conversation confirms dialogue is being triggered, not just UI noise.
- The lack of visible NPCs is likely visual placement/model/fallback/readability rather than content failing to load.

## P0: Make The Prototype Playable

These must be fixed before adding more content.

### Interaction Targeting

Current issue:

- `WorldManager.handleInteractions()` selects the nearest NPC inside `WORLD_SETTINGS.interactionRange`.
- `WORLD_SETTINGS.interactionRange` is currently 35.
- There is no facing check, no line-of-sight check, no nearest-target UI prompt, and no distinction between "near enough to see" and "near enough to talk."

Required work:

- Reduce talk range to roughly 5-8 world units.
- Add a separate route/dungeon interaction range if those need to stay larger.
- Add a facing cone check for NPC dialogue, probably dot product >= 0.45.
- Add a nearest interactable resolver with priority order:
  1. visible prompted NPC
  2. dungeon interactable
  3. transition marker
  4. POI examine marker
- Add HUD prompt text: `E Talk`, `E Enter`, `E Travel`, `E Open Cache`.
- Only allow `E` when a prompt is active.
- Add a debug overlay showing current interactable id, type, distance, and facing alignment.

Acceptance criteria:

- Pressing `E` in empty space never opens dialogue.
- Pressing `E` behind an NPC does not open dialogue unless very close and intentionally allowed.
- The player always sees what `E` will do before pressing it.

### NPC Visibility and Placement

Current issue:

- NPCs load from `src/data/content/npcs.json`.
- Crydee starts at approximately `(440, 320)`.
- Important NPCs are scattered around Crydee, but some are not in the active region pool, and visible scale/readability is weak.
- NPC fallback mesh is hidden once a GLTF model loads, so bad model scale, bad offset, or delayed model loading can make NPCs feel absent.

Required work:

- Create a spawn/visibility debug command that logs every NPC id, position, distance from player, model load status, and mesh bounding box.
- Add a bright overhead nameplate or quest/merchant/trainer icon above every NPC.
- Keep a subtle fallback silhouette or shadow disc even when the detailed model loads.
- Move the first playable NPCs into an intentional tutorial courtyard:
  - story NPC
  - merchant
  - trainer
  - quest giver
- Add idle facing targets so NPCs orient toward roads, shops, or campfires.
- Add small staging props around NPCs so their role is readable: merchant stall, trainer dummy, scholar table, guard post.

Acceptance criteria:

- From the Crydee start, at least two NPCs are visible without opening the map.
- Every NPC has a readable silhouette and overhead role marker at gameplay camera distance.
- NPCs are never hidden purely because a GLTF detailed model failed or loaded with poor scale.

### Player Feedback and Basic Controls

Required work:

- Add an always-visible control strip or compact help overlay for first run:
  - WASD move
  - Space attack
  - V dodge
  - Q lock target
  - E interact
  - I inventory
  - M map
  - F5/F9 save/load if kept
- Add a first-run tutorial sequence that asks the player to move, talk, attack, dodge, pick up loot, and use the map.
- Add collision or soft boundaries around important buildings and dense props.
- Add player footstep dust or grass displacement while moving.
- Add landing/impact feedback for dodge and hit reactions.

Acceptance criteria:

- A new player can understand what to do in the first 60 seconds without reading source code or guessing keys.
- Player movement, attacks, dodges, and interactions all produce immediate visual feedback.

## P1: Character and Animation Production

The game needs actual RPG character animation. Procedural bobbing is not enough.

### Player Character

Required visual assets:

- Final player model variants:
  - ranger/frontier scout
  - light fighter
  - mage/ritualist
  - armored roadwarden
- Equipment attachments:
  - one-handed sword
  - dagger
  - staff
  - shield
  - bow placeholder, even if not mechanically active yet
- Readable material variants:
  - cloth
  - leather
  - metal
  - rift-touched glow

Required animations:

- idle relaxed
- idle combat
- walk
- run
- strafe left/right
- attack light
- attack heavy or charged
- dodge roll/step
- hit reaction
- death/downed
- interact/talk
- item pickup
- level-up flourish

Engineering tasks:

- Replace procedural-only movement with an animation state machine.
- Preserve procedural weapon trails as overlays, not as the only attack animation.
- Clone and retarget Babylon `AnimationGroup`s per model instance.
- Add animation events for hit frames, footstep frames, and dodge invulnerability windows.
- Add model socket nodes for weapon, shield, back item, and hand VFX.

### NPCs

Required visual assets:

- Commoner male/female variants.
- Merchant variants with packs/stalls.
- Guard/warden variants.
- Scholar/mage variants.
- Priest/healer variants.
- Refugee/civilian variants for world density.

Required animations:

- idle stand
- idle talk
- gesture left/right
- point
- sit/stand
- inspect object
- warm hands near fire
- merchant counting/sorting
- guard scanning horizon

Engineering tasks:

- Add NPC ambient behavior controller.
- Add facing targets and idle animation schedules.
- Add talk animation while dialogue is open.
- Add optional patrol routes for guards and scouts.

### Enemies

Required enemy models:

- goblin raider
- goblin elite
- bandit/reaver
- ashbound deserter
- rift hound
- war wretch
- rift sapper
- rift harbinger
- culvert brood
- culvert overseer

Required animations:

- idle
- patrol
- aggro alert
- run/chase
- attack windup
- attack impact
- stagger
- death
- special/elite attack

Engineering tasks:

- Add enemy animation state machine.
- Add clear telegraphs: ground danger cone, overhead windup flash, attack sound.
- Make enemy hitboxes explicit instead of pure distance checks.
- Add death dissolve, loot burst, and corpse fade.

## P1: Visual Assets and World Art

### Ground and Map Cover

Required assets:

- Region-specific ground albedo/normal textures:
  - Crydee coast grass, dirt, stone, sand
  - forest moss, leaves, mud, roots
  - warfront ash, mud, churned road, blood/rust stains
  - wilderness road gravel, grassland, dry scrub
  - dungeon stone, sewer water, moss, rift crystal floor
- Ground decals:
  - cart ruts
  - hoof marks
  - boot trails
  - scorched craters
  - rune scars
  - flower/grass clusters
  - puddles
  - broken arrows/weapons
  - camp ash
- Ground cover meshes:
  - grass clumps
  - reeds
  - fern clusters
  - mushrooms
  - battlefield debris
  - rubble piles
  - road stones
  - roots

Engineering tasks:

- Create a terrain dressing system with density maps per biome.
- Use instancing/thin instances for repeated grass, rocks, debris, and flowers.
- Add culling by camera/player distance.
- Add region-specific material palettes and texture atlases.
- Add walkable-road visual language so routes are visible without giant markers.

### Buildings and Landmarks

Required assets:

- Crydee keep:
  - gatehouse
  - walls
  - courtyard
  - banners
  - guard posts
  - blacksmith
  - merchant stalls
  - chapel/prayer space
  - mage workbench
- Forest outskirts:
  - ranger station
  - collapsed watchtower
  - overgrown ruins
  - rope bridges or palisade fragments
  - hunting camp
- Warfront:
  - muster camp
  - trench lines
  - barricades
  - broken siege equipment
  - signal tower
  - redoubt fortifications
  - culvert entrance
- Outer roads:
  - roadwarden gate
  - caravan staging yard
  - tollhouse ruins
  - relay station
  - eastern passage checkpoint
  - sealed nexus
- Dungeons:
  - modular entrance rooms
  - tunnels
  - doors/gates
  - caches
  - ladders/stairs
  - rift node chambers
  - boss arena set pieces

Engineering tasks:

- Introduce named landmark prefabs with authored collision.
- Add a building placement validation pass to prevent floating, clipping, or buried models.
- Add world-space labels for major landmarks only, not every object.
- Add minimap/map icons that match visible landmarks.

### Props and Interactables

Required assets:

- chests/caches
- barrels/crates with variants
- bedrolls
- cooking pots
- campfires
- lanterns
- road signs
- quest boards
- supply carts
- weapon racks
- training dummies
- rope coils
- books/maps
- rift stabilizers
- signal beacons
- corpse/shroud variants for warfront

Engineering tasks:

- Create `Interactable3D` runtime model:
  - id
  - prompt text
  - action type
  - range
  - facing requirement
  - one-time/respawnable state
  - VFX state
- Replace one-off interaction checks with this registry.
- Add hover/prompt outline or glow.
- Add animation when used: chest open, beacon pulse, cache dissolve.

## P1: Combat and Gameplay Feel

Current combat works at a prototype level but needs readability and structure.

Required work:

- Add explicit player attack arcs and enemy hurtboxes.
- Add enemy attacks with visible warning zones.
- Add stamina or cooldown UI for dodge if mana remains its resource.
- Add basic enemy roles:
  - melee chaser
  - heavy telegraphed striker
  - fast flanker
  - ranged caster/sapper
  - elite/boss
- Add lock-on indicator above target and on minimap.
- Add hit pause or micro camera shake tuned per impact.
- Add block/parry decision: either implement or avoid implying it.
- Add enemy leash zones so enemies do not chase forever.
- Add encounter completion rewards and clear encounter state.

Acceptance criteria:

- Player can tell who is attacking, when the attack lands, and how to avoid it.
- Every combat encounter has a readable start and finish.
- Combat deaths recover cleanly and do not corrupt save/progression state.

## P1: Quest, Progression, and Backend Systems

Existing backend strengths:

- JSON content managers load items, NPCs, enemies, regions, quests, and dungeons.
- `QuestJournal` tracks active/completed quests and rewards.
- `RegionProgression` tracks unlocked regions, POIs, encounters, dungeons, rewards, and world-state tags.
- `SaveManager` stores player, quest, region, and world snapshots.

Required backend work:

- Add unit tests for:
  - quest start/progress/complete/reward
  - duplicate quest prevention
  - save/load round trip
  - region unlock requirements
  - world-state variant activation
  - dungeon reward one-time claim
  - encounter resolved state
- Add content validation script:
  - every NPC in region pools exists
  - every enemy id exists
  - every quest objective target exists
  - every item reward exists
  - every transition target region exists
  - every dungeon entry POI exists
  - every model path exists
- Add debug command panel:
  - teleport to region/POI
  - grant item
  - start/complete quest
  - set world-state tag
  - spawn enemy
  - toggle collision/debug bounds
- Add save migration strategy for future `SAVE_VERSION` bumps.
- Add local save slot management or clear-save button in UI.

## P1: UI and UX

Required work:

- Add active interact prompt.
- Add quest objective pinning and directional hint.
- Add NPC nameplates and role icons.
- Add combat target widget.
- Add status effect/cooldown indicators.
- Add death/recovery screen.
- Add settings panel:
  - volume
  - graphics quality
  - mouse sensitivity/camera options
  - keybind reference
  - reset save
- Improve inventory:
  - compare equipped item
  - item rarity styling
  - item categories/filter
  - clear equip/consume affordances
- Improve map:
  - player position
  - discovered/undiscovered POIs
  - current quest markers
  - transition labels
  - region locks and requirements

## P1: Audio

Current issue:

- Chrome blocks WebAudio startup unless it happens after a real user gesture.
- Warnings are being printed around `RegionalSoundscape.ts` oscillator startup.

Required work:

- Add explicit audio unlock in the start/continue button handler.
- Do not create oscillators until unlock succeeds.
- Store pending region ambience request and apply it after unlock.
- Add master volume and mute setting.
- Add short UI sound effects:
  - button click
  - quest accepted
  - item pickup
  - hit taken
  - enemy hit
  - dialogue open/close
- Add spatial audio emitters for:
  - campfires
  - torches
  - rift anchors
  - dungeons
  - beacons

Acceptance criteria:

- No autoplay warnings on startup.
- Game remains silent until player starts/continues or explicitly enables audio.
- Region ambience starts smoothly after unlock.

## P2: Content Scope for a Polished Vertical Slice

Recommended first playable scope:

- One complete start hub: Crydee Keep.
- One outdoor danger route: Forest Outskirts.
- One dungeon: Culvert Breach or Forest Ruins.
- One boss/special encounter.
- One complete quest chain with 4-6 objectives.
- One merchant, one trainer, one healer/support NPC.
- 8-12 items with meaningful stat differences.
- 4 enemy types plus 1 elite.
- Save/load, death recovery, map, inventory, dialogue, and combat all stable.

Do not scale to more regions until the vertical slice feels good.

## P2: Environment Density Targets

Crydee hub:

- 4-6 major buildings.
- 8-12 NPCs/civilians including non-interactive ambient NPCs.
- 30-50 authored props.
- 100-200 instanced ground-cover pieces in visible hub radius.
- 3-5 clear routes out of the hub.

Forest route:

- 2-3 landmarks.
- 4-6 enemy encounters.
- 2 safe pockets/camps.
- 300-600 instanced vegetation pieces.
- 50-100 decals.

Dungeon:

- 6-10 rooms.
- 2 traversal gates/locks.
- 3 enemy encounters.
- 1 cache/reward.
- 1 boss/elite or final scripted encounter.

## P2: Performance and Build

Required work:

- Add FPS/debug stats overlay.
- Track draw calls, active meshes, particles, lights, and texture memory.
- Convert high-count vegetation/debris to thin instances.
- Limit point lights around player or bake emissive-only props where possible.
- Pool particles for repeated effects.
- Split Babylon/loaders/materials chunks further if needed.
- Add asset size budget:
  - max texture dimensions
  - max model triangle counts
  - max animation clips per character
- Add low/medium/high quality presets.

## P2: QA Checklist

Smoke tests:

- New game starts from no save.
- Continue from save works.
- Corrupt save fallback works.
- Player can talk to first NPC.
- Player can accept first quest.
- Player can fight and kill an enemy.
- Enemy can kill player and respawn works.
- Player can pick up loot.
- Inventory equip/consume works.
- Map opens and shows current region.
- Dungeon entry and exit works.
- Quest completion unlocks region/route state.
- Audio starts without browser warnings.

Visual tests:

- NPCs visible in Crydee within first 10 seconds.
- No floating buildings in Crydee.
- No buried props at POIs.
- Ground decals do not z-fight badly.
- Player and enemy silhouettes are readable at gameplay camera distance.
- Night/dark/rift lighting does not hide interactables.

Regression tests:

- `npm run build`
- content validation script
- save/load round trip tests
- quest/progression unit tests

## Suggested Implementation Order

1. Fix interaction targeting and prompt UI.
2. Fix NPC visibility/readability and Crydee starting composition.
3. Fix audio unlock warnings.
4. Add debug tools for NPCs, interactables, POIs, and quest state.
5. Build first-run tutorial flow.
6. Add animation state machine and wire animation events.
7. Replace or augment character models with rigged animated assets.
8. Build a dense, polished Crydee hub.
9. Polish one combat route and one dungeon.
10. Add tests/content validation.
11. Optimize repeated visual assets.
12. Package first playable vertical slice.

## Immediate Bug Tickets

### BUG-001: E opens dialogue too broadly

Priority: P0

Fix:

- Split `interactionRange` into `npcTalkRange`, `routeInteractionRange`, and `dungeonInteractionRange`.
- Add facing cone and active prompt requirement.
- Change `handleInteractions()` to use an interactable resolver.

### BUG-002: NPCs not visibly appearing

Priority: P0

Fix:

- Add NPC debug dump.
- Add nameplates/role icons.
- Validate model scale and bounding boxes after `createCharacterModelInstance()`.
- Keep fallback marker visible until detailed model is confirmed visible.
- Reposition first Crydee NPCs into the opening courtyard.

### BUG-003: No real character animations

Priority: P0/P1

Fix:

- Add animation clips and state machine.
- Start with player idle/walk/attack/dodge/hit/death.
- Then add NPC idle/talk and enemy idle/chase/attack/death.

### BUG-004: AudioContext warnings

Priority: P1

Fix:

- Defer `AudioContext` creation and oscillator start until start/continue click.
- Store pending region ambience and apply after unlock.

### BUG-005: World lacks collision and affordance

Priority: P1

Fix:

- Add collision primitives for buildings, major props, and dungeon walls.
- Add interactable prompts and outlines.
- Add path/landmark signposting.

## Definition of Playable

The game should be considered playable when:

- A new player can start, understand controls, find an NPC, accept a quest, fight an enemy, receive loot, save, load, and travel or enter a dungeon without developer explanation.
- The screen always communicates what can be interacted with.
- NPCs, enemies, routes, and landmarks are visible and readable.
- The first 10 minutes contain no console warnings that indicate broken user-facing behavior.
- The vertical slice has enough art, animation, sound, and feedback to feel intentional rather than placeholder.
