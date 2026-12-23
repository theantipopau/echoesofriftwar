import type { DungeonData } from '../data/types'
import { UNDERGROUND_X, type Point } from './terrain'

/** Content plans dungeons in a 2D grid; this many metres to each of its units. */
const SCALE = 0.85
export const WALL = 4

export interface DungeonPlan {
  floors: Point[]
  /** Centre and yaw of each four-metre wall. */
  walls: Array<{ at: Point; yaw: number }>
  torches: Array<{ at: Point; yaw: number }>
  /** Standing lights about the middle of each room, where the torches on the walls do not reach: four in the last, two in the rest. */
  stands: Point[]
  toWorld: (position: { x: number; y: number }) => Point
}

/** Turn a dungeon's rooms and corridors into floor tiles and walls, far beyond the edge of the map. */
export function planDungeon(dungeon: DungeonData): DungeonPlan {
  const origin = UNDERGROUND_X + 500
  const toWorld = ({ x, y }: { x: number; y: number }): Point => [origin + x * SCALE, y * SCALE]
  const cells = new Set<string>()
  const carve = (x0: number, x1: number, z0: number, z1: number) => {
    // Every tile whose middle lies inside. Nothing carved is narrower than one tile.
    for (let x = Math.ceil(x0 / WALL); x <= Math.floor(x1 / WALL); x++) {
      for (let z = Math.ceil(z0 / WALL); z <= Math.floor(z1 / WALL); z++) cells.add(`${x}:${z}`)
    }
  }
  const middle = new Map<string, Point>()
  for (const room of dungeon.rooms) {
    const [x, z] = [room.position.x * SCALE, room.position.y * SCALE]
    const [w, d] = [room.size.width * SCALE * 0.55, room.size.height * SCALE * 0.55]
    carve(x - w, x + w, z - d, z + d)
    middle.set(room.id, [x, z])
  }
  for (const { fromRoomId, toRoomId } of dungeon.corridors) {
    const [a, b] = [middle.get(fromRoomId)!, middle.get(toRoomId)!]
    carve(Math.min(a[0], b[0]), Math.max(a[0], b[0]), a[1] - 2, a[1] + 2)
    carve(b[0] - 2, b[0] + 2, Math.min(a[1], b[1]) - 2, Math.max(a[1], b[1]) + 2)
  }
  const [floors, walls, torches]: [Point[], DungeonPlan['walls'], DungeonPlan['torches']] = [[], [], []]
  for (const cell of cells) {
    const [cx, cz] = cell.split(':').map(Number)
    const at: Point = [origin + cx * WALL, cz * WALL]
    floors.push(at)
    for (const [dx, dz, yaw] of [[1, 0, -90], [-1, 0, 90], [0, 1, 180], [0, -1, 0]]) {
      if (cells.has(`${cx + dx}:${cz + dz}`)) continue
      walls.push({ at: [at[0] + (dx * WALL) / 2, at[1] + (dz * WALL) / 2], yaw })
      if ((cx * 3 + cz * 5 + dx) % 4 === 0) torches.push({ at: [at[0] + dx * (WALL / 2 - 0.35), at[1] + dz * (WALL / 2 - 0.35)], yaw })
    }
  }
  const stands = dungeon.rooms.flatMap(({ kind, position, size }) =>
    [[-1, -1], [1, 1], ...(kind === 'final' ? [[1, -1], [-1, 1]] : [])].map(([sx, sz]) => toWorld({ x: position.x + sx * size.width * 0.27, y: position.y + sz * size.height * 0.27 })))
  return { floors, walls, torches, stands, toWorld }
}

export interface RoomData {
  /** Where the light comes from, and how strongly: x, height, z, power. Left out, each hearth and candle lights the room. */
  lights?: Array<[number, number, number, number]>
  name: string
  /** Four-metre tiles, across and deep. The door is in the middle of the near side, +Z. */
  tiles: [number, number]
  /** Which wall. The one with the door has `_door` on the end. */
  wall: string
  /** Furniture, in metres from the middle of the room. */
  goods: Array<{ asset: string; at: Point; yaw?: number }>
  /** Where whoever is at home stands. */
  stand: Point
}

export interface RoomPlan {
  pieces: Array<{ asset: string; at: Point; yaw: number }>
  toWorld: (at: Point) => Point
  /** The clearest spot along the walls. */
  nook: Point
  /** Just inside the door. */
  door: Point
}

/** The inside of a house, put up in the same far place as the dungeons. */
export function planRoom({ tiles: [across, deep], wall, goods, stand }: RoomData): RoomPlan {
  const origin = UNDERGROUND_X + 500
  const toWorld = ([x, z]: Point): Point => [origin + x, z]
  const [w, d] = [across * WALL, deep * WALL]
  const pieces: RoomPlan['pieces'] = goods.map(({ asset, at, yaw = 0 }) => ({ asset, at: toWorld(at), yaw }))
  const doorway = Math.floor(across / 2)
  const doorX = -w / 2 + (doorway + 0.5) * WALL
  for (let i = 0; i < across; i++) {
    const x = -w / 2 + (i + 0.5) * WALL
    for (let k = 0; k < deep; k++) pieces.push({ asset: 'room_floor', at: toWorld([x, -d / 2 + (k + 0.5) * WALL]), yaw: 0 })
    pieces.push({ asset: wall, at: toWorld([x, -d / 2]), yaw: 0 }, { asset: i === doorway ? `${wall}_door` : wall, at: toWorld([x, d / 2]), yaw: 180 })
  }
  for (let k = 0; k < deep; k++) {
    for (const side of [-1, 1]) pieces.push({ asset: wall, at: toWorld([(side * w) / 2, -d / 2 + (k + 0.5) * WALL]), yaw: -90 * side })
  }
  // The spot along the walls with most room round it, for whatever somebody wanted out of sight.
  const busy: Point[] = [...goods.map(({ at }) => at), stand, [doorX, d / 2 - 0.9]]
  const clear = ([x, z]: Point) => Math.min(...busy.map(([a, b]) => Math.hypot(a - x, b - z)))
  const spots = Array.from({ length: 24 }, (_, i): Point => [((i % 12) / 11 - 0.5) * (w - 2), (i < 12 ? -0.5 : 0.5) * (d - 1.7)])
  const nook = spots.reduce((best, spot) => (clear(spot) > clear(best) ? spot : best))
  return { pieces, toWorld, nook, door: toWorld([doorX, d / 2 - 0.9]) }
}
