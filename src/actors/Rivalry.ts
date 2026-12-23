import * as THREE from 'three'
import { greeting, hardened, isFriend, nextRival, settle, tells, type Ending, type Grudges, type Means, type RivalData, type RivalRules } from '../core/Rivals'
import type { FoeLook, Look } from '../world/layout'
import type { Terrain } from '../world/terrain'
import type { Foe, Foes } from './Foes'
import type { EnemyData, ItemData } from '../data/types'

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
  /** Take something from the player, or give it back. */
  take: () => ItemData | null
  giveBack: (itemId: string, name: string) => void
  /** Whether the player has been told where a rival rests, and a way to make that old news. */
  heard: (id: string) => boolean
  forget: (id: string) => void
}

/** Brings rivals to the player, and remembers how it went. */
export class Rivalry {
  grudges: Grudges = {}
  foe: Foe | null = null
  private rival: Rival | null = null
  private wait: number
  private waiting = 0
  private aid = 0
  /** What hurt them last, and whether they have said that they were ready for it. */
  private by: Means = 'blade'
  private boasted = false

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
      if (!open) return
      const found = this.rivals.find(({ id, haunt: [x, z] }) => this.atLarge(id) && this.world.heard(id) && Math.hypot(x - player.x, z - player.z) < this.rules.near)
      if (found) this.meet(player, danger, found.id, true)
      else if ((this.wait -= delta) < 0) this.meet(player, danger)
      return
    }
    if (!foe.isAlive()) return this.end('slain')
    if (foe.position.distanceTo(player) > LOST_SIGHT) return this.end(foe.yielded ? 'lost' : 'fled')
    if (foe.yielded && !foe.leaving && (this.waiting += delta) > this.rules.think) this.end('lost')
  }

  private atLarge(id: string): boolean {
    return !!this.grudges[id] && this.grudges[id].last !== 'slain' && !isFriend(this.grudges[id], this.rules.friendAfter)
  }

  /** The same face every time, so that they are known again, and every mark that was left on it. */
  private look(rival: Rival): Look {
    const { lost = 0, scars } = this.grudges[rival.id] ?? {}
    return { ...rival.stages[Math.min(rival.stages.length - 1, lost)], face: this.rivals.indexOf(rival) * 77 + 11, scars }
  }

  /** `found` when it is the player who came looking. */
  meet(player: THREE.Vector3, danger: number, id?: string, found = false): Foe | null {
    this.wait = this.pause()
    const rival = id ? this.rivals.find((one) => one.id === id) : nextRival(this.rivals, this.grudges, danger, this.rules.friendAfter)
    const data = rival && this.world.getEnemy(rival.id)
    const at = data && (found ? (rival.haunt as [number, number]) : this.spot(player))
    if (!rival || !data || !at) return null
    const grudge = this.grudges[rival.id]
    const strong = hardened(data, grudge?.bouts ?? 0, danger - rival.from, this.rules)
    if (found) strong.stats.maxHealth = Math.round(strong.stats.maxHealth * this.rules.caught)
    const foe = this.world.foes.spawn(rival.id, ...at, RIVAL, `rival:${rival.id}`, { data: strong, look: { ...this.world.looks[rival.id], looks: [this.look(rival)] } })
    if (!foe) return null
    foe.mercy = this.rules.mercy
    foe.hunting = true
    ;[this.foe, this.rival, this.waiting, this.by, this.boasted] = [foe, rival, 0, 'blade', false]
    this.world.forget(rival.id)
    this.world.say(rival.id, greeting(rival, grudge, found), foe)
    return foe
  }

  /** How much of a blow gets through to this foe, given what they have learned. */
  through(foe: Foe, damage: number, means: Means): number {
    if (foe !== this.foe || !this.rival || foe.yielded) return damage
    this.by = means
    const share = tells(this.grudges[this.rival.id], this.rival.dread, means, this.rules)
    if (share < 1 && !this.boasted) {
      this.boasted = true
      this.world.say(this.rival.id, this.rival.lines.wary, foe)
    }
    return Math.max(1, Math.round(damage * share))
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
    const held = this.grudges[rival.id]?.taken
    const taken = how === 'won' && !held ? this.world.take() : null
    if (held && how !== 'won' && how !== 'fled') this.world.giveBack(held, foe.data.name)
    this.grudges = { ...this.grudges, [rival.id]: settle(this.grudges[rival.id], how, this.by, taken?.id) }
    if (taken) this.world.say(rival.id, rival.lines.took, null)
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
    return { id: friend.id, look: { ...this.look(friend), wear: friend.stages[friend.stages.length - 1].wear }, line: friend.lines.friend }
  }

  /** What a stranger can say about somebody who is after the player, and has not said yet. */
  gossip(): { ask: string; id: string; tale: string } | null {
    const about = this.rivals.filter(({ id }) => this.atLarge(id) && !this.world.heard(id))
    const one = about[Math.floor(Math.random() * about.length)]
    return one ? { ask: this.rules.ask, id: one.id, tale: one.tale } : null
  }

  /** Everyone met so far, for the journal and the map. */
  known() {
    const { means, friendAfter } = this.rules
    return this.rivals.filter(({ id }) => this.grudges[id]).map((rival) => {
      const { id, haunt, place, dread } = rival
      const { wary, scars = [], ...grudge } = this.grudges[id]
      const heard = this.atLarge(id) && this.world.heard(id)
      return {
        id, name: this.world.getEnemy(id)?.name ?? id, ...grudge, friend: isFriend(this.grudges[id], friendAfter), look: this.look(rival),
        wary: wary && means[wary], scars: scars.map((scar) => means[scar]), rests: heard ? { at: haunt as [number, number], place, dread: means[dread] } : null,
      }
    })
  }
}
