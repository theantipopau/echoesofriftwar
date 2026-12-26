import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { GameAssets } from '../render/assets'
import { drawLighter } from '../render/lighter'
import type { Point, Terrain } from '../world/terrain'
import { turnTowards } from './Character'

const { lerp, damp, clamp, smoothstep } = THREE.MathUtils
/** Metres from the ground under the horse to where the feet of a standing rider would be. */
const SEAT = 0.64
/** How deep it stands before it has to swim. */
const DRAUGHT = 1.12
/** Where along its back the rider sits, forward of the middle. */
const FORWARD = -0.08
/** It comes after you from this far, and stops this near. */
const [STRAY, HEEL] = [30, 4.5]
/** Further than this and it finds its own way round, out of sight. */
const LOST = 85
const AXIS = new THREE.Vector3(1, 0, 0)

/** For each gait: metres a stride covers, how far a leg swings, how far it folds, and when each leg comes forward. Legs: right fore, left fore, right hind, left hind. */
export const GAITS = [
  { stride: 1.75, swing: 0.36, fold: 0.55, beats: [0.25, 0.75, 0, 0.5] },
  { stride: 3.0, swing: 0.46, fold: 1.0, beats: [0, 0.5, 0.5, 0] },
  { stride: 5.8, swing: 0.72, fold: 1.35, beats: [0.52, 0.66, 0, 0.12] },
] as const

/** Which gait a speed calls for: 0 walks, 1 trots, 2 gallops, and between is between. */
export const gaitAt = (speed: number): number => smoothstep(speed, 2, 4) + smoothstep(speed, 7.5, 10)

/** Swing and fold of one leg, in radians. Forward and folded are both positive. */
export function legAt(gait: number, leg: number, phase: number): [swing: number, fold: number] {
  const low = Math.min(1, Math.floor(gait))
  const of = ({ swing, fold, beats }: (typeof GAITS)[number]): [number, number] => {
    const t = ((phase + beats[leg]) % 1) * Math.PI * 2
    // The leg folds only while it comes forward, and is straight when it bears weight.
    return [Math.sin(t) * swing, Math.max(0, Math.cos(t)) ** 1.4 * fold]
  }
  const [a, b, t] = [of(GAITS[low]), of(GAITS[low + 1]), gait - low]
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
}

/** The hero's horse: stands, follows, comes when it is whistled for, and carries. */
export class Steed {
  readonly position = new THREE.Vector3()
  readonly root = new THREE.Group()
  yaw = 0
  speed = 0
  ridden = false
  /** Whether it has any reason to follow the hero. */
  loyal = false
  /** Told when a foot comes down. */
  onStep: (at: THREE.Vector3, effort: number) => void = () => {}
  private readonly bones = new Map<string, { bone: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3 }>()
  private phase = 0
  private tilt = 0
  private rear = 0
  private bob = 0
  private afloat = 0
  private path: Point[] = []
  private called = false
  private think = 0
  private readonly turning = new THREE.Quaternion()

  constructor(scene: THREE.Scene, assets: GameAssets, private readonly terrain: Terrain, private readonly route: (from: Point, to: Point) => Point[] | null) {
    const body = clone(assets.env.get('steed')!)
    this.root.add(body)
    this.root.rotation.order = 'YXZ'
    scene.add(this.root)
    this.root.updateMatrixWorld(true)
    body.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.4)
        drawLighter(node, this.root)
      }
      if (!(node instanceof THREE.Bone)) return
      // Every joint turns about the line across the body, whichever way its bone was drawn.
      const axis = AXIS.clone().applyQuaternion(node.parent!.getWorldQuaternion(new THREE.Quaternion()).invert())
      this.bones.set(node.name, { bone: node, rest: node.quaternion.clone(), axis })
    })
  }

  place([x, z]: Point, yaw = this.yaw): void {
    this.position.set(x, this.terrain.height(x, z), z)
    this.yaw = yaw
    this.path = []
    this.speed = 0
    this.pose(0, 0)
  }

  /** Come here. */
  call(): void {
    this.called = true
    this.think = 0
  }

  /** Where the rider belongs, and how far they are tipped with the horse. */
  seat(out: THREE.Vector3): number {
    const back = SEAT + this.bob + this.afloat - Math.sin(this.tilt) * FORWARD
    out.set(this.position.x + Math.sin(this.yaw) * FORWARD, this.position.y + back, this.position.z + Math.cos(this.yaw) * FORWARD)
    return this.tilt
  }

  /** Under a rider: be where they are taken. */
  carry(delta: number, position: THREE.Vector3, yaw: number, speed: number): void {
    this.position.copy(position)
    this.yaw = yaw
    this.speed = speed
    this.path = []
    this.called = false
    this.pose(delta, 0)
  }

  /** On its own feet. `open` is false while the hero is below ground or indoors, or has a fight on. */
  update(delta: number, time: number, hero: THREE.Vector3, heading: number, open: boolean): void {
    const gap = Math.hypot(hero.x - this.position.x, hero.z - this.position.z)
    this.root.visible = gap < 160
    if (this.loyal && open && (this.think -= delta) < 0) {
      this.think = 0.7
      if (gap > LOST && (this.called || gap > LOST * 1.5)) this.catchUp(hero, heading)
      if (gap > STRAY || (this.called && gap > HEEL)) this.path = this.route([this.position.x, this.position.z], [hero.x, hero.z]) ?? []
      if (gap <= HEEL) this.called = false
    }
    let want = 0
    const [next] = this.path
    if (next && gap > HEEL) {
      const [dx, dz] = [next[0] - this.position.x, next[1] - this.position.z]
      want = clamp((gap - HEEL + 2) * 0.9, 1.5, 9.5)
      this.yaw = turnTowards(this.yaw, Math.atan2(dx, dz), delta * (3 + this.speed * 0.25))
      if (Math.hypot(dx, dz) < 0.6 + this.speed * 0.12) this.path.shift()
    } else this.path = []
    this.speed = damp(this.speed, want, want ? 2.5 : 5, delta)
    this.position.x += Math.sin(this.yaw) * this.speed * delta
    this.position.z += Math.cos(this.yaw) * this.speed * delta
    this.position.y = this.terrain.height(this.position.x, this.position.z)
    if (!this.root.visible) return
    // Nothing to do: crop the grass, look up, crop again.
    this.pose(delta, this.speed < 0.3 && gap > 2.4 && Math.sin(time * 0.23) > -0.2 ? 1.45 + Math.sin(time * 4.2) * 0.04 : 0)
  }

  /** Somewhere behind the hero, on dry and level ground, near enough to trot up from. */
  private catchUp(hero: THREE.Vector3, heading: number): void {
    for (let i = 0; i < 12; i++) {
      const turn = heading + Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3
      const [x, z] = [hero.x + Math.sin(turn) * 34, hero.z + Math.cos(turn) * 34]
      if (this.terrain.waterLevel(x, z) > this.terrain.height(x, z) - 0.05 || this.terrain.slope(x, z) > 0.7 || !this.route([x, z], [hero.x, hero.z])) continue
      return this.place([x, z], turn + Math.PI)
    }
  }

  private turn(name: string, angle: number): void {
    const { bone, rest, axis } = this.bones.get(name)!
    bone.quaternion.copy(rest).premultiply(this.turning.setFromAxisAngle(axis, angle))
  }

  private graze = 0
  private pose(delta: number, graze: number): void {
    const { speed, terrain, position } = this
    const gait = gaitAt(speed)
    const low = Math.min(1, Math.floor(gait))
    const before = this.phase
    this.phase = (this.phase + (delta * speed) / lerp(GAITS[low].stride, GAITS[low + 1].stride, gait - low)) % 1
    const going = smoothstep(speed, 0.05, 1.2)
    for (let i = 0; i < 4; i++) {
      const [swing, fold] = legAt(gait, i, this.phase).map((angle) => angle * going)
      const hind = i > 1
      this.turn(`leg${i}`, -swing + (hind ? fold * 0.12 : -fold * 0.30))
      this.turn(`shin${i}`, hind ? -fold * 0.62 : fold)
      this.turn(`hoof${i}`, fold * 0.5)
      const beat = (phase: number) => (phase + GAITS[Math.round(gait)].beats[i] + 0.72) % 1
      if (speed > 0.8 && beat(this.phase) < beat(before)) this.onStep(position, clamp(speed / 12, 0.1, 1))
    }
    const [once, twice] = [Math.sin(this.phase * Math.PI * 2), Math.sin(this.phase * Math.PI * 4)]
    const gallop = clamp(gait - 1, 0, 1)
    this.bob = going * lerp(twice * 0.018 + (gait > 0.5 ? twice * 0.022 : 0), once * 0.085, gallop)
    this.rear = damp(this.rear, going * gallop, 6, delta)
    this.graze = damp(this.graze, graze, 2.2, delta)
    const nod = going * lerp(twice * 0.035, Math.cos(this.phase * Math.PI * 2) * 0.12, gallop)
    // At a gallop the neck reaches out; grazing, it goes down to the grass.
    this.turn('neck', this.graze + nod + this.rear * 0.26)
    this.turn('head', this.graze * 0.12 - nod * 0.5 - this.rear * 0.16)
    this.turn('tail', -0.12 - this.rear * 0.75 - going * 0.15 + twice * 0.04)
    this.turn('tail_end', -this.rear * 0.45 + Math.sin(this.phase * Math.PI * 2 - 1) * 0.14 * going)

    const [sin, cos] = [Math.sin(this.yaw), Math.cos(this.yaw)]
    const rise = terrain.height(position.x + sin * 0.7, position.z + cos * 0.7) - terrain.height(position.x - sin * 0.7, position.z - cos * 0.7)
    const over = Math.abs(position.y - terrain.height(position.x, position.z)) > 0.3 // a bridge is level
    const slope = over || this.afloat ? 0 : clamp(-Math.atan2(rise, 1.4), -0.45, 0.45)
    this.tilt = delta ? damp(this.tilt, slope, 9, delta) : slope
    this.afloat = Math.max(0, terrain.waterLevel(position.x, position.z) - position.y - DRAUGHT)
    this.root.position.set(position.x, position.y + this.bob + this.afloat, position.z)
    this.root.rotation.set(this.tilt + Math.cos(this.phase * Math.PI * 2) * 0.055 * this.rear, this.yaw, 0)
  }
}
