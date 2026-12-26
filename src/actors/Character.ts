import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { drawLighter, wholeCount } from '../render/lighter'
import type { GameAssets } from '../render/assets'
import { addDetail } from '../render/detail'
import { frameUniforms } from '../render/shaders'
import type { Look } from '../world/layout'
import { Face } from './Face'
import { Halt } from './Halt'
import { dress } from './wardrobe'

/** Metres covered by one cycle of the walk and run clips, so that planted feet do not slide. */
const WALK_STRIDE = 1.26
const RUN_STRIDE = 3.4
/** Seconds for the pose to go from a run to standing. */
const SETTLE = 0.2
const turnOf = (radians: number) => Math.atan2(Math.sin(radians), Math.cos(radians))

/** Triangles in the largest part that is left out from afar. */
const SLIGHT = 260

type Gait = 'Idle' | 'Stand' | 'Walk' | 'Run' | 'FreeWalk' | 'FreeRun'

/** Clips the legs can walk through: only the body above the hips needs to join in. */
const ON_FOOT = /^(Attack\d|Cast|Hit)$/
const LEGS = /^(root|pelvis|thigh|calf|foot|ball)/
const halves = new WeakMap<THREE.AnimationClip, [upper: THREE.AnimationClip, lower: THREE.AnimationClip]>()
/** One clip as two, cut at the waist. Everybody shares them. */
function cut(clip: THREE.AnimationClip): [THREE.AnimationClip, THREE.AnimationClip] {
  let pair = halves.get(clip)
  if (!pair) {
    const half = (legs: boolean) => new THREE.AnimationClip(`${clip.name}:${legs ? 'legs' : 'body'}`, clip.duration, clip.tracks.filter((track) => LEGS.test(track.name) === legs))
    halves.set(clip, (pair = [half(false), half(true)]))
  }
  return pair
}
const UP = new THREE.Vector3(0, 1, 0)
const swung = new THREE.Vector3()
const [turning, axis, twisting] = [new THREE.Quaternion(), new THREE.Vector3(), new THREE.Quaternion()]

interface OneShot {
  name: string
  action: THREE.AnimationAction
  legs: THREE.AnimationAction
  fadeIn: number
  hold: boolean
  leaving: boolean
  weight: number
}

/** What a fight needs from a body, on two legs or more. */
export interface Body {
  readonly root: THREE.Group
  /** Metres to the top of the head. */
  readonly height: number
  play(clip: string, options?: { rate?: number; fadeIn?: number; hold?: boolean }): void
  setRate(rate: number): void
  stop(): void
  flash(): void
  update(delta: number, speed: number): void
  getBlade(base: THREE.Vector3, tip: THREE.Vector3): boolean
  /** A blow from `from` jolts it, 0..1. */
  flinch(from: THREE.Vector3, force: number): void
  dispose(): void
}

/** A rigged body: blends idle, walk and run by speed, with one-shots on top. */
export class Character implements Body {
  /** Where everybody is seen from. Until it is set, all of them count as near. */
  static viewer: THREE.Vector3 | null = null
  readonly root = new THREE.Group()
  readonly height: number
  private readonly mixer: THREE.AnimationMixer
  private readonly gait: Record<Gait, THREE.AnimationAction>
  /** At ease with the weapon put away, or ready to fight. */
  guarded = true
  private guard = 1
  private readonly shots: OneShot[] = []
  private readonly materials: THREE.MeshStandardMaterial[] = []
  private readonly blade: { bone: THREE.Bone; base: THREE.Vector3; tip: THREE.Vector3 } | null
  /** Blinks, speaks and looks about. Only people made from parts have one. */
  readonly face: Face | null = null
  private readonly sheath: Sheath | null
  private readonly body: THREE.Object3D
  private readonly halt: Halt
  private facing: number | null = null
  private bank = 0
  /** Radians the whole body tips: forward to set off, back to stop. */
  private pitch = 0
  private lastSpeed = 0
  private phase = Math.random()
  private flashTime = 0

  constructor(private readonly assets: GameAssets, model: string | Look, scale: [number, number, number] = [1, 1, 1]) {
    const id = typeof model === 'string' ? model : model.body
    const source = assets.characters.get(id)
    if (!source) throw new Error(`Unknown character model "${id}"`)
    this.height = 1.85 * scale[1]
    const body = (this.body = clone(source))
    body.scale.set(...scale)
    this.root.add(body)
    body.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.receiveShadow = true
      node.castShadow = !/^(brows|head_2)/.test(node.name)
      // Three measures a skinned body as it was modelled, arms out and standing. This also covers one that rolls, reaches or falls.
      if (node instanceof THREE.SkinnedMesh) node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2.6)
      node.material = (node.material as THREE.MeshStandardMaterial).clone()
      addDetail(node.material, true)
      this.materials.push(node.material)
    })
    if (typeof model !== 'string') {
      this.cloth = dress(body, model)
      this.face = Face.of(body, model)
    }
    this.blade = findBlade(body)
    this.sheath = sheathe(body)
    body.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || /^(held|off)_/.test(`${node.name.match(/^(held|off)_/) ? node.name : node.parent?.name}`)) return
      const slight = wholeCount(node.geometry) < SLIGHT
      if (!slight && !/^(brows|head_2)/.test(node.name)) return
      this.small.push(node)
      node.castShadow = false
    })
    // Hair and hands are thousands of triangles each: more than anybody can see from across a street, or in a shadow.
    for (const mesh of body.getObjectsByProperty('isMesh', true) as THREE.Mesh[]) drawLighter(mesh, this.root)
    this.halt = new Halt(this.root, body)
    this.mixer = new THREE.AnimationMixer(body)
    // Long things cannot be put away: they are carried upright.
    const pole = typeof model !== 'string' && model.wear.some((part) => /^held_(spear|staff|hoe|broom)$/.test(part))
    this.gait = {
      Idle: this.start('Idle'), Stand: this.start('AtEase'), Walk: this.start('Walk'), Run: this.start('Run'),
      FreeWalk: this.start(pole ? 'March' : 'Stroll'), FreeRun: this.start(pole ? 'Run' : 'Jog', true),
    }
    this.update(0, 0)
  }

  /** Eyes, brows, buckles and belts, which nobody can make out across a street. Each is a whole draw. */
  private readonly small: THREE.Mesh[] = []
  far = false

  setFar(far: boolean): void {
    if (far === this.far) return
    this.far = far
    for (const mesh of this.small) mesh.visible = !far
  }

  /** Where the left palm is, in the world. */
  getOffHand(out: THREE.Vector3): THREE.Vector3 {
    this.palm ??= this.body.getObjectByName('middle_01_l') ?? this.body
    return this.palm.getWorldPosition(out)
  }

  private palm: THREE.Object3D | null = null

  private start(clip: string, copy = false): THREE.AnimationAction {
    const source = this.assets.clips.get(clip)
    if (!source) throw new Error(`Unknown clip "${clip}"`)
    const action = this.mixer.clipAction(copy ? source.clone() : source)
    action.reset().play()
    return action
  }

  /** Play a clip over the gait. `hold` freezes on its last frame. */
  play(clip: string, { rate = 1, fadeIn = 0.07, hold = false } = {}): void {
    for (const shot of this.shots) shot.leaving = true
    const again = this.shots.findIndex((shot) => shot.name === clip)
    if (again >= 0) this.shots.splice(again, 1)
    const source = this.assets.clips.get(clip)
    if (!source) throw new Error(`Unknown clip "${clip}"`)
    const { loop } = this.assets.clipInfo[clip]
    const [action, legs] = cut(source).map((half) => {
      const part = this.mixer.clipAction(half).reset().play()
      part.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1)
      part.clampWhenFinished = true
      part.timeScale = rate
      return part
    })
    this.shots.push({ name: clip, action, legs, fadeIn, hold, leaving: false, weight: 0 })
  }

  setRate(rate: number): void {
    const shot = this.shots[this.shots.length - 1]
    if (shot) shot.action.timeScale = shot.legs.timeScale = rate
  }

  /** Let go of any one-shot and return to the gait. */
  stop(): void {
    for (const shot of this.shots) shot.leaving = true
  }

  flash(): void {
    this.flashTime = 0.11
  }

  /**
   * `heading` is the way the feet are going, against the way the body faces, in radians.
   * The hips turn to it, or the legs go backwards.
   */
  update(delta: number, speed: number, heading = 0): void {
    const back = Math.abs(heading) > 1.9
    const wanted = speed > 0.4 ? THREE.MathUtils.clamp(back ? turnOf(heading + Math.PI) : heading, -1.1, 1.1) : 0
    this.hips = THREE.MathUtils.damp(this.hips, wanted, 12, delta)
    const pace = THREE.MathUtils.smoothstep(speed, 1.6, 3.4)
    const cycles = speed / THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, pace)
    // The body stops in a few hundredths of a second. Give the pose longer, or it snaps upright.
    const moving = (this.moving = Math.max(THREE.MathUtils.smoothstep(speed, 0.05, 0.9), this.moving - delta / SETTLE))
    const running = (this.running = Math.max(pace, this.running - delta / SETTLE))
    this.phase = (this.phase + 1 + delta * Math.min(cycles, 2.6) * (back ? -1 : 1)) % 1

    let over = 0
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i]
      const { action } = shot
      const ended = action.paused || (action.loop === THREE.LoopOnce && action.time >= action.getClip().duration - 0.14)
      if (ended && !shot.hold) shot.leaving = true
      shot.weight = THREE.MathUtils.clamp(shot.weight + (shot.leaving ? -delta / 0.16 : delta / shot.fadeIn), 0, 1)
      if (shot.leaving && shot.weight === 0) {
        action.stop()
        shot.legs.stop()
        this.shots.splice(i, 1)
      } else {
        over += shot.weight
      }
    }
    // The gait always runs at a weight of one, and the mixer shares by proportion, so a share of
    // s needs a weight of s / (1 - s). That lets the legs keep walking while the arms strike.
    const { shots } = this
    const shareOut = (part: 'action' | 'legs', free: (shot: OneShot) => number) => {
      const total = Math.min(1, shots.reduce((sum, shot) => sum + (shot.weight / Math.max(1, over)) * free(shot), 0))
      for (const shot of shots) shot[part].setEffectiveWeight(((shot.weight / Math.max(1, over)) * free(shot)) / Math.max(0.004, 1 - total))
    }
    shareOut('action', () => 1)
    shareOut('legs', (shot) => (ON_FOOT.test(shot.name) ? 1 - moving : 1))
    const rest = 1
    const { Idle, Stand, Walk, Run, FreeWalk, FreeRun } = this.gait
    this.guard = THREE.MathUtils.clamp(this.guard + (this.guarded ? delta : -delta) / 0.35, 0, 1)
    Idle.setEffectiveWeight(rest * (1 - moving) * this.guard)
    Stand.setEffectiveWeight(rest * (1 - moving) * (1 - this.guard))
    for (const [action, share] of [[Walk, (1 - running) * this.guard], [Run, running * this.guard], [FreeWalk, (1 - running) * (1 - this.guard)], [FreeRun, running * (1 - this.guard)]] as const) {
      action.setEffectiveWeight(rest * moving * share)
      action.timeScale = 0
      action.time = this.phase * action.getClip().duration
    }
    if (this.sheath) {
      const drawn = this.guard > 0.45 || this.shots.some((shot) => !shot.leaving && this.assets.clipInfo[shot.name]?.hit)
      this.sheath.hand.visible = drawn
      this.sheath.hip.visible = !drawn
    }
    // Lean into a turn, the more the faster.
    const yaw = this.root.rotation.y
    const turned = delta > 0 && this.facing !== null ? turnOf(yaw - this.facing) / delta : 0
    this.facing = yaw
    this.bank = THREE.MathUtils.damp(this.bank, THREE.MathUtils.clamp(turned * speed * 0.006, -0.2, 0.2), 9, delta)
    this.body.rotation.z = -this.bank
    const push = delta > 0 ? (speed - this.lastSpeed) / Math.max(delta, 0.008) : 0
    this.lastSpeed = speed
    this.pitch = THREE.MathUtils.damp(this.pitch, back || this.shots.length > 0 ? 0 : THREE.MathUtils.clamp(push * 0.012, -0.12, 0.16) + Math.max(0, speed - 5.2) * 0.035, 10, delta)
    this.body.rotation.x = this.pitch
    this.mixer.update(delta)
    if (Math.abs(this.hips) > 0.01) this.twist()
    this.recoil(delta)
    this.halt.update(delta, speed, this.shots.length > 0)
    this.drape(delta, speed, turned)
    if (this.root.visible && this.face) {
      if (Character.viewer) this.face.read(this.closeUp ? 0 : Character.viewer.distanceTo(this.root.position))
      this.face.update(delta)
    }

    if (this.flashTime > 0 || delta === 0) {
      this.flashTime = Math.max(0, this.flashTime - delta)
      const glow = this.flashTime > 0 ? 0.16 : 0
      for (const material of this.materials) if (!material.userData.glow) material.emissive.setRGB(glow, glow * 0.86, glow * 0.7)
    }
  }

  /** Always near enough for the face to move, as the player's own is. */
  closeUp = false
  /** Out of breath, 0..1. */
  winded = 0
  private breath = Math.random() * 6
  private readonly jolt = new THREE.Vector3()
  private readonly joltSpeed = new THREE.Vector3()

  flinch(from: THREE.Vector3, force: number): void {
    axis.subVectors(this.root.position, from).setY(0).normalize()
    // About the upright crossed with the push, so that the chest is driven the way the blow went.
    this.joltSpeed.set(axis.z, (Math.random() - 0.5) * 0.8, -axis.x).multiplyScalar(force * 9)
  }

  /** The chest gives with a blow and springs back, and heaves when there is no breath left. */
  private recoil(delta: number): void {
    const step = Math.min(delta, 0.033)
    this.joltSpeed.addScaledVector(this.jolt, -step * 190).multiplyScalar(Math.exp(-step * 13))
    this.jolt.addScaledVector(this.joltSpeed, step)
    this.breath += delta * (2 + this.winded * 4.5)
    const heave = Math.sin(this.breath) * 0.045 * this.winded
    if (this.jolt.lengthSq() < 1e-5 && this.winded < 0.05) return
    const yaw = this.root.rotation.y
    swung.set(this.jolt.x + (Math.cos(yaw) * (heave + this.winded * 0.10)), this.jolt.y, this.jolt.z - Math.sin(yaw) * (heave + this.winded * 0.10))
    const angle = Math.min(0.6, swung.length())
    this.chest ??= this.body.getObjectByName('spine_02')!
    this.chest.parent!.updateWorldMatrix(true, false)
    axis.copy(swung).normalize().applyQuaternion(this.chest.parent!.getWorldQuaternion(turning).invert())
    this.chest.quaternion.premultiply(twisting.setFromAxisAngle(axis, angle))
    this.chest.updateMatrix()
  }

  private chest: THREE.Object3D | null = null

  private hips = 0
  private moving = 0
  private running = 0
  private waist: [THREE.Object3D, THREE.Object3D] | null = null

  /** Turn the hips one way about the upright and the chest back again. */
  private twist(): void {
    this.waist ??= [this.body.getObjectByName('pelvis')!, this.body.getObjectByName('spine_01')!]
    this.waist.forEach((bone, i) => {
      bone.parent!.updateWorldMatrix(true, false)
      axis.copy(UP).applyQuaternion(bone.parent!.getWorldQuaternion(turning).invert())
      bone.quaternion.premultiply(twisting.setFromAxisAngle(axis, i ? -this.hips : this.hips))
      bone.updateMatrix()
    })
  }

  /** Where the hem of a cloak has got to, in the body's own space: it lags, swings past, and settles. */
  private readonly hem = new THREE.Vector3()
  private readonly swing = new THREE.Vector3()

  private drape(delta: number, speed: number, turned: number): void {
    if (delta <= 0 || !this.cloth) return
    const breeze = (frameUniforms.uGust.value - 0.7) * 0.11
    const yaw = this.root.rotation.y
    const [wx, wz] = [breeze * 0.91, breeze * 0.41]
    axis.set(
      THREE.MathUtils.clamp(-turned * 0.035, -0.22, 0.22) + wx * Math.cos(yaw) - wz * Math.sin(yaw),
      Math.min(0.10, speed * 0.011),
      -Math.min(0.34, speed * 0.048) + wx * Math.sin(yaw) + wz * Math.cos(yaw),
    )
    const step = Math.min(delta, 0.033)
    this.swing.addScaledVector(axis.sub(this.hem), step * 42).multiplyScalar(Math.exp(-step * 6))
    this.hem.addScaledVector(this.swing, step)
    this.cloth.value.set(this.hem.x, this.hem.y, this.hem.z, 0.006 + speed * 0.0035 + breeze * 0.10)
  }

  private cloth: { value: THREE.Vector4 } | null = null

  /** World positions of the blade, for drawing its trail. */
  getBlade(base: THREE.Vector3, tip: THREE.Vector3): boolean {
    if (!this.blade) return false
    this.blade.bone.updateWorldMatrix(true, false)
    base.copy(this.blade.base).applyMatrix4(this.blade.bone.matrixWorld)
    tip.copy(this.blade.tip).applyMatrix4(this.blade.bone.matrixWorld)
    return true
  }

  dispose(): void {
    this.mixer.stopAllAction()
    this.root.removeFromParent()
    // Not while their shaders are still being built: the browser complains of one thrown away half made.
    void Promise.resolve(this.root.userData.cold).then(() => {
      this.face?.dispose()
      for (const material of this.materials) material.dispose()
    })
    this.root.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) node.skeleton.dispose()
    })
  }
}

/** The weapon is skinned to the right hand: find its far end in the hand's space. */
function findBlade(body: THREE.Object3D): Character['blade'] {
  let found: Character['blade'] = null
  const point = new THREE.Vector3()
  body.traverse((node) => {
    if (!(node instanceof THREE.SkinnedMesh) || !/_weapon|held_/.test(`${node.name} ${node.parent?.name}`)) return
    const index = node.skeleton.bones.findIndex((bone) => bone.name === 'hand_r')
    if (index < 0) return
    const position = node.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.bindMatrix).applyMatrix4(node.skeleton.boneInverses[index])
      if (!found || point.length() > found.tip.length()) {
        found = { bone: node.skeleton.bones[index], base: point.clone().multiplyScalar(0.35), tip: point.clone() }
      }
    }
  })
  return found
}

interface Sheath {
  hand: THREE.Object3D
  hip: THREE.Object3D
}

/** A copy of the weapon to hang at the hip, with a scabbard if it has an edge all along. Null for what must be carried. */
function sheathe(body: THREE.Object3D): Sheath | null {
  let hand: THREE.Object3D | undefined
  body.traverse((node) => {
    if (/^held_(sword|longsword|falchion|broadsword|dagger|axe|mace)$/.test(node.name)) hand = node
  })
  const skins: THREE.SkinnedMesh[] = []
  hand?.traverse((node) => node instanceof THREE.SkinnedMesh && skins.push(node))
  if (!hand || !skins.length) return null
  const { bones, boneInverses } = skins[0].skeleton
  const restOf = (name: string) => boneInverses[bones.findIndex((bone) => bone.name === name)]
  const at = (name: string) => new THREE.Vector3().setFromMatrixPosition(restOf(name).clone().invert())
  // Everything here is in the space the body was built in: standing with arms out, facing +Z, left at +X.
  const grip = at('hand_r').lerp(at('middle_01_r'), 0.92)
  grip.y -= 0.03
  const tip = grip.clone()
  const point = new THREE.Vector3()
  for (const skin of skins) {
    const position = skin.geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) if (point.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).distanceTo(grip) > tip.distanceTo(grip)) tip.copy(point)
  }
  const bladed = !/axe|mace/.test(hand.name)
  const basis = (along: THREE.Vector3, flat: THREE.Vector3) => {
    const y = along.clone().normalize()
    const x = y.clone().cross(flat).normalize()
    return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y))
  }
  const length = tip.distanceTo(grip)
  const from = basis(tip.sub(grip), new THREE.Vector3(0, 1, 0)).setPosition(grip)
  // Hilt forward and point trailing; an axe or a mace hangs by its head from the belt.
  const to = bladed ? basis(new THREE.Vector3(0.10, -0.80, -0.58), new THREE.Vector3(1, 0, 0)).setPosition(0.190, 1.045, 0.135) : basis(new THREE.Vector3(0.02, 0.97, 0.12), new THREE.Vector3(1, 0, 0)).setPosition(0.225, 1.02 - length * 0.8, -0.02)
  const pelvis = bones.find((bone) => bone.name === 'pelvis')!
  const settle = restOf('pelvis').clone().multiply(to)
  const hip = new THREE.Group()
  for (const skin of skins) {
    const mesh = new THREE.Mesh(skin.geometry, skin.material)
    mesh.matrixAutoUpdate = false
    mesh.matrix.copy(from).invert().multiply(skin.bindMatrix)
    mesh.castShadow = true
    hip.add(mesh)
  }
  hip.applyMatrix4(settle)
  pelvis.add(hip)
  if (bladed) {
    const cover = new THREE.Mesh(SCABBARD, SCABBARD_LEATHER)
    cover.scale.set(/broad|falchion/.test(hand.name) ? 1.5 : 1, length - 0.10, 1)
    cover.position.y = 0.10
    const holder = new THREE.Group()
    holder.add(cover)
    holder.applyMatrix4(settle)
    cover.castShadow = true
    pelvis.add(holder)
  }
  return { hand, hip }
}
/** One metre long from the origin up, flat in Z. Shared by everybody. */
const SCABBARD = new THREE.CylinderGeometry(0.021, 0.037, 1, 10).translate(0, 0.5, 0).scale(1, 1, 0.42)
const SCABBARD_LEATHER = new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.7 })

/** Turn towards an angle the short way round. */
export function turnTowards(from: number, to: number, step: number): number {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from))
  return from + THREE.MathUtils.clamp(gap, -step, step)
}
