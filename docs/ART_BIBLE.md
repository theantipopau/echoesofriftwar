# Art bible

What the Three.js version looks like, and what a new asset must meet. What things *are* (kit,
peoples, places) is in [LORE_BIBLE.md](LORE_BIBLE.md); that document wins.

## Ruins, eyes and finds

- `build_ruins.py` makes what the Grey Summer left, and the wilder plants. Iron there is red with rust, timber is grey, and ivy grows from the foot of a wall up.
- Every animal has eyes: `animal(..., eyes=(y, z, size, colour))` sets a lid, an iris, a pupil and a glint on the skin, wherever that turns out to be.
- A leaf card must come first in the list given to `finish`, or its texture is lost.
- A rare find wears the picture of the plain thing it was made from. `fortune.json` holds the chances, the marks and the names.

## Look

The aim is natural rather than cartoon: muted dyes, weathered timber and stone, thin grass, rough
bark. Bright, flat colour is the fault to look for first. `src/render/detail.ts` gives each material
its surface by **name** (`Tunic`, `Thatch`, `Hair`), so name new materials for what they are made of.

`src/render/surfaces.ts` puts CC0 photographs on the ground, walls, roofs, rock and bark, also by name.
`python scripts/surfaces.py` fetches and packs them; add a new one to its list.


Low-to-mid poly shapes with detailed surfaces, under one warm low sun with a cool sky fill. Shapes are read
from ten metres up, so silhouette and value matter more than surface detail.

- **Land** is olive and straw, not emerald. Dirt is warm, rock is grey-brown, thatch is dull.
- **Kingdom** colours are undyed wool, leather and brown. Gold is only for the Crydee gull.
- **Tsurani** are the only saturated colour in the region: lacquer blue and orange.
- **Goblins** are blue-green with yellow eyes. **Moredhel** are dark, plain and elven.
- Orange on the ground always means a foe is about to strike. Use it for nothing else.

## Numbers

| Kind | Triangles | Size |
|---|---|---|
| Hero | up to 15,000 | 1.8 m |
| People and foes | 5,000 to 11,000 | see `models` in `worlds/crydee.json` |
| Buildings | up to 15,000 | doors 2.1 m |
| Props and plants | up to 3,000 | real size |

Frame budget: 60 fps at 1440 x 810, under 1,500 draw calls and 2 million triangles. All assets for
a region load in under 20 MB.

## An asset is finished when

1. It is built by a script in `scripts/blender/three/`, so it can be rebuilt.
2. Its pivot is at its base, +Y is up, and its front faces +Z in the `.glb`.
3. Solid things have boxes in the matching `.json`, including overhead parts that would block the camera.
4. Characters use the shared skeleton, so every clip in `clips.glb` works on them.
5. It has been looked at in the game, near and at play distance.
6. `npm test` passes: `tests/models.test.ts` reads every `.glb` for missing normals, materials, weights and colours.
7. Anything not made here is in `public/assets/CREDITS.md`, with its licence.

## Animation

- A foot on the ground moves back at one speed. `WALK_STRIDE` and `RUN_STRIDE` in `Character.ts` are the
  metres one cycle covers: change them if you change `WALK_FOOT` or `RUN_FOOT` in `poser.py`.
- There are two sets of gaits. `Walk` and `Run` carry a drawn weapon; `Stroll` and `Jog` swing free arms,
  and `March` carries a pole. Swords, axes and maces hang at the hip until there is a fight.
- A weapon lies aslant in the fist (`SLANT`) and a wrist bends no further than `WRIST`. Past that the
  blade gives way, not the arm. The forearm takes half of the hand's twist.

- A clip is cut at the waist when it plays (`cut` in `Character.ts`). For the clips named in `ON_FOOT` the
  legs keep walking under it, and the hips turn to the way the feet go.
- Loose cloth hangs from the heights in `HANGS` (`wardrobe.ts`) and is swung in the vertex shader.
- A four-legged foe is one `animal(...)` in `build_country.py`: `body`, `head` and `leg0` onwards, each with
  its hinge. Its feet belong at Z 0.

Clips are at 30 fps and play in place; code moves the body. `clips.json` holds each clip's length
and the seconds in which its blow can land. Change timing in `scripts/blender/three/poser.py` and
rebuild `clips`: the game reads the manifest, so nothing else has to change.

## Bodies and rooms

- Goblins and trolls are the man's body reshaped by `swell` in `build_people.py`, with their own entry in `KINDS`
  for eyes and features. They share the skeleton and the clips.
- Rooms are laid out in `worlds/interiors.json` from the `indoors` group of `build_country.py`. Their walls face
  inward only, so the camera can look in from outside.
- `scripts/record-tales.mjs` records the story clips for the website.
- A shot in `tales.json` may have a `cast`: whose looks to wear, where they stand or walk to, and what they do. Every shot of the opening has people in it.
- Picture quality is automatic until the player chooses. It starts from the name of the graphics card, draws a smaller picture when frames come late, and steps down a setting if that is not enough.
- Test on weak graphics too. `CHROME_ARGS="--use-adapter-luid=<high>,<low>"` makes `scripts/shoot.mjs` use a chosen card.
- People, the horse and the market stalls carry two lighter versions of each mesh in the same buffer, made when the game loads (`src/render/lighter.ts`). Which one is drawn goes by distance from the camera, and shadows use one lighter still. Nothing changes within 10 m.
- A face has eleven moving shapes: `blink`, `jaw`, `smile`, `purse`, `raise`, `frown`, `grieve`, `stare`, `snarl`, and `glance` and `lift` for the eyes. `MOODS` in `src/actors/Face.ts` mixes them. They move only within 11 m of the camera, because moving a face costs more than drawing it.
- Lines are given a mood by the words in them (`src/data/content/moods.json`), and lips follow the recording.
- In a foe's entry, `guards` covers up when pressed, `nimble` springs back, and `craven` runs when the fight is lost. A foe with a spear uses `"attack": "Thrust"`.
- `build_steed.py` makes the horse you ride: one skinned body. `src/actors/Steed.ts` moves its bones, and `GAITS` there holds the walk, trot and gallop. The rider's pose is the `Ride` clip.
- Trees more than 75 m off are pictures of the real models, taken from eight sides when the game loads (`src/render/FarTrees.ts`). A new tree in `TREES` gets its pictures without further work, unless it glows or is clear like glass.
- Noise in shaders comes from the `uNoise` texture. Do not add hashes worked out for each pixel.
- A room is lit from its hearth and candles. Give it `lights` in `interiors.json` to place them by hand: keep
  a light a metre from any wall, or it burns the wall out.
- `export` packs a character's weights and colours into bytes (`pack.py`). The site build then gzips every model, and `src/render/unpack.ts` unpacks it.
- Weld a skin before smoothing it. Edges cut for a texture are pulled apart into a visible ring.
- A wrist is flat, about 58 by 43 mm on a man. The hand and forearm share the bend over six centimetres.
- Hair is combed (`combed` in `build_people.py`): from a parting, back, or down. Its uv says which way strands run, and the hair shader follows it.
- A cap of hair must rise out of the skin over a finger's width, or its edge is a stair.
- An empty hand stays within 13 degrees of its arm. `EMPTY_WRIST` in `poser.py` holds it there; only a weapon may use `WRIST`.
- Wilmot Reave has a body file of his own, `lampkeeper.glb`, from `build_lampkeeper.py`. Use plain `material('Cloak')` for new
  cloth and cut folds into the shape: `cloth_material` paints stripes into the colour.
- A run ends in two steps, in `src/actors/Halt.ts`: the foot with the weight on it holds the ground while the other comes
  down. It only corrects the legs, so speeds, controls and hit times are not touched.

## Villages

- A village needs one roof that is unlike the rest, grass between its roads, and something on each house that tells it from
  the next. `build_street.py` has a porch, a lean-to, a sign and a tiled cottage for this. Place the porch and the lean-to with the
  same `at` and `yaw` as their house.
- `greens` in `country.json` keeps grass inside a village, up to the edge of the roads. No stones or bushes grow on a green.
- Clear glass (`MI_WindowGlass`) is lit by `WorldView.ts` at night in three houses of four, always the same ones.
- A lamp that glows must also light the ground, or it reads as a sticker. Give it an entry in `flames` in `WorldView.ts`. Only the
  five nearest flames are lit at once, so keep a village to five within 18 m of anywhere the hero walks.

## The interface

- A soldier's kit: blackened iron plates (`--plate`, `--beaten`) edged in worn brass with the corners cut off (`--frame`). Every frame, texture and icon is made for this game. Do not copy another game's frames, icons or layout.
- Gauges are notched like the rod the picket measures its river with. Health lies to the left of the level, stamina and focus to the right, and all three drain towards the middle.
- A filled diamond means done: quest steps, skill ranks and the steps of making a hero. `--lamp` is kept for that, for experience, for the main button and for the chosen option. Brass is the colour for decoration.
- Two typefaces, both already on the player's machine: `--title` (Sitka or Palatino) for names and headings, `--face` (Optima or Candara) for everything that is read. Nothing is downloaded.
- Numbers that are compared sit in columns, aligned right. The pack shows what a thing would change against what is worn: green for better, red for worse, always with a sign, so colour is never the only clue.
- A foe marked `heavy` has its life across the top of the screen. The edge of the screen pulses red below 30% health.
- Over the world, show only what is needed now: health, breath, one quest with its distance, the map and one hint. Everything else is in the book, and the list of keys is in its menu.
- All colours are variables at the top of `src/ui/hud.css`.

- `npm run assets:icons` takes the pictures in Blender: each thing worn or wielded from the model the player wears, each trinket from a
  model in `render_icons.py`, each skill as a mark raised on a forged disc, and the frame round the panels. A new item or skill needs a run of
  it (`-- <id>` for one). An item without a `visual.part` also needs a model in `THINGS`.

## Age and stubble

The `old` shape in `build_people.py` adds folds, bags and hollow cheeks. `faceAge` in `Face.ts` gives it in full to people with grey hair and a little to others. `faceStubble` shades the jaws of about half the men. Both come from the face's number, so a person always looks the same, and face 1 in the creator has neither.

## The logo

The title is one object made of two worlds. RIFT is forged Kingdom steel. WAR is layered wood under dark red lacquer, because the
Tsurani have no metal. The rift stands between them, in the cold colour of the Seams, and is the only light. The letters are drawn stroke by stroke in
`scripts/blender/three/build_logo.py` and come from no typeface. `npm run assets:logo` writes `title.webp` to `public/brand` and `site`.
`emblem.svg` is the small mark: a round shield in the same two halves, with the same rift. Copies are kept in `site/`.
Never run the rift across the letters, and never set part of the title in another typeface.

## The rifts

`src/render/Rift.ts` draws each tear on one sheet that turns to face whoever looks. Through it is the red country of the Tamsek: dead river,
tablelands, white sun. The edge is cold and the land inside is hot, and its daylight falls on the ground here. Water climbs in as clear ropes.
`build_war.py` makes only the pools and dry mud at the foot. Keep the view inside dark and rich, or the glare of the edge turns it to chalk.

## The eastern lands

`npm run assets:east` builds `env/east.glb` from `scripts/blender/three/build_east.py`.

- Steppe is gold grass, tall and pale, with few trees. Kites are its only bright colours.
- Slate houses and bronze belong to the Ringing Hills, turf houses to the Downs.
- Orrimund is pale cut stone in level courses, always broken, with cold lamps in rows. Nothing in it is lit.
- A kite's origin is its peg in the ground, so that it swings about the line.
- Region edges and mountains must wander. If the map in the Book shows a ruled line, that is a fault.

## Heads

- A man's or woman's skull is measured, not a stretched ball: `SKULL` in `build_people.py` gives its width, front, back and squareness at each height. Features are pushed into that. Goblins and trolls keep the older shape.
- `HEAD_HEIGHT` in `src/actors/Face.ts` must equal `CENTRE` less how far `seat` lowers a man's head.

## Light on the screen

- `OcclusionPass` finds three things from depth at half size: shade in corners, small shadows close to things, and shafts of light past whatever stands before the sun. It has no sun indoors or underground. It also lays mist in low ground and mirrors the banks in water, which it knows by the picture's alpha: water is the only thing that lowers it, so nothing else may.
- Shadows come in two sets. The first is sharp and reaches `SHADOW_REACH`; the second reaches 150 m and is redrawn every 45 frames. It belongs to a black light, which must stay the second directional light.
- `UpscalePass` blows a smaller picture up to the screen and sharpens it. Low draws at 0.7 of the screen, and ultra above it.
- A place with `after` in `country.json` is put up when that quest is finished, and not before.

## The south country

`npm run assets:south` builds it. Fresh wood is pale and orange, tarred sail is red-brown, and turf roofs sit low. The may tree is the one white
thing in the wood, so keep it rare. Roadside things (fingerposts, shrines, carts, stiles, camps) stand along every road, old and new, and none
of them carries a light: lamps belong to the lamplighters' story.

Beasts are made in one skin: `flesh()` in `build_world.py` melts the parts together, then colours each face from the part it came from.
Shelled things (thornlings, slagbacks, shard-lizards) keep their hard edges with `soft=False`.
