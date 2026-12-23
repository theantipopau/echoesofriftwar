import * as THREE from 'three'
import { hardened, isFriend, nextRival, settle, type Ending, type Grudges, type RivalData, type RivalRules } from '../core/Rivals'
import type { FoeLook, Look } from '../world/layout'
import type { Terrain } from '../world/terrain'
import type { Foe, Foes } from './Foes'
import type { EnemyData } from '../data/types'

/** Marks a foe as a rival, where camps have a number. */
export const RIVAL = -3
const APPEAR = 24
const LOST_SIGHT = 60
/** A blow already on its way when they gave in does not count as an answer. */
const GRACE = 0.9

type Rival = RivalData<Look>

export interface RivalryWorld {
  foes: Foes
  terrain: Terrain
  getEnemy: (id: string) => EnemyData | undefined
  looks: Record<string, FoeLook>
  say: (id: string, text: string, foe: Foe | null) => void
  /** What was learned from a rival who was beaten and lives. */
  beaten: (foe: Foe) => void
}

/** Brings rivals to the player, and remembers how it went. */
export class Rivalry {
  grudges: Grudges = {}
  foe: Foe | null = null
  private rival: Rival | null = null
  private wait: number
  private waiting = 0
  private aid = 0

  constructor(private readonly world: RivalryWorld, private readonly rivals: Rival[], private readonly rules: RivalRules) {
    this.wait = this.pause()
  }

  private pause(): number {
    const [least, most] = this.rules.every
    return least + Math.random() * (most - least)
  }

  /** Dry, fairly level ground some way off, or null. */
  private spot(from: THREE.Vector3): [number, number] | null {
    const { terrain } = this.world
    for (let i = 0, start = Math.random() * 6.28; i < 12; i++) {
      const [x, z] = [from.x + Math.cos(start + i * 0.52) * APPEAR, from.z + Math.sin(start + i * 0.52) * APPEAR]
      const y = terrain.height(x, z)
      if (y > terrain.waterLevel(x, z) + 0.2 && terrain.slope(x, z) < 0.5 && Math.abs(y - from.y) < 7) return [x, z]
    }
    return null
  }

  /** `open` is false wherever a rival would be out of place: under a roof, in a town, in a fight, in a conversation. */
  update(delta: number, player: THREE.Vector3, danger: number, open: boolean): void {
    this.aid = Math.max(0, this.aid - delta)
    const { foe, rival } = this
    if (!foe || !rival) {
      if (open && (this.wait -= delta) < 0) this.meet(player, danger)
      return
    }
    if (!foe.isAlive()) return this.end('slain')
    if (foe.position.distanceTo(player) > LOST_SIGHT) return this.end(foe.yielded ? 'lost' : 'fled')
    if (foe.yielded && !foe.leaving && (this.waiting += delta) > this.rules.think) this.end('lost')
  }

  meet(player: THREE.Vector3, danger: number, id?: string): Foe | null {
    this.wait = this.pause()
    const rival = id ? this.rivals.find((one) => one.id === id) : nextRival(this.rivals, this.grudges, danger, this.rules.friendAfter)
    const data = rival && this.world.getEnemy(rival.id)
    const at = data && this.spot(player)
    if (!rival || !data || !at) return null
    const grudge = this.grudges[rival.id]
    // The same face every time, so that they are known again.
    const look = { ...rival.stages[Math.min(rival.stages.length - 1, grudge?.lost ?? 0)], face: this.rivals.indexOf(rival) * 77 + 11 }
    const foe = this.world.foes.spawn(rival.id, ...at, RIVAL, `rival:${rival.id}`, { data: hardened(data, grudge?.bouts ?? 0, danger - rival.from, this.rules), look: { ...this.world.looks[rival.id], looks: [look] } })
    if (!foe) return null
    foe.mercy = this.rules.mercy
    foe.hunting = true
    ;[this.foe, this.rival, this.waiting] = [foe, rival, 0]
    this.world.say(rival.id, rival.lines[(grudge?.last as Exclude<Ending, 'slain'> | undefined) ?? 'meet'], foe)
    return foe
  }

  /** They have given in. */
  yielded(foe: Foe): void {
    if (foe !== this.foe || !this.rival) return
    this.waiting = 0
    foe.safe = GRACE
    this.world.say(this.rival.id, this.rival.lines.yield, foe)
  }

  canSpare(player: THREE.Vector3): boolean {
    return !!this.foe?.yielded && !this.foe.leaving && this.foe.isAlive() && this.foe.position.distanceTo(player) < 4
  }

  name(): string {
    return this.foe?.data.name ?? ''
  }

  spare(): void {
    if (this.foe?.yielded) this.end('spared')
  }

  /** Close this meeting, and write down how it went. */
  end(how: Ending): void {
    const { foe, rival } = this
    if (!foe || !rival) return
    ;[this.foe, this.rival] = [null, null]
    this.grudges = { ...this.grudges, [rival.id]: settle(this.grudges[rival.id], how) }
    if (how === 'slain') this.world.say(rival.id, rival.lines.slain, null)
    if (how === 'spared') this.world.say(rival.id, rival.lines.mercy, foe)
    if (how === 'spared' || how === 'lost') this.world.beaten(foe)
    if (how === 'won' || how === 'fled') this.world.foes.dismiss((one) => one === foe)
    else foe.leaving = true
  }

  /** A rival who has become a friend, if one can come now. */
  help(): { id: string; look: Look; line: string } | null {
    if (this.aid > 0) return null
    const friend = this.rivals.find(({ id }) => isFriend(this.grudges[id], this.rules.friendAfter))
    if (!friend) return null
    this.aid = this.rules.aidRest
    return { id: friend.id, look: friend.stages[friend.stages.length - 1], line: friend.lines.friend }
  }

  /** Everyone met so far, for the journal. */
  known(): Array<{ id: string; name: string; bouts: number; lost: number; spared: number; last: Ending; friend: boolean }> {
    return this.rivals.filter(({ id }) => this.grudges[id]).map(({ id }) => ({ id, name: this.world.getEnemy(id)?.name ?? id, ...this.grudges[id], friend: isFriend(this.grudges[id], this.rules.friendAfter) }))
  }
}
