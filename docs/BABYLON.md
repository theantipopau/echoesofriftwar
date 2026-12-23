# The Babylon game

Notes on the first version of the game, which still runs at `/`. Fix faults only; new work goes into the Three.js game.

### Asset Pipeline

Texture payloads are optimized headlessly through Blender. The tool keeps every file
name and format intact, so no glTF `images[].uri` entry or TypeScript texture path
changes, and normal maps are never filtered through an sRGB curve.

```bash
# Report what would be resized (dry run, changes nothing)
npm run optimize:textures

# Actually rewrite the oversized textures
npm run optimize:textures -- --apply
```

Budgets default to 2048px for colour maps and 1024px for normal/ORM maps, and
override per run with `--color-size` and `--data-size`. Blender is located
automatically; set `BLENDER_PATH` to point at a specific install. Because the
source textures are tracked in git, an applied pass is reverted with
`git checkout -- public/models public/textures public/vegetation`.

Creature models are generated the same way, from primitives, so new enemies can be
added without an external DCC round-trip:

```bash
npm run generate:creatures              # report the models without writing
npm run generate:creatures -- --apply   # write public/models/creatures/
```

Generated creatures are registered in
`src/systems/visual/characterModelMappings.ts`. `ENEMY_MODEL_BY_ID` is consulted
before `ENEMY_MODEL_BY_TYPE`, so an id entry overrides a humanoid fallback — that is
how `forest_spider` renders as a spider even though it is typed `bandit` for
balance. Creature models carry their own baked colours, so they deliberately have
no `tint`: a tint would overwrite the exported base colour rather than modulate it.

NPCs work the same way, one model per named NPC rather than per archetype, so a
roadwarden and a merchant no longer share a silhouette:

```bash
npm run generate:npcs                 # report the models without writing
npm run generate:npcs -- --apply      # write public/models/npcs/<npcId>.gltf
```

The archetype (`guard`, `roadwarden`, `ranger`, `mage`, `priest`, `elder`,
`merchant`, `caravan`, `marshal`, `engineer`, `relay_scout`, `veteran`,
`dispatcher`, `signalmaster`, `chronicler`, `scout`, `herbalist`) selects gear and
stance; each NPC then carries its own authored `height`, `girth` and `shoulders`,
so the roster resolves through `npcModel(id)` with a uniform `scale: 1`. Regenerating
is safe and idempotent.

`scripts/blender/blender_kit.py` holds the plumbing both generators share —
argument parsing, materials, primitive wrappers and the glTF exporter — so a fix to
the export contract lands in one place. `scripts/blender/humanoid.py` holds the
shared humanoid rig and gear vocabulary, used by both the NPC and player
generators.

The player is generated too, and is deliberately not an NPC archetype:

```bash
npm run generate:player                 # report without writing
npm run generate:player -- --apply      # write public/models/player/Riftwarden.gltf
```

It has its own silhouette — broader shoulders, a longer-legged stance, a split
travelling cloak, a one-sided rune pauldron and a rift circlet — and bakes no
weapon, because `Player3D` already drives a primitive sword from combat state.

The primitive limb rig in `Player3D` is a load-failure fallback only. It is hidden
when a real model binds, so the player is not a second body ghosted over the first.

### Scenery props

Vegetation is generated geometry rather than the PNG billboards it used to be, so
it takes real light and holds up when the camera orbits.

```bash
npm run generate:props                 # report without writing
npm run generate:props -- --apply      # write public/models/props/<kind>_<variant>.gltf
```

The set is derived from what the regions actually place, counted in
`RegionEnvironments.ts` and the scatter tiers in `WorldManager`: `bush` (~50% of
the scatter, 12 authored), `tree` (~30%, 17 authored) and `fallen_log` (~20%,
2 authored), two variants each. `grass` has no placement in any region, so it
keeps its billboard rather than being modelled speculatively.

Each prop is exported as one joined mesh and placed as an `InstancedMesh`, because
scenery is scattered 55-220 times per region. `PropModelRegistry` loads and
grounds each model once by bounding box, then instances it; a model that is
missing or corrupt resolves to null and the caller keeps its billboard, so the
fallback stays load-bearing.

Two placement details matter. Props are positioned with `sampleGroundSurface`,
which reproduces the ground mesh's own bilinear interpolation, because
`sampleTerrainHeight` alone sits up to ~1.5 units from the rendered surface --
enough to bury a bush entirely, where the old billboards were lifted into the air
and never had to agree with it. And the registry parks its template sources below
the world rather than hiding them, because Babylon gates per-instance activation on
the source's own `isVisible`.

### UI icons

The icon set is generated as 2D art, not geometry-derived texture. Icons render at
10-26px, where a rendered-and-baked surface would cost more than it returns, and
the set wants a flat, colour-coded silhouette that matches the DOM panels around
it. The generation still goes through Blender, which draws into an image datablock
and writes the PNG -- so the palette, the stroke weight and the alpha handling are
one place, not twenty-one hand-tuned files.

```bash
npm run generate:ui-icons                # report without writing
npm run generate:ui-icons -- --apply     # write public/icons/ui/*.png
```

Every key comes from a place the screens already ask for, not a generic fantasy
list: the six POI types and two hostile tiers in `regions.json`, the seven `type`
values in `items.json`, the three equipment slots `GameManager` hands the
inventory panel, and the quest journal's panel and objective states.

`uiIcons.ts` owns the name mapping and the fallback. A generated file that will not
load falls back to a pre-existing hand-drawn SVG where one means the same thing
(`quest`, `poi-town`, `poi-camp`, `poi-dungeon`, `poi-rift`); otherwise the `<img>`
is unhooked and the element collapses to nothing, leaving the objective text, the
inventory card and the map's coloured dot to carry the information on their own.
The resolution is remembered per key, because the navigation shell rebuilds every
180ms and would otherwise re-request a missing file five times a second.

### The Babylon game (`/`)

| Action | Key / input |
|--------|-----|
| Orbit camera | Left-drag |
| Zoom camera | Mouse wheel |
| Move | W/A/S/D or arrow keys |
| Attack | Space (near enemies) |
| Interact / Talk | E (near NPCs) |
| Inventory | I |
| World map | M |
| Equip/Unequip | Click items in inventory |

### Input ownership

`InputManager` is the only keyboard store. `Player3D` used to keep a private one
behind its own `keydown`/`keyup` listeners, which meant a key held when a panel
opened kept walking the player behind it -- and Shift drains mana, so a stuck
Shift would run the bar to zero and lock out dodging. The player now reads
through `InputManager`, and `UIManager.syncInputFocus` suspends it whenever the
inventory, the world map or dialogue is up.

Suspension gates `isKeyDown` only, deliberately:

- The `wasKeyPressed` edge still latches, so the key that opened a panel can
  always close it. Gating the edge would lock the player inside the inventory.
- `keys` is not cleared. Clearing it re-arms the `!keys` guard in the keydown
  listener, and the first OS key auto-repeat after a held toggle would then
  latch a second edge and strobe the panel open/closed/open.

## Architecture

### Core Systems

- **GameManager** — Initializes all managers and orchestrates scene setup
- **WorldManager** — Region/dungeon generation, enemy spawning, dialogue, combat, POI discovery
- **RegionProgression** — Tracks unlocked regions, discovered POIs, completed quests, world-state tags
- **QuestJournal** — Active quest tracking, objective progress, quest completion checks
- **UIManager** — UI panels, notifications, route display, inventory
- **DungeonManager** — Procedural interior generation, encounter tracking, interactables

### Entity Classes

- **Player3D** — Playable character with movement, combat, equipment, inventory
- **NPC3D** — Non-player characters with dialogue trees and interaction
- **Enemy3D** — Hostile entities with patrol and combat AI
- **LootDrop3D** — Items that fall from defeated enemies
