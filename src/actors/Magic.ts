import * as THREE from 'three'
import type { PlayerState } from '../core/PlayerState'
import type { Means } from '../core/Rivals'
import type { SpellData } from '../data/types'
import type { Effects } from '../vfx/Effects'
import type { Physics } from '../world/Physics'
import type { Terrain } from '../world/terrain'
import type { Foe } from './Foes'
import type { Player } from './Player'

const BOLT_SPEED = 21
/** Seconds between asking the weather and its answer: long enough to step out of. */
const STRIKE_DELAY = 0.55

export interface MagicWorld {
  effects: Effects
  physics: Physics
  terrain: Terrain
  state: PlayerState
  player: Player
  foes: () => readonly Foe[]
  hurt: (foe: Foe, damage: number, from: THREE.Vector3, heavy: boolean, means: Means) => void
  noise: (sound: string, at: THREE.Vector3) => void
  shake: (amount: number) => void
}

/** What the player's spells do once they leave the hand. */
export class Magic {
  private readonly later: Array<{ in: number; run: () => void }> = []
  private readonly bolts: Array<{ spell: SpellData; at: THREE.Vector3; way: THREE.Vector3; left: number; power: number; light: () => void }> = []
  private mending: { spell: SpellData; left: number; rate: number } | null = null
  private readonly color = new THREE.Color()

  constructor(private readonly world: MagicWorld) {}

  /** Begin a spell. `aim` is where the mouse points on the ground. */
  cast(spell: SpellData, aim: THREE.Vector3 | null): 'cast' | 'unknown' | 'waiting' | 'tired' {
    const { player, state, noise, effects } = this.world
    if (!player.canCast()) return 'waiting'
    const answer = state.tryCast(spell)
    if (answer !== 'cast') return answer
    const goal = this.target(spell, aim)
    const wait = player.cast(goal)
    noise('gather', player.position)
    effects.gather(() => player.offHand(), this.color.set(spell.color), wait)
    this.after(wait, () => this.release(spell, goal))
    return 'cast'
  }

  update(delta: number): void {
    // Things may be added while these run, so take the ones that are due first.
    for (const item of this.later) item.in -= delta
    for (const item of this.later.filter((entry) => entry.in <= 0)) {
      this.later.splice(this.later.indexOf(item), 1)
      item.run()
    }
    this.fly(delta)
    const { state, player, effects } = this.world
    if (this.mending && !state.isDead()) {
      state.heal(this.mending.rate * delta)
      effects.motes(player.position, this.color.set(this.mending.spell.color), delta)
      if ((this.mending.left -= delta) <= 0) this.mending = null
    }
    effects.shell(state.getWard() > 0 ? player.position : null, delta)
    for (const foe of this.world.foes()) {
      if (!foe.isAlive()) continue
      if (foe.chilled > 0) effects.cling(foe.position, foe.character.height, 'frost', delta)
      if (foe.burning <= 0) continue
      effects.cling(foe.position, foe.character.height, 'flame', delta)
      foe.burnDue += delta
      if (foe.burnDue >= 0.5) {
        foe.burnDue = 0
        this.world.hurt(foe, Math.max(1, Math.round(foe.burnRate * 0.5)), foe.position, false, 'fire')
      }
    }
  }

  /** Forget everything in the air, as when the player falls or leaves. */
  clear(): void {
    for (const bolt of this.bolts) bolt.light()
    this.bolts.length = this.later.length = 0
    this.mending = null
  }

  private after(seconds: number, run: () => void): void {
    this.later.push({ in: seconds, run })
  }

  /** The foe nearest to where you point, or the point itself, no further than the spell reaches. */
  private target(spell: SpellData, aim: THREE.Vector3 | null): THREE.Vector3 {
    const { player, terrain } = this.world
    const range = spell.range ?? 6
    const goal = aim?.clone() ?? new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw)).multiplyScalar(range).add(player.position)
    const near = this.near(goal, 3).sort((a, b) => a.position.distanceToSquared(goal) - b.position.distanceToSquared(goal))[0]
    if (near) goal.copy(near.position)
    const away = goal.clone().sub(player.position).setY(0)
    if (away.length() > range) goal.copy(player.position).add(away.setLength(range))
    return goal.setY(near ? near.position.y : terrain.height(goal.x, goal.z))
  }

  private near(at: THREE.Vector3, radius: number): Foe[] {
    return this.world.foes().filter((foe) => foe.isAlive() && Math.hypot(foe.position.x - at.x, foe.position.z - at.z) < radius + foe.radius && Math.abs(foe.position.y - at.y) < 4)
  }

  private release(spell: SpellData, goal: THREE.Vector3): void {
    const { player, state, effects, noise, hurt, shake } = this.world
    if (state.isDead()) return
    const power = spell.power * state.getSpellStrength(spell.id)
    const color = new THREE.Color(spell.color)
    const here = player.position.clone()
    if (spell.kind === 'bolt') {
      const at = player.offHand()
      const way = goal.clone().setY(goal.y + 1.05).sub(at).normalize()
      this.bolts.push({ spell, at, way, left: (spell.range ?? 20) / BOLT_SPEED + 0.2, power, light: effects.orb(at, color) })
      noise('flare', here)
    } else if (spell.kind === 'cone') {
      const way = goal.clone().sub(here).setY(0).normalize()
      effects.frost(player.offHand(), way, spell.range!)
      noise('frost', here)
      for (const foe of this.near(here, spell.range!)) {
        const to = foe.position.clone().sub(here).setY(0)
        if (to.length() > 1.2 && to.normalize().dot(way) < 0.72) continue
        foe.chilled = spell.seconds!
        hurt(foe, power, here, false, 'frost')
      }
    } else if (spell.kind === 'ward') {
      state.raiseWard(power, spell.seconds!)
      effects.ring(here, color, 2.6, 0.9)
      effects.dust(here, 14)
      noise('ward', here)
    } else if (spell.kind === 'mend') {
      this.mending = { spell, left: spell.seconds!, rate: power / spell.seconds! }
      effects.ring(here, color, 2.2, 1.2)
      noise('mend', here)
    } else if (spell.kind === 'snare') {
      effects.ring(goal, color, spell.radius!, 1)
      effects.roots(goal, spell.radius!, spell.seconds!)
      noise('roots', goal)
      for (const foe of this.near(goal, spell.radius!)) {
        foe.held = spell.seconds! * (foe.look.heavy ? 0.5 : 1)
        hurt(foe, power, foe.position, false, 'roots')
      }
    } else {
      effects.ring(goal, color, spell.radius!, STRIKE_DELAY + 0.3)
      this.after(STRIKE_DELAY, () => {
        effects.lightning(goal, color)
        noise('thunder', goal)
        shake(0.9)
        for (const foe of this.near(goal, spell.radius!)) hurt(foe, power, goal, true, 'storm')
      })
    }
  }

  private fly(delta: number): void {
    const { physics, terrain, effects, noise, hurt, shake } = this.world
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i]
      const step = BOLT_SPEED * delta
      const walled = physics.probe(bolt.at, bolt.way, step) < step
      bolt.at.addScaledVector(bolt.way, step)
      bolt.left -= delta
      effects.ember(bolt.at, delta)
      const met = this.world.foes().some((foe) => foe.isAlive() && Math.hypot(foe.position.x - bolt.at.x, foe.position.z - bolt.at.z) < foe.radius + 0.35 && bolt.at.y > foe.position.y - 0.2 && bolt.at.y < foe.position.y + foe.character.height + 0.3)
      if (!met && !walled && bolt.left > 0 && bolt.at.y > terrain.height(bolt.at.x, bolt.at.z) + 0.05) continue
      bolt.light()
      this.bolts.splice(i, 1)
      effects.blast(bolt.at)
      noise('burst', bolt.at)
      shake(0.25)
      for (const foe of this.near(bolt.at, bolt.spell.radius!)) {
        foe.ignite(bolt.spell.burn! * this.world.state.getSpellStrength(bolt.spell.id), bolt.spell.seconds!)
        hurt(foe, bolt.power, bolt.at.clone().addScaledVector(bolt.way, -1), false, 'fire')
      }
    }
  }
}
