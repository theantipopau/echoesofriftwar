import * as THREE from 'three'
import type { NpcData } from '../data/types'
import type { GameAssets } from '../render/assets'
import type { GameLayout, Look, Spot } from '../world/layout'
import { PathFinder } from '../world/PathFinder'
import type { Physics } from '../world/Physics'
import type { Point, Terrain } from '../world/terrain'
import { Character, turnTowards } from './Character'
import type { Mood } from './Face'

const SEEN = 78
const FORGOTTEN = 100
const WALK = 1.25
const GREETING_RANGE = 3.6
const GREETING_REST = 50
/** Ordinary folk are indoors when it is darker than this. */
const BEDTIME = 0.7
const GESTURES = ['Talk1', 'Talk2', 'Nod', 'Shrug', 'Point']
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const angleTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z)

export interface Person {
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
}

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
    for (const folk of layout.townsfolk) this.add(null, folk.name, folk.region, folk.look, folk.routine)
  }

  /** Someone with a story. Safe to call again for a person who is already here. */
  addResident(data: NpcData): void {
    if (this.all.some((person) => person.data?.id === data.id)) return
    const place = this.layout.npcs[data.id]
    const routine = this.layout.routines[data.id] ?? (place && [{ at: place.at, yaw: place.yaw, do: 'Stand', seconds: 60 }])
    const look = this.layout.looks[data.id] ?? place?.model
    if (routine && look) this.add(data, data.name, data.regionId, look, routine)
  }

  private add(data: NpcData | null, name: string, region: string, look: Look | string, routine: Spot[]): void {
    const spot = data ? 0 : Math.floor(Math.random() * routine.length)
    const { at, yaw = 0, seconds } = routine[spot]
    let home: Point | null = null
    for (const door of this.doors) if (!home || distance(door, at) < distance(home, at)) home = door
    this.all.push({
      data, name, region, look, routine, spot, home: home && distance(home, at) < 45 ? home : null,
      position: new THREE.Vector3(at[0], this.terrain.height(...at), at[1]), yaw: THREE.MathUtils.degToRad(yaw),
      character: null, wait: seconds * Math.random(), path: [], doing: null, speed: 0, greeted: 0, talkingTo: null, talkLeft: 0, speaking: false, indoors: false, stuck: 0,
      // Most folk are easy in themselves, and guards are not.
      mood: routine[0].do === 'Watch' ? 'grim' : 'plain',
    })
  }

  nearest(to: THREE.Vector3, range: number): Person | null {
    let best: Person | null = null
    for (const person of this.all) {
      const gap = person.position.distanceTo(to)
      if (person.indoors || gap >= range) continue
      ;[best, range] = [person, gap]
    }
    return best
  }

  say(person: Person, text: string): void {
    const old = this.speeches.findIndex((speech) => speech.person === person)
    if (old >= 0) this.speeches.splice(old, 1)
    this.speeches.push({ person, text, left: 2.2 + text.length * 0.055 })
    person.character?.play(pick(GESTURES), { fadeIn: 0.25 })
    person.doing = null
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

  update(delta: number, player: THREE.Vector3, night: number, shoulder: (x: number, z: number) => void): void {
    let planned = false // one new path a frame is plenty
    for (const person of this.all) {
      const away = Math.hypot(person.position.x - player.x, person.position.z - player.z)
      if (!person.character) {
        if (away > SEEN || person.indoors) {
          this.keepHours(person, night)
          continue
        }
        person.character = new Character(this.assets, person.look, typeof person.look === 'string' ? this.layout.models[person.look]?.scale : undefined)
        person.character.guarded = false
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

  /** Out of sight, folk still go to bed and get up. */
  private keepHours(person: Person, night: number): void {
    if (person.data || person.routine[0].do === 'Watch' || !person.home) return
    const abed = night > BEDTIME
    if (abed === person.indoors) return
    person.indoors = abed
    person.path = []
    const at = abed ? person.home : person.routine[person.spot].at
    person.position.set(at[0], this.terrain.height(...at), at[1])
  }

  private live(person: Person, delta: number, player: THREE.Vector3, away: number, night: number, planned: boolean): boolean {
    const character = person.character!
    const { position } = person
    let want = 0
    person.greeted -= delta

    if (person.talkingTo) {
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
        want = blocked && person.stuck < 1.5 ? 0 : WALK
        if (person.stuck > 3) person.stuck = 0
        const step = Math.min(gap, person.speed * delta)
        position.x += ((x - position.x) / gap) * step
        position.z += ((z - position.z) / gap) * step
      }
      if (!person.path.length) this.arrive(person)
    } else {
      const bed = !person.data && person.home && night > BEDTIME && person.routine[0].do !== 'Watch'
      if (bed && distance([position.x, position.z], person.home!) < 1) {
        person.indoors = true
        return planned
      }
      if (!person.doing) {
        const { do: clip } = person.routine[person.spot]
        character.play(this.assets.clips.has(clip) ? clip : 'Stand', { fadeIn: 0.4 })
        person.doing = clip
      }
      const { yaw } = person.routine[person.spot]
      const curious = away < GREETING_RANGE && person.doing === 'Stand'
      if (curious) person.yaw = turnTowards(person.yaw, angleTo(position, player), delta * 4)
      else if (yaw !== undefined) person.yaw = turnTowards(person.yaw, THREE.MathUtils.degToRad(yaw), delta * 3)
      person.wait -= delta
      if (!planned && (bed || (person.wait <= 0 && person.routine.length > 1 && away > 3))) {
        planned = true
        if (!bed) person.spot = (person.spot + 1) % person.routine.length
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
        const lines = this.layout.chatter[person.region]?.greet
        if (lines) this.say(person, pick(lines))
      }
    }

    person.speed = THREE.MathUtils.damp(person.speed, want, 7, delta)
    position.y = this.terrain.height(position.x, position.z)
    character.root.position.copy(position)
    character.root.rotation.y = person.yaw
    character.root.visible = away < SEEN
    if (character.face) {
      const { face } = character
      const friend = person.talkingTo
      const close = away < 6 && !person.path.length
      face.talking = friend === 'player' ? person.speaking : this.speeches.some((speech) => speech.person === person && speech.left > 1.2)
      face.mood = friend || face.talking || person.greeted > GREETING_REST - 5 ? (person.mood === 'grim' ? 'plain' : 'warm') : person.mood
      face.gaze = friend === 'player' || (!friend && close) ? eyes.copy(player).setY(player.y + 1.62) : friend ? eyes.copy(friend.position).setY(friend.position.y + 1.62) : null
    }
    character.update(delta, person.speed)
    return planned
  }

  private arrive(person: Person): void {
    person.wait = person.routine[person.spot].seconds * (0.7 + Math.random() * 0.6)
    person.stuck = 0
  }

  /** Something to say about the weather, if it is worth a word. */
  remark: () => string | null = () => null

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
    const lines = said ? [said] : this.layout.chatter[speaker.region]?.talk
    if (!listener || !lines) return
    speaker.talkingTo = listener
    listener.talkingTo = speaker
    speaker.talkLeft = listener.talkLeft = 6 + Math.random() * 3
    this.say(speaker, pick(lines))
    setTimeout(() => {
      if (listener.talkingTo === speaker) listener.character?.play(pick(['Nod', 'Shrug', 'Talk2']), { fadeIn: 0.25 })
      listener.doing = null
    }, 2200)
  }
}

/** Read at once by the face it is given to. */
const eyes = new THREE.Vector3()
const HOMES = new Set(['cottage', 'longhouse', 'townhouse', 'hut', 'inn', 'stilt_house', 'tent', 'tent_green', 'barn', 'bough_house', 'great_tree', 'kiln_house'])
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])
