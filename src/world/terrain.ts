/**
 * The shape of the land, as plain maths: no renderer, so it can be tested and
 * reused for the map. +X is east, +Z is south, Y is up, and the sea is at 0.
 */

import type { Stage } from '../core/Land'

export type Point = [number, number]

export interface WorldLayout {
  regionId: string
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  spawn: { at: Point; yaw: number }
  coast: { x: number; bayDepth: number; bayCentreZ: number; bayHalfWidth: number; headland: number }
  flats: Array<{ name: string; at: Point; radius: number; falloff: number; height: number; square?: boolean }>
  causeway: { path: Point[]; halfWidth: number; height: number }
  island: { at: Point; radius: number; height: number }
  river: { path: Point[]; halfWidth: number; depth: number; sourceLevel: number }
  roads: Point[][]
  /** Roads before this one were laid with the coast; later ones also follow the river valleys. */
  coastRoads?: number
  /** Mountain walls running north to south: where each starts, reaches full height, and falls away again if it does. */
  ridges: Array<{ from: number; to: number; until?: number; end?: number }>
  /** Rivers beyond the first: a water level for each point of the path, falling. */
  streams: Array<{ path: Point[]; levels: number[]; halfWidth: number; depth: number; /** How far above the water a bridge carries the road. */ clearance?: number; /** Metres the water has dropped, by what has been put right. */ fall?: Stage[] }>
  /** Still water. `islets` above 0 breaks the bed into reed islands. */
  lakes: Array<{ name: string; at: Point; radius: Point; level: number; depth: number; islets?: number; fall?: Stage[] }>
  /** Hills and mountains raised above the ordinary lie of the land. */
  uplands?: Array<{ at: Point; radius: Point; height: number }>
  zones: Zone[]
  /** A field that `withers` stands thin and stunted until that quest is finished. */
  fields: Array<{ at: Point; size: Point; crop: string; withers?: string }>
  /** Grass kept inside a village, up to the edge of its roads. */
  greens?: Array<{ at: Point; radius: Point }>
  forest: { edges: { east: number; south: number; north: number }; clearings: Array<{ at: Point; radius: number }> }
}

export type Biome = 'coast' | 'wood' | 'scar' | 'high' | 'moor' | 'pine' | 'marsh' | 'farm' | 'snow' | 'elder' | 'ash' | 'steppe'

/** A named stretch of country. Zones tile the map, and their edges blend. */
export interface Zone {
  region: string
  name: string
  biome: Biome
  /** minX, maxX, minZ, maxZ */
  rect: [number, number, number, number]
  level: number
}

/** Tree cover allowed in each kind of country. */
const WOODED: Record<Biome, number> = { coast: 1, wood: 1, scar: 0.42, high: 0.62, moor: 0.05, pine: 0.85, marsh: 0.22, farm: 0.12, snow: 0.4, elder: 0.8, ash: 0.10, steppe: 0.03 }

export interface Ground {
  /** 0..1 each. Whatever is left over is grass. */
  dirt: number
  rock: number
  sand: number
  forest: number
  snow: number
  marsh: number
  field: number
  heath: number
  /** Black sand and cinders. */
  ash: number
  /** Tall golden grass. */
  steppe: number
}

const CELL = 2
/** Dungeons are built out here, on a flat floor at 0, far beyond the map. */
export const UNDERGROUND_X = 5000

export const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
/** `Math.hypot` guards against overflow and is several times slower. */
const hypot = (a: number, b: number): number => Math.sqrt(a * a + b * b)
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export function hash(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth value noise in -1..1. */
export function noise(x: number, y: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const [fx, fy] = [x - ix, y - iy]
  const u = fx * fx * (3 - 2 * fx)
  const v = fy * fy * (3 - 2 * fy)
  const top = hash(ix, iy)
  const foot = hash(ix, iy + 1)
  const a = top + (hash(ix + 1, iy) - top) * u
  return (a + (foot + (hash(ix + 1, iy + 1) - foot) * u - a) * v) * 2 - 1
}

const fbm = (x: number, y: number): number => noise(x, y) * 0.6 + noise(x * 2.1 + 9, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 5) * 0.13

/** Nearest point on a polyline: distance, and how far along it (0..1). */
export function nearestOnPath(path: readonly Point[], x: number, z: number): { distance: number; along: number } {
  let best = Infinity
  let along = 0
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, az] = path[i]
    const dx = path[i + 1][0] - ax
    const dz = path[i + 1][1] - az
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    const distance = hypot(x - ax - dx * t, z - az - dz * t)
    if (distance < best) {
      best = distance
      along = (i + t) / (path.length - 1)
    }
  }
  return { distance: best, along }
}

const NOWHERE: [] = []

/** Finds the paths near a point without walking every road on the map. */
class PathIndex {
  private readonly cells = new Map<number, Array<[number, number]>>()
  private static readonly SIZE = 32

  constructor(readonly paths: readonly Point[][], private readonly reach: number) {
    paths.forEach((path, p) => {
      for (let i = 0; i < path.length - 1; i++) {
        const [a, b] = [path[i], path[i + 1]]
        const cell = (v: number) => Math.floor(v / PathIndex.SIZE)
        for (let cx = cell(Math.min(a[0], b[0]) - reach); cx <= cell(Math.max(a[0], b[0]) + reach); cx++) {
          for (let cz = cell(Math.min(a[1], b[1]) - reach); cz <= cell(Math.max(a[1], b[1]) + reach); cz++) {
            const key = cx * 100003 + cz
            const list = this.cells.get(key)
            if (list) list.push([p, i])
            else this.cells.set(key, [[p, i]])
          }
        }
      }
    })
  }

  private lastX = NaN
  private lastZ = NaN
  private last: ReadonlyArray<{ path: number; distance: number; at: number }> = []

  /** Nearest point of each path within reach: path number, distance, and position in segments. The last answer is kept, as one point is asked about several times over. */
  near(x: number, z: number): ReadonlyArray<{ path: number; distance: number; at: number }> {
    if (x === this.lastX && z === this.lastZ) return this.last
    this.lastX = x
    this.lastZ = z
    const segments = this.cells.get(Math.floor(x / PathIndex.SIZE) * 100003 + Math.floor(z / PathIndex.SIZE))
    if (!segments) return (this.last = NOWHERE)
    const found: Array<{ path: number; distance: number; at: number }> = []
    this.last = found
    for (const segment of segments) {
      const p = segment[0]
      const i = segment[1]
      const from = this.paths[p][i]
      const to = this.paths[p][i + 1]
      const px = x - from[0]
      const pz = z - from[1]
      const dx = to[0] - from[0]
      const dz = to[1] - from[1]
      const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (dx * dx + dz * dz)))
      const gx = px - dx * t
      const gz = pz - dz * t
      const square = gx * gx + gz * gz
      if (square > this.reach * this.reach) continue
      const distance = Math.sqrt(square)
      const known = found.find((entry) => entry.path === p)
      if (!known) found.push({ path: p, distance, at: i + t })
      else if (distance < known.distance) Object.assign(known, { distance, at: i + t })
    }
    return found
  }

  distance(x: number, z: number): number {
    let best = Infinity
    for (const { distance } of this.near(x, z)) if (distance < best) best = distance
    return best
  }
}

function resample(path: readonly Point[], step: number): Point[] {
  const out: Point[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i], path[i + 1]]
    const count = Math.max(1, Math.round(hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let k = 0; k < count; k++) out.push([lerp(a[0], b[0], k / count), lerp(a[1], b[1], k / count)])
  }
  out.push(path[path.length - 1])
  return out
}

export class Terrain {
  /** Vertices per side of the baked grid. */
  readonly columns: number
  readonly rows: number
  readonly cell = CELL
  readonly heights: Float32Array
  private readonly graded: PathIndex
  private readonly grades: number[][]
  private readonly streams: PathIndex
  private readonly coastRoads: number
  /** The river and the causeway, looked up only within the distance at which each changes the land. */
  private readonly river: PathIndex
  private readonly spit: PathIndex

  /** Levelled places that can touch each 64 m square, in map order. */
  private readonly flatCells = new Map<number, Array<{ flat: WorldLayout['flats'][number]; order: number }>>()

  constructor(readonly layout: WorldLayout) {
    const { bounds } = layout
    layout.flats.forEach((flat, order) => {
      const reach = flat.radius * 1.35 + flat.falloff + 10
      const cell = (v: number) => Math.floor(v / 64)
      for (let cx = cell(flat.at[0] - reach); cx <= cell(flat.at[0] + reach); cx++) {
        for (let cz = cell(flat.at[1] - reach); cz <= cell(flat.at[1] + reach); cz++) {
          const key = cx * 100003 + cz
          this.flatCells.set(key, [...(this.flatCells.get(key) ?? []), { flat, order }])
        }
      }
    })
    // Roads are graded: they follow the land, smoothed so they climb evenly.
    this.river = new PathIndex([layout.river.path], layout.river.halfWidth + 34)
    this.spit = new PathIndex([layout.causeway.path], layout.causeway.halfWidth + 13)
    this.streams = new PathIndex(layout.streams.map((stream) => stream.path), 44)
    this.graded = new PathIndex(layout.roads.map((road) => resample(road, 5)), 34)
    this.coastRoads = layout.coastRoads ?? layout.roads.length
    this.grades = []
    this.graded.paths.forEach((path, road) => {
      const late = road >= this.coastRoads
      let grade = path.map(([x, z]) => (late ? this.watered(this.natural(x, z), x, z) : this.natural(x, z)))
      const reach = late ? 7 : 5
      for (let pass = 0; pass < (late ? 2 : 1); pass++) {
        grade = grade.map((_, i) => {
          const near = grade.slice(Math.max(0, i - reach), i + reach + 1)
          return near.reduce((sum, h) => sum + h, 0) / near.length
        })
      }
      if (late) this.settle(path, grade)
      this.grades.push(grade)
    })
    this.columns = (bounds.maxX - bounds.minX) / CELL + 1
    this.rows = (bounds.maxZ - bounds.minZ) / CELL + 1
    this.heights = new Float32Array(this.columns * this.rows)
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.columns; c++) {
        this.heights[r * this.columns + c] = this.shape(bounds.minX + c * CELL, bounds.minZ + r * CELL)
      }
    }
  }

  /** Make a road meet its bridges and the roads it leaves from, without steps. */
  private settle(path: readonly Point[], grade: number[]): void {
    const CLIMB = 1.7 // metres per 5 m sample
    const pinned = path.map(([x, z]) => {
      const stream = this.streams.near(x, z).find(({ path: s, distance }) => distance < this.layout.streams[s].halfWidth + 5)
      if (stream) return this.streamLevel(stream.path, stream.at) + (this.layout.streams[stream.path].clearance ?? 1.1)
      const joined = this.graded.near(x, z).find(({ path: other, distance }) => other < this.grades.length && distance < 4)
      if (!joined) return null
      const known = this.grades[joined.path]
      const i = Math.min(known.length - 2, Math.floor(joined.at))
      return lerp(known[i], known[i + 1], joined.at - i)
    })
    pinned.forEach((height, i) => {
      if (height === null) return
      for (let k = 0; k < grade.length; k++) {
        const slack = Math.abs(k - i) * CLIMB
        grade[k] = Math.min(height + slack, Math.max(height - slack, grade[k]))
      }
    })
  }

  private flatsNear(x: number, z: number): Array<{ flat: WorldLayout['flats'][number]; order: number }> {
    return this.flatCells.get(Math.floor(x / 64) * 100003 + Math.floor(z / 64)) ?? []
  }

  private coastZ = NaN
  private coastWas = 0

  /** Where the shore lies. The land is worked out row by row, so the last answer is kept. */
  coastX(z: number): number {
    if (z === this.coastZ) return this.coastWas
    const { coast } = this.layout
    const bay = 1 - smoothstep(coast.bayHalfWidth, coast.bayHalfWidth + coast.headland, Math.abs(z - coast.bayCentreZ))
    this.coastZ = z
    return (this.coastWas = coast.x + coast.bayDepth * bay + noise(z * 0.035, 3) * 7 * (1 - bay) + noise(z * 0.13, 8) * 1.6)
  }

  /** Surface of the river at a distance along it. It meets the sea at 0. */
  riverLevel(along: number): number {
    return this.layout.river.sourceLevel * smoothstep(0, 1, 1 - Math.min(1, along / 0.8))
  }

  private readonly biomeWas: { x: number; z: number; shares: Partial<Record<Biome, number>> } = { x: NaN, z: NaN, shares: {} }

  /** How much each kind of country counts at a point. The shares add up to 1. */
  biomes(x: number, z: number): Readonly<Partial<Record<Biome, number>>> {
    const was = this.biomeWas
    if (x !== was.x || z !== was.z) Object.assign(was, { x, z, shares: this.biomesAt(x, z) })
    return was.shares
  }

  private biomesAt(x: number, z: number): Partial<Record<Biome, number>> {
    // The place is moved, not the edge, so that where two zones meet both of them give way.
    let near = false
    let inside: Biome | null = null
    for (const { rect, biome } of this.layout.zones) {
      const outside = Math.max(rect[0] - x, x - rect[1], rect[2] - z, z - rect[3])
      if (Math.abs(outside) < 28 + 78) near = true
      else if (outside < 0) {
        if (inside) near = true // zones may lie one over another, and then they share
        inside = biome
      }
    }
    if (!near && inside) return { [inside]: 1 }
    const u = near ? x + noise(x * 0.006 + 8, z * 0.006) * 46 + noise(x * 0.019 + 3, z * 0.019) * 22 + noise(x * 0.06, z * 0.06 + 9) * 8 : x
    const v = near ? z + noise(x * 0.006 + 40, z * 0.006 + 17) * 46 + noise(x * 0.019 + 31, z * 0.019 + 5) * 22 + noise(x * 0.06 + 13, z * 0.06) * 8 : z
    const shares: Partial<Record<Biome, number>> = {}
    let total = 0
    for (const { rect, biome } of this.layout.zones) {
      const outside = Math.max(rect[0] - u, u - rect[1], rect[2] - v, v - rect[3])
      const share = 1 - smoothstep(-28, 28, outside)
      if (share <= 0) continue
      shares[biome] = (shares[biome] ?? 0) + share
      total += share
    }
    if (total === 0) return { coast: 1 }
    for (const biome in shares) shares[biome as Biome]! /= total
    return shares
  }

  /** The zone a point belongs to, or the nearest one. */
  zoneAt(x: number, z: number): Zone {
    const outside = ({ rect }: Zone) => Math.max(rect[0] - x, x - rect[1], rect[2] - z, z - rect[3])
    return this.layout.zones.reduce((best, zone) => (outside(zone) < outside(best) ? zone : best))
  }

  /** The land before anyone built on it. */
  private natural(x: number, z: number): number {
    const { coast } = this.layout
    const inland = x - this.coastX(z)
    const bay = 1 - smoothstep(coast.bayHalfWidth - 14, coast.bayHalfWidth + coast.headland, Math.abs(z - coast.bayCentreZ))
    let height: number
    if (inland < 0) {
      height = Math.max(-13, -0.4 + inland * 0.13) + noise(x * 0.09, z * 0.09) * Math.min(1, -inland * 0.05)
    } else {
      const cliff = (1 - bay) * smoothstep(1, 13, inland + noise(x * 0.2, z * 0.2) * 3) * 7.5
      const rise = Math.min(1.5, inland * 0.09 - 0.4) + smoothstep(30, 420, inland) * 17
      const hills = fbm(x * 0.012 + 4, z * 0.012) * smoothstep(20, 170, inland) * 7.5 + fbm(x * 0.05, z * 0.05 + 7) * smoothstep(8, 60, inland) * 1.1
      height = rise + cliff + hills
      if (inland > 440) height += smoothstep(480, 1100, inland) * 26 + fbm(x * 0.008 + 11, z * 0.008) * smoothstep(480, 760, inland) * 10
    }
    for (const { at, radius, height: rise } of this.layout.uplands ?? []) {
      const reach = hypot((x - at[0]) / radius[0], (z - at[1]) / radius[1])
      if (reach < 1 && inland > 0) height += rise * (1 - smoothstep(0, 1, reach)) * (0.86 + 0.3 * noise(x * 0.011, z * 0.013)) * smoothstep(0, 90, inland)
    }
    // Mountains cross the middle of the map and close the eastern skyline. The passes are flats.
    const ragged = noise(z * 0.006 + 21, 4) * 42 + noise(z * 0.021, 9) * 16 // so that the far foot of the range wanders
    let ridge = 0
    const bend = x + noise(z * 0.0045 + 3, 12) * 55 + noise(z * 0.013, x * 0.004 + 7) * 22 // and the range itself is not ruled
    for (const { from, to, until, end } of this.layout.ridges) ridge = Math.max(ridge, smoothstep(from, to, bend) * (until && end ? 1 - smoothstep(until, end, bend + ragged) : 1))
    if (ridge > 0) height += ridge * (120 + 95 * Math.abs(noise(x * 0.008, z * 0.011)) + 45 * noise(x * 0.028, z * 0.03))
    for (const { flat } of this.flatsNear(x, z)) {
      const dx = Math.abs(x - flat.at[0])
      const dz = Math.abs(z - flat.at[1])
      const distance = flat.square ? (dx ** 5 + dz ** 5) ** 0.2 : hypot(dx, dz)
      const blend = 1 - smoothstep(flat.radius, flat.radius + flat.falloff, distance)
      if (blend > 0 && inland > -2) height = lerp(height, flat.height, blend * smoothstep(-2, 3, inland))
    }
    return height
  }

  /** Exact height at a point. Slow: use `height` once the grid is baked. */
  shape(x: number, z: number): number {
    const { causeway, island } = this.layout
    let height = this.natural(x, z)
    const ways = this.graded.near(x, z)
    for (const { path, distance, at } of ways) {
      if (distance > 11 || path >= this.coastRoads) continue
      const grade = this.grades[path]
      const i = Math.min(grade.length - 2, Math.floor(at))
      height = lerp(height, lerp(grade[i], grade[i + 1], at - i), 1 - smoothstep(2.6, 11, distance))
    }

    const islandDistance = hypot(x - island.at[0], z - island.at[1]) + noise(x * 0.16, z * 0.16) * 3.5
    height = Math.max(height, lerp(-13, island.height, 1 - smoothstep(island.radius * 0.62, island.radius * 1.5, islandDistance)))
    const spit = this.spit.distance(x, z)
    height = Math.max(height, lerp(-13, causeway.height, 1 - smoothstep(causeway.halfWidth, causeway.halfWidth + 11, spit + noise(x * 0.4, z * 0.4) * 0.8)))

    height = this.watered(height, x, z)
    let channel = 1
    for (const { path, distance } of this.streams.near(x, z)) channel = Math.min(channel, smoothstep(this.layout.streams[path].halfWidth + 1, this.layout.streams[path].halfWidth + 3.5, distance))
    for (const { path, distance, at } of ways) {
      if (distance > 20 || path < this.coastRoads) continue
      const grade = this.grades[path]
      const i = Math.min(grade.length - 2, Math.floor(at))
      height = lerp(height, lerp(grade[i], grade[i + 1], at - i), (1 - smoothstep(3.2, 20, distance)) * channel)
    }
    return height
  }

  /** Cut the lakes and rivers into the land. */
  private watered(height: number, x: number, z: number): number {
    const { river } = this.layout
    // Still water first, so that a river can cut its way in and out.
    for (const lake of this.layout.lakes) {
      const reach = hypot((x - lake.at[0]) / lake.radius[0], (z - lake.at[1]) / lake.radius[1])
      if (reach > 1.7) continue
      const shore = (reach - 1) * Math.min(...lake.radius) + noise(x * 0.045, z * 0.045) * 7
      const bank = lake.level + 0.8 + noise(x * 0.12, z * 0.12) * 0.25
      height = lerp(bank + Math.max(0, height - bank) * smoothstep(2, 46, shore), height, smoothstep(20, 50, shore))
      if (shore < 4) {
        let bed = lake.level - lake.depth * smoothstep(2, -26, shore)
        if (lake.islets) bed += Math.max(0, fbm(x * 0.045 + 5, z * 0.045) + lake.islets) * (lake.depth + 1.1) * 1.7
        height = lerp(Math.min(bed, lake.level + 1.1), height, smoothstep(-1, 4, shore))
      }
    }
    const carve = (distance: number, level: number, halfWidth: number, depth: number) => {
      const width = halfWidth + noise(x * 0.06, z * 0.06) * 1.2
      const bank = level + 0.9 + noise(x * 0.12, z * 0.12) * 0.25
      height = lerp(Math.min(height, bank), height, smoothstep(width + 2, width + 30, distance))
      const bed = level - depth * (1 - smoothstep(width * 0.35, width + 1.5, distance)) + 0.5 * smoothstep(width * 0.6, width + 1.5, distance)
      if (distance < width + 2) height = Math.min(height, lerp(bed, bank, smoothstep(width, width + 2, distance)))
    }
    for (const { distance, at } of this.river.near(x, z)) {
      if (distance < river.halfWidth + 32) carve(distance, this.riverLevel(at / (river.path.length - 1)), river.halfWidth, river.depth)
    }
    for (const { path, distance, at } of this.streams.near(x, z)) {
      const { halfWidth, depth } = this.layout.streams[path]
      if (distance < halfWidth + 32) carve(distance, this.streamLevel(path, at), halfWidth, depth)
    }
    return height
  }

  /** Surface of an extra river, `at` segments along it. */
  streamLevel(stream: number, at: number): number {
    const { levels } = this.layout.streams[stream]
    const i = Math.min(levels.length - 2, Math.floor(at))
    return lerp(levels[i], levels[i + 1], at - i)
  }

  private baked: { mix: Uint8Array; country: Uint8Array } | null = null

  /** Ground cover for every grid point, as bytes: dirt, rock, sand, forest; then snow, marsh, field, heath. */
  cover(): { mix: Uint8Array; country: Uint8Array } {
    if (this.baked) return this.baked
    const { bounds } = this.layout
    const count = this.columns * this.rows
    const [mix, country] = [new Uint8Array(count * 4), new Uint8Array(count * 4)]
    for (let r = 0, i = 0; r < this.rows; r++) {
      for (let c = 0; c < this.columns; c++, i++) {
        if (this.heights[i] < -1.5) continue // sea bed: never seen
        const g = this.ground(bounds.minX + c * CELL, bounds.minZ + r * CELL)
        const o = i * 4
        mix[o] = g.dirt * 255
        mix[o + 1] = g.rock * 255
        mix[o + 2] = g.sand * 255
        mix[o + 3] = g.forest * 255
        // Marsh and heath never both fill a place, so both at once stands for ash. Field and heath stand for steppe.
        country[o] = g.snow * 255
        country[o + 1] = Math.max(g.marsh, g.ash) * 255
        country[o + 2] = Math.max(g.field, g.steppe) * 255
        country[o + 3] = Math.max(g.heath, g.ash, g.steppe) * 255
      }
    }
    return (this.baked = { mix, country })
  }

  /** `ground`, looked up in the baked grid. */
  coverAt(x: number, z: number): Ground {
    const { bounds } = this.layout
    const { mix, country } = this.cover()
    const c = Math.min(this.columns - 1, Math.max(0, Math.round((x - bounds.minX) / CELL)))
    const r = Math.min(this.rows - 1, Math.max(0, Math.round((z - bounds.minZ) / CELL)))
    const i = (r * this.columns + c) * 4
    const ash = Math.min(country[i + 1], country[i + 3]) / 255
    const steppe = Math.min(country[i + 2], country[i + 3]) / 255
    return {
      dirt: mix[i] / 255, rock: mix[i + 1] / 255, sand: mix[i + 2] / 255, forest: mix[i + 3] / 255,
      snow: country[i] / 255, marsh: country[i + 1] / 255 - ash, field: country[i + 2] / 255 - steppe, heath: country[i + 3] / 255 - Math.max(ash, steppe), ash, steppe,
    }
  }

  /** Ground height, from the baked grid with the same triangles as the mesh. */
  height(x: number, z: number): number {
    if (x > UNDERGROUND_X) return 0
    const { bounds } = this.layout
    const gx = Math.min(this.columns - 1.001, Math.max(0, (x - bounds.minX) / CELL))
    const gz = Math.min(this.rows - 1.001, Math.max(0, (z - bounds.minZ) / CELL))
    const c = Math.floor(gx)
    const r = Math.floor(gz)
    const u = gx - c
    const v = gz - r
    const i = r * this.columns + c
    const [a, b, d, e] = [this.heights[i], this.heights[i + 1], this.heights[i + this.columns], this.heights[i + this.columns + 1]]
    return u + v < 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v)
  }

  slope(x: number, z: number): number {
    return hypot(this.height(x + 1, z) - this.height(x - 1, z), this.height(x, z + 1) - this.height(x, z - 1)) / 2
  }

  /** Metres each river and lake stands below its brim now. The channels never change, only what is in them. */
  readonly low = { streams: this.layoutLow('streams'), lakes: this.layoutLow('lakes') }
  private layoutLow(kind: 'streams' | 'lakes'): number[] {
    return this.layout[kind].map(() => 0)
  }

  /** Surface of an extra river as it stands. It is never lower than whatever it runs into. */
  streamNow(stream: number, at: number): number {
    const { levels, path } = this.layout.streams[stream]
    return Math.max(this.streamLevel(stream, at) - this.low.streams[stream], levels[levels.length - 1] - this.lowAt(...path[path.length - 1]))
  }

  /** Height of the water at a point, or -Infinity on dry land. */
  waterLevel(x: number, z: number, freshOnly = false): number {
    return this.levelAt(x, z, freshOnly, true)
  }

  /** The same with every river and lake full, as the plants on the banks remember it. */
  brim(x: number, z: number): number {
    return this.levelAt(x, z, false, false)
  }

  private levelAt(x: number, z: number, freshOnly: boolean, now: boolean): number {
    if (x > UNDERGROUND_X) return -Infinity
    for (const { distance, at } of this.river.near(x, z)) {
      if (distance < this.layout.river.halfWidth + 2) return this.riverLevel(at / (this.layout.river.path.length - 1))
    }
    for (const { path, distance: gap, at } of this.streams.near(x, z)) {
      if (gap < this.layout.streams[path].halfWidth + 2) return now ? this.streamNow(path, at) : this.streamLevel(path, at)
    }
    for (const [i, lake] of this.layout.lakes.entries()) {
      if (hypot((x - lake.at[0]) / lake.radius[0], (z - lake.at[1]) / lake.radius[1]) < 1.15) return lake.level - (now ? this.low.lakes[i] : 0)
    }
    if (freshOnly) return -Infinity
    return x < this.coastX(z) + 14 || this.height(x, z) < 0 ? 0 : -Infinity
  }

  /** How wooded a place is: 0 open, 1 closed canopy. */
  forest(x: number, z: number, biomes = this.biomes(x, z), road = this.graded.distance(x, z)): number {
    const { edges, clearings } = this.layout.forest
    const wander = noise(x * 0.021, z * 0.021) * 26 + noise(x * 0.07, z * 0.07) * 8
    let cover = Math.max(
      smoothstep(edges.east - 30, edges.east + 14, x + wander),
      smoothstep(edges.south - 22, edges.south + 22, z + wander) * smoothstep(-90, -50, x),
      smoothstep(-edges.north - 16, -edges.north + 22, -z + wander) * smoothstep(-85, -50, x),
    )
    let allowed = 0
    for (const biome in biomes) allowed += WOODED[biome as Biome] * biomes[biome as Biome]!
    cover *= allowed
    // Copses in the open meadow.
    cover = Math.max(cover, smoothstep(0.52, 0.72, noise(x * 0.03 + 40, z * 0.03)) * 0.55 * Math.min(1, 0.3 + allowed) * (1 - 0.88 * (biomes.steppe ?? 0)))
    for (const { at, radius } of clearings) cover *= smoothstep(radius * 0.9, radius * 1.15, hypot(x - at[0], z - at[1]) + wander * 0.12)
    for (const { flat: { radius, at }, order } of this.flatsNear(x, z)) if (order >= 5) cover *= smoothstep(radius * 0.9, radius * 1.3, hypot(x - at[0], z - at[1]))
    cover *= smoothstep(4, 10, road)
    for (const { path, distance } of this.streams.near(x, z)) cover *= smoothstep(this.layout.streams[path].halfWidth + 3, this.layout.streams[path].halfWidth + 9, distance)
    cover *= smoothstep(this.layout.river.halfWidth + 3, this.layout.river.halfWidth + 9, this.river.distance(x, z))
    return cover * smoothstep(4, 16, x - this.coastX(z))
  }

  ground(x: number, z: number): Ground {
    const { layout } = this
    const height = this.height(x, z)
    const biomes = this.biomes(x, z)
    const way = this.graded.distance(x, z)
    const road = Math.min(way, this.spit.distance(x, z) + 0.8)
    const [town, castle] = [layout.flats[1], layout.flats[0]]
    const trodden = 1 - smoothstep(16, 46, hypot(x - town.at[0], (z - town.at[1] + 2) * 1.35) + noise(x * 0.11, z * 0.11) * 11)
    const bailey = 1 - smoothstep(24, 36, Math.max(Math.abs(x - castle.at[0]), Math.abs(z - castle.at[1])) + noise(x * 0.15, z * 0.15) * 5)
    let worn = Math.max(trodden * 0.85, bailey * 0.9)
    for (const { flat, order } of this.flatsNear(x, z)) {
      if (order < 5) continue // the coast has its own rules
      const distance = hypot(x - flat.at[0], z - flat.at[1])
      // Grass holds on in patches away from the middle of a town.
      const green = 0.6 * smoothstep(0.05, 0.4, noise(x * 0.05, z * 0.05 + 30)) * smoothstep(10, 22, distance)
      if (distance < flat.radius * 1.3) worn = Math.max(worn, (0.85 - green) * (1 - smoothstep(flat.radius * 0.45, flat.radius * 1.05, distance + noise(x * 0.11, z * 0.11) * 9)))
    }
    if (worn > 0) for (const { at, radius } of layout.greens ?? []) worn *= smoothstep(0.72, 1.12, hypot((x - at[0]) / radius[0], (z - at[1]) / radius[1]) + (noise(x * 0.23, z * 0.23) - 0.5) * 0.3)
    worn *= 1 - 0.55 * (biomes.elder ?? 0) // the Iven tread lightly
    const field = this.fieldAt(x, z) ? 1 : 0
    // Whatever the water covers when it is full is mud when it is not.
    if (height > 1.5) worn = Math.max(worn, smoothstep(-0.25, 0.25, this.brim(x, z) - height))
    const rock = Math.max(smoothstep(0.78, 1.15, this.slope(x, z)), 0.8 * (1 - smoothstep(layout.island.radius * 0.6, layout.island.radius * 1.4, hypot(x - layout.island.at[0], z - layout.island.at[1]))))
    const dirt = Math.max(1 - smoothstep(1.5, 3.4, road), worn, (biomes.scar ?? 0) * smoothstep(0.05, 0.5, noise(x * 0.04, z * 0.04 + 60)) * 0.8) * (1 - field)
    return {
      dirt,
      rock,
      sand: (1 - smoothstep(0.7, 1.5, height + noise(x * 0.2, z * 0.2) * 0.4)) * (1 - rock),
      forest: field ? 0 : this.forest(x, z, biomes, way),
      snow: Math.max(smoothstep(58, 84, height + noise(x * 0.03, z * 0.03) * 12), (biomes.snow ?? 0) * smoothstep(20, 40, height + noise(x * 0.03, z * 0.03) * 8)) * (1 - rock * 0.6) * (1 - dirt * 0.55),
      marsh: (biomes.marsh ?? 0) * (1 - smoothstep(2.2, 5, height)),
      field,
      heath: biomes.moor ?? 0,
      ash: biomes.ash ?? 0,
      steppe: field ? 0 : (biomes.steppe ?? 0),
    }
  }

  /** How far below its brim a lake stands at a point, for whatever floats on it. */
  lowAt(x: number, z: number): number {
    const i = this.layout.lakes.findIndex(({ at, radius }) => hypot((x - at[0]) / radius[0], (z - at[1]) / radius[1]) < 1.15)
    return i < 0 ? 0 : this.low.lakes[i]
  }

  /** The crop growing at a point, if it is ploughed land. */
  fieldAt(x: number, z: number): WorldLayout['fields'][number] | null {
    for (const field of this.layout.fields) if (Math.abs(x - field.at[0]) < field.size[0] / 2 && Math.abs(z - field.at[1]) < field.size[1] / 2) return field
    return null
  }
}
