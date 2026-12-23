# Three.js continuation roadmap

## Current visual checkpoint: Long Acre first

For the existing build shown in the screenshots, run this narrow polish lane before authoring large regions. Do not discard passes already complete. Hold content and performance baselines while working, rather than substituting the old public progression as the current game.

1. **LP-00:** reconcile active source and stage matching dialogue/cottage/inn captures; select local reference images. Exit: exact anchor, rig and material discovery, live shot replay and scope signed off.
2. **LP-01:** one existing NPC outfit/hair silhouette and material upgrade, same rig. Exit: dialogue and creator-compatible previews, regression evidence and comparable frame metrics; approve one result before replicating.
3. **LP-02:** one cottage light hierarchy fix with a dark inn comparator. Exit: retain hearth glow, recover floor and doorway detail, no global grading or navigation regression.
4. **LP-03:** one locomotion/turn/stop or strike animation proof. Exit: camera-matched clip, solid plant and socket timing, unchanged controls and hit logic.
5. **LP-04:** one street/market approach with readable building hierarchy; then one night lamp cluster, as separate tickets. Exit: no added obstructions; repeated facade/ground treatment mitigated; frame budgets measured.

`VERTICAL_SLICE.md` below the immediate priorities remains an earlier proposed Crydee content track. Do not implement it as the opening unless Matt chooses to do so.

North star: the player can recognise a practical Far Coast settlement, the pressures of the Riftwar and the motives of opposing forces without reading a lore dump. Scale comes from connected places and visible consequences, not total square kilometres. The open world can stream behind hills and gates; it need not load one monolithic scene.

## Gates, in dependency order

| Gate | Build or reconcile | Exit evidence |
|---|---|---|
| G0 Branch truth | Audit active Three.js branch and both agents' work; capture known-good public/legacy behaviour separately. Choose one integration base. | Current SHA, dirty status, script inventory, renderer and actual quest/save status documented; no discarded work. |
| G1 Behaviour parity | Preserve content IDs, quest/inventory/save contracts, movement controls and existing transition logic. Add thin presentation adapters only where needed. | Headless or browser replay of dispatch chain; rejected turn-in; duplicate prevention; reload and re-entry. Record unresolved legacy differences. |
| G2 Visual proof | Build one real harbour kit piece, two readable patrol silhouettes and one encounter arena. Existing camera first; redesign only if tests show a problem. | Real GLB in deployed-like Vite preview, animation clips pose correctly, collision and hand sockets work, normal-camera and close captures, repeatable export. |
| G3 Living Crydee | Quay, gate, yard, wreck overlook and forest edge; civilian routines and scene cues. | Walk from spawn to overlook without debugging overlays; tide/work audio, three routines, and visible emergency state; no nav blockage on route or doors. |
| G4 Frontier quest slice | Forest cart route and shortcut, warfront, original Culvert Breach; existing dispatch outcome retained. | First full route works at normal camera; playthrough and failure cases; before/after screenshots from identical framing; stable save/reload. |
| G5 Reach the Outer Roads | Port merchant post, caravan wreckage, Eastern Passage and Nexus with consequence states. | Existing quests and equipment preserved; revisit after travel; 10 streaming round trips without increasing retained per-zone assets; browser WebGL2 smoke on the chosen targets. |
| G6 Release candidate | Remove Babylon only if retained content parity, fallback/rollback, image and IP review, accessibility and performance gates pass. | Verify production paths/decoders; build and release evidence; baseline rollback retained. Check rights before public distribution. |

A passed gate should not be rebuilt for consistency alone. If one scene is already advanced, attach the missing evidence and continue from the actual blocking dependency. Illustrative planning bands, not commitments: audit 1 short session; a proven kit/rig/export loop 2-5 focused sessions; first dense playable slice several weeks depending on asset availability and existing code. Scope is fixed by exits, not dates.

## Next releases after the slice

1. **Eastern Passage / inland relay:** one playable trade outpost, a working merchant inventory and a faction dispute about reopened supply. Extend existing `outer_roads_secured` / ritual states only after checking active IDs. Make merchant prices, escort outcomes and road safety react to play.
2. **Krondor district:** one waterfront ward with one gate, inn and customs office, not an entire city. Build the civic loop (arrivals, services, routes and undercity access) before the skyline. Use period-safe references; later legacy-game plots do not occur automatically.
3. **Elvandar / mine branch:** one diplomatic encounter and one traversal detour. Add a distinct forest landmark, dwarven guarded spaces and rival interpretations of ancient artefacts. Do not treat the Valheru as mass-spawn mobs.
4. **Kelewan:** one estate and a recurring household cast, then a Cho-ja encounter with diplomacy as well as combat. Expand when the design makes house obligations and routines playable; retain Midkemia as a functioning world while the player crosses.
5. **Only when justified:** companions after save and encounter contracts stabilise; further skill trees after at least two existing combat styles are meaningfully different; procedural dungeons after the hand-authored culvert and mine prove reusable tiles and non-repetitive encounters.

New-region intake: write one economic purpose, one traversal identity, one faction pressure, two visible world-state changes, a primary and alternate route, one authored encounter, reusable asset kit and one smoke/reload fixture. Reject regions that duplicate another region's job or require a new core system without a testable benefit.
