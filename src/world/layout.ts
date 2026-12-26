import country from '../data/content/worlds/country.json'
import crydee from '../data/content/worlds/crydee.json'
import type { Span, Stage } from '../core/Land'
import type { Point, WorldLayout } from './terrain'

export interface PlaceData {
  asset: string
  at: Point
  yaw?: number
  /** Fixed height. Omitted: stands on the ground. */
  y?: number
  level?: boolean
  bob?: boolean
  fire?: boolean
  light?: boolean
  /** The quest that puts it here, and the one that takes it away. */
  after?: string
  until?: string
  /** How wide a rift stands, from 1 down to closed, by what has been put right. */
  open?: Stage[]
  /** Half length of a deck whose ends must meet the land. */
  deck?: number
}

/** What a person is made of: parts of the file named by `body`, tinted by material. */
export interface Look {
  body: 'man' | 'woman' | 'goblin' | 'troll' | 'lampkeeper'
  wear: string[]
  skin: string
  hair: string
  colors?: Record<string, string>
  /** Device painted on the tabard and shield. */
  emblem?: string
  /** Light that clings to what they hold. */
  glow?: string
  /** Which face. Left out, it follows from the rest of the look. 0 is the plain one. */
  face?: number
  /** Marks left on the face, by what left them. */
  scars?: string[]
}

/** One stop on a person's round: where, what they do there, and for how long. */
export interface Spot {
  at: Point
  do: string
  seconds: number
  yaw?: number
}

export interface FoeLook {
  model?: string
  look?: Look
  /** Several outfits, dealt out at random. */
  looks?: Look[]
  beast?: string
  scale?: [number, number, number]
  /** Metres at which the blow lands. */
  reach: number
  attack?: string
  ranged?: boolean
  /** The colour of what it throws, if that is no arrow. */
  bolt?: string
  /** What a blow lands on, for the sound of it. Mail, unless it says clay; beasts are hide. */
  struck?: string
  /** Shrugs off everything but a finisher. */
  heavy?: boolean
  /** Covers up when pressed. */
  guards?: boolean
  /** Springs back out of reach. */
  nimble?: boolean
  /** Runs when the fight is lost. */
  craven?: boolean
  /** What a leader shouts at half its health, and who comes. */
  taunt?: string
  calls?: Record<string, number>
}

export interface AllyData {
  look: Look
  /** True of the world while they walk with the player. */
  tag: string
  /** The quest that made a friend of them. */
  needs: string
  /** Quests they turn up for unasked, and where. */
  beside: string[]
  at: Record<string, Point>
  /** Their blow, as a share of the player's. */
  power: number
  arrive: string
  part: string
  barks: string[]
}

export interface EncounterData {
  at: Point
  radius: number
  foes: Record<string, number>
}

export interface HerdData {
  kind: string
  at: Point
  radius: number
  count: number
}

export interface GameLayout extends WorldLayout {
  places: PlaceData[]
  fences: Point[][]
  npcs: Record<string, { model: string; at: Point; yaw: number }>
  looks: Record<string, Look>
  routines: Record<string, Spot[]>
  /** `cries` are what somebody with something to sell calls out. */
  /** `after` and `until` are the quests that bring them and send them home. `says` is what they talk of, in place of the region's own talk. */
  townsfolk: Array<{ name: string; region: string; look: Look; routine: Spot[]; cries?: string[]; says?: { greet: string[]; talk: string[] }; after?: string; until?: string }>
  chatter: Record<string, { greet: string[]; talk: string[] }>
  pois: Record<string, { at: Point; radius: number }>
  landmarks: Array<{ at: Point; name: string }>
  models: Record<string, { scale?: [number, number, number] }>
  foes: Record<string, FoeLook>
  encounters: EncounterData[]
  /** People who are not in their place while any of these is true of the world. */
  leaves: Record<string, string[]>
  /** People with a story who are only here after, or until, a quest. */
  stays: Record<string, Span>
  /** People who can walk with the player. */
  allies: Record<string, AllyData>
  /** The hero's horse: where it waits, the quest that makes it theirs, and the words for it. */
  horse: { name: string; at: Point; yaw: number; quest: string; up: string; down: string; yours: string }
  /** What is noticed when a quest changes the land. */
  tidings: Record<string, string>
  fauna: HerdData[]
  dungeons: Record<string, { at: Point; back: Point }>
  lore: Record<string, Point>
  chests: Array<{ at: Point; items: string[] }>
  boards: Array<{ at: Point; bounties: string[] }>
  /** Templates for what townsfolk say to strangers. */
  smallTalk: { news: string; directions: string; back: string; leave: string; way: string; notes: string[]; distances: string[]; directions8: string[]; blade: string[]; rush: string[]; cheer: string[]; spell: string[]; fright: string[] }
  /** What people in a region say once a quest has been done. */
  deeds: Array<{ quest: string; region: string; lines: string[] }>
}

const herds: HerdData[] = [
  { kind: 'sheep', ...crydee.fauna.sheep, at: crydee.fauna.sheep.at as Point },
  ...crydee.fauna.deer.map((at) => ({ kind: 'deer', at: at as Point, radius: 6, count: 3 })),
  ...crydee.fauna.gulls.map((at) => ({ kind: 'gull', at: at as Point, radius: 10, count: 5 })),
]

/** The coast and the country behind it, as one map. */
export const worldLayout = {
  ...crydee,
  ...country,
  flats: [...crydee.flats, ...country.flats],
  roads: [...crydee.roads, ...country.roads],
  coastRoads: crydee.roads.length,
  places: [...crydee.places, ...country.places],
  fences: [...crydee.fences, ...country.fences],
  pois: { ...crydee.pois, ...country.pois },
  landmarks: [...crydee.landmarks, ...country.landmarks],
  foes: { ...crydee.foes, ...country.foes },
  encounters: [...crydee.encounters, ...country.encounters],
  fauna: [...herds, ...(country.fauna as HerdData[])],
} as unknown as GameLayout
