import * as THREE from 'three'
import { present, type Finished } from '../core/Land'
import type { NpcData } from '../data/types'
import type { GameAssets } from '../render/assets'
import type { GameLayout, Look, Spot } from '../world/layout'
import { PathFinder } from '../world/PathFinder'
import type { Physics } from '../world/Physics'
import type { Point, Terrain } from '../world/terrain'
import { Character, turnTowards } from './Character'
import type { Mood } from './Face'
import { toneOf } from '../core/moods'

const SEEN = 78
const FORGOTTEN = 100
const WALK = 1.25
/** How fast folk go when it rains on them. */
const HURRY = 2.5
const GREETING_RANGE = 3.6
const GREETING_REST = 50
/** Ordinary folk are indoors when it is darker than this. */
const BEDTIME = 0.7
/** Metres from a fight at which people think of their own skins, and seconds before they come out again. */
const DANGER = 15
const SHAKEN = 12
/** How fast they go when it is not rain they are running from. */
const FLIGHT = 4.2
/** A hawker calls to anybody this near, about this often. */
const EARSHOT = 15
const CRY_REST = 9
const GESTURES = ['Talk1', 'Talk2', 'Nod', 'Shrug', 'Point']
/** What the hands do with a line, by how it is meant. */
const MANNER: Partial<Record<Mood, string[]>> = { merry: ['Laugh', 'Talk2'], sad: ['Shrug', 'Talk1'], grim: ['Point', 'Talk2'], afraid: ['Point', 'Talk1'], warm: ['Nod', 'Talk1', 'Talk2'] }
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const angleTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z)

type Folk = GameLayout['townsfolk'][number]

export interface Person {
  /** Set for townsfolk: their entry in the layout. */
  folk: Folk | null
  /** Set for people with a story of their own. */
  data: NpcData | null
  name: string
  region: string
  look: Look | string
  routine: Spot[]
  position: THREE.Vector3
  yaw: number
  character: Character | null
  spot: number
  wait: number
  path: Point[]
  doing: string | null
  speed: number
  greeted: number
  talkingTo: Person | 'player' | null
  talkLeft: number
  /** Part way through saying something to the player. */
  speaking: boolean
  home: Point | null
  indoors: boolean
  stuck: number
  mood: Mood
  /** How hard it must rain, 0..1, to send them in. Some mind it sooner than others. */
  hardy: number
  /** Just out of their own door, and on the way back to what they were doing. */
  returning: boolean
  cries: readonly string[]
  /** What they have noticed, and how long it takes to sink in. */
  noticed: { what: Stir; wait: number; speaks: boolean } | null
  /** Seconds before they stop being afraid. */
  shaken: number
  /** Time not yet given to a body too far off to need it every frame. */
  owed: number
}

/** Something the player did that folk have a view on: drew a blade, ran into them, beat off an enemy, or worked magic. */
export type Stir = 'blade' | 'rush' | 'cheer' | 'spell'
/** What crosses their faces at it. */
/** Metres added to a passer-by when choosing who answers you. */
const PASSING = 1.5
const STARTLED: Record<Stir, Mood> = { blade: 'afraid', rush: 'pained', cheer: 'merry', spell: 'awed' }

export interface Speech {
  person: Person
  text: string
  left: number
}

/** Everyone who is not trying to kill you: their rounds, their manners and their gossip. */
export class People {
  readonly all: Person[] = []
  readonly speeches: Speech[] = []
  private readonly paths: PathFinder
  private readonly doors: Point[]
  private finished: Finished = () => false
  private readonly leaving = new Set<Person>()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly assets: GameAssets,
    private readonly terrain: Terrain,
    private readonly physics: Physics,
    private readonly layout: GameLayout,
    residents: NpcData[],
  ) {
    this.paths = new PathFinder((x, z) => {
      const y = terrain.height(x, z)
      return y < terrain.waterLevel(x, z) + 0.05 || terrain.slope(x, z) > 0.9 || physics.occupied(x, y, z, 0.4)
    })
    this.doors = layout.places.filter(({ asset }) => HOMES.has(asset)).map(({ at, yaw = 0 }) => {
      const turn = THREE.MathUtils.degToRad(yaw)
      return [at[0] + Math.sin(turn) * 5, at[1] + Math.cos(turn) * 5]
    })
    for (const data of residents) this.addResident(data)
    this.follow(() => false)
  }

  /** A way for anybody to walk from one place to another. */
  route(from: Point, to: Point): Point[] | null {
    return this.paths.find(from, to)
  }

  /** Someone with a story. Safe to call again for a person who is already here. */
  addResident(data: NpcData): void {
    if (this.all.some((person) => person.data?.id === data.id) || !present(this.layout.stays[data.id] ?? {}, this.finished)) return
    const place = this.layout.npcs[data.id]
    const routine = this.layout.routines[data.id] ?? (place && [{ at: place.at, yaw: place.yaw, do: 'Stand', seconds: 60 }])
    const look = this.layout.looks[data.id] ?? place?.model
    if (routine && look) this.add(data, data.name, data.regionId, look, routine)
  }

  /** Bring in the townsfolk whom finished quests have sent here, and see off those who have gone home. */
  follow(finished: Finished): void {
    this.finished = finished
    for (const [id, span] of Object.entries(this.layout.stays)) if (!present(span, finished)) this.dismiss(id)
    for (const folk of this.layout.townsfolk) {
      const known = this.all.findIndex((person) => person.folk === folk)
      if (present(folk, finished) === known >= 0) continue
      if (known < 0) this.add(null, folk.name, folk.region, folk.look, folk.routine, folk.cries, folk)
      else this.leaving.add(this.all[known])
    }
    this.seeOff()
  }

  /** Whoever is in the middle of a word with the player finishes it first. */
  private seeOff(): void {
    for (const person of this.leaving) {
      if (person.character && person.talkingTo === 'player') continue
      this.leaving.delete(person)
      const index = this.all.indexOf(person)
      if (index >= 0) this.all.splice(index, 1)[0].character?.dispose()
    }
  }

  /** Somebody has gone elsewhere. */
  dismiss(id: string): void {
    const index = this.all.findIndex((person) => person.data?.id === id)
    if (index >= 0) this.all.splice(index, 1)[0].character?.dispose()
  }

  private add(data: NpcData | null, name: string, region: string, look: Look | string, routine: Spot[], cries: readonly string[] = [], folk: Folk | null = null): void {
    const spot = data ? 0 : Math.floor(Math.random() * routine.length)
    const { at, yaw = 0, seconds } = routine[spot]
    let home: Point | null = null
    for (const door of this.doors) if (!home || distance(door, at) < distance(home, at)) home = door
    this.all.push({
      data, folk, name, region, look, routine, spot, home: home && distance(home, at) < 45 ? home : null,
      position: new THREE.Vector3(at[0], this.terrain.height(...at), at[1]), yaw: THREE.MathUtils.degToRad(yaw),
      character: null, wait: seconds * Math.random(), path: [], doing: null, speed: 0, greeted: 0, talkingTo: null, talkLeft: 0, speaking: false, indoors: false, stuck: 0,
      // Most folk are easy in themselves, and guards are not.
      mood: routine[0].do === 'Watch' ? 'grim' : 'plain',
      hardy: 0.3 + Math.random() * 0.5, returning: false, cries, noticed: null, shaken: 0, owed: 0,
    })
  }

  /** A passer-by counts as further off than they are, so nobody walking past answers for the person you came to see. */
  nearest(to: THREE.Vector3, range: number): Person | null {
    let best: Person | null = null
    let least = Infinity
    for (const person of this.all) {
      const gap = person.position.distanceTo(to)
      if (person.indoors || gap >= range) continue
      const counted = person.data ? gap : gap + PASSING
      if (counted < least) [best, least] = [person, counted]
    }
    return best
  }

  say(person: Person, text: string): void {
    const old = this.speeches.findIndex((speech) => speech.person === person)
    if (old >= 0) this.speeches.splice(old, 1)
    this.speeches.push({ person, text, left: 2.2 + text.length * 0.055 })
    this.voice(person, text)
    person.doing = null
  }

  /** Give a line the hands and the face it asks for. */
  voice(person: Person, text: string): void {
    const tone = toneOf(text)
    person.character?.play(pick((tone && MANNER[tone]) || GESTURES), { fadeIn: 0.25 })
    if (tone) person.character?.face?.show(tone, 1.5 + text.length * 0.05)
  }

  private readonly rested: Record<Stir, number> = { blade: 0, rush: 0, cheer: 0, spell: 0 }

  /** Let everyone within `range` notice what the player did. It passes from the nearest outwards, and one or two speak up. */
  stir(what: Stir, player: THREE.Vector3, range: number): void {
    if (this.rested[what] > 0) return
    const gap = (person: Person) => person.position.distanceTo(player)
    const crowd = this.all.filter((person) => person.character && !person.data && !person.indoors && person.talkingTo !== 'player' && gap(person) < range).sort((a, b) => gap(a) - gap(b))
    if (!crowd.length) return
    this.rested[what] = what === 'rush' ? 4 : 12
    crowd.forEach((person, i) => (person.noticed = { what, wait: gap(person) * 0.12 + Math.random() * 0.3, speaks: i === 0 || i === 3 }))
  }

  private react(person: Person, player: THREE.Vector3): void {
    const { what, speaks } = person.noticed!
    person.noticed = null
    if (person.talkingTo === 'player') return
    const { position } = person
    const away = position.distanceTo(player)
    person.path = []
    person.doing = null
    if ((what === 'blade' || what === 'spell') && away < 4) {
      const back = 2.6 / Math.max(away, 0.1)
      person.path = this.paths.find([position.x, position.z], [position.x + (position.x - player.x) * back, position.z + (position.z - player.z) * back]) ?? []
      if (person.path.length) person.character!.stop()
    }
    if (!person.path.length) {
      person.talkingTo = 'player'
      person.talkLeft = 2.2 + Math.random() * 1.5
    }
    if (speaks) this.say(person, pick(this.layout.smallTalk[what]))
    // After the words, which bring a face of their own: the shock shows first.
    person.character!.face?.show(STARTLED[what], 2.4)
    if (what === 'cheer') person.character!.play('Cheer', { fadeIn: 0.25 })
    person.greeted = GREETING_REST
  }

  /** Stop and face the player until released. */
  attend(person: Person): void {
    person.talkingTo = 'player'
    person.talkLeft = Infinity
    person.path = []
    person.doing = null
    person.character?.play('Talk1', { fadeIn: 0.25 })
  }

  release(person: Person): void {
    person.talkingTo = null
    person.character?.play('Nod', { fadeIn: 0.2 })
  }

  /** What there is to say, in a region, about what the player has done. */
  deeds: (region: string) => readonly string[] = () => []

  /** Whoever is fighting near here. */
  threats: ReadonlyArray<{ position: THREE.Vector3 }> = []
  private shrieked = 0

  /** Keep the watch at its post with steel in hand, and let everybody else run for a door or get down. True if they are doing so. */
  private mindThreats(person: Person, delta: number, player: THREE.Vector3): boolean {
    const character = person.character!
    let [threat, near] = [null as THREE.Vector3 | null, DANGER]
    for (const { position } of this.threats) {
      const gap = position.distanceTo(person.position)
      if (gap < near) [threat, near] = [position, gap]
    }
    const was = person.shaken > 0
    person.shaken = threat ? SHAKEN : Math.max(0, person.shaken - delta)
    const watch = person.routine[0].do === 'Watch'
    character.guarded = watch && person.shaken > SHAKEN - 3
    if (person.shaken <= 0) {
      if (was) {
        character.stop()
        person.doing = null
      }
      return false
    }
    if (!was) {
      person.talkingTo = null
      person.path = []
      person.doing = null
      character.stop()
      const saying = this.speeches.findIndex((speech) => speech.person === person)
      if (saying >= 0) this.speeches.splice(saying, 1)
      if (!watch && this.shrieked <= 0 && person.position.distanceTo(player) < 25) {
        this.shrieked = 5
        this.speeches.push({ person, text: pick(this.layout.smallTalk.fright), left: 3 })
      }
    }
    if (character.face) {
      character.face.mood = watch ? 'fierce' : 'afraid'
      character.face.talking = this.speeches.some((speech) => speech.person === person && speech.left > 1.2)
      character.face.gaze = threat ? eyes.copy(threat).setY(threat.y + 1.5) : null
    }
    if (watch || person.data || !person.home) {
      if (threat) person.yaw = turnTowards(person.yaw, angleTo(person.position, threat) + (watch ? 0 : Math.PI), delta * 5)
      if (!watch && person.doing !== 'Cower') character.play((person.doing = 'Cower'), { fadeIn: 0.25 })
      person.speed = THREE.MathUtils.damp(person.speed, 0, 7, delta)
      return true
    }
    return false
  }

  /** How hard it is raining, 0..1. Snow counts for half. */
  rain = 0

  /** Whether somebody would sooner be at home. Those with a story to tell, and the watch, stay where they are. */
  private wantsHome(person: Person, night: number): boolean {
    return !person.data && person.home !== null && person.routine[0].do !== 'Watch' && (person.shaken > 0 || night > BEDTIME || this.rain > person.hardy)
  }

  update(delta: number, player: THREE.Vector3, night: number, shoulder: (x: number, z: number) => void): void {
    if (this.leaving.size) this.seeOff()
    for (const what of ['blade', 'rush', 'cheer', 'spell'] as const) this.rested[what] -= delta
    this.shrieked -= delta
    this.cry(delta, player)
    let planned = false // one new path a frame is plenty
    for (const person of this.all) {
      const away = Math.hypot(person.position.x - player.x, person.position.z - player.z)
      if (!person.character) {
        if (away > SEEN || person.indoors) {
          person.shaken = Math.max(0, person.shaken - delta)
          this.keepHours(person, night, away < FORGOTTEN)
          continue
        }
        person.character = new Character(this.assets, person.look, typeof person.look === 'string' ? this.layout.models[person.look]?.scale : undefined)
        person.character.guarded = false
        person.character.root.userData.cold = true
        this.scene.add(person.character.root)
        person.doing = null
      } else if (away > FORGOTTEN || person.indoors) {
        person.character.dispose()
        person.character = null
        continue
      }
      planned = this.live(person, delta, player, away, night, planned)
      if (away < 0.75 && away > 0.01) shoulder(((player.x - person.position.x) / away) * (0.75 - away) * 0.5, ((player.z - person.position.z) / away) * (0.75 - away) * 0.5)
    }
    this.gossip(delta, player)
  }

  /** Out of sight, folk still go in and come out. With the player near, they come out by the door. */
  private keepHours(person: Person, night: number, seen: boolean): void {
    const abed = this.wantsHome(person, night)
    if (abed === person.indoors || !person.home) return
    person.indoors = abed
    person.path = []
    person.returning = !abed && seen
    if (person.returning) person.wait = Math.random() * 6
    const at = abed || seen ? person.home : person.routine[person.spot].at
    person.position.set(at[0], this.terrain.height(...at), at[1])
  }

  private live(person: Person, delta: number, player: THREE.Vector3, away: number, night: number, planned: boolean): boolean {
    const character = person.character!
    const { position } = person
    let want = 0
    person.greeted -= delta
    if (person.noticed && (person.noticed.wait -= delta) <= 0) this.react(person, player)
    const cowed = this.mindThreats(person, delta, player)
    const bed = this.wantsHome(person, night)
    const caught = bed && (this.rain > person.hardy || person.shaken > 0)
    // Caught in the rain, they drop what they were about and make for the door.
    if (caught && person.path.length && distance(person.path[person.path.length - 1], person.home!) > 2) person.path = []

    if (cowed) {
      // Nothing else matters just now.
    } else if (person.talkingTo) {
      const other = person.talkingTo === 'player' ? player : person.talkingTo.position
      person.yaw = turnTowards(person.yaw, angleTo(position, other), delta * 5)
      if ((person.talkLeft -= delta) <= 0) person.talkingTo = null
    } else if (person.path.length) {
      const [x, z] = person.path[0]
      const gap = Math.hypot(x - position.x, z - position.z)
      if (gap < 0.3) {
        person.path.shift()
        person.stuck = 0
      } else {
        person.yaw = turnTowards(person.yaw, Math.atan2(x - position.x, z - position.z), delta * 6)
        // Wait for whoever is in the way, then go round them.
        const ahead = this.all.some((other) => other !== person && !other.indoors && other.position.distanceTo(position) < 0.8 && Math.cos(angleTo(position, other.position) - person.yaw) > 0.6)
        const blocked = (away < 1.1 && Math.cos(angleTo(position, player) - person.yaw) > 0.5) || ahead
        if (blocked) person.stuck += delta
        want = blocked && person.stuck < 1.5 ? 0 : person.shaken > 0 ? FLIGHT : caught ? HURRY : WALK
        if (person.stuck > 3) person.stuck = 0
        const step = Math.min(gap, person.speed * delta)
        position.x += ((x - position.x) / gap) * step
        position.z += ((z - position.z) / gap) * step
      }
      if (!person.path.length) this.arrive(person)
    } else {
      if (bed && distance([position.x, position.z], person.home!) < 1) {
        person.indoors = true
        return planned
      }
      if (!person.doing) {
        const clip = person.returning ? 'Stand' : person.routine[person.spot].do
        // Those with nothing in their hands do not all stand alike.
        const idle = clip === 'Stand' && Math.random() < 0.4 && typeof person.look !== 'string' && !person.look.wear.some((part) => /^(held|off)_/.test(part)) ? 'Fold' : 'Stand'
        character.play(clip !== 'Stand' && this.assets.clips.has(clip) ? clip : idle, { fadeIn: 0.4 })
        person.doing = clip
      }
      const { yaw } = person.routine[person.spot]
      const curious = away < GREETING_RANGE && person.doing === 'Stand'
      if (curious) person.yaw = turnTowards(person.yaw, angleTo(position, player), delta * 4)
      else if (yaw !== undefined) person.yaw = turnTowards(person.yaw, THREE.MathUtils.degToRad(yaw), delta * 3)
      person.wait -= delta
      if (!planned && (bed || (person.wait <= 0 && (person.routine.length > 1 || person.returning) && away > 3))) {
        planned = true
        if (!bed && !person.returning) person.spot = (person.spot + 1) % person.routine.length
        person.returning = false
        const goal = bed ? person.home! : person.routine[person.spot].at
        person.path = this.paths.find([position.x, position.z], goal) ?? []
        person.wait = person.routine[person.spot].seconds
        if (person.path.length) {
          character.stop()
          person.doing = null
        } else if (bed) person.indoors = true
      }
      if (away < GREETING_RANGE && person.greeted <= 0) {
        person.greeted = GREETING_REST + Math.random() * 40
        const known = person.folk?.says ? [] : this.deeds(person.region)
        const lines = known.length && Math.random() < 0.55 ? known : (person.folk?.says ?? this.layout.chatter[person.region])?.greet
        if (lines) this.say(person, pick(lines))
        if (lines === known) character.play(Math.random() < 0.5 ? 'Bow' : 'Wave', { fadeIn: 0.25 })
      }
    }

    person.speed = THREE.MathUtils.damp(person.speed, want, 7, delta)
    position.y = this.terrain.height(position.x, position.z)
    character.root.position.copy(position)
    character.root.rotation.y = person.yaw
    character.root.visible = away < SEEN && !character.root.userData.cold
    character.setFar(away > (character.far ? 20 : 23))
    if (character.face && person.shaken <= 0) {
      const { face } = character
      const friend = person.talkingTo
      const close = away < (person.path.length ? 4 : 6)
      face.polite = Boolean(friend)
      face.talking = friend === 'player' ? person.speaking : this.speeches.some((speech) => speech.person === person && speech.left > 1.2)
      face.mood = friend || face.talking || person.greeted > GREETING_REST - 5 ? (person.mood === 'grim' ? 'plain' : 'warm') : person.mood
      face.gaze = friend === 'player' || (!friend && close) ? eyes.copy(player).setY(player.y + 1.62) : friend ? eyes.copy(friend.position).setY(friend.position.y + 1.62) : this.overhears(person)
    }
    // A pose seen from far off can wait a frame or two. Nobody can tell, and there may be forty of them.
    person.owed += delta
    if (away < 24 || person.owed > (away < 45 ? 0.03 : 0.06)) {
      character.update(person.owed, person.speed)
      person.owed = 0
    }
    return planned
  }

  /** Heads turn to whoever is talking nearby. */
  private overhears(person: Person): THREE.Vector3 | null {
    const heard = this.speeches.find((speech) => speech.person !== person && speech.person.position.distanceTo(person.position) < 6.5)
    return heard && !person.path.length ? eyes.copy(heard.person.position).setY(heard.person.position.y + 1.62) : null
  }

  private arrive(person: Person): void {
    person.wait = person.routine[person.spot].seconds * (0.7 + Math.random() * 0.6)
    person.stuck = 0
    // Do not stand on somebody's feet: find a place beside them.
    if (person.data || !this.all.some((other) => other !== person && !other.indoors && !other.path.length && other.position.distanceTo(person.position) < 0.75)) return
    const turn = Math.random() * Math.PI * 2
    person.path = this.paths.find([person.position.x, person.position.z], [person.position.x + Math.sin(turn) * 1.1, person.position.z + Math.cos(turn) * 1.1]) ?? []
  }

  /** Something to say about the weather, if it is worth a word. */
  remark: () => string | null = () => null

  private hush = 3

  /** Whoever is selling calls out to whoever is passing, one at a time. */
  private cry(delta: number, player: THREE.Vector3): void {
    if ((this.hush -= delta) > 0) return
    const seller = pick(this.all.filter((person) => person.cries.length && person.character && !person.indoors && !person.path.length && !person.talkingTo && person.position.distanceTo(player) < EARSHOT))
    if (!seller) return
    this.hush = CRY_REST * (0.7 + Math.random() * 0.6)
    this.say(seller, pick(seller.cries))
  }

  /** Two people standing together strike up a conversation now and then. */
  private gossip(delta: number, player: THREE.Vector3): void {
    for (let i = this.speeches.length - 1; i >= 0; i--) {
      const speech = this.speeches[i]
      if ((speech.left -= delta) <= 0 || !speech.person.character) this.speeches.splice(i, 1)
    }
    if (Math.random() > delta * 0.35) return
    const near = this.all.filter((person) => person.character && !person.data && !person.talkingTo && !person.path.length && person.position.distanceTo(player) < 22)
    const speaker = pick(near)
    if (!speaker) return
    const listener = near.find((other) => other !== speaker && other.position.distanceTo(speaker.position) < 4.2)
    const said = Math.random() < 0.4 ? this.remark() : null
    const lines = said ? [said] : (speaker.folk?.says ?? this.layout.chatter[speaker.region])?.talk
    if (!listener || !lines) return
    speaker.talkingTo = listener
    listener.talkingTo = speaker
    speaker.talkLeft = listener.talkLeft = 6 + Math.random() * 3
    const line = pick(lines)
    this.say(speaker, line)
    const tone = toneOf(line)
    setTimeout(() => {
      if (listener.talkingTo === speaker) listener.character?.play(pick(tone === 'merry' ? ['Laugh', 'Nod'] : ['Nod', 'Shrug', 'Talk2']), { fadeIn: 0.25 })
      if (tone && tone !== 'afraid') listener.character?.face?.show(tone, 3)
      listener.doing = null
    }, 2200)
  }
}

/** Read at once by the face it is given to. */
const eyes = new THREE.Vector3()
const HOMES = new Set(['cottage', 'longhouse', 'townhouse', 'hut', 'inn', 'stilt_house', 'tent', 'tent_green', 'barn', 'bough_house', 'great_tree', 'kiln_house'])
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
