# First playable open-world route | Dispatches under the war road

**Earlier content proposal:** Crydee and Culvert are not instructions to replace the current Long Acre opening. Use the active story/route and `VISUAL_POLISH.md` for the immediate work.

## Keep two layers distinct

**Parity release** runs the existing storyline on new presentation. **Optional redesign** adds negotiation/stealth after the parity release. Do not remove the current boss/cache route or change save/quest IDs to make it fit the new art. The legacy guide and runtime may differ. Resolve acquisitions, tags and eligibility against the active checkout and fixture evidence first.

Target first pass: a continuous-feeling 15-25 minute route on first play. This is a pacing target, not an established duration. Keep a test fixture for each named stage. Route segments should have distinct jobs rather than additional distance for its own sake.

| Beat | Player action | Environment and NPC choreography | Evidence |
|---|---|---|---|
| 1. Working quay | Read the unfamiliar fitting and speak with a salvager or existing quest lead. | Local repair station contains normal fittings first; salvage placed where player sees it above water. Cargo workers move once per schedule loop, not per spawn. | Quay-to-keep view; interaction can be repeated without quest reward duplication. |
| 2. Yard / road choice | Receive or discover the existing frontier objective, choose cart road or foot trail. | Gate clerk clears wagons; forester shows wood signs; smoke plume and activity offer directional cues. Provide a non-combat return path when road is nominally safe. | No hard camera occlusion; traversable without debug overlay or guessing map orientation. |
| 3. Warfront | Talk to Rennic and Tavia, verify the original chain. | Officer watches a busy junction, Sella handles supply; distinguish messenger's route from sentry posts. Seed an opposing human motivation via traces, not unverified attribution. | Existing objective progression and available dialogue match expected world flags. |
| 4. Culvert | Approach through original quest gate, enter, resolve encounters, collect dispatches. | Breach Entry, Maintenance Run, Seep Gallery and Rift Heart per legacy guide if still current. Funnel space through water engineering. Final encounter holds a clear silhouette and a visible reward route. | Playable round trip, one `krondor_dispatches` acquisition path unless existing logic intentionally supports two idempotent paths. |
| 5. Turn-in and revisit | Hand over dispatch to Rennic and reach Outer Roads. | Show a signal cart/brazier, supply activation and road traffic; Ves, Hal and Sella controlled by verified state IDs. Show one actual change even if HUD is hidden. | `warfront_culvert_stabilized`, `route_krondor_secured`, `captain_rennic_return` as applicable; item consumed once; return before/after screenshot pair. |

### Optional fork, only after explicit approval

A named *original* Tsurani officer wants to extract a stranded unit, not loot the anchorage. Three paths: fight retains existing outcome; stealth bypass costs information or a longer route; a ceasefire requires listening and a visible exchange. All three converge on the dispatch turn-in, with separately stored outcome consequences. No route can be uniquely required to progress. Test failure recovery from declined truce; interrupted dialogue; leaving/reloading mid-encounter; fighting after parley; killing an NPC before it can open a required passage. Separate authored state from faction-wide hostility. Inspiration: L04; this is not Hartraft's story.

### NPC work loops and asset order

Rennic: boards/maps to gate; after turn-in inspects road departure. Tavia: signal location and briefing with a sealed pouch. Sella: weigh crate, mark ledger, later supervise arriving cargo. Ves and Hal become explicit post-state actors only if existing condition supports it. Assign protected work positions away from player funnels; quest-critical interaction stays accessible if routines cannot resume.

Build order: stable camera anchor and route greybox; one wall/quay seam; six kit modules; ship timber/fitting; worker plus two patrol silhouettes with 3 clips each for first render; four quest NPC variants; troll blockout only after route footing is proven; culvert kit and Overseer animation; ambient pass; accessible telegraph/response. Commit identifiers and asset contracts jointly before both worktrees write. Deliver one testable sub-piece at a time; do not wait for the full scene to land.
