# Art bible | lived-in frontier, strange intrusion

**Current production overlay:** Apply `VISUAL_POLISH.md` first. It sets shape, material, motion and lighting proof criteria for the Long Acre build; the palette and Crydee kits below are earlier regional design suggestions.

## Style and camera

Stylised realism tuned for the actual Three.js gameplay camera: large coherent forms; restrained detail; materially believable wear; not toy-like, but not photographic noise. Test silhouette against midtone scenery before adding texture work. Preserve the active camera unless a sample shows a real readability failure. Preview from movement, exploration and combat distance, plus a close shot to check skinning. Author a face only as finely as the closest approved interaction requires.

| Environment | Starting palette, original | Reading priority and contrast |
|---|---|---|
| Crydee quay | slate `#56616A`, tarwood `#503D31`, canvas `#B8AA91`, verdigris `#58776D` | Warm window against grey morning; repaired boards and wet bands near tide line. A clean walkable edge against visually noisy water. |
| Keep/yard | sandstone `#8E8170`, charcoal `#3F3E3A`, honey `#B58A57` | Gate silhouette framed by low workshops; the yard stays usable under overcast lighting. Metal wear only at edges and handling points. |
| Forest | moss `#566247`, damp bark `#443A31`, silvery fog `#899891` | Darker masses frame a continuous route; the shortcut is found via landmarks, not floating markers alone. Fade intervening trees only as needed. |
| Warfront / culvert | clay `#655049`, linen `#B7A88B`, wet granite `#515956` | Earthworks and tarps read first, then human activity. In the culvert keep an exit silhouette visible and let anomaly light spoil normal reflection. |
| Kelewan preview | warm plaster `#AE8A65`, lacquer `#302A32`, reed `#9E8959`, accent held pending house checks | Broad roof planes and deliberate thresholds; no one-to-one recreation of a Japanese structure or adaptation concept. |
| Anomaly | ink `#222336`, ice edge `#83CCC3`, muted violet `#7F6D94` | Original VFX. Occasional shape/light discontinuity instead of a constant glowing purple ball. Never rely on hue alone for damage or objectives. |

These are look-dev swatches, not colour management settings or lore. Establish working exposure, tone mapping and material calibration once in the existing renderer; show the same props in quay daylight and deep shade. Use fewer strong lights and a costed shadow policy rather than papering over weak geometry with bloom.

## Modular design and prop families

- Crydee main kit: straight curtain wall, corner, gate arch, wall stair, quay edge/cap, timber service bay. Suggested 2 m grid, 4 m long primary wall bays and 100 mm snap increments; prove it on slopes before committing. Alternate parapet/damaged tops later. Show wall thickness at every walkable entry.
- Harbour props: cleat, net rack, barrels, rope coil, planked workboat section, sail bundle, freight scale, repurposed crate. Use contact wear and repair lines, not uniform grime. Keep collision proxies simple and label climbable assets explicitly.
- Wreck kit: intact seam section, broken rib, strange fitting, cargo seal, broken shell of a vessel. Establish the player's local boat first; ensure the unfamiliar piece reads on geometry alone. Newport and Skuldelev sources are material-process analogues, not a template for Tsurani ship canon.
- Forest: 3 distinct trunk forms with separate crowns, 2 rock families, fallen branch, trail markers, hidden lookouts. Instance repeated objects and test shadows. Landmarks are authored, while harmless cover scatter can be seeded.
- Culvert: portal arch, straight vaulted bay, maintenance ledge, spillway, gate and chamber junction. Distinguish active water path from optional player path; lighting can lead without painting every edge yellow.
- Faction silhouettes: Kingdom broad rounded capes/brim and layered cloth; Tsurani a deliberate panel rhythm and compact helmets; Moredhel uneven travel layers and scouts' gear. Colour is secondary to silhouette; portfolios do not define ethnic appearance. Test three neutral silhouettes in grayscale at real camera distance.

## Animation and VFX

Humanoid minimum: idle, walk, run, turn/stop, interact, wind-up/strike/recover, hit, death; add dodge if already supported. Workers need carry, set down, sweep/repair and a look-up reaction. Use in-place locomotion unless the game has a verified root-motion controller. At the actual speed, check stride and hand contact and test through collision. Attach equipment to named sockets, not a bone-array index.

Troll: non-human mass distribution; force reads through foot pressure and recovery rather than motion blur. Cho-ja: distinct locomotion, antenna/jaw movement and communicative beats; prototype joint design before meshes. Store hit timing in explicit runtime data, not guessed offsets from imported clip names. Gameplay deadlines are not tied to display FPS: 30 and 60 FPS playbacks must grant the same number of hits.

VFX families: moving cloth/smoke (ambient), visible contact and dust (feedback), shape/contrast on enemy commitment (telegraph), unstable outline/light and particles (rift). Build reduced-motion equivalents with no mandatory camera shake, a lower flash option and readable static cues. Audio: light footsteps/rope/water for quay, dense soft leaves in forest, drip/air pressure in Culvert; use rights-cleared recordings. Keep encounters legible with sound muted and at low settings.

Review sheet: normal camera still, side-lit still, 3-second movement capture, after-state still, silhouette strip, source IDs, licences, triangles/material slots/textures, and owner decision. Asset viewer is useful, but the final check is always an in-engine scene.
