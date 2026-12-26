# Echoes of the Riftwar

![Echoes of the Riftwar](public/brand/riftwar.svg)

A free, single-player action RPG that runs in a browser. It is set in the world of Raymond E. Feist's Midkemia and tells
a story of its own, with its own people, places and war.

**[Play it, or read about it first](https://theantipopau.github.io/echoesofriftwar/)**

![The way in to Wexcombe Keep](site/media/keep.jpg)

## The story

The rivers are running short. The Tamsek, whom soldiers call the Dry Host, dug wells for ninety years because their own rivers
died, and the wells came out in our hills. You begin at a river picket held by nineteen spears, and go from there to the camps,
the wells, and a truce measured by both sides with one rope. South of the farms, a ship is being built to carry that truce home.

## What is in it

- One open country of 21 regions, with 119 people to talk to and 162 quests and notices
- Sword combat with combos and rolls, six spells, skills, armour sets and four strengths of war
- Eight dungeons, and some 25 named leaders who fight harder once they are at half their health
- Rare, epic and legendary finds, and chests hidden in different houses each time you begin
- Eight rivals who remember how you beat them, carry the scars, rob you when they win, and can be hunted down, and a companion you can win over
- 517 recorded lines of speech in many accents; music and sounds made by the game itself
- Four picture settings, from phones and older computers to "ultra"
- Weather, a day and a night, animals, and ruins of a war sixty years gone
- Keyboard and mouse, controller, or touch; four save slots, kept in your own browser

![A leader strikes the ground](site/media/slam.jpg)

## Controls

| Action | Key |
|---|---|
| Move, sprint | W A S D, Shift |
| Strike | Left click or J |
| Roll | Space |
| Spells, once learned | 1 to 6 |
| Talk, open, read, ride, get down | E |
| Gallop, whistle for your horse | Shift, H |
| Pack, journal, skills, map | I, L, K, M |
| Menu and saves | Esc |
| Turn the camera | Hold the right button and drag |

Orange on the ground always means that something is about to strike there.

## Running it yourself

You need a current version of Node.js. Continuous builds use Node 20.

```bash
npm install
npm run dev
```

Then open <http://localhost:5173/three.html>. Add `?debug` for a frame counter. The page at `/` is the first version of the game,
made with Babylon.js; it is kept working but no longer added to. See [docs/BABYLON.md](docs/BABYLON.md).

## How it is made

TypeScript, Three.js, Rapier for physics and Vite.

| Path | Holds |
|---|---|
| `src/core/` | Rules: quests, dialogue, saves, stats, weather. Nothing here draws |
| `src/data/content/` | All content, as JSON: people, quests, foes, items, places, voices, music |
| `src/world/`, `src/render/` | Terrain, physics, shaders, camera |
| `src/actors/`, `src/vfx/`, `src/ui/`, `src/audio/` | Characters, effects, interface, sound |
| `scripts/blender/three/` | Python that builds every new model and animation in Blender |

To add a person, a quest or a place, edit the JSON and run `npm run validate:content`. To change a model, change its script and
run the matching `npm run assets:...` command.

Read these before adding anything: [the lore bible](docs/LORE_BIBLE.md), [the art bible](docs/ART_BIBLE.md) and
[the roadmap](ROADMAP.md).

### Checks

```bash
npm run typecheck
npm test
npm run validate:content
npm run build
```

`npm run playtest` plays the game with real keys in Chrome while `npm run dev` is running, and saves pictures of what it saw.

### Publishing

A push to `main` builds the website and the game and publishes both to GitHub Pages.

## Credits and rights

Third-party models, textures and the voice model are listed in [public/assets/CREDITS.md](public/assets/CREDITS.md).

This is an unofficial, free fan project. "Riftwar" and Midkemia belong to Raymond E. Feist, and this game is not connected with
or endorsed by the author. Its story, characters, art and music are its own.

© 2025 Echoes of the Riftwar. All rights reserved.
