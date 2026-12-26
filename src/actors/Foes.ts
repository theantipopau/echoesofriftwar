import * as THREE from 'three'
import { EnemyState, SLAM_DAMAGE } from '../core/EnemyState'
import type { EventBus } from '../core/events'
import type { EnemyData } from '../data/types'
import type { GameAssets } from '../render/assets'
import type { Effects, Telegraph, Trail } from '../vfx/Effects'
import type { Mover, Physics } from '../world/Physics'
import type { EncounterData, FoeLook } from '../world/layout'
import type { Terrain } from '../world/terrain'
import { Beast } from './Beast'
import { Character, turnTowards, type Body } from './Character'
import type { Target } from './Player'

type Encounter = EncounterData & { /** Only there while this quest is unfinished. */ during?: string }

const NOTICE = 13
const LEASH = 36
const HURT_SECONDS = 0.34
const BODY_SECONDS = 5
const RESPAWN_SECONDS = 150
const RESPAWN_DISTANCE = 70
/** Camps are filled when you come this near, and emptied once you are well past. */
const WAKE = 135
const SLEEP = 190
/** Foes allowed to swing at once: the rest circle and wait their turn. */
const ATTACKERS = 2
/** How much further than its arm a leader's slam reaches. */
const SLAM_REACH = 2.4
const SLAM_COLOR = new THREE.Color(1, 0.35, 0.1)
const ARROW_SPEED = 25
/** Slow enough to step aside from. */
const BOLT_SPEED = 12

export interface FoeWorld {
  scene: THREE.Scene
  assets: GameAssets
  physics: Physics
  terrain: Terrain
  effects: Effects
  events: EventBus
  looks: Record<string, FoeLook>
  scales: Record<string, { scale?: [number, number, number] }>
  getEnemy: (id: string) => EnemyData | undefined
  isActive: (questId: string) => boolean
  noise: (sound: string, at: THREE.Vector3) => void
  /** A leader is at half its health, and means it now. */
  rallied: (foe: Foe) => void
  /** A rival has had enough, and is waiting to hear what happens to them. */
  yielded: (foe: Foe) => void
  /** A leader has struck the ground. */
  slammed: (at: THREE.Vector3) => void
  /** Told of a footfall by anyone in a hurry. */
  step: (at: THREE.Vector3, weight: number) => void
}

/** What the foes are fighting. */
export interface Prey {
  position: THREE.Vector3
  alive: boolean
  hit: (damage: number, from: THREE.Vector3, force: number) => void
}

export class Foe implements Target {
  readonly position = new THREE.Vector3()
  readonly radius: number
  readonly state: EnemyState
  readonly character: Body
  yaw = Math.random() * 6.28
  hunting = false
  seconds = 0
  /** Seconds left of each: slowed, rooted to the spot, on fire. */
  chilled = 0
  held = 0
  burning = 0
  burnRate = 0
  burnDue = 0
  /** The share of their health at which they give in, if they are the sort to. */
  mercy = 0
  yielded = false
  /** Making off, and no longer anybody's quarry. */
  leaving = false
  /** Seconds for which nothing can hurt it. */
  safe = 0
  private readonly mover: Mover
  private readonly telegraph: Telegraph
  private readonly trail: Trail
  private readonly knock = new THREE.Vector3()
  private readonly wander = new THREE.Vector3()
  private readonly blade = { base: new THREE.Vector3(), tip: new THREE.Vector3() }
  private readonly side = Math.random() < 0.5 ? -1 : 1
  private pace: number
  private rest = Math.random() * 4
  private hurt = 0
  private swing = 0
  private speed = 0
  private fall = 0

  constructor(private readonly world: FoeWorld, readonly data: EnemyData, readonly look: FoeLook, readonly home: THREE.Vector3, readonly encounter: number, readonly key: string) {
    const outfit = look.looks?.[Math.floor(Math.random() * look.looks.length)] ?? look.look
    // The same clothes, but not the same face.
    const dressed = outfit && { ...outfit, face: outfit.face ?? Math.floor(Math.random() * 9999) + 1 }
    const scale = look.scale ?? world.scales[look.model ?? '']?.scale ?? [1, 1, 1]
    this.character = look.beast ? new Beast(world.assets, look.beast, scale) : new Character(world.assets, dressed ?? look.model!, scale)
    this.character.root.userData.cold = true
    world.scene.add(this.character.root)
    this.state = new EnemyState(data, world.events)
    this.radius = (look.beast ? 0.6 : 0.4) * scale[0]
    this.pace = 1.6 + (this.state.speed / 70) * 2.5
    this.position.copy(home)
    this.wander.copy(home)
    this.mover = world.physics.addMover(home, this.radius * 0.9)
    this.telegraph = world.effects.createTelegraph()
    this.trail = world.effects.createTrail(0xff9a5c)
  }

  /** The noise it makes when roused, or when it dies. */
  cry(dying = false): void {
    const { beast } = this.look
    const goblin = (this.look.looks?.[0] ?? this.look.look)?.body === 'goblin'
    this.world.noise(beast === 'spider' ? 'skitter' : beast ? (dying ? 'yelp' : 'growl') : goblin ? 'cackle' : dying ? 'hurt' : 'shout', this.position)
  }

  isAlive(): boolean {
    return !this.state.isDead()
  }

  /** True while it holds one of the attack slots. */
  isAttacking(): boolean {
    return this.state.isWindingUp() || this.swing > 0
  }

  ignite(rate: number, seconds: number): void {
    this.burnRate = Math.max(this.burning > 0 ? this.burnRate : 0, rate)
    this.burning = seconds
  }

  /** `graze` is harm too slight to stop what it is doing. */
  takeHit(damage: number, from: THREE.Vector3, finisher: boolean, graze = false): void {
    if (this.safe > 0 || this.leaving) return
    const interrupts = !graze && (finisher || !this.look.heavy)
    const left = this.state.getHealth()
    const giving = this.mercy > 0 && !this.yielded && left - damage <= this.data.stats.maxHealth * this.mercy
    this.state.takeDamage(giving ? Math.min(damage, left - 1) : damage, interrupts || giving)
    this.hunting = true
    this.character.flash()
    if (giving) {
      this.yielded = true
      this.burning = 0
      this.swing = 0
      this.committed = false
      this.telegraph.show(0, this.position, 0, 1)
      this.world.yielded(this)
    }
    if (this.look.heavy && !this.yielded && this.state.rally()) {
      this.pace *= 1.2
      this.cry()
      this.world.rallied(this)
    }
    if (!graze) this.knock.set(this.position.x - from.x, 0, this.position.z - from.z).setLength((finisher ? 9 : 4.5) * (this.look.heavy ? 0.35 : 1) * (this.held > 0 ? 0 : 1))
    if (!this.isAlive()) {
      this.seconds = 0
      this.telegraph.show(0, this.position, 0, 1)
      this.character.play('Death', { hold: true })
      this.cry(true)
      this.world.noise('fall', this.position)
      this.world.physics.removeMover(this.mover)
    } else if (interrupts) {
      this.hurt = HURT_SECONDS
      this.swing = 0
      this.committed = false
      this.telegraph.show(0, this.position, 0, 1)
      this.character.play('Hit', { fadeIn: 0.03 })
    }
  }

  update(delta: number, prey: Prey, mayAttack: boolean, others: readonly Foe[], loose: (foe: Foe) => void): void {
    this.seconds += delta
    const pace = this.chilled > 0 ? 0.45 : 1
    this.state.tick(delta * pace)
    this.chilled = Math.max(0, this.chilled - delta)
    this.held = Math.max(0, this.held - delta)
    this.burning = Math.max(0, this.burning - delta)
    this.hurt = Math.max(0, this.hurt - delta)
    this.safe = Math.max(0, this.safe - delta)
    this.knock.multiplyScalar(Math.max(0, 1 - delta * 9))
    const distance = Math.hypot(prey.position.x - this.position.x, prey.position.z - this.position.z)
    const step = new THREE.Vector3()

    if (this.isAlive()) {
      const strayed = this.position.distanceTo(this.home) > LEASH
      if (!prey.alive || strayed || this.yielded) this.hunting = false
      else if (distance < NOTICE && Math.abs(prey.position.y - this.position.y) < 6) this.hunting = true
      if (this.leaving) {
        this.yaw = turnTowards(this.yaw, Math.atan2(this.position.x - prey.position.x, this.position.z - prey.position.z), delta * 6)
        step.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(5.6)
      } else if (this.yielded) this.yaw = turnTowards(this.yaw, Math.atan2(prey.position.x - this.position.x, prey.position.z - this.position.z), delta * 4)
      else if (this.hurt <= 0) this.think(delta, prey, distance, mayAttack, step, loose)
      for (const other of others) {
        if (other === this || !other.isAlive()) continue
        const [dx, dz] = [this.position.x - other.position.x, this.position.z - other.position.z]
        const gap = Math.hypot(dx, dz) || 0.01
        if (gap < 1.5) step.add(new THREE.Vector3(dx / gap, 0, dz / gap).multiplyScalar((1.5 - gap) * 2.4))
      }
      // Do not stand inside the player.
      const crowd = this.radius + 0.65 - distance
      if (crowd > 0) step.add(new THREE.Vector3(this.position.x - prey.position.x, 0, this.position.z - prey.position.z).setLength(crowd * 9))
    }

    step.multiplyScalar(this.held > 0 ? 0 : pace)
    step.add(this.knock)
    if (this.isAlive()) {
      this.fall = Math.min(30, this.fall + 24 * delta)
      if (this.world.physics.move(this.mover, this.position, step.x * delta, -this.fall * delta, step.z * delta)) this.fall = 2
    } else {
      const [x, z] = [this.position.x + this.knock.x * delta, this.position.z + this.knock.z * delta]
      if (this.world.physics.canStand(this.position, x, z)) this.position.set(x, this.world.terrain.height(x, z), z)
      if (this.seconds > BODY_SECONDS - 1.5) this.position.y -= (this.seconds - BODY_SECONDS + 1.5) * 0.5
    }
    this.character.root.position.copy(this.position)
    this.character.root.rotation.y = this.yaw
    this.speed = THREE.MathUtils.damp(this.speed, this.isAlive() ? Math.hypot(step.x - this.knock.x, step.z - this.knock.z) : 0, 12, delta)
    if (this.character instanceof Character && this.character.face) {
      this.character.face.mood = !this.isAlive() ? 'dead' : this.yielded ? 'plain' : this.hunting ? 'fierce' : 'grim'
      this.character.face.gaze = this.hunting ? this.gaze.copy(prey.position).setY(prey.position.y + 1.6) : null
    }
    this.character.update(delta * pace, this.speed / pace)
    if (this.speed > 1.8 && (this.stride += this.speed * delta) > 1.6 * this.character.root.scale.x) {
      this.stride = 0
      this.world.step(this.position, this.look.heavy ? 1.7 : 0.9)
    }
    this.trail.update(delta, this.swing > 0 && !this.look.ranged && this.character.getBlade(this.blade.base, this.blade.tip) ? this.blade : null)
  }

  private think(delta: number, prey: Prey, distance: number, mayAttack: boolean, step: THREE.Vector3, loose: (foe: Foe) => void): void {
    const { state, look, character } = this
    const { clipInfo } = this.world.assets
    const clip = look.bolt ? 'Cast' : look.ranged ? 'Shoot' : look.attack ?? 'Attack1'

    if (this.swing > 0) {
      this.swing -= delta
      return
    }
    if (!this.hunting && !state.isWindingUp()) {
      this.roam(delta, step)
      return
    }

    const facing = Math.atan2(prey.position.x - this.position.x, prey.position.z - this.position.z)
    if (state.isWindingUp()) {
      // Tracks you early in the windup, then commits: that is the moment to dodge.
      if (state.getWindupProgress() < 0.65) this.yaw = turnTowards(this.yaw, facing, delta * 5)
      if (!look.ranged) this.telegraph.show(state.getWindupProgress(), this.position, this.yaw, this.span(), state.isSlam())
    } else {
      this.yaw = turnTowards(this.yaw, facing, delta * 8)
    }

    const wasWinding = state.isWindingUp()
    const inReach = distance < look.reach && (!look.ranged || distance > 3)
    if (wasWinding || mayAttack || state.getWindupProgress() > 0) {
      // Once it starts it swings, whether or not you are still there.
      const result = state.tryAttack(inReach || this.committed ? 0 : Infinity, look.heavy && !look.ranged)
      if (result === 'windup') {
        this.committed = true
        const hitAt = clipInfo[clip].hit![0]
        character.play(clip, { rate: hitAt / state.getWindupSeconds(), fadeIn: 0.12 })
        if (state.isSlam()) this.world.noise('rumble', this.position)
      } else if (result === 'strike') {
        this.committed = false
        this.telegraph.show(0, this.position, 0, 1)
        character.setRate(1)
        this.swing = clipInfo[clip].duration - clipInfo[clip].hit![0]
        this.world.noise(look.bolt ? 'flare' : look.ranged ? 'bow' : look.heavy ? 'heave' : 'swing', this.position)
        if (look.ranged) loose(this)
        else this.land(prey, facing)
        return
      }
    }
    if (this.committed && !state.isWindingUp() && !wasWinding) this.committed = false
    if (state.isWindingUp()) return

    // Close in, back off, or circle, depending on whose turn it is.
    const ideal = look.ranged ? 10.5 : mayAttack ? look.reach * 0.7 : look.reach + 2.2
    const [fx, fz] = [Math.sin(facing), Math.cos(facing)]
    const error = distance - ideal
    if (Math.abs(error) > 0.35) step.set(fx, 0, fz).multiplyScalar(Math.sign(error) * (error > 3 ? this.pace : this.pace * 0.6))
    if (!mayAttack || look.ranged) step.add(new THREE.Vector3(fz, 0, -fx).multiplyScalar(this.side * 0.9))
  }

  private committed = false

  /** How far the blow being struck reaches. */
  private span(): number {
    return this.look.reach + (this.state.isSlam() ? SLAM_REACH : 0.4)
  }

  private land(prey: Prey, facing: number): void {
    const gap = Math.hypot(prey.position.x - this.position.x, prey.position.z - this.position.z)
    const off = Math.abs(Math.atan2(Math.sin(facing - this.yaw), Math.cos(facing - this.yaw)))
    const slam = this.state.isSlam()
    if (gap < this.span() && (slam || off < 0.95) && Math.abs(prey.position.y - this.position.y) < 1.8) {
      prey.hit(this.state.attackDamage * (slam ? SLAM_DAMAGE : 1), this.position, this.look.heavy ? 9 : 4.5)
    }
    if (slam) {
      this.world.effects.ring(this.position, SLAM_COLOR, this.span(), 0.7)
      for (let i = 0; i < 10; i++) this.world.effects.dust(new THREE.Vector3(Math.sin(i * 0.628), 0.03, Math.cos(i * 0.628)).multiplyScalar(this.span() * 0.8).add(this.position), 5)
      this.world.slammed(this.position)
    } else if (this.look.heavy) this.world.effects.dust(this.position.clone().add(new THREE.Vector3(Math.sin(this.yaw) * 1.6, 0.1, Math.cos(this.yaw) * 1.6)), 14)
  }

  /** Amble about camp until something comes. */
  private roam(delta: number, step: THREE.Vector3): void {
    const gap = Math.hypot(this.wander.x - this.position.x, this.wander.z - this.position.z)
    if (gap > 0.5) {
      const facing = Math.atan2(this.wander.x - this.position.x, this.wander.z - this.position.z)
      this.yaw = turnTowards(this.yaw, facing, delta * 4)
      step.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(gap > 12 ? this.pace : 1.15)
      this.rest = 2 + Math.random() * 5
      if ((this.stuck += delta) > 9) this.wander.copy(this.position)
    } else if ((this.rest -= delta) < 0) {
      const angle = Math.random() * 6.28
      this.wander.set(this.home.x + Math.cos(angle) * 4.5, 0, this.home.z + Math.sin(angle) * 4.5)
      this.stuck = 0
    }
  }

  private stuck = 0
  private stride = 0
  private readonly gaze = new THREE.Vector3()

  dispose(): void {
    if (this.isAlive()) this.world.physics.removeMover(this.mover)
    this.character.dispose()
    this.telegraph.dispose()
    this.trail.dispose()
  }
}

/** Spawns the encounters, runs their fights, and restocks them later. */
export class Foes {
  readonly all: Foe[] = []
  private readonly cleared = new Map<number, number>()
  private readonly arrows: Array<{ mesh: THREE.Mesh; velocity: THREE.Vector3; damage: number; life: number; glow?: [number, number, number] }> = []
  private readonly shaft = new THREE.CylinderGeometry(0.014, 0.014, 0.85, 5).rotateX(Math.PI / 2)
  private readonly wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2a, emissive: 0x2a1a0c })

  constructor(private readonly world: FoeWorld, private readonly encounters: Encounter[]) {}

  private readonly awake = new Set<number>()

  /** Fill the camps you are nearing, and empty the ones you have left. */
  private stir(at: THREE.Vector3): void {
    this.encounters.forEach((camp, index) => {
      const away = Math.hypot(camp.at[0] - at.x, camp.at[1] - at.z)
      const wanted = !camp.during || this.world.isActive(camp.during)
      if (!this.awake.has(index)) {
        if (away < WAKE && wanted && !this.cleared.has(index)) this.populate(index)
      } else if (away > SLEEP) {
        this.awake.delete(index)
        this.dismiss((foe) => foe.encounter === index)
      }
    })
  }

  /** Remove foes without a fight. */
  dismiss(which: (foe: Foe) => boolean): void {
    for (let i = this.all.length - 1; i >= 0; i--) {
      if (which(this.all[i])) this.all.splice(i, 1)[0].dispose()
    }
  }

  private populate(index: number): void {
    this.awake.add(index)
    const { at, radius, foes } = this.encounters[index]
    const ids = Object.entries(foes).flatMap(([id, count]) => Array<string>(count).fill(id))
    ids.forEach((id, i) => {
      const angle = (i / ids.length) * Math.PI * 2 + index
      const spread = ids.length === 1 ? 0 : radius * 0.55
      this.spawn(id, at[0] + Math.cos(angle) * spread, at[1] + Math.sin(angle) * spread, index)
    })
  }

  /** `as` dresses or hardens this one differently from others of its kind. */
  spawn(id: string, x: number, z: number, encounter = -1, key = String(encounter), as?: { data: EnemyData; look: FoeLook }): Foe | null {
    const data = as?.data ?? this.world.getEnemy(id)
    const look = as?.look ?? this.world.looks[id]
    if (!data || !look) {
      console.warn(`No foe "${id}" for the Three.js world`)
      return null
    }
    const foe = new Foe(this.world, data, look, new THREE.Vector3(x, this.world.terrain.height(x, z), z), encounter, key)
    this.all.push(foe)
    return foe
  }

  /** Someone in a camp shouts, and the rest come. */
  alert(foe: Foe): void {
    for (const other of this.all) if (other.encounter === foe.encounter && other.position.distanceTo(foe.position) < 22) other.hunting = true
  }

  update(delta: number, prey: Prey): void {
    this.stir(prey.position)
    this.dismiss((foe) => foe.leaving && foe.position.distanceTo(prey.position) > 45)
    let slots = ATTACKERS - this.all.filter((foe) => foe.isAlive() && foe.isAttacking() && !foe.look.ranged).length
    const near = [...this.all].sort((a, b) => a.position.distanceToSquared(prey.position) - b.position.distanceToSquared(prey.position))
    for (const foe of near) {
      const distance = foe.position.distanceTo(prey.position)
      foe.character.root.visible = distance < 75 && !foe.character.root.userData.cold
      if (distance > 90) continue // asleep
      const may = foe.isAttacking() || Boolean(foe.look.ranged) || (foe.hunting && slots-- > 0)
      const was = foe.hunting
      foe.update(delta, prey, may, this.all, (archer) => this.loose(archer, prey))
      if (foe.hunting && !was) {
        foe.cry()
        this.alert(foe)
      }
    }
    for (let i = this.all.length - 1; i >= 0; i--) {
      const foe = this.all[i]
      if (foe.isAlive() || foe.seconds < BODY_SECONDS) continue
      foe.dispose()
      this.all.splice(i, 1)
      if (foe.encounter >= 0 && !this.all.some((other) => other.encounter === foe.encounter)) {
        this.awake.delete(foe.encounter)
        this.cleared.set(foe.encounter, RESPAWN_SECONDS)
      }
    }
    for (const [index, left] of this.cleared) {
      const { at } = this.encounters[index]
      const away = Math.hypot(at[0] - prey.position.x, at[1] - prey.position.z)
      if (left > 0) this.cleared.set(index, left - delta)
      else if (away > RESPAWN_DISTANCE) this.cleared.delete(index)
    }
    this.fly(delta, prey)
  }

  private loose(archer: Foe, prey: Prey): void {
    const from = archer.position.clone().add(new THREE.Vector3(Math.sin(archer.yaw) * 0.6, 1.4, Math.cos(archer.yaw) * 0.6))
    const { bolt } = archer.look
    const mesh = bolt ? new THREE.Mesh() : new THREE.Mesh(this.shaft, this.wood)
    mesh.visible = !bolt
    mesh.position.copy(from)
    const velocity = prey.position.clone().setY(prey.position.y + 1.05).sub(from).setLength(bolt ? BOLT_SPEED : ARROW_SPEED)
    mesh.lookAt(from.clone().add(velocity))
    this.world.scene.add(mesh)
    this.arrows.push({ mesh, velocity, damage: archer.state.attackDamage, life: bolt ? 2.4 : 1.6, glow: bolt ? new THREE.Color(bolt).multiplyScalar(2.6).toArray() as [number, number, number] : undefined })
  }

  private fly(delta: number, prey: Prey): void {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const arrow = this.arrows[i]
      const { position } = arrow.mesh
      const travel = arrow.velocity.length() * delta
      if (arrow.glow) this.world.effects.ember(position, delta, arrow.glow)
      const direction = arrow.velocity.clone().normalize()
      const walled = this.world.physics.probe(position, direction, travel) < travel
      const from = position.clone()
      position.addScaledVector(arrow.velocity, delta)
      arrow.life -= delta
      const hit = Math.hypot(position.x - prey.position.x, position.z - prey.position.z) < 0.55 && Math.abs(position.y - prey.position.y - 1) < 1
      if (hit && prey.alive) prey.hit(arrow.damage, from, 3)
      if (hit || walled || arrow.life <= 0 || position.y < this.world.terrain.height(position.x, position.z)) {
        arrow.mesh.removeFromParent()
        this.arrows.splice(i, 1)
      }
    }
  }
}
