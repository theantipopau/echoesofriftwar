import * as THREE from 'three'
import type { RoomData, RoomPlan } from '../world/Dungeon'
import { WALL } from '../world/Dungeon'
import type { ColliderBox } from './assets'

/** Just clear of the timbers, so the shade lies on them and on the plaster between. */
const FACE = 0.135
const HIGH = 2.95
type Corner = [x: number, y: number, z: number, dark: number]

/**
 * Where the light of a room does not reach: along the foot and head of its walls, into its corners, and round the feet of the furniture.
 * Walls and floors are shared tiles that cannot know where a corner falls, so this is worked out from the plan, and drawn at once.
 */
export function roomShade({ tiles: [across, deep], goods }: RoomData, plan: RoomPlan, boxes: Record<string, ColliderBox[]>): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const at: number[] = [], color: number[] = [], index: number[] = []
  /** Corners run anticlockwise as seen from inside the room. */
  const quad = (...corners: Corner[]) => {
    const first = at.length / 3
    for (const [x, y, z, dark] of corners) {
      const [wx, wz] = plan.toWorld([x, z])
      at.push(wx, y, wz)
      color.push(0, 0, 0, dark)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  // Each wall in turn: `along` runs to the right as you face it from inside, `out` towards it.
  const [w, d] = [(across * WALL) / 2, (deep * WALL) / 2]
  for (const [ax, az, half, reach] of [[1, 0, w, d], [0, 1, d, w], [-1, 0, w, d], [0, -1, d, w]]) {
    const spot = (s: number, y: number, inward: number, dark: number): Corner => {
      const out = reach - FACE - inward
      return [ax * s + az * out, y, az * s - ax * out, dark]
    }
    const end = half - FACE
    quad(spot(end, 0.03, 0, 0.5), spot(-end, 0.03, 0, 0.5), spot(-end + 1.1, 0.03, 1.1, 0), spot(end - 1.1, 0.03, 1.1, 0))
    quad(spot(-end, 0, 0, 0.42), spot(end, 0, 0, 0.42), spot(end, 0.8, 0, 0), spot(-end, 0.8, 0, 0))
    quad(spot(-end, HIGH - 0.9, 0, 0), spot(end, HIGH - 0.9, 0, 0), spot(end, HIGH, 0, 0.45), spot(-end, HIGH, 0, 0.45))
    quad(spot(-end, 0, 0, 0.42), spot(-end + 1, 0, 0, 0), spot(-end + 1, HIGH, 0, 0), spot(-end, HIGH, 0, 0.42))
    quad(spot(end - 1, 0, 0, 0), spot(end, 0, 0, 0.42), spot(end, HIGH, 0, 0.42), spot(end - 1, HIGH, 0, 0))
  }

  for (const { asset, at: [gx, gz], yaw = 0 } of goods) {
    const [sin, cos] = [Math.sin(THREE.MathUtils.degToRad(yaw)), Math.cos(THREE.MathUtils.degToRad(yaw))]
    for (const [cx, , cz, hx, , hz] of boxes[asset] ?? []) {
      const foot = (x: number, z: number, dark: number): Corner => [gx + (cx + x) * cos + (cz + z) * sin, 0.032, gz - (cx + x) * sin + (cz + z) * cos, dark]
      const [ox, oz] = [hx + 0.4, hz + 0.4]
      const rim = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
      quad(...(rim.map(([x, z]) => foot(x * hx, z * hz, 0.55)) as [Corner, Corner, Corner, Corner]))
      rim.forEach(([x, z], i) => {
        const [nx, nz] = rim[(i + 1) % 4]
        quad(foot(x * ox, z * oz, 0), foot(nx * ox, nz * oz, 0), foot(nx * hx, nz * hz, 0.55), foot(x * hx, z * hz, 0.55))
      })
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4))
  geometry.setIndex(index)
  const shade = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  shade.name = 'room_shade'
  return shade
}
