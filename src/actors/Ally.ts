import * as THREE from 'three'
import type { GameAssets } from '../render/assets'
import type { Look } from '../world/layout'
import type { Mover, Physics } from '../world/Physics'
import type { Terrain } from '../world/terrain'
import { Character, turnTowards } from './Character'
import type { Foe } from './Foes'

const SIGHT = 15
const REACH = 2.1
const REST = 1.1
/** Left this far behind, they catch up out of sight. */
const LOST = 32

/** Somebody who walks with the player and fights whoever hunts them. Foes leave them alone, so they cannot be lost. */
export class Ally {
  readonly position = new THREE.Vector3()
  private readonly character: Character
  private readonly mover: Mover
  private yaw = 0
  private speed = 0
  private fall = 0
  private rest = 0
  /** Seconds until the blow lands, and what it is meant for. */
  private due = 0
  private mark: Foe | null = null

  constructor(
    private readonly world: { scene: THREE.Scene; assets: GameAssets; physics: Physics; terrain: Terrain },
    readonly id: string, look: Look, at: THREE.Vector3,
    private readonly strike: (foe: Foe, from: THREE.Vector3) => void,
  ) {
    this.character = new Character(world.assets, look)
    world.scene.add(this.character.root)
    this.place(at.x, at.z)
    this.mover = world.physics.addMover(this.position, 0.35)
  }

  get height(): number {
    return this.character.height
  }

  private place(x: number, z: number): void {
    this.position.set(x, this.world.terrain.height(x, z), z)
  }

  update(delta: number, leader: THREE.Vector3, facing: number, foes: readonly Foe[]): void {
    const { position, character } = this
    const gap = position.distanceTo(leader)
    if (gap > LOST) this.place(leader.x - Math.sin(facing) * 2.4, leader.z - Math.cos(facing) * 2.4)
    this.rest -= delta
    if (this.due > 0 && (this.due -= delta) <= 0 && this.mark?.isAlive() && !this.mark.yielded && this.mark.position.distanceTo(position) < REACH + this.mark.radius + 0.6) this.strike(this.mark, position)

    const target = foes.filter((foe) => foe.isAlive() && foe.hunting && !foe.yielded && !foe.leaving && foe.position.distanceTo(leader) < SIGHT)
      .sort((a, b) => a.position.distanceToSquared(position) - b.position.distanceToSquared(position))[0]
    character.guarded = Boolean(target)
    const goal = target ? target.position : new THREE.Vector3(leader.x - Math.sin(facing - 0.9) * 2, leader.y, leader.z - Math.cos(facing - 0.9) * 2)
    const [dx, dz] = [goal.x - position.x, goal.z - position.z]
    const away = Math.hypot(dx, dz)
    const near = target ? REACH + target.radius - 0.5 : 0.7
    let want = 0
    if (this.due <= 0 && away > near) want = target || away > 6 ? 6.4 : away > 2.4 ? 4 : 1.5
    if (away > 0.2 && (want > 0 || target)) this.yaw = turnTowards(this.yaw, Math.atan2(dx, dz), delta * 9)
    if (target && away <= near + 0.4 && this.rest <= 0) {
      const clip = Math.random() < 0.5 ? 'Attack1' : 'Attack2'
      character.play(clip, { fadeIn: 0.1 })
      this.due = this.world.assets.clipInfo[clip].hit![0]
      this.rest = this.due + REST
      this.mark = target
    }
    this.speed = THREE.MathUtils.damp(this.speed, want, 10, delta)
    this.fall = Math.min(30, this.fall + 24 * delta)
    const step = this.speed * delta
    if (this.world.physics.move(this.mover, position, Math.sin(this.yaw) * step, -this.fall * delta, Math.cos(this.yaw) * step)) this.fall = 2
    character.root.position.copy(position)
    character.root.rotation.y = this.yaw
    if (character.face) character.face.mood = target ? 'fierce' : 'plain'
    character.update(delta, this.speed)
  }

  dispose(): void {
    this.world.physics.removeMover(this.mover)
    this.character.dispose()
  }
}
