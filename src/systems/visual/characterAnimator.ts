/**
 * Locomotion for character models.
 *
 * The repo ships two kinds of character asset, and both animate the same way:
 * swing the limbs about their joints and let whatever carries the geometry
 * forward. Only where the joints live differs.
 *
 *  1. **Flat models** (the player, every bespoke NPC, the creatures) are not
 *     skinned. They are sibling meshes with no parent/child hierarchy, but the
 *     Blender exporter *did* leave each part's origin sitting on its joint --
 *     thigh at 0.77 (hip), shin at 0.305 (knee), boot at 0.05 (ankle) on the
 *     player. So the chain is walked by hand and each part's position is
 *     computed forward from the one above it.
 *
 *  2. **Skinned outfits** (Male_Peasant and friends) carry a 65-joint rig whose
 *     `TransformNode` joints *are* already a hierarchy. The same specs bind to
 *     those joints instead of to meshes, each joint is already parented to the
 *     one above it, so the only thing to write is a rotation. The rig's own
 *     `Bone.linkTransformNode` bridge carries that to the vertices, which is
 *     why the goblin deforms at all.
 *
 * Neither cycle is authored. The outfit pack ships one clip, `Jog_Fwd_Loop`, and
 * every one of its 195 channels has all 29 keyframes carrying the same value --
 * the joint's rest transform. It is a well-formed clip that plays a constant
 * pose. `scripts/bake-locomotion.mjs` used to copy it into the four shipped
 * outfits and was not at fault: the untouched file it copies from is equally
 * degenerate, and no glTF in `src/assets` has a channel that varies. So the
 * clip is not played, and the retargeting, per-entity clip import and
 * AnimationGroup lifetime that existed to serve it are gone. Nothing in the
 * repo is lost by that, because nothing in the repo had a stride.
 * `tests/flatAnimationChannels.test.ts` is what stops it coming back.
 */

import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'

export type CharacterAnimState = 'idle' | 'walk' | 'attack'

/**
 * One segment of a limb, and the names rigs use for it.
 *
 * The alternatives are not preferences, they are two different rigs. A flat
 * export calls the shin `shin_l` and the foot `boot_l`; the glTF rig in the
 * outfit pack has no shin at all and calls the foot `foot_l` and the knee
 * `calf_l`. Listing all of them lets one spec serve both, and an unresolvable
 * segment is skipped rather than failing the chain -- which is why the bind
 * report has to say how many segments it got, since "skipped" and "whole" look
 * the same from outside otherwise.
 */
interface JointSpec {
  /** The part or joint whose origin *is* the pivot, most specific name first. */
  names: string[]
  /** Extra parts or joints that ride along with this one. */
  follows?: string[][]
}

type ChainSpec = JointSpec[]

const HUMANOID: ChainSpec[] = [
  [
    { names: ['thigh_l'] },
    // Three names for one knee, because the exporters disagree: `shin` on the
    // flat outfits, `lowerleg` on the creatures, `calf` on the skinned
    // humanoid rigs. Without `calf` the two skinned rigs bound a leg of two --
    // hip straight to ankle -- and the bind gate read that as a whole chain, so
    // the missing knee went unreported for as long as the gate was `>= 2`.
    { names: ['shin_l', 'lowerleg_l', 'calf_l'], follows: [['greave_l']] },
    { names: ['boot_l', 'foot_l'] },
  ],
  [
    { names: ['thigh_r'] },
    { names: ['shin_r', 'lowerleg_r', 'calf_r'], follows: [['greave_r']] },
    { names: ['boot_r', 'foot_r'] },
  ],
  [
    { names: ['upperarm_l'], follows: [['pauldron_l']] },
    { names: ['forearm_l', 'lowerarm_l'], follows: [['vambrace_l']] },
    { names: ['hand_l'] },
  ],
  [
    { names: ['upperarm_r'], follows: [['pauldron_r']] },
    { names: ['forearm_r', 'lowerarm_r'], follows: [['vambrace_r']] },
    { names: ['hand_r'] },
  ],
]

const QUADRUPED: ChainSpec[] = [
  [{ names: ['upperleg_fl'] }, { names: ['lowerleg_fl'] }, { names: ['paw_fl'] }],
  [{ names: ['upperleg_fr'] }, { names: ['lowerleg_fr'] }, { names: ['paw_fr'] }],
  [{ names: ['upperleg_bl'] }, { names: ['lowerleg_bl'] }, { names: ['paw_bl'] }],
  [{ names: ['upperleg_br'] }, { names: ['lowerleg_br'] }, { names: ['paw_br'] }],
  [{ names: ['tail_0'] }, { names: ['tail_1'] }, { names: ['tail_2'] }, { names: ['tail_3'] }],
]

/** All chains, tried in order; the first archetype with any resolvable chain wins. */
const ARCHETYPES: ChainSpec[][] = [HUMANOID, QUADRUPED]

interface BoundPart {
  mesh: Mesh
  restPosition: Vector3
  restRotation: Quaternion | null
}

/**
 * The part of a bound segment that does not depend on which mechanism posed it.
 *
 * What a segment swings by is the same question for a flat mesh and for a rig
 * joint, so it is answered once, here, and the two apply paths read the answer.
 * Everything that *does* differ is kept out of this shape and off the segments
 * that do not need it.
 */
interface SegmentPose {
  /** Swing about the limb's forward axis, radians. */
  swing: number
  /** Splay outward, radians. */
  splay: number
}

/**
 * One bound segment of a flat model: a pivot, and the meshes to move about it.
 *
 * There is no node and no rest rotation on it, because a flat model's parts are
 * siblings and carry no hierarchy. It cannot be confused for a rig joint, and
 * the compiler says so.
 */
interface FlatSegment extends SegmentPose {
  readonly parts: BoundPart[]
  /** The pivot, in the parent's space. */
  readonly pivot: Vector3
}

/**
 * One bound joint of a rig.
 *
 * No parts and no pivot, because a rig joint already has its children parented
 * to it: rotating it in place *is* the whole of forward kinematics, and
 * `restRotation` is always a quaternion -- there is no null case to forget.
 */
interface RigJoint extends SegmentPose {
  readonly node: TransformNode
  readonly restRotation: Quaternion
}

type ChainKind = 'leg' | 'arm' | 'tail'

/**
 * A chain is one mechanism or the other, decided once for the whole model.
 *
 * The `mode` tag is what makes the two apply paths exhaustive rather than
 * "one loop with a mode flag": a flat chain has no joints to read and a rig
 * chain has no segments, so reaching for the wrong one does not typecheck.
 */
interface FlatChain {
  readonly mode: 'flat'
  readonly kind: ChainKind
  readonly segments: FlatSegment[]
}

interface RigChain {
  readonly mode: 'rig'
  readonly kind: ChainKind
  readonly joints: RigJoint[]
}

type Chain = FlatChain | RigChain

/** Babylon's clone prefix, e.g. `Clone of Riftwarden_shin_l`. */
const CLONE_PREFIX = 'Clone of '

/**
 * The key a part or joint is looked up by.
 *
 * Only the clone prefix comes off, because it is the one part of the name that
 * is never a joint name. The trailing digits are left alone: whether they are a
 * clone index or part of the name the exporter authored cannot be told from the
 * name, so `find` asks for both readings instead of guessing.
 */
function normaliseName(name: string): string {
  return name.startsWith(CLONE_PREFIX) ? name.slice(CLONE_PREFIX.length) : name
}

const X_AXIS = new Vector3(1, 0, 0)
const Z_AXIS = new Vector3(0, 0, 1)

/** A full stride is this many radians of hip travel. */
const SWING_AMPLITUDE = 0.55
const ARM_AMPLITUDE = 0.38
const KNEE_AMPLITUDE = 0.7
/** Model units per step, used to scale the stride. */
const STRIDE_LENGTH = 0.8
/**
 * How much of the stride survives an attack.
 *
 * Kept at a quarter, and measured rather than argued. Measured on the goblin the
 * game spawns, attacking while planted and while travelling:
 *
 *   planted, quarter stride on a clock: foot slides 0.217 u, lifts 0.038 u
 *   planted, held offset:               frozen, 1 of 47 samples moves
 *   planted, quarter stride by distance: foot slides 0.000 u
 *   travelling, quarter stride:         foot lifts 0.140 u
 *   travelling, held offset:            foot lifts 0.005 u
 *
 * A foot that crosses 0.217 units while lifting 0.038, on a character that is
 * not going anywhere, is skating, and no smaller amplitude fixes it. The knee was
 * unbound then, so the hip was the only joint a stance could move, and a hip
 * rotating over a planted root can only drag the foot with it. The knee is bound
 * now (`HUMANOID` lists `calf`), but that does not make a *stride* safe to run in
 * place -- a stride is forward travel, and a planted attacker has none -- so the
 * advance still carries the fix rather than the amplitude.
 *
 * What settles it is the *advance*, not the amplitude. `update` advances an
 * attack by distance travelled, the same invariant as a walk: a planted attacker
 * accumulates no stride and holds the stance below, and a travelling one keeps a
 * real stride that lifts 0.140 units. Reverting to the fixed offset instead would
 * freeze a sprinting goblin's legs outright, which is the statue this replaced.
 *
 * The life in a standing swing comes from the arms, which carry 1.2 rad, and from
 * a braced planted leg rather than a rigid one -- which is what the stance below
 * is for, and what the knee made possible.
 *
 * One owner: `poseLegsUnderSwing` is the only place an attack writes a leg.
 */
const ATTACK_STRIDE = 0.25

/**
 * The stance an attacker's legs hold while it is not going anywhere.
 *
 * These are chosen, not inherited. An attack freezes the stride phase, so before
 * this existed the stance was whatever the frozen phase happened to evaluate to
 * -- measured at -8.1 degrees in one run and -2.0 in another, depending on when
 * the swing began. A stance that changes shape run to run is not a stance.
 *
 * Measured on the live goblin, planted, over the swing:
 *
 *   hip 7.6, knee -18.4, ankle 1.4 degrees, all constant to 0
 *   foot slides 0.000, lifts 0.000
 *
 * A folded knee is what makes it read as a braced leg rather than a straight
 * stick planted on the ground, and it costs nothing in foot travel: the leg is
 * shorter, so there is less of it to swing.
 */
const ATTACK_STANCE_HIP = 0.12
const ATTACK_STANCE_KNEE = -0.3
const ATTACK_STANCE_ANKLE = 0.06

export class CharacterAnimator {
  private chains: Chain[] = []
  private state: CharacterAnimState = 'idle'
  private phase = 0
  private attackElapsed = 0
  private attackDuration = 0
  private swingSide = 0

  /**
   * Bind to a loaded model root. Returns null when the model has no joint it can
   * name, so callers can leave it static rather than wrong.
   */
  static attach(root: TransformNode): CharacterAnimator | null {
    const animator = new CharacterAnimator()
    animator.chains = animator.buildChains(root)
    return animator.chains.length > 0 ? animator : null
  }

  public get currentState(): CharacterAnimState {
    return this.state
  }

  /**
   * Name-indexed lookup over a set of nodes.
   *
   * A suffix matches on the *tail* of a name so `thigh_l` finds both
   * `thigh_l` and, on a second instance of the same asset, `thigh_l_1`. But
   * digits are also part of the names the exporter authored, where
   * `Rift_Hound_tail_0` is one segment of a tail and not a clone of a `tail`.
   * The two are the same shape, so no single rewrite of the name is right for
   * both: the exact name is tried first, which is right whenever the digits
   * belong to the joint, and the index-stripped reading only if that found
   * nothing, which is right whenever they are a clone. A part genuinely named
   * `thigh_l_0` therefore resolves to itself instead of merging into `thigh_l`.
   */
  private makeFinder(names: string[]): (suffix: string) => string[] {
    const byName = new Map<string, string[]>()
    for (const name of names) {
      const key = normaliseName(name)
      if (!byName.has(key)) byName.set(key, [])
      byName.get(key)!.push(name)
    }
    return (suffix: string): string[] => {
      for (const [name, list] of byName) {
        if (name.endsWith(suffix)) return list
      }
      for (const [name, list] of byName) {
        if (name.replace(/_\d+$/, '').endsWith(suffix)) return list
      }
      return []
    }
  }

  /**
   * The rig joints of a skinned model: descendants that are not the visible
   * geometry.
   *
   * They are what the skinning reads, through `Bone.linkTransformNode`, and
   * writing one is what deforms the mesh. Writing a `Bone` instead does nothing
   * visible -- the pose lands on a rig no mesh reads and the character stands
   * still while reporting that it is animating.
   *
   * This is the one descendant walk, and both the name lookup and the by-name
   * map are built from its result. It used to run twice here, and once more
   * under a different name, for the same list.
   */
  private rigNodesOf(root: TransformNode, geometry: Set<unknown>): TransformNode[] {
    const nodes: TransformNode[] = []
    for (const node of root.getDescendants(false)) {
      if (!(node instanceof TransformNode) || geometry.has(node) || !node.name) continue
      nodes.push(node)
    }
    return nodes
  }

  private restRotationOf(node: TransformNode): Quaternion {
    return node.rotationQuaternion
      ? node.rotationQuaternion.clone()
      : Quaternion.FromEulerAngles(node.rotation.x, node.rotation.y, node.rotation.z)
  }

  private buildChains(root: TransformNode): Chain[] {
    const meshes = root.getChildMeshes(false) as Mesh[]
    if (meshes.length === 0) {
      return []
    }
    const geometry = new Set<unknown>(meshes)
    const rigNodes = this.rigNodesOf(root, geometry)
    const byNodeName = new Map<string, TransformNode>()
    for (const node of rigNodes) {
      if (!byNodeName.has(node.name)) byNodeName.set(node.name, node)
    }

    // Which mechanism this model is, decided once.
    //
    // A skeleton is the definition of skinning: the mesh reads bone matrices,
    // and the only thing a pose can reach is a rig joint. Deciding per chain
    // spec, as this used to, meant every spec asked both questions of every
    // segment -- eight fruitless passes through a humanoid's four specs before
    // anything bound, on a skinned model whose parts are never named after
    // joints.
    //
    // If that judgement is ever wrong the bind report says so rather than
    // failing quietly, which is the same contract the report was tightened to
    // keep.
    const rigged = meshes.some((mesh) => Boolean(mesh.skeleton))

    // One name index per candidate set, built once and reused by every segment.
    const findMesh = this.makeFinder(meshes.map((mesh) => mesh.name))
    const findNode = this.makeFinder(rigNodes.map((node) => node.name))

    /** The flat case: a point, and every mesh that has to be moved about it. */
    const bindFlat = (spec: JointSpec): FlatSegment | null => {
      const primary = spec.names.map(findMesh).find((list) => list.length > 0)
      if (!primary) return null
      const parts: BoundPart[] = primary.map((name) => this.bindPart(meshes.find((mesh) => mesh.name === name)!))
      for (const group of spec.follows ?? []) {
        for (const name of group.map(findMesh).find((list) => list.length > 0) ?? []) {
          parts.push(this.bindPart(meshes.find((mesh) => mesh.name === name)!))
        }
      }
      const pivotMesh = meshes.find((mesh) => mesh.name === primary[0])!
      return { parts, pivot: pivotMesh.position.clone(), swing: 0, splay: 0 }
    }

    /** The rigged case: the joint is already parented to the one above it. */
    const bindRig = (spec: JointSpec): RigJoint | null => {
      const primary = spec.names.map(findNode).find((list) => list.length > 0)
      if (!primary) return null
      const node = byNodeName.get(primary[0])
      if (!node) return null
      return { node, restRotation: this.restRotationOf(node), swing: 0, splay: 0 }
    }

    const chains: Chain[] = []
    for (const archetype of ARCHETYPES) {
      const boundBefore = chains.length
      /** Bound, but short of a segment: the shape that used to pass as whole. */
      const partial: string[] = []
      const dropped: string[] = []
      for (const spec of archetype) {
        const label = spec.map((segment) => segment.names.join('|')).join('+')
        // One pass, down one path, because the model was already classified.
        const bound = spec.map((segment) => (rigged ? bindRig(segment) : bindFlat(segment)))
        const missing = spec
          .filter((_, index) => bound[index] === null)
          .map((segment) => segment.names.join('|'))
        const found = bound.filter((entry): entry is RigJoint | FlatSegment => entry !== null)
        if (found.length >= 2) {
          chains.push(
            rigged
              ? { mode: 'rig', kind: classifyChain(spec), joints: found as RigJoint[] }
              : { mode: 'flat', kind: classifyChain(spec), segments: found as FlatSegment[] },
          )
          if (missing.length > 0) {
            partial.push(`${label} bound ${found.length}/${spec.length}, no joint named ${missing.join(' or ')}`)
          }
        } else {
          dropped.push(`${label} bound ${found.length}/${spec.length}`)
        }
      }
      // Only the archetype that actually bound is worth reporting about. The
      // others missing entirely is how the list is meant to be tried in order,
      // but a spec that bound nothing *next to* ones that bound is a naming
      // bug in the spec rather than a model of the wrong shape -- and it used to
      // pass in silence, which is how a dead tail chain went unnoticed.
      //
      // A spec that bound *some* of its segments is reported too, and separately
      // from one that bound none. It binds, because a two-of-three leg is more
      // articulation than no leg, but it says so: the skinned rigs spent three
      // passes with a leg missing its knee and no warning, because `>= 2` cannot
      // tell a whole chain from a truncated one. A warning that only fires on the
      // catastrophic case is a warning that stays quiet through the ordinary one.
      if (chains.length > boundBefore) {
        const notes = [
          ...partial.map((entry) => `partial: ${entry}`),
          ...dropped.map((entry) => `dropped: ${entry}`),
        ]
        if (notes.length > 0) {
          console.warn(`[rift] ${root.name}: chain spec(s) did not bind in full: ${notes.join('; ')}`)
        }
        break
      }
    }
    return chains
  }

  private bindPart(mesh: Mesh): BoundPart {
    return {
      mesh,
      restPosition: mesh.position.clone(),
      restRotation: mesh.rotationQuaternion?.clone() ?? null,
    }
  }

  /** Drive a swing over `duration` seconds, matching the caller's own attack timing. */
  public playAttack(duration: number, side: -1 | 1 = 1): void {
    this.state = 'attack'
    this.attackDuration = Math.max(duration, 0.01)
    this.attackElapsed = 0
    this.swingSide = side
  }

  /**
   * @param moving   whether the entity is travelling
   * @param speed    planar speed, drives stride depth
   * @param deltaSeconds
   */
  public update(moving: boolean, speed: number, deltaSeconds: number): void {
    this.advanceState(moving, deltaSeconds)

    const intensity = moving ? Math.max(0.35, Math.min(1, speed / 3.2)) : 0

    // A stride is advanced by distance travelled, not by time, so the feet
    // cannot slide no matter the frame rate or speed.
    //
    // An attack is included in that, and it is the whole of the attack-leg
    // behaviour. On a clock, a swing keeps cycling the stride while the entity
    // stands still, which measures as the foot sliding across the ground with
    // barely leaving it -- skating. By distance, a planted attacker accumulates
    // no stride and holds a stance, and a travelling one keeps a real stride.
    // See `ATTACK_STRIDE` for the numbers behind this.
    if (this.state === 'walk' || this.state === 'attack') {
      this.phase += (speed * deltaSeconds) / STRIDE_LENGTH
    } else {
      // Only the idle breath is a clock, and it is 0.035 rad, so nothing slides.
      this.phase += deltaSeconds * 1.1
    }

    for (const chain of this.chains) {
      this.poseChain(chain, intensity)
    }
  }

  /**
   * Advance the attack clock and settle on this frame's state. Returns whether a
   * swing is in progress.
   */
  private advanceState(moving: boolean, deltaSeconds: number): boolean {
    if (this.state === 'attack') {
      this.attackElapsed += deltaSeconds
      if (this.attackElapsed >= this.attackDuration) this.state = moving ? 'walk' : 'idle'
    }
    const attacking = this.state === 'attack'
    this.state = attacking ? 'attack' : moving ? 'walk' : 'idle'
    return attacking
  }

  private poseChain(chain: Chain, intensity: number): void {
    const phase = this.phase + (chain.kind === 'arm' ? Math.PI : 0)
    if (chain.mode === 'rig') {
      this.poseRigChain(chain, phase, intensity)
    } else {
      this.poseFlatChain(chain, phase, intensity)
    }
  }

  /**
   * What a segment should swing by this frame.
   *
   * One definition, shared, because the amplitudes do not depend on which
   * mechanism carries them -- `SWING_AMPLITUDE` is 0.55 for a flat mesh and for a
   * rig joint alike. Only the *application* differs, and that is the part that
   * is now two loops.
   */
  private poseSegment(
    segment: SegmentPose,
    kind: ChainKind,
    index: number,
    segmentCount: number,
    phase: number,
    intensity: number,
  ): void {
    if (this.state === 'attack' && kind === 'arm') {
      this.poseAttackArm(segment, index, segmentCount)
    } else if (this.state === 'attack') {
      this.poseLegsUnderSwing(segment, index, phase, intensity)
    } else if (kind === 'tail') {
      const wave = Math.sin(this.phase * 1.6 - index * 0.7)
      segment.swing = 0.22 * wave
      segment.splay = 0.1 * wave
    } else if (this.state === 'walk') {
      this.poseLegsWalking(segment, index, phase, intensity)
    } else {
      // Idle: a slow breath-scale sway. Deliberately tiny.
      segment.swing = Math.sin(this.phase * 0.9 + index) * 0.035
      segment.splay = 0
    }
  }

  /**
   * The flat path: forward kinematics, carried by hand.
   *
   * A flat model's parts are siblings, so each one has to be positioned from the
   * segment above it. That needs the running position and rotation of the
   * previous segment, which is why this loop keeps them -- and why they are
   * local to here. There is no other branch that could leave them half-set.
   */
  private poseFlatChain(chain: FlatChain, phase: number, intensity: number): void {
    const sign = chain.kind === 'arm' ? -1 : 1
    let previousRest: Vector3 | null = null
    let previousPos: Vector3 | null = null
    let previousRotation: Quaternion | null = null

    for (let index = 0; index < chain.segments.length; index += 1) {
      const segment = chain.segments[index]
      this.poseSegment(segment, chain.kind, index, chain.segments.length, phase, intensity)

      const localRotation = Quaternion.RotationAxis(X_AXIS, segment.swing * sign)
        .multiply(Quaternion.RotationAxis(Z_AXIS, segment.splay))

      // Annotated rather than inferred: each is assigned back to the
      // loop-carried variable its own initializer reads, which is a cycle the
      // compiler will not resolve on its own.
      const rotation: Quaternion = previousRotation
        ? previousRotation.multiply(localRotation)
        : localRotation

      const position: Vector3 = previousPos && previousRotation
        ? previousPos.add(segment.pivot.subtract(previousRest!).applyRotationQuaternion(previousRotation))
        : segment.pivot.clone()

      for (const part of segment.parts) {
        part.mesh.position = position.add(
          part.restPosition.subtract(segment.pivot).applyRotationQuaternion(rotation),
        )
        part.mesh.rotationQuaternion = part.restRotation
          ? rotation.multiply(part.restRotation)
          : rotation.clone()
      }

      previousRest = segment.pivot
      previousPos = position
      previousRotation = rotation
    }
  }

  /**
   * The rig path: one rotation per joint, and the hierarchy does the rest.
   *
   * The joint is already parented to the one above it, so there is no position
   * to carry forward and nothing to null out between segments.
   */
  private poseRigChain(chain: RigChain, phase: number, intensity: number): void {
    const sign = chain.kind === 'arm' ? -1 : 1
    for (let index = 0; index < chain.joints.length; index += 1) {
      const joint = chain.joints[index]
      this.poseSegment(joint, chain.kind, index, chain.joints.length, phase, intensity)

      const localRotation = Quaternion.RotationAxis(X_AXIS, joint.swing * sign)
        .multiply(Quaternion.RotationAxis(Z_AXIS, joint.splay))
      // The rig carries its own children, so the local rotation is all there is
      // to write, and the loader's linkTransformNode takes it to the bones.
      joint.node.rotationQuaternion = localRotation.multiply(joint.restRotation)
    }
  }

  private poseLegsWalking(joint: SegmentPose, index: number, phase: number, intensity: number): void {
    const local = phase - index * 0.75
    if (index === 1) {
      // The knee only folds backwards, so take the negative half of the wave.
      joint.swing = -Math.max(0, -Math.sin(local + 0.5)) * KNEE_AMPLITUDE * intensity
    } else if (index >= 2) {
      joint.swing = -Math.sin(local) * SWING_AMPLITUDE * intensity * 0.35
    } else {
      joint.swing = Math.sin(local) * SWING_AMPLITUDE * intensity
    }
    joint.splay = 0
  }

  /**
   * The stance a planted attacker holds, plus a quarter-stride if it is moving.
   *
   * `intensity` is 0 unless the entity is travelling, and it is what makes the
   * stance chosen rather than inherited: an attack freezes the stride phase, so
   * a stride term evaluated at that frozen phase is a constant that depends on
   * when the swing happened to start. Scaling it by travel means a planted
   * attacker gets the stance exactly, and only a moving one gets a stride, which
   * is the invariant `update` established by advancing the phase on distance.
   */
  private poseLegsUnderSwing(joint: SegmentPose, index: number, phase: number, intensity: number): void {
    const stance = index === 0
      ? ATTACK_STANCE_HIP * this.swingSide
      : index === 1
        ? ATTACK_STANCE_KNEE
        : ATTACK_STANCE_ANKLE
    if (intensity <= 0) {
      joint.swing = stance
      joint.splay = 0
      return
    }
    const local = phase - index * 0.75
    if (index === 1) {
      // The knee only folds backwards, so take the negative half of the wave.
      joint.swing = stance - Math.max(0, -Math.sin(local + 0.5)) * KNEE_AMPLITUDE * ATTACK_STRIDE * intensity
    } else {
      const swing = Math.sin(local) * SWING_AMPLITUDE * ATTACK_STRIDE * intensity
      joint.swing = index === 0 ? stance + swing : stance - swing * 0.35
    }
    joint.splay = 0
  }

  /** Raise, strike, recover. Timed off the attack the caller is already running. */
  private poseAttackArm(joint: SegmentPose, index: number, jointCount: number): void {
    const t = Math.min(1, this.attackElapsed / this.attackDuration)
    let amount = 0
    if (index === 0) {
      if (t < 0.35) amount = -1.25 * (t / 0.35)
      else if (t < 0.6) amount = -1.25 + 2.15 * ((t - 0.35) / 0.25)
      else amount = 0.9 * (1 - (t - 0.6) / 0.4)
      joint.swing = amount * this.swingSide
    } else if (index === 1) {
      const bend = t < 0.35 ? 0.9 * (t / 0.35) : t < 0.6 ? 0.9 - 0.5 * ((t - 0.35) / 0.25) : 0.4 * (1 - (t - 0.6) / 0.4)
      joint.swing = -bend
    } else if (index < jointCount) {
      joint.swing = 0.1 * this.swingSide
    }
    joint.splay = index === 0 ? 0.35 * (1 - t) * this.swingSide : 0
  }

  /**
   * What this model bound, in mechanism-neutral terms.
   *
   * A chain reports the names it actually got, so "the leg bound three segments
   * and one of them is `calf_l`" can be asserted without reaching into the
   * private bind structures -- which are two different shapes, one per mechanism,
   * and are not part of any contract. A diagnostic that had to know whether a
   * chain is `segments` or `joints` was a diagnostic measuring the wrong thing.
   */
  public describeChains(): Array<{ mode: Chain['mode']; kind: ChainKind; bound: string[] }> {
    return this.chains.map((chain) => ({
      mode: chain.mode,
      kind: chain.kind,
      bound: chain.mode === 'rig'
        ? chain.joints.map((joint) => joint.node.name)
        : chain.segments.flatMap((segment) => segment.parts.map((part) => part.mesh.name)),
    }))
  }

  public dispose(): void {
    this.chains = []
  }
}

function classifyChain(spec: ChainSpec): 'leg' | 'arm' | 'tail' {
  const first = spec[0].names[0]
  if (first.startsWith('tail')) return 'tail'
  if (first.startsWith('upperarm') || first.startsWith('lowerarm') || first.startsWith('forearm')) return 'arm'
  return 'leg'
}
