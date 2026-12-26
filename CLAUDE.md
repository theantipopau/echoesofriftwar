# Echoes of the Riftwar

A single-player action RPG set in Raymond E. Feist's Midkemia, in TypeScript, Three.js and Vite.
It is being rebuilt from Babylon.js: `/three.html` is the new game, `/` is the old one.

## Where things are

| Path | Holds | May import |
|---|---|---|
| `src/core/` | Rules: quests, dialogue, saves, stats, combo timing, weather | Nothing that renders. `tests/coreBoundary.test.ts` enforces this |
| `src/data/content/` | All content, as JSON. `worlds/crydee.json` and `worlds/country.json` lay out the land | |
| `src/world/` | Terrain maths and Rapier physics | core |
| `src/render/` | Stage, shaders, asset loading, camera, world view | world, core |
| `src/actors/` | Player, foes, fauna, character animation | render, world, core |
| `src/vfx/`, `src/ui/` | Particles, trails and spell effects; HUD and input | |
| `src/audio/` | Synthesised sounds, music and spoken lines. `voices.json` casts the voices, `spoken.json` lists the recordings (`scripts/record_voices.py`), `music.json` holds the tunes | |
| `src/three.ts` | Wires it all together and runs the loop | everything |
| `src/entities/`, `src/systems/`, `src/main.ts` | The Babylon game. Fix faults only; do not extend | |
| `scripts/blender/three/` | Python that builds every new model and animation | |

## Rules

- Content comes from JSON. Do not put names, stats, positions or dialogue in code.
- Read `docs/LORE_BIBLE.md` before adding kit, foes, buildings or places. The setting is the
  Riftwar: roughly late 13th century for the Kingdom, and no metal for the Tsurani.
- Read `docs/ART_BIBLE.md` before adding or changing a model.
- One unit is one metre. +X is east, +Z is south, the sea is at Y 0. Characters face +Z in their files.
- Models are built by script, so change the script and rebuild; do not edit the `.glb`.
- Do not add Cloudflare Durable Objects or Browser Rendering. They are billed by use.
- Stop and report rather than refactor outside the task.
- Do not commit or push unless asked.

## Before finishing

```bash
npm run typecheck
npm test
npm run validate:content
npm run build
```

For anything visible, start `npm run dev` and run `npm run playtest`. It plays the game with real
keys in Chrome, checks the outcomes and saves screenshots to `build/logs/screens`. Look at them.
`PART=walk`, `talk`, `fight`, `war`, `book`, `delve`, `roam`, `evenlight`, `host`, `fronts`, `south`, `rift`, `keep`, `pad`, `touch`, `rain`, `sound`, `ride`, `wits` or `assize` runs one part; run up to three side by side.
