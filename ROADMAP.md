# Roadmap: the Three.js rebuild

The older Babylon roadmap is in `docs/archive/ROADMAP_BABYLON.md`.

| Milestone | State |
|---|---|
| M0 Foundation: project, docs, empty scene | Done locally. Not deployed: Pages publishes from `main` |
| M1 Core: rules separated from the renderer, headless campaign tests | Done |
| M2 Movement: camera, controller, animation, physics | Built. Needs a person to judge the feel |
| M3 Combat: hit windows, hit-stop, telegraphs, foes | Built. Needs a person to judge the feel |
| M4 Crydee: castle, town, harbour, river, forest, UI | Built |
| M4b Open country: fourteen regions, ten new towns, 91 quests, five dungeons, levels, skills, journal, lore, saves, character creator | Built. Needs a person to judge the pace |
| M4c Spells, focus, armour sets, one-of-a-kind weapons, visible loot | Built. Needs a person to judge the balance |
| M4d Weather, running strikes, swaying cloth, Ivenwood and the Cinderlow, ten new foes | Built. Needs a person to judge the feel and the sound |
| M4e New opening in Millbrook, title screen, stepped character creator, story clips, rooms inside every house, new goblin, troll and brigand bodies, website page | Built. The website is not published. Needs a person to judge the opening |
| LP-01 Wilmot's mantle and cap, LP-02 the cottage's light | Built |
| LP-03 Stopping from a run | Built |
| LP-04 Millbrook's street and the Wick House | Built |
| LP-04 Night lamps at the Wick House | Built |
| LP-04 House windows lit at night | Built |
| The wayfarer outfit, wrists, run and idle movements | Built |
| Faces, necks and combed hair | Built |
| Shade in the corners of rooms and under furniture, and a check of every model file (`tests/models.test.ts`) | Built |
| Three written tunes, gusts, rain on the roof, two new kinds of weather | Built |
| Opening: lessons, The Evening Round, Word for the Lamp-Hangers | Built |
| M6 Load size: 65 MB to 39 MB, by packing models | Built. Pictures of ground and walls are the next largest part |
| M5 Remove Babylon | Not started. Play the old campaign through in the new game first |
| M6 Polish: sound, gamepad, touch, load size | Sound, moving faces, load size, controller and touch built. Not tried on a real controller or phone |

## Known gaps

- Every sound is synthesised. Nobody has yet judged them by ear.
- Cloth sways by a sum and not by true cloth physics, so it can pass through a scabbard or a raised knee.
- The ground under a roof or an awning still looks wet, though no rain falls there.
- Moredhel and Tsurani still use the older, plainer bodies.
- Tunics and cloaks are flat: their folds are painted on in even stripes. Wilmot Reave's new mantle (LP-01) is the first with folds in its shape. The rest still need it.
- A busy town view draws about 4.7 million triangles in 1,500 calls, passes for shadow and shading included, which is over the budget in `docs/ART_BIBLE.md`. The calls cost more than the triangles, and people are the largest share.
- Every quest is finished by a rules test (`tests/everyQuest.test.ts`), and parts of the game are played by script. Nobody has played it from start to end by hand.
- Foes walk straight at you and slide round obstacles. Villagers do find paths.
- Merchants hand over their stock, as in the Babylon game. There is no money.
- Ground, walls, roofs, bark and rock are photographed. Leaves, animals and people's skin and hair are still drawn.
- Faces blink, look and speak, but lips follow the length of the words and not their sounds.

## Interface, age and a testable build

- The whole interface was redrawn: title, hero creator, display, talk, book, map and menu. The look is described in `docs/ART_BIBLE.md`.
- Faces have age and stubble, and white hair no longer glows.
- A room's near wall no longer leaves the edges of its posts hanging in the air.
- `npx vite build --mode playtest` makes a built site that the playtest can drive with `GAME_URL`. The normal build has no such handle.

## Over the mountains

- The name is Echoes of the Riftwar again, with a new logo. A public release under that name would need the novelist's permission.
- Four new regions east of the mountains: the Ringing Hills, the Amber Downs, Broadmere and the Unlit Country. The land is two thirds larger.
- 18 regions, 116 quests, 86 people to talk to, 50 kinds of foe and 6 places under the ground.
- The website (`site/`) has the new name, look, map and pictures. GitHub Pages publishes it from `main`, with the game at `play/three.html`.
- Nobody has yet played the new story from start to end by hand.

## Evenlight Hill

- Eleven new people with work to give, a new place, a seventh dungeon and a lantern that stays lit when the story is done.
- 18 regions, 129 quests, 97 people to talk to, 52 kinds of foe and 7 places under the ground.
- New skulls for men and women, pores and freckles in skin, close shadows, light shafts and haze towards the sun.
- WebGPU was tried on a test scene of 1,000 objects and was slower here than WebGL (6.6 ms a frame against 3.4). Moving would also mean rewriting every custom shader. Not planned until that changes.
- `PART=evenlight` plays Charlotte's story with real keys: the draughts, the Draught, the flame, and a reload with the lantern still lit. The ten keepers' own errands are taken as done.
- Far ground and far trees are drawn with fewer triangles, people out of sight are not drawn, and the land is worked out in about half the time at the start.

## Controller, touch and shelter

- The game can be played with a standard controller or on a touch screen. Key names, lessons and the list of controls change to suit whatever was used last.
- Phones start on the low picture quality. The first load is still about 40 MB.
- Rain and snow stop at roofs. Townsfolk hurry home in a storm and come out again after it; the watch and people with work to give stay out. A save keeps the weather.
- Far people are drawn without eyes, brows, buckles and belts.
- `PART=pad`, `touch` and `rain` check all this. The controller is a pretend one and the touches come from Chrome.
