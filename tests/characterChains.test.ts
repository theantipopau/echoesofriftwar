/**
 * Synthesised limb chains for flat (non-skinned) character models.
 *
 * The player, every bespoke NPC and the creatures are flat meshes: sibling parts
 * with no hierarchy, each with its origin on its joint. CharacterAnimator finds
 * the joints by name suffix and drives them with forward kinematics.
 *
 * The names are the hard part, and the real ones are asserted here rather than
 * approximated. A template instance renames every part to `Clone of <name>`, and
 * Babylon appends a disambiguating index when the same part is cloned again, so a
 * second goblin's shin is `Clone of Riftwarden_shin_l_1`. Trailing digits are
 * therefore ambiguous: they are a clone index on one model and part of the
 * joint name on another -- `Rift_Hound_tail_0` is a tail segment, not a clone of
 * a `tail`. Reading them the wrong way round collapsed the four tail segments
 * onto a single key, so the tail chain matched nothing and never built, on the
 * hound and the wolf alike. The last group in this file pins that a chain which
 * bound nothing now says so.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine'
import { Scene } from '@babylonjs/core/scene'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { CharacterAnimator } from '../src/systems/visual/characterAnimator'

let engine: NullEngine
let scene: Scene

/** A quadruped as the exporter names it, taken from Rift_Hound.gltf. */
const HOUND_PARTS = [
  'upperleg_fl', 'lowerleg_fl', 'paw_fl',
  'upperleg_fr', 'lowerleg_fr', 'paw_fr',
  'upperleg_bl', 'lowerleg_bl', 'paw_bl',
  'upperleg_br', 'lowerleg_br', 'paw_br',
  'tail_0', 'tail_1', 'tail_2', 'tail_3',
]

const HUMANOID_PARTS = [
  'thigh_l', 'shin_l', 'boot_l',
  'thigh_r', 'shin_r', 'boot_r',
  'upperarm_l', 'forearm_l', 'hand_l',
  'upperarm_r', 'forearm_r', 'hand_r',
]

/**
 * Build a flat model the way the game holds one: sibling meshes under one root,
 * each offset along its own chain so the forward kinematics has a real pivot.
 *
 * `cloneIndex` is what Babylon appends when a part is cloned more than once, and
 * `asClones` whether the template path renamed the parts at all.
 */
function buildFlatRig(
  name: string,
  partNames: string[],
  options: { asClones?: boolean; cloneIndex?: number } = {},
): { root: TransformNode; parts: Map<string, Mesh> } {
  const { asClones = true, cloneIndex } = options
  const root = new TransformNode(name, scene)
  const parts = new Map<string, Mesh>()
  partNames.forEach((part, index) => {
    const authored = `Rift_Hound_${part}`
    const indexed = cloneIndex === undefined ? authored : `${authored}_${cloneIndex}`
    const mesh = new Mesh(asClones ? `Clone of ${indexed}` : indexed, scene)
    mesh.parent = root
    // Distinct, non-zero origins: a part at the world origin would make every
    // rotation look like a no-op, and these assertions are all about the
    // rotation actually being written.
    mesh.position = new Vector3(index * 0.01, 0.4 + index * 0.3, 0.2 + index * 0.05)
    parts.set(part, mesh)
  })
  return { root, parts }
}

/**
 * The rotation a joint contributes, recovered from the meshes it poses.
 *
 * `poseChain` composes each segment as cumulative = parent_cumulative * local,
 * so local = parent^-1 * child. The local rotation is Rx(swing) * Rz(splay),
 * and both the x and w components carry the same cos(splay/2) factor, so
 * 2*atan2(x, w) recovers the swing exactly and ignores the splay.
 */
function jointSwing(parent: Mesh, child: Mesh): number {
  const p = parent.rotationQuaternion
  const c = child.rotationQuaternion
  if (!p || !c) {
    throw new Error('joint is not posed')
  }
  return swingOf(p.conjugate().multiply(c))
}

/**
 * The same figure for the first joint of a chain, which has no parent rotation
 * folded in, so its own quaternion *is* its local rotation.
 */
function rootSwing(mesh: Mesh): number {
  if (!mesh.rotationQuaternion) {
    throw new Error('joint is not posed')
  }
  return swingOf(mesh.rotationQuaternion)
}

function swingOf(quaternion: Quaternion): number {
  return 2 * Math.atan2(quaternion.x, quaternion.w)
}

/** Peak |swing| in radians over a walk, sampled at a fixed timestep. */
function peakSwingOverWalk(measure: () => number, animator: CharacterAnimator, frames = 240): number {
  let peak = 0
  for (let frame = 0; frame < frames; frame += 1) {
    animator.update(true, 3.2, 1 / 60)
    peak = Math.max(peak, Math.abs(measure()))
  }
  return peak
}

beforeAll(() => {
  engine = new NullEngine()
  scene = new Scene(engine)
})

afterAll(async () => {
  await scene?.dispose()
  engine?.dispose()
})

describe('quadruped tail chain', () => {
  it('binds the four authored tail segments and swings them at the spec amplitude', () => {
    // The names the game actually holds: a template instance, cloned parts, and
    // the exporter's own digits on the tail. Nothing about them is special-cased
    // anywhere -- `tail_0` through `tail_3` have to resolve the same way
    // `thigh_l` does.
    const { root, parts } = buildFlatRig('enemy_model_rift_hound', HOUND_PARTS)
    const animator = CharacterAnimator.attach(root)
    expect(animator).not.toBeNull()

    // Segments one to three. Segment zero roots the chain, so it has no parent
    // rotation to difference against.
    for (const [parent, child] of [['tail_0', 'tail_1'], ['tail_1', 'tail_2'], ['tail_2', 'tail_3']] as const) {
      const peak = peakSwingOverWalk(() => jointSwing(parts.get(parent)!, parts.get(child)!), animator!)
      // poseChain asks a tail segment for 0.22 rad, and the figure above is that
      // amplitude rather than a sample of it, so it is bounded at 0.22 and lands
      // just under. Well over zero is the difference between a bound chain and
      // one that never matched.
      expect(peak, `${parent}->${child} amplitude changed`).toBeCloseTo(0.22, 2)
    }
  }, 30000)

  it('binds the same way for the wolf, and for a part the loader did not rename', () => {
    // Corrupted_Wolf.gltf carries the identical four numbered segments, and a
    // model that reaches the animator without the clone prefix has to behave the
    // same -- otherwise the fix would only hold for one loading path.
    for (const asClones of [true, false]) {
      const { root, parts } = buildFlatRig(
        asClones ? 'enemy_model_corrupted_wolf' : 'enemy_model_siege_hound_raw',
        HOUND_PARTS,
        { asClones },
      )
      const animator = CharacterAnimator.attach(root)
      expect(animator, `asClones=${asClones}`).not.toBeNull()
      const peak = peakSwingOverWalk(() => jointSwing(parts.get('tail_0')!, parts.get('tail_1')!), animator!)
      expect(peak, `asClones=${asClones}`).toBeCloseTo(0.22, 2)
    }
  }, 30000)

  it('leaves the legs driving while the tail waves', () => {
    // Control: waking the tail must not come at the cost of the chains that
    // already worked. The front hip is the widest joint in the rig, so if any leg
    // is live it is this one.
    const { root, parts } = buildFlatRig('enemy_model_corrupted_wolf', HOUND_PARTS)
    const animator = CharacterAnimator.attach(root)
    expect(animator).not.toBeNull()

    // 0.55 rad at the hip is what a full stride asks for.
    const hip = peakSwingOverWalk(() => rootSwing(parts.get('upperleg_fl')!), animator!)
    expect(hip).toBeCloseTo(0.55, 2)

    // And the knee still folds, which is the joint that would silently ride
    // along at zero if only the hip were being driven.
    const knee = peakSwingOverWalk(
      () => jointSwing(parts.get('upperleg_fl')!, parts.get('lowerleg_fl')!),
      animator!,
    )
    expect(knee).toBeCloseTo(0.7, 2)
  }, 30000)
})

describe('joint name lookup', () => {
  it('finds a part behind a clone index on a second instance', () => {
    // The job the index strip was written for. The second goblin in a scene has
    // `Clone of Riftwarden_thigh_l_1`, and if the index survived it would be a
    // `thigh_l` nobody can find -- which reads as "the animation works on the
    // first one and not the second".
    const { root, parts } = buildFlatRig('enemy_model_bandit_2', HUMANOID_PARTS, { cloneIndex: 1 })
    const animator = CharacterAnimator.attach(root)
    expect(animator).not.toBeNull()

    const peak = peakSwingOverWalk(() => rootSwing(parts.get('thigh_l')!), animator!)
    expect(peak).toBeCloseTo(0.55, 2)
  }, 30000)

  it('binds a cloned humanoid whose names carry no index', () => {
    const { root, parts } = buildFlatRig('player_model_root', HUMANOID_PARTS)
    const animator = CharacterAnimator.attach(root)
    expect(animator).not.toBeNull()
    const peak = peakSwingOverWalk(() => rootSwing(parts.get('thigh_l')!), animator!)
    expect(peak).toBeCloseTo(0.55, 2)
  }, 30000)

  it('binds an authored thigh to exactly one node', () => {
    // A numbered name next to a joint is a different part, not a clone of it.
    // Reading the digits as an index merges `thigh_l_0` into the `thigh_l` group
    // and poses it as though it were the same leg.
    const { root, parts } = buildFlatRig('enemy_model_goblin_raider', [
      'thigh_l', 'thigh_l_0', 'shin_l', 'boot_l',
      'thigh_r', 'shin_r', 'boot_r',
      'upperarm_l', 'forearm_l', 'hand_l',
      'upperarm_r', 'forearm_r', 'hand_r',
    ])
    const animator = CharacterAnimator.attach(root)
    expect(animator).not.toBeNull()

    const decoy = parts.get('thigh_l_0')!
    const before = decoy.position.clone()
    const beforeRotation = decoy.rotationQuaternion?.clone() ?? null
    animator!.update(true, 3.2, 1 / 60)

    // The decoy is untouched: the authored thigh is still driven, and nothing
    // else claims that name. Both halves matter -- a merged lookup would move the
    // decoy, and a lookup that lost the authored name would freeze the real one.
    expect(decoy.position.equals(before)).toBe(true)
    const after = decoy.rotationQuaternion?.clone() ?? null
    if (beforeRotation && after) {
      expect(after.equals(beforeRotation)).toBe(true)
    } else {
      expect(beforeRotation).toBe(after)
    }
    expect(parts.get('thigh_l')!.rotationQuaternion).not.toBeNull()
  }, 30000)
})

describe('chain binding reports itself', () => {
  it('names a spec that bound nothing next to specs that did', () => {
    // The failure mode that let a dead tail chain sit unnoticed for three
    // passes: four leg chains bound, the tail chain matched nothing, and both
    // outcomes looked the same from the outside.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const legsOnly = HOUND_PARTS.filter((part) => !part.startsWith('tail'))
      const { root } = buildFlatRig('enemy_model_siege_hound', legsOnly)
      const animator = CharacterAnimator.attach(root)
      expect(animator).not.toBeNull()

      const reported = warn.mock.calls.flat().join('\n')
      expect(reported).toContain('tail_0')
      expect(reported).toContain('bound 0/4')
      // One line for the model, not one per dropped spec.
      expect(warn).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
    }
  }, 30000)

  it('stays silent for a model that is simply not a limb rig', () => {
    // The archetypes are tried in order, so the first one missing every spec is
    // expected rather than a defect. Only an archetype that bound something has a
    // dropped spec worth reporting, which is what keeps this warning worth having.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { root } = buildFlatRig('prop_stake', ['barrel', 'lid'])
      expect(CharacterAnimator.attach(root)).toBeNull()
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  }, 30000)

  it('stays silent for a rig that binds completely', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const { root } = buildFlatRig('npc_model_herbalist_myla', HUMANOID_PARTS)
      expect(CharacterAnimator.attach(root)).not.toBeNull()
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  }, 30000)

  it('names the segment a partially-bound chain is missing', () => {
    // The failure wearing a disguise. `>= 2` could not tell a whole chain from a
    // truncated one, so a humanoid missing only its knee bound hip-to-ankle and
    // reported nothing -- the two skinned rigs did exactly that, and a leg with
    // no knee is why a planted stance can only slide.
    //
    // It still binds: two of three is more articulation than none. What it must
    // not do is pass as whole.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // Only the left knee goes, so the warning has to be specific: a right leg
      // that bound in full must not be named, or the report cannot be acted on.
      const oneKneeMissing = HUMANOID_PARTS.filter((part) => part !== 'shin_l')
      const { root, parts } = buildFlatRig('enemy_model_kneeless', oneKneeMissing)
      const animator = CharacterAnimator.attach(root)
      expect(animator).not.toBeNull()

      const reported = warn.mock.calls.flat().join('\n')
      expect(reported).toContain('partial:')
      // The left leg is the one missing a segment, and the message says which
      // segment and which of its three names went unanswered.
      expect(reported).toMatch(/thigh_l\+shin_l\|lowerleg_l\|calf_l\+boot_l\|foot_l bound 2\/3/)
      expect(reported).toMatch(/no joint named shin_l\|lowerleg_l\|calf_l/)
      // The right leg is whole, so it is not named.
      expect(reported).not.toContain('thigh_r')
      // And the missing knee is real, not a naming coincidence.
      expect(parts.has('shin_l')).toBe(false)
    } finally {
      warn.mockRestore()
    }
  }, 30000)

  it('binds a knee named calf, which the skinned rigs use', () => {
    // Three exporters, three names for one joint: `shin` on the flat outfits,
    // `lowerleg` on the creatures, `calf` on the skinned humanoid rigs. The rig
    // the game actually spawns as a goblin is the `calf` one, so a spec without
    // it silently produced a two-joint leg.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const rigParts = HUMANOID_PARTS.flatMap((part) => part.replace(/^shin_/, 'calf_'))
      const { root, parts } = buildFlatRig('enemy_model_calf_rig', rigParts)
      const animator = CharacterAnimator.attach(root)
      expect(animator).not.toBeNull()
      expect(parts.has('calf_l')).toBe(true)
      // Bound in full, so silent -- which is the point: the warning means
      // something only while it is quiet for a whole chain.
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  }, 30000)
})
