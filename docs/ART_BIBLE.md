# Art bible

What the Three.js version looks like, and what a new asset must meet. What things *are* (kit,
peoples, places) is in [LORE_BIBLE.md](LORE_BIBLE.md); that document wins.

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

- Glass at dusk: blue-green panels (`--glass`) over the world, pale text, and one warm colour, `--lamp`.
- A lit lamp means done: quest steps, skill ranks, the steps of making a hero, and the loading bar all use it. Do not use the lamp colour for decoration. It also marks the main button and the chosen option.
- One typeface, Optima or Candara, already on the player's machine. Nothing is downloaded.
- Over the world, show only what is needed now: health, breath, one quest with its distance, the map and one hint. Everything else is in the book, and the list of keys is in its menu.
- All colours are variables at the top of `src/ui/hud.css`.

## Age and stubble

The `old` shape in `build_people.py` adds folds, bags and hollow cheeks. `faceAge` in `Face.ts` gives it in full to people with grey hair and a little to others. `faceStubble` shades the jaws of about half the men. Both come from the face's number, so a person always looks the same, and face 1 in the creator has neither.

## The logo

`public/brand/riftwar.svg` is the word, cut in stone and torn by one bent line of lamp gold. `public/brand/emblem.svg` is a
six-sided lantern with the same tear. "Echoes of the" is set above the word in the interface's own typeface. Copies are kept in `site/`.
Do not recolour the tear: it is the only gold in the mark.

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

- `OcclusionPass` finds three things from depth at half size: shade in corners, small shadows close to things, and shafts of light past whatever stands before the sun. It has no sun indoors or underground.
- A place with `after` in `country.json` is put up when that quest is finished, and not before.
