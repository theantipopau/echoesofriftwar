# Render proof

`goblin-walk-render-proof.png` — an offscreen pixel readback of **the goblin the game
itself spawned**, walking under the shipped `CharacterAnimator`, sampled at five
points along the stride and four through an attack. `goblin-walk-render-proof.json`
is the numbers behind the panels.

The subject is `goblin_0`: the live `Enemy3D` in a running game, its own five
skinned meshes, its own 70 rig joints and its own `CharacterAnimator` — the instance
the engine is animating, not a second one built for the measurement. Its materials
are the ones it shipped with and are not restyled for the run (`"rendering": "the
subject's own materials, unmodified"` in the JSON). Nothing is disposed afterwards,
because it does not belong to the proof: `CharacterAnimator.dispose` empties the
chain list, and calling that on the live goblin would leave the game with a goblin
that reports itself as animated and stands still.

The previous run in this file measured a goblin the *proof* created through the
registry. That instance is posed by the same code, so the sheet proved the
mechanism, but it shares no skeleton, no joints and no animator with the one walking
around Crydee Frontier — which is the gap this run closes. The synthetic route still
exists and still works (`prepareProofCharacter`); it is simply no longer what the
sheet shows.

## What it shows

The live goblin deforms, the readback is trustworthy, and the controls are what make
the first claim mean anything.

| panel | pixels changed |
|---|---|
| idle, sample A vs B (12 render passes apart) | **0** — the render path is stable |
| empty render list | exactly `#ff00ff`, 1 distinct colour, 2129 scene meshes excluded |
| camera moved +0.6 x | silhouette centroid follows |
| **walk, four stride steps** | **765, 3099, 1123, 3503** |
| **attack, first quarter vs last** | **1311** |
| control: move the instance 0.12 | 5365 — the readback sees a body move |
| control: write `thigh_l` 0.9 rad | 2384 — the animator's own write path |

Silhouette area across this run's five walk panels is 7249 → 7366 → 6125 → 5646 →
7319 px, and the hip swings 0.163 → 0.244 → 0.144 → 0.202 → 0.189 rad. The skinning
matrices the vertex shader is handed move with them (3212 → 3616 → 3161 → 3334 →
3370), so the deformation reaches the vertices rather than stopping at the joint
tree.

The two control panels are the ones worth looking at. Writing a single rig joint's
`rotationQuaternion` moves 2384 pixels, and that is the exact write the animator
performs, carried to the vertices by the loader's own `Bone.linkTransformNode`
bridge. Without that control a still walk panel would be ambiguous: broken
animation and a blind readback look identical.

The attack row is also the record of the attack-leg decision. This live run's arm
arc is 0.445 → 0.095 → 0.300 → 0.009 rad. The hip's reported `legSwing` is its
quaternion distance from the pose at proof start (0.07642 for the first three
quarters), **not** the local stance angle: the live game may already have posed the
rig before capture. In bind-relative local angles the planted stance is exactly
+0.12 rad at the hip and −0.30 rad at the knee; the skinned-animation regression
test now pins those values and their constancy. A planted attacker has nowhere to
put a stride, so its legs hold that stance; the life in a standing swing comes
from the arms. See `ATTACK_STRIDE` and `ATTACK_STANCE_KNEE` in
`src/systems/visual/characterAnimator.ts` for the measurements behind that.

### The walk counts are a sample, not a constant

The subject is alive and moving, so the walk row is one run rather than an expected
value. Two earlier runs of *identical* code gave adjacent diffs of
`2631, 2342, 3151, 3072` and `721, 3098, 972, 3487`. This fresh run gives
`765, 3099, 1123, 3503`. The stride phase the goblin happens to be at when sampling
starts, and where it is standing, both move.

Read the walk row as a phase-dependent sample, not a lower bound: this run ranges
from **765 to 3503** changed pixels between adjacent stride steps. The invariants
are exact: the idle control is **0**, the empty render list is exactly `#ff00ff`,
both controls move (move **5365**, joint **2384**), and the proof-start-relative hip deviation is held at **0.07642 rad** across the
three planted quarters in this capture. This is a distance from the live rig's
starting pose, not the bind-relative local hip angle; the test pins the latter at
**+0.12 rad** and the knee at **−0.30 rad**.

A fresh run that does not reproduce the table exactly has not found a bug. The
current live capture is **61457 bytes**; `goblin-walk-render-proof.json` records its
exact metrics.

## The knee

The skinned rigs name their knee `calf`, and the leg spec knew only `shin` and
`lowerleg`, so the chain bound hip straight to ankle. The bind gate could not see
it: `>= 2` reads a two-of-three chain as a whole one, so a leg with no knee was
reported as a healthy leg and nothing warned. That is the same failure as the dead
tail chain, wearing a disguise.

Binding it (`HUMANOID` now lists `calf_l`/`calf_r`) and tightening the gate so a
chain that binds some of its segments reports itself changes both numbers that
matter. Measured on this same live goblin, the "before" column being the identical
run with the knee removed from the chain the gate used to accept as whole:

| | before the knee | after |
|---|---|---|
| walk: knee travel | 0° — no knee bound | **40.1°** |
| walk: foot lift | 0.1396 u | **0.2853 u** |
| planted stance: knee | no knee, leg rigid | **−18.4°, constant** |
| planted stance: foot slide | 0 | **0** |

A planted attacker can now hold a *braced* leg instead of a rigid stick, and it
costs nothing: the foot still slides 0.000 and lifts 0.000, because a folded leg is
a shorter leg and there is less of it to swing. The stance is also *chosen* now
rather than inherited — an attack freezes the stride phase, so before this the
stance was whatever that frozen phase evaluated to, measured at −8.1° in one run
and −2.0° in another depending on when the swing began.

And the warning now means something: the two skinned rigs are silent, the four
robed NPCs still report `thigh_l+shin_l|lowerleg_l|calf_l+boot_l|foot_l bound 0/3`
for both legs, and a humanoid missing one knee reports `partial: ... bound 2/3, no
joint named shin_l|lowerleg_l|calf_l` without naming the leg that bound in full.
`tests/characterChains.test.ts` pins all three.

## Verifying the file on disk

A page cannot write to disk, so the sheet is POSTed to a one-shot receiver
(`scripts/png-receiver.cjs`) and the bytes are read back independently:

```bash
node scripts/verify-png.mjs proof/goblin-walk-render-proof.png
```

It checks the signature, every chunk's CRC-32, and that the inflated image data is
exactly the raw size a 680x970 RGBA image must have (2639370 bytes = 970 x
(1 + 680 x 4)). A half-written artifact fails there rather than in a reader. The
current file: 61457 bytes, 11 chunks, 0 bad CRCs.

## What was retired, and why

The goblin used to play an authored clip. That clip — `Jog_Fwd_Loop` — has 195
channels, and every keyframe of every channel carries the joint's rest transform.
It is a well-formed glTF animation that plays a constant pose, and it survived
three audits of this feature because nothing ever read the keyframe values: the
clip started, its channels were on the right nodes, the weight ramped 0 → 1, and
every transform-space number said the character was animating.

The bake was innocent. The shipped `Male_Peasant` clip is byte-identical, all 195
channels and every keyframe, to the untouched purchased `Female_Peasant_Body.gltf`.
Across the 200 glTF files under `src/assets`, exactly one has any animation at all
and it has zero channels of real variation. There was no motion to recover, so the
clip path is gone: the bake script, the clip cache, the per-instance re-target, the
AnimationGroup lifetime rules, and the weight blend that existed only to fade a
clip.

**The goblin now animates by the same mechanism as every other character in the
game**: `CharacterAnimator` names the model's joints and swings them. For the flat
models that is forward kinematics over sibling meshes; for the goblin it is the
rig's own joint tree, where each joint is already parented to the one above it and
the only thing to write is a rotation.

`tests/flatAnimationChannels.test.ts` is what stops the clip coming back. It fails
if any shipped model declares an animation with no varying channel — the check that
would have caught this on day one, and the one that took an offscreen readback to
notice was needed.

## Regenerating

The proof is dev-only; nothing in `src/` imports it, so `vite build` does not
bundle it.

```js
// browser tab on the dev server, after the game has booted
const scene = /* the game's scene */;
const { runGoblinRenderProof, liveGoblinProofCharacter } = await import('/scripts/render-proof.ts')
const entity = window.rift.entity('goblin_0')          // rift.enemies() lists the keys
const character = liveGoblinProofCharacter(entity, 'goblin_0')
const proof = await runGoblinRenderProof(scene, { character })
proof.image.dataUrl                                    // contact sheet, save it
proof.metrics                                          // the table above
```

For a registry-built goblin instead of the live one, swap the two lines for
`const character = await prepareProofCharacter(scene)`. Same run, same offscreen
route, same controls.

Two things in the harness matter if you touch it. `scene.render()` runs before every
target read, because the bone matrix texture a skinned mesh is deformed from is
refreshed in the main pass and `RenderTargetTexture.render()` does not do that work
— and hand-calling `skeleton.prepare()` instead measures the harness, not the game.
And the joint-write control does not call `animator.update` before reading, because
the animator rewrites every joint on every update and would swallow the write before
the target is drawn.
