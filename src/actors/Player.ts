import * as THREE from 'three'
import { Combo, type SwingData } from '../core/Combo'
import type { PlayerState } from '../core/PlayerState'
import type { GameAssets } from '../render/assets'
import type { Input } from '../ui/Input'
import type { Effects, Trail } from '../vfx/Effects'
import type { Mover, Physics } from '../world/Physics'
import { UNDERGROUND_X, type Terrain } from '../world/terrain'
import type { Look } from '../world/layout'
import { Character, turnTowards } from './Character'
import type { Steed } from './Steed'

const RUN = 5.2
const SPRINT = 7.4
const FIDGETS = ['Strap', 'Scan', 'Ease'] as const
/** How much of a run is left while striking or casting. The finisher plants the feet more. */
const ON_THE_MOVE = { Attack1: 0.62, Attack2: 0.62, Attack3: 0.32, Cast: 0.66 }
/** Metres a second on horseback, at a trot and at a gallop. */
const TROT = 7.2
const GALLOP = 12.5
/** Seconds to swing up into the saddle. */
const MOUNTING = 0.45
const GRAVITY = 24
const DODGE_SPEED = 9.5
const REACH = 2.3
/** Half the arc of a swing, in radians. The finisher is wider. */
const ARC = 1.05
const DAMAGE = { Attack1: 1, Attack2: 1.1, Attack3: 1.8 }

/** Anything the player can hit. */
export interface Target {
  readonly position: THREE.Vector3
  readonly radius: number
  isAlive(): boolean
}

/** What is underfoot at a place, as the name of a footstep. */
export function footing(terrain: Terrain, { x, y, z }: THREE.Vector3): string {
  if (x > UNDERGROUND_X) return 'step_stone'
  if (terrain.waterLevel(x, z) > y + 0.03) return 'step_water'
  if (y > terrain.height(x, z) + 0.12) return 'step_wood'
  const cover = terrain.coverAt(x, z)
  const kinds = [['step_snow', cover.snow], ['step_stone', cover.rock], ['step_sand', cover.sand], ['step_dirt', cover.dirt + cover.field], ['step_mud', cover.marsh], ['step_crust', cover.ash + cover.steppe * 0.8], ['step_leaves', cover.forest * 0.8]] as const
  const [kind, share] = kinds.reduce((a, b) => (b[1] > a[1] ? b : a))
  return share > 0.45 ? kind : 'step_grass'
}

export class Player {
  readonly position = new THREE.Vector3()
  readonly velocity = new THREE.Vector3()
  character: Character
  yaw = 0
  private readonly mover: Mover
  private readonly combo: Combo
  private readonly trail: Trail
  private readonly struck = new Set<Target>()
  private readonly blade = { base: new THREE.Vector3(), tip: new THREE.Vector3() }
  private readonly dodgeSeconds: number
  private readonly dodgeDirection = new THREE.Vector3()
  private dodgeLeft = 0
  private castLeft = 0
  private fall = 0
  private lunge = 0
  private stepTimer = 0
  private grounded = true

  constructor(
    private readonly scene: THREE.Scene,
    private readonly assets: GameAssets,
    look: Look,
    readonly state: PlayerState,
    private readonly physics: Physics,
    private readonly terrain: Terrain,
    private readonly effects: Effects,
  ) {
    this.character = new Character(assets, look)
    scene.add(this.character.root)
    this.character.closeUp = true
    this.mover = physics.addMover(this.position)
    this.trail = effects.createTrail(0xcfe0ff)
    this.dodgeSeconds = assets.clipInfo.Dodge.duration
    this.combo = new Combo(
      (['Attack1', 'Attack2', 'Attack3'] as const).map((clip): SwingData => ({
        clip,
        duration: assets.clipInfo[clip].duration,
        hit: assets.clipInfo[clip].hit!,
        damage: DAMAGE[clip],
      })),
    )
  }

  /** Change clothes: a new body in the same place. */
  wear(look: Look): void {
    this.character.dispose()
    this.character = new Character(this.assets, look)
    this.scene.add(this.character.root)
    this.character.closeUp = true
    if (this.steed) this.character.play('Ride')
    this.sync()
  }

  /** Shift aside without walking, as when shouldering past someone. */
  nudge(x: number, z: number): void {
    this.physics.move(this.mover, this.position, x, 0, z)
    this.sync()
  }

  place(x: number, z: number, yaw: number): void {
    this.dismount()
    this.position.set(x, this.terrain.height(x, z), z)
    this.velocity.set(0, 0, 0)
    this.yaw = yaw
    this.fall = 0
    this.physics.place(this.mover, this.position)
    this.sync()
  }

  /** Knock the player out of what they were doing. */
  stagger(from: THREE.Vector3, force: number): void {
    this.combo.cancel()
    this.character.play('Hit', { fadeIn: 0.04 })
    this.character.flinch(from, Math.min(1, force / 8))
    this.character.face?.show('pained', 0.7)
    this.character.flash()
    this.velocity.set(this.position.x - from.x, 0, this.position.z - from.z).setLength(force)
  }

  die(): void {
    this.combo.cancel()
    this.character.play('Death', { hold: true })
    if (this.character.face) this.character.face.mood = 'dead'
  }

  revive(): void {
    this.character.stop()
    if (this.character.face) this.character.face.mood = 'plain'
  }

  canCast(): boolean {
    return this.castLeft <= 0 && this.dodgeLeft <= 0 && !this.combo.isCommitted() && !this.state.isDead() && this.state.getStaggerRemaining() <= 0
  }

  /** Throw out the off hand towards something. Answers with the seconds until the spell leaves it. */
  cast(at: THREE.Vector3): number {
    const { duration, hit } = this.assets.clipInfo.Cast
    if (at.distanceToSquared(this.position) > 0.2) this.yaw = Math.atan2(at.x - this.position.x, at.z - this.position.z)
    this.castLeft = duration * 0.72
    this.character.play('Cast', { fadeIn: 0.06 })
    return hit![0]
  }

  offHand(): THREE.Vector3 {
    return this.character.getOffHand(new THREE.Vector3())
  }

  get swinging(): boolean {
    return this.combo.isCommitted()
  }

  /** Whether the blade is on its way through a blow from here. */
  turns(from: THREE.Vector3): boolean {
    const angle = Math.atan2(from.x - this.position.x, from.z - this.position.z) - this.yaw
    return this.combo.isSweeping() && Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) < ARC
  }

  interact(): void {
    this.character.play('Interact')
  }

  /** Told of every noise the player makes. */
  onNoise: (sound: string) => void = () => {}
  /** Told of every footfall: what it fell on, and how hard, from 0 at a walk to 1 at a sprint. */
  onStep: (ground: string, effort: number) => void = () => {}

  /** True for a moment after a roll, when the next blow counts for more. */
  justRolled = 0

  /** The horse under the player, if there is one. */
  steed: Steed | null = null
  private climb = 0

  mount(steed: Steed): void {
    this.steed = steed
    steed.ridden = true
    this.combo.cancel()
    this.climb = 0
    this.yaw = steed.yaw
    this.position.copy(steed.position)
    this.physics.place(this.mover, this.position)
    this.velocity.set(0, 0, 0)
    this.character.play('Ride', { fadeIn: 0.25 })
  }

  /** Get down on the near side, or the other if that is taken. */
  dismount(): void {
    const { steed } = this
    if (!steed) return
    this.steed = null
    steed.ridden = false
    steed.speed = Math.min(steed.speed, 3)
    this.character.stop()
    this.character.root.rotation.x = 0
    const [x, z] = [this.position.x, this.position.z]
    for (const side of [1, -1]) {
      this.physics.move(this.mover, this.position, Math.cos(this.yaw) * side * 1.05, 0, -Math.sin(this.yaw) * side * 1.05)
      if (Math.hypot(this.position.x - x, this.position.z - z) > 0.7) break
    }
    this.sync()
  }

  /** A horse goes where it is pointed: it gathers pace, and turns wider the faster it runs. */
  private ride(steed: Steed, delta: number, input: Input | null, want: THREE.Vector3): void {
    const push = Math.min(1, want.length())
    const now = Math.hypot(this.velocity.x, this.velocity.z)
    const depth = this.terrain.waterLevel(this.position.x, this.position.z) - this.position.y
    const top = (input?.isHeld('ShiftLeft', 'ShiftRight') ? GALLOP : TROT) * (depth > 0.3 ? 1 - Math.min(0.6, depth * 0.45) : 1)
    let ahead = 1
    if (push > 0) {
      const to = Math.atan2(want.x, want.z)
      this.yaw = turnTowards(this.yaw, to, delta * THREE.MathUtils.mapLinear(Math.min(now, GALLOP), 0, GALLOP, 5.2, 2.5))
      ahead = Math.max(0.15, Math.cos(to - this.yaw))
    }
    const speed = approach(now, top * push * ahead, delta * (push > 0 ? 9 : 13))
    this.velocity.set(Math.sin(this.yaw) * speed, 0, Math.cos(this.yaw) * speed)
    this.fall = this.grounded ? 2 : Math.min(30, this.fall + GRAVITY * delta)
    const [x, z] = [this.position.x, this.position.z]
    this.grounded = this.physics.move(this.mover, this.position, this.velocity.x * delta, -this.fall * delta, this.velocity.z * delta)
    // Brought up short by a wall: do not go on galloping at it.
    const gone = Math.hypot(this.position.x - x, this.position.z - z) / Math.max(delta, 0.001)
    if (gone < speed * 0.5) this.velocity.multiplyScalar(Math.max(gone / Math.max(speed, 0.01), 0.3))
    steed.carry(delta, this.position, this.yaw, Math.min(speed, gone * 1.1))

    this.climb = Math.min(1, this.climb + delta / MOUNTING)
    const tilt = steed.seat(this.seated)
    const { root } = this.character
    root.position.lerpVectors(this.position, this.seated, THREE.MathUtils.smootherstep(this.climb, 0, 1))
    root.rotation.set(tilt * 0.6 + THREE.MathUtils.smoothstep(speed, 8, 12) * 0.14, this.yaw, 0, 'YXZ')
    this.character.update(delta, 0)
  }

  private readonly seated = new THREE.Vector3()

  /** Move and fight. `aim` is where the mouse points on the ground. */
  update(delta: number, input: Input | null, cameraYaw: number, aim: THREE.Vector3 | null, targets: readonly Target[], onHit: (target: Target, swing: SwingData) => void): void {
    const { state } = this
    const move = input?.getMove() ?? { x: 0, y: 0 }
    const [sin, cos] = [Math.sin(cameraYaw), Math.cos(cameraYaw)]
    const want = new THREE.Vector3(sin * move.y - cos * move.x, 0, cos * move.y + sin * move.x)
    const wants = want.lengthSq() > 0
    const dead = state.isDead()

    // Nobody fights from the saddle here: a blow, a roll or a wound puts you on your feet.
    if (this.steed && (dead || state.getStaggerRemaining() > 0 || input?.wasPressed('Mouse0', 'KeyJ', 'Space'))) this.dismount()
    if (this.steed) return this.ride(this.steed, delta, input, want)

    if (!dead && input?.wasPressed('Space') && this.dodgeLeft <= 0 && state.tryDodge()) {
      this.combo.cancel()
      this.dodgeLeft = this.dodgeSeconds
      this.dodgeDirection.copy(wants ? want : new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw))).normalize()
      this.yaw = Math.atan2(this.dodgeDirection.x, this.dodgeDirection.z)
      this.character.play('Dodge', { fadeIn: 0.04 })
      this.effects.dust(this.position, 9)
      this.onNoise('roll')
    }
    if (!dead && this.castLeft <= 0 && input?.wasPressed('Mouse0', 'KeyJ')) {
      this.combo.press()
      this.swingAim = input.wasPressed('Mouse0') ? aim?.clone() ?? null : null
    }

    this.castLeft = Math.max(0, this.castLeft - delta)
    const rolling = this.dodgeLeft > 0
    this.justRolled = rolling ? 1.4 : Math.max(0, this.justRolled - delta)
    if (rolling) this.dodgeLeft -= delta
    if (!rolling && !dead && state.getStaggerRemaining() <= 0) {
      const swing = this.combo.tick(delta)
      if (swing) this.beginSwing(swing, wants ? want : null, targets)
    }

    this.fidget(delta, !input || wants || rolling || dead || this.castLeft > 0 || this.combo.isCommitted() || this.character.guarded || state.getStaggerRemaining() > 0)

    let speed = 0
    if (rolling) {
      const t = Math.max(0, this.dodgeLeft / this.dodgeSeconds)
      this.velocity.copy(this.dodgeDirection).multiplyScalar(DODGE_SPEED * (0.25 + 0.75 * Math.sqrt(t)))
    } else {
      const attacking = this.combo.isCommitted() || this.castLeft > 0
      const sprinting = wants && !attacking && Boolean(input?.isHeld('ShiftLeft', 'ShiftRight')) && state.trySprint(delta)
      const depth = this.terrain.waterLevel(this.position.x, this.position.z) - this.position.y
      const wade = depth > 0.15 ? 1 - Math.min(0.55, depth * 0.6) : 1
      if (wants && !dead && state.getStaggerRemaining() <= 0) {
        const clip = this.castLeft > 0 ? 'Cast' : this.combo.isCommitted() ? (this.combo.current()!.clip as keyof typeof ON_THE_MOVE) : null
        speed = (sprinting ? SPRINT : RUN) * wade * (clip ? ON_THE_MOVE[clip] : 1)
        // A blow keeps facing its mark while the feet go where they like.
        if (!attacking) this.yaw = turnTowards(this.yaw, Math.atan2(want.x, want.z), delta * 13)
      }
      const rate = speed > 0 ? 42 : 34
      this.velocity.x = approach(this.velocity.x, want.x * speed, rate * delta)
      this.velocity.z = approach(this.velocity.z, want.z * speed, rate * delta)
    }

    this.lunge = Math.max(0, this.lunge - delta * 26)
    this.fall = this.grounded ? 2 : Math.min(30, this.fall + GRAVITY * delta)
    const [aloft, fell] = [!this.grounded, this.fall]
    this.grounded = this.physics.move(
      this.mover,
      this.position,
      (this.velocity.x + Math.sin(this.yaw) * this.lunge) * delta,
      -this.fall * delta,
      (this.velocity.z + Math.cos(this.yaw) * this.lunge) * delta,
    )
    if (aloft && this.grounded && fell > 7) this.onNoise('land')
    this.footsteps(delta, rolling)
    this.sync()
    const heading = Math.atan2(this.velocity.x, this.velocity.z) - this.yaw
    this.character.update(delta, rolling ? 0 : Math.hypot(this.velocity.x, this.velocity.z), this.castLeft > 0 || this.combo.isCommitted() ? Math.atan2(Math.sin(heading), Math.cos(heading)) : 0)

    const live = this.combo.isHitting()
    this.trail.update(delta, live && this.character.getBlade(this.blade.base, this.blade.tip) ? this.blade : null)
    const swing = this.combo.current()
    if (live && swing) this.strike(swing, targets, onHit)
  }

  private waited = 0
  /** Standing about, the hero finds something to do with their hands. Any push of a key ends it. */
  private fidget(delta: number, busy: boolean): void {
    if (busy) {
      if (this.waited < 0) this.character.stop()
      this.waited = 0
    } else if ((this.waited += delta) > 7) {
      this.character.play(FIDGETS[Math.floor(Math.random() * FIDGETS.length)], { fadeIn: 0.3 })
      this.waited = -5 // under nought while the move plays
    }
  }

  private swingAim: THREE.Vector3 | null = null

  /** Face the cursor, or the way you are pushing, and lean towards a foe near that line. */
  private beginSwing(swing: SwingData, want: THREE.Vector3 | null, targets: readonly Target[]): void {
    this.struck.clear()
    if (this.swingAim) this.yaw = Math.atan2(this.swingAim.x - this.position.x, this.swingAim.z - this.position.z)
    else if (want) this.yaw = Math.atan2(want.x, want.z)
    this.lunge = swing.clip === 'Attack3' ? 7.5 : 5
    let best = Infinity
    for (const target of targets) {
      if (!target.isAlive()) continue
      const gap = this.position.distanceTo(target.position)
      const angle = this.angleTo(target)
      const score = gap + Math.abs(angle) * 2
      if (gap < 4.5 && Math.abs(angle) < 1.2 && score < best) {
        best = score
        this.yaw = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z)
        // Step in only as far as needed.
        this.lunge = THREE.MathUtils.clamp((gap - 1.35) * 6.5, 0, 11)
      }
    }
    this.character.play(swing.clip, { fadeIn: 0.05 })
    this.onNoise(swing.damage > 1.5 ? 'heave' : 'swing')
    if (swing.damage > 1.5) this.onNoise('grunt')
  }

  private angleTo(target: Target): number {
    const angle = Math.atan2(target.position.x - this.position.x, target.position.z - this.position.z) - this.yaw
    return Math.atan2(Math.sin(angle), Math.cos(angle))
  }

  private strike(swing: SwingData, targets: readonly Target[], onHit: (target: Target, swing: SwingData) => void): void {
    const arc = swing.clip === 'Attack3' ? ARC * 1.25 : ARC
    for (const target of targets) {
      if (this.struck.has(target) || !target.isAlive()) continue
      const gap = Math.hypot(target.position.x - this.position.x, target.position.z - this.position.z)
      if (gap > REACH + target.radius || Math.abs(target.position.y - this.position.y) > 2) continue
      if (gap > 0.8 && Math.abs(this.angleTo(target)) > arc) continue
      this.struck.add(target)
      onHit(target, swing)
    }
  }

  private footsteps(delta: number, rolling: boolean): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z)
    this.stepTimer += delta * speed
    if (rolling || speed < 1.5 || this.stepTimer < 1.5 || !this.grounded) return
    this.stepTimer = 0
    this.onStep(footing(this.terrain, this.position), THREE.MathUtils.clamp((speed - 2) / (SPRINT - 2), 0, 1))
    const water = this.terrain.waterLevel(this.position.x, this.position.z)
    if (water > this.position.y + 0.03) this.effects.splash(new THREE.Vector3(this.position.x, water + 0.05, this.position.z))
    else if (speed > 6) this.effects.dust(this.position, 2)
  }

  private sync(): void {
    this.character.root.position.copy(this.position)
    this.character.root.rotation.y = this.yaw
  }
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step)
}
