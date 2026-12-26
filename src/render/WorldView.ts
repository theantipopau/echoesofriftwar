import * as THREE from 'three'
import type { GameLayout, PlaceData } from '../world/layout'
import type { Physics, Solid } from '../world/Physics'
import { hash, noise, type Biome, type Ground, type Point, type Terrain } from '../world/terrain'
import type { GameAssets } from './assets'
import { ROOFS } from './Downpour'
import { foliage, grassMaterial, groundMaterial, waterMaterial } from './shaders'

interface Site extends Ground {
  x: number
  z: number
  height: number
  /** How far the ground stands above water nearby. Infinity on dry land. */
  bank: number
  share: Partial<Record<Biome, number>>
  crop: string | null
}

interface PlantRule {
  asset: string
  /** Chance per grid cell. */
  chance: (site: Site) => number
  size: [number, number]
  trunk?: number
  shadow?: boolean
}

/** One density of planting: a grid of cells, grouped in square chunks that come and go with the player. */
interface Layer {
  rules: PlantRule[]
  spacing: number
  seed: number
  reach: number
  wet?: boolean
  /** Clear ground to leave around buildings. */
  gap: number
  live: Map<string, { meshes: THREE.InstancedMesh[]; solids: Solid[] }>
}

const CELLS = 18
const LAND_CHUNK = 64
const LIGHTS = 5
/** How far off a tree loses its inner branches, and the ground three triangles in four, in metres. */
const FAR_TREES = 75
const FAR_LAND = 320
/** A small plant is not drawn once it is this many times its own size away, where it would be a speck. */
const SPECK = 110
const GRASS = 34000
const radians = THREE.MathUtils.degToRad
const patch = (x: number, z: number, scale: number, offset = 0) => noise(x * scale + offset, z * scale)

const TREES: PlantRule[] = [
  { asset: 'silver_tree', chance: (s) => (s.share.elder ?? 0) * s.forest * 0.40, size: [0.8, 1.5], trunk: 0.40, shadow: true },
  { asset: 'glass_shard', chance: (s) => s.ash * (patch(s.x, s.z, 0.03, 61) > 0.25 ? 0.10 : 0.008), size: [0.6, 1.7], trunk: 0.5, shadow: true },
  { asset: 'basalt', chance: (s) => s.ash * 0.018, size: [0.6, 1.2], trunk: 1.4, shadow: true },
  { asset: 'vent', chance: (s) => s.ash * (patch(s.x, s.z, 0.02, 17) > 0.2 ? 0.022 : 0.003), size: [0.5, 1.1], trunk: 1.7, shadow: true },
  { asset: 'pine_snow', chance: (s) => s.forest * (s.snow > 0.25 ? 0.42 : 0), size: [0.8, 1.35], trunk: 0.42, shadow: true },
  { asset: 'dead_tree', chance: (s) => ((s.share.scar ?? 0) + s.ash * 0.35) * 0.10 + blight(s) * 0.05 + s.marsh * 0.02, size: [0.8, 1.4], trunk: 0.3, shadow: true },
  { asset: 'dead_tree_b', chance: (s) => ((s.share.scar ?? 0) + s.ash * 0.35) * 0.09 + s.marsh * 0.02, size: [0.8, 1.4], trunk: 0.25, shadow: true },
  { asset: 'willow', chance: (s) => (s.snow > 0.2 ? 0 : s.marsh > 0.3 || (s.bank < 2.2 && !s.share.moor) ? 0.10 : 0), size: [0.8, 1.25], trunk: 0.42, shadow: true },
  { asset: 'oak_a', chance: (s) => broad(s) * (patch(s.x, s.z, 0.02) > -0.05 ? 0.30 : 0.06), size: [0.85, 1.35], trunk: 0.5, shadow: true },
  { asset: 'oak_b', chance: (s) => broad(s) * 0.20, size: [0.8, 1.2], trunk: 0.42, shadow: true },
  { asset: 'maple', chance: (s) => (s.share.coast ? 0 : broad(s) * (patch(s.x, s.z, 0.03, 80) > 0.25 ? 0.22 : 0.02)), size: [0.8, 1.2], trunk: 0.36, shadow: true },
  { asset: 'hawthorn', chance: (s) => (s.snow > 0.2 || s.ash > 0.2 || s.marsh > 0.4 ? 0 : s.forest > 0.03 && s.forest < 0.45 ? 0.045 * (1 - blight(s)) : 0.004 * meadow(s)), size: [0.8, 1.35], trunk: 0.24, shadow: true },
  { asset: 'birch', chance: (s) => (s.snow > 0.2 ? 0 : s.forest > 0.05 && s.forest < 0.75 && s.ash < 0.3 ? 0.17 * (1 - 0.7 * blight(s)) : 0.01 * s.forest), size: [0.8, 1.2], trunk: 0.24, shadow: true },
  { asset: 'pine_a', chance: (s) => s.forest * (1 - 0.75 * (s.share.elder ?? 0)) * (conifers(s) ? 0.38 : patch(s.x, s.z, 0.02) <= -0.05 ? 0.42 : 0.07), size: [0.85, 1.4], trunk: 0.42, shadow: true },
  { asset: 'pine_b', chance: (s) => s.forest * (1 - 0.75 * (s.share.elder ?? 0)) * (s.z < -100 || conifers(s) ? 0.22 : 0.05), size: [0.8, 1.3], trunk: 0.36, shadow: true },
]
const UNDERGROWTH: PlantRule[] = [
  { asset: 'glow_caps', chance: (s) => (s.share.elder ?? 0) * (s.forest > 0.35 ? 0.045 : 0.008), size: [0.7, 1.7] },
  { asset: 'reeds', chance: (s) => (s.bank < 0.9 && s.height > 0.3 ? 0.5 : s.marsh * 0.10), size: [0.8, 1.35] },
  { asset: 'heather', chance: (s) => (s.snow > 0.3 || s.ash > 0.3 ? 0 : s.heath * (patch(s.x, s.z, 0.05, 20) > -0.1 ? 0.55 : 0.12) + (s.forest < 0.2 && patch(s.x, s.z, 0.05, 20) > 0.25 ? 0.2 : 0)), size: [0.7, 1.4] },
  { asset: 'moor_grass', chance: (s) => s.heath * 0.30 + (s.share.high ?? 0) * 0.12 + s.steppe * 0.42, size: [0.8, 1.5] },
  { asset: 'bracken', chance: (s) => (s.forest > 0.12 && s.snow < 0.3 && s.ash < 0.3 ? 0.30 * (1 - 0.85 * blight(s)) : 0), size: [0.8, 1.5] },
  { asset: 'tall_fern', chance: (s) => (s.forest > 0.4 && s.snow < 0.1 && s.ash < 0.2 && patch(s.x, s.z, 0.045, 330) > 0.05 ? 0.22 * (1 - blight(s)) : 0), size: [0.7, 1.3] },
  { asset: 'bramble', chance: (s) => (s.forest > 0.08 && s.forest < 0.6 && s.snow < 0.1 && s.ash < 0.2 ? 0.075 : (s.share.scar ?? 0) * 0.05), size: [0.7, 1.3] },
  { asset: 'nettles', chance: (s) => (s.snow > 0.1 || s.ash > 0.2 || s.heath > 0.5 ? 0 : patch(s.x, s.z, 0.07, 360) > 0.32 ? 0.11 : 0.004), size: [0.7, 1.2] },
  { asset: 'cow_parsley', chance: (s) => meadow(s) * (patch(s.x, s.z, 0.05, 390) > 0.25 ? 0.13 : 0.008), size: [0.7, 1.2] },
  { asset: 'lent_lilies', chance: (s) => (s.forest < 0.4 && s.snow < 0.1 && s.ash < 0.1 && s.heath < 0.4 && patch(s.x, s.z, 0.06, 420) > 0.38 ? 0.16 : 0), size: [0.8, 1.3] },
  { asset: 'ivy_stump', chance: (s) => (s.forest > 0.35 && s.snow < 0.1 && s.ash < 0.2 ? 0.010 : 0), size: [0.7, 1.2], shadow: true },
  { asset: 'mushrooms', chance: (s) => (s.forest > 0.5 ? 0.02 : 0), size: [0.9, 1.6] },
  { asset: 'gorse', chance: (s) => (s.snow > 0.2 || s.marsh > 0.4 ? 0 : s.ash > 0.4 ? 0 : s.forest < 0.1 && s.share.coast ? 0.045 : 0.010), size: [0.8, 1.7], shadow: true },
  { asset: 'bluebells', chance: (s) => (s.forest > 0.3 && s.snow < 0.1 && !s.share.pine && patch(s.x, s.z, 0.035, 210) > 0.12 ? 0.34 : 0), size: [0.8, 1.4] },
  { asset: 'foxglove', chance: (s) => (s.forest > 0.1 && s.forest < 0.8 && s.snow < 0.1 && s.ash < 0.2 && patch(s.x, s.z, 0.06, 240) > 0.3 ? 0.10 : 0), size: [0.7, 1.15] },
  { asset: 'toadstool_ring', chance: (s) => (s.forest > 0.55 && s.snow < 0.1 ? 0.004 : 0), size: [0.7, 1.3] },
  { asset: 'thrift', chance: (s) => ((s.share.coast ?? 0) > 0.6 && s.forest < 0.1 && patch(s.x, s.z, 0.06, 270) > 0.1 ? 0.13 : 0), size: [0.8, 1.6] },
  { asset: 'sea_holly', chance: (s) => ((s.share.coast ?? 0) > 0.6 && s.height > 0.8 && s.height < 5 ? 0.06 : 0), size: [0.8, 1.4] },
  { asset: 'cotton_grass', chance: (s) => (s.heath > 0.4 && s.snow < 0.2 && patch(s.x, s.z, 0.05, 300) > 0.2 ? 0.20 : s.marsh * 0.04), size: [0.8, 1.3] },
  { asset: 'flowers_white', chance: (s) => meadow(s) * (patch(s.x, s.z, 0.05, 50) > 0.2 ? 0.16 : 0.01), size: [0.8, 1.3] },
  { asset: 'flowers_blue', chance: (s) => meadow(s) * (patch(s.x, s.z, 0.045, 90) > 0.3 ? 0.18 : 0.01), size: [0.8, 1.3] },
  { asset: 'flowers_red', chance: (s) => meadow(s) * (patch(s.x, s.z, 0.04, 130) > 0.35 ? 0.16 : 0), size: [0.8, 1.3] },
  { asset: 'rock_a', chance: () => 0.010, size: [0.35, 1.1], shadow: true },
  { asset: 'rock_b', chance: (s) => 0.012 + s.heath * 0.01, size: [0.4, 1.3], shadow: true },
  { asset: 'fallen_log', chance: (s) => (s.forest > 0.5 ? 0.010 : 0), size: [0.8, 1.3], shadow: true },
]
const CROPS: PlantRule[] = [
  { asset: 'wheat', chance: (s) => (s.crop === 'wheat' ? 0.97 : 0), size: [1.25, 1.6] },
  { asset: 'kale', chance: (s) => (s.crop === 'kale' ? 0.8 : 0), size: [0.8, 1.2] },
]

function conifers(s: Site): boolean {
  return (s.share.pine ?? 0) + (s.share.high ?? 0) + (s.share.snow ?? 0) > 0.5
}
/** Heath and scar in one place: the Unlit Country, where little that is green has stayed. */
function blight(s: Site): number {
  return Math.min(1, 2.4 * Math.min(s.share.scar ?? 0, s.share.moor ?? 0))
}
function broad(s: Site): number {
  return (1 - 0.92 * blight(s)) * (s.ash > 0.5 ? 0 : conifers(s) || s.snow > 0.25 ? s.forest * 0.15 : s.forest * (1 - 0.6 * (s.share.elder ?? 0)))
}
function meadow(s: Site): number {
  return s.forest < 0.25 && s.dirt < 0.15 && s.snow < 0.1 && s.marsh < 0.5 && s.heath < 0.5 ? 1 - Math.min(1, s.ash * 1.4) : 0
}

const MOOR_GRASS = new THREE.Color(0.30, 0.23, 0.09)
const GOLD_GRASS = new THREE.Color(0.46, 0.33, 0.115)

/** Plants whose stems are plain mesh but still bend in the wind. */
const SWAYING = new Set(['reeds', 'wheat', 'moor_grass', 'flowers_white', 'flowers_blue', 'flowers_red', 'bluebells', 'foxglove', 'thrift', 'sea_holly', 'cotton_grass', 'nettles', 'cow_parsley', 'lent_lilies'])

/** The triangles of a mesh that belong to connected parts of at least `least` triangles. */
export function largeParts(geometry: THREE.BufferGeometry, least: number): number[] {
  const at = geometry.getAttribute('position')
  const index = geometry.index!
  const ids = new Map<string, number>()
  const parent: number[] = []
  const root = (a: number): number => (parent[a] === a ? a : (parent[a] = root(parent[a])))
  const corner = Array.from({ length: at.count }, (_, i) => {
    const key = `${at.getX(i).toFixed(3)},${at.getY(i).toFixed(3)},${at.getZ(i).toFixed(3)}`
    if (!ids.has(key)) ids.set(key, parent.push(parent.length) - 1)
    return ids.get(key)!
  })
  for (let i = 0; i < index.count; i += 3) {
    parent[root(corner[index.getX(i)])] = root(corner[index.getX(i + 1)])
    parent[root(corner[index.getX(i + 1)])] = root(corner[index.getX(i + 2)])
  }
  const size = new Map<number, number>()
  for (let i = 0; i < index.count; i += 3) size.set(root(corner[index.getX(i)]), (size.get(root(corner[index.getX(i)])) ?? 0) + 1)
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) if (size.get(root(corner[index.getX(i)]))! >= least) kept.push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  return kept
}

export class WorldView {
  readonly fires: THREE.Vector3[] = []
  private readonly bobbing: Array<{ object: THREE.Object3D; y: number; phase: number }> = []
  private readonly turning: Array<{ object: THREE.Object3D; axis: 'x' | 'z'; rate: number }> = []
  private readonly placed: Array<{ object: THREE.Object3D; reach: number }> = []
  private readonly flames: Array<{ at: THREE.Vector3; power: number; reach: number; nightOnly: boolean }> = []
  private readonly lights: THREE.PointLight[] = []
  private readonly windows = new Set<THREE.MeshStandardMaterial>()
  /** Clear panes with somebody at home behind them: a copy of each glass, shared by every lit house. */
  private readonly panes = new Map<THREE.Material, THREE.MeshStandardMaterial>()
  private readonly leaves = new Map<string, THREE.Material>()
  private readonly occupied = new Map<string, Point[]>()
  private readonly layers: Layer[] = [
    { rules: TREES, spacing: 5.2, seed: 11, reach: 360, gap: 7, live: new Map() },
    { rules: UNDERGROWTH, spacing: 2.6, seed: 23, reach: 125, gap: 4.5, wet: true, live: new Map() },
    { rules: CROPS, spacing: 1.45, seed: 37, reach: 95, gap: 2, live: new Map() },
  ]
  private readonly grass: THREE.InstancedMesh
  private readonly grassCell = new THREE.Vector2(Infinity, Infinity)
  private readonly land: THREE.Mesh[] = []
  private lastSweep = -1
  private promised: PlaceData[]

  constructor(
    private readonly scene: THREE.Scene,
    private readonly terrain: Terrain,
    private readonly physics: Physics,
    private readonly assets: GameAssets,
    layout: Pick<GameLayout, 'places' | 'fences'>,
  ) {
    this.buildLand()
    this.buildWater()
    this.promised = layout.places.filter((place) => place.after)
    layout.places.forEach((place) => place.after || this.place(place))
    this.fences(layout.fences)
    for (let i = 0; i < LIGHTS; i++) {
      const light = new THREE.PointLight(0xffa860, 0, 14, 1.8)
      scene.add(light)
      this.lights.push(light)
    }
    this.grass = this.buildGrass()
  }

  private buildLand(): void {
    const { terrain } = this
    const { bounds } = terrain.layout
    const { mix, country } = terrain.cover()
    const material = groundMaterial()
    const side = LAND_CHUNK + 1
    const index: number[] = []
    for (let r = 0; r < LAND_CHUNK; r++) {
      for (let c = 0; c < LAND_CHUNK; c++) {
        const a = r * side + c
        index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1)
      }
    }
    const shared = new THREE.Uint16BufferAttribute(index, 1)
    const thin: number[] = []
    for (let r = 0; r < LAND_CHUNK; r += 2) {
      for (let c = 0; c < LAND_CHUNK; c += 2) {
        const a = r * side + c
        const [left, right, top, foot] = [c === 0, c === LAND_CHUNK - 2, r === 0, r === LAND_CHUNK - 2]
        if (!left && !right && !top && !foot) {
          thin.push(a, a + side * 2, a + 2, a + 2, a + side * 2, a + side * 2 + 2)
          continue
        }
        // Along the edge every point is kept, or the sky would show through cracks beside a finer tile.
        const rim = [a, ...(left ? [a + side] : []), a + side * 2, ...(foot ? [a + side * 2 + 1] : []), a + side * 2 + 2, ...(right ? [a + side + 2] : []), a + 2, ...(top ? [a + 1] : [])]
        rim.forEach((point, i) => thin.push(a + side + 1, point, rim[(i + 1) % rim.length]))
      }
    }
    const sparse = new THREE.Uint16BufferAttribute(thin, 1)
    const at = (c: number, r: number) => terrain.heights[Math.min(terrain.rows - 1, Math.max(0, r)) * terrain.columns + Math.min(terrain.columns - 1, Math.max(0, c))]
    for (let cr = 0; cr < terrain.rows - 1; cr += LAND_CHUNK) {
      for (let cc = 0; cc < terrain.columns - 1; cc += LAND_CHUNK) {
        const [position, normal] = [new Float32Array(side * side * 3), new Float32Array(side * side * 3)]
        const [ground, kind] = [new Uint8Array(side * side * 4), new Uint8Array(side * side * 4)]
        let top = -Infinity
        for (let r = 0, i = 0; r < side; r++) {
          for (let c = 0; c < side; c++, i++) {
            const [gc, gr] = [Math.min(terrain.columns - 1, cc + c), Math.min(terrain.rows - 1, cr + r)]
            const height = at(gc, gr)
            top = Math.max(top, height)
            position[i * 3] = bounds.minX + gc * terrain.cell
            position[i * 3 + 1] = height
            position[i * 3 + 2] = bounds.minZ + gr * terrain.cell
            const nx = at(gc - 1, gr) - at(gc + 1, gr)
            const nz = at(gc, gr - 1) - at(gc, gr + 1)
            const rise = terrain.cell * 2
            const length = Math.sqrt(nx * nx + nz * nz + rise * rise)
            normal[i * 3] = nx / length
            normal[i * 3 + 1] = rise / length
            normal[i * 3 + 2] = nz / length
            const from = (gr * terrain.columns + gc) * 4
            for (let k = 0; k < 4; k++) {
              ground[i * 4 + k] = mix[from + k]
              kind[i * 4 + k] = country[from + k]
            }
          }
        }
        if (top < -4) continue // open sea
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
        geometry.setAttribute('aGround', new THREE.BufferAttribute(ground, 4, true))
        geometry.setAttribute('aCountry', new THREE.BufferAttribute(kind, 4, true))
        geometry.setIndex(shared)
        geometry.computeBoundingSphere()
        const plain = new THREE.BufferGeometry()
        plain.boundingSphere = geometry.boundingSphere
        for (const [name, attribute] of Object.entries(geometry.attributes)) plain.setAttribute(name, attribute) // shared, not copied
        plain.setIndex(sparse)
        const land = new THREE.Mesh(geometry, material)
        land.userData = { near: geometry, far: plain }
        this.land.push(land)
        land.receiveShadow = true
        land.matrixAutoUpdate = false
        land.renderOrder = 1 // under everything, so painted after it
        this.scene.add(land)
      }
    }

    // The country beyond: coarse, and sunk a little under the playable land.
    const far = new THREE.PlaneGeometry(4200, 3800, 168, 152).rotateX(-Math.PI / 2).translate(1200, 0, 0)
    const points = far.getAttribute('position') as THREE.BufferAttribute
    const [shade, cold] = [new Uint8Array(points.count * 4), new Uint8Array(points.count * 4)]
    for (let i = 0; i < points.count; i++) {
      const [x, z] = [points.getX(i), points.getZ(i)]
      const inside = x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ
      const height = terrain.shape(x, z)
      points.setY(i, height - (inside ? 40 : 0.5))
      shade.set([0, x > bounds.maxX && height < 110 ? 190 : 0, 0, height < 80 ? 255 : 0], i * 4)
      cold.set([Math.min(255, Math.max(0, (height - 70) * 5)), 0, 0, 0], i * 4)
    }
    far.setAttribute('aGround', new THREE.BufferAttribute(shade, 4, true))
    far.setAttribute('aCountry', new THREE.BufferAttribute(cold, 4, true))
    far.computeVertexNormals()
    this.scene.add(new THREE.Mesh(far, material))
  }

  private buildWater(): void {
    const { terrain } = this
    const { bounds, river, streams, lakes } = terrain.layout
    const half = new Uint16Array(terrain.heights.length)
    terrain.heights.forEach((height, i) => (half[i] = THREE.DataUtils.toHalfFloat(height)))
    const heightmap = new THREE.DataTexture(half, terrain.columns, terrain.rows, THREE.RedFormat, THREE.HalfFloatType)
    heightmap.minFilter = heightmap.magFilter = THREE.LinearFilter
    heightmap.needsUpdate = true
    const material = waterMaterial(heightmap, new THREE.Vector4(bounds.minX, bounds.minZ, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ))
    const add = (geometry: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.receiveShadow = true
      this.scene.add(mesh)
    }
    add(new THREE.PlaneGeometry(1500, 3800).rotateX(-Math.PI / 2).translate(-700, 0, 0))
    for (const { at, radius, level } of lakes) add(new THREE.CircleGeometry(1.13, 48).rotateX(-Math.PI / 2).scale(radius[0], 1, radius[1]).translate(at[0], level, at[1]))

    // A river is a ribbon that follows its own falling level.
    const ribbon = (path: Point[], halfWidth: number, levelAt: (fraction: number) => number) => {
      const curve = path === river.path ? new THREE.CatmullRomCurve3(path.map(([x, z]) => new THREE.Vector3(x, 0, z))) : null
      const steps = 160
      const vertices: number[] = []
      const indices: number[] = []
      const reach = halfWidth + 4
      const pointAt = (t: number): THREE.Vector3 => {
        if (curve) return curve.getPoint(t)
        const i = Math.min(path.length - 2, Math.floor(t * (path.length - 1)))
        const u = t * (path.length - 1) - i
        return new THREE.Vector3(path[i][0] + (path[i + 1][0] - path[i][0]) * u, 0, path[i][1] + (path[i + 1][1] - path[i][1]) * u)
      }
      for (let i = 0; i <= steps; i++) {
        const point = pointAt(i / steps)
        const tangent = pointAt(Math.min(1, (i + 2) / steps)).sub(pointAt(Math.max(0, (i - 2) / steps))).normalize()
        const level = Math.max(0.02, levelAt(i / steps))
        vertices.push(point.x - tangent.z * reach, level, point.z + tangent.x * reach, point.x + tangent.z * reach, level, point.z - tangent.x * reach)
        if (i < steps) indices.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      add(geometry)
    }
    ribbon(river.path, river.halfWidth, (t) => terrain.riverLevel(t))
    streams.forEach(({ path, halfWidth }, i) => ribbon(path, halfWidth, (t) => terrain.streamLevel(i, t * (path.length - 1)) + 0.01))
  }

  private place(place: PlaceData): void {
    const source = this.assets.env.get(place.asset)
    if (!source) throw new Error(`Unknown asset "${place.asset}"`)
    const [x, z] = place.at
    const yaw = radians(place.yaw ?? 0)
    let y = place.y ?? this.terrain.height(x, z)
    if (place.deck) {
      const [dx, dz] = [Math.sin(yaw) * (place.deck + 0.5), Math.cos(yaw) * (place.deck + 0.5)]
      y = Math.max(this.terrain.height(x + dx, z + dz), this.terrain.height(x - dx, z - dz)) - 0.05
    }
    const object = source.clone()
    object.position.set(x, y, z)
    object.rotation.y = yaw
    this.scene.add(object)
    if (place.asset === 'mill_wheel') this.turning.push({ object, axis: 'x', rate: 0.5 })
    if (place.asset === 'windmill') {
      const sails = this.assets.env.get('windmill_sails')!.clone()
      sails.position.set(0, 9.3, 3.15)
      object.add(sails)
      this.turning.push({ object: sails, axis: 'z', rate: 0.42 })
    }
    object.updateMatrixWorld()
    // A house stays where it was put. There are thousands, so do not ask each one every frame.
    if (!place.bob && place.asset !== 'mill_wheel' && place.asset !== 'windmill') object.updateMatrixWorld = () => {}
    const size = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3())
    this.placed.push({ object, reach: Math.min(620, 70 + Math.max(size.x, size.y, size.z) * 42) })
    object.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.layers.enable(ROOFS)
      if (node.material.name === 'Window') this.windows.add(node.material)
      // Three houses in four have a fire in. The same ones every night.
      if (node.material.name === 'MI_WindowGlass' && hash(Math.round(x), Math.round(z)) < 0.75) {
        const pane = this.panes.get(node.material) ?? node.material.clone()
        this.panes.set(node.material, pane)
        node.material = pane
      }
    })
    const cell = `${Math.floor(x / 16)}:${Math.floor(z / 16)}`
    if (place.asset !== 'castle') this.occupied.set(cell, [...(this.occupied.get(cell) ?? []), place.at])
    this.physics.addBoxes(this.assets.colliders[place.asset] ?? [], x, y, z, yaw)
    if (place.bob) this.bobbing.push({ object, y, phase: x * 0.7 + z })
    if (place.fire) this.fires.push(new THREE.Vector3(x, y + 0.25, z))
    if (place.fire) this.flames.push({ at: new THREE.Vector3(x, y + 1, z), power: 26, reach: 14, nightOnly: false })
    if (place.light) this.flames.push({ at: new THREE.Vector3(x, y + 19, z), power: 260, reach: 70, nightOnly: false })
    if (place.asset === 'evenlight_fire') this.flames.push({ at: new THREE.Vector3(x, y + 4.6, z), power: 150, reach: 48, nightOnly: false })
    if (place.asset === 'seed_lantern') this.flames.push({ at: new THREE.Vector3(x + Math.cos(yaw) * 0.76, y + 2.3, z - Math.sin(yaw) * 0.76), power: 15, reach: 13, nightOnly: true })
    if (place.asset === 'great_furnace') this.flames.push({ at: new THREE.Vector3(x + Math.sin(yaw) * 6, y + 2, z + Math.cos(yaw) * 6), power: 60, reach: 22, nightOnly: false })
    // Built facing +Z: the lit lamp hangs in front of the door, or on the front arm.
    const front = (out: number, side: number, up: number) => new THREE.Vector3(x + Math.sin(yaw) * out + Math.cos(yaw) * side, y + up, z + Math.cos(yaw) * out - Math.sin(yaw) * side)
    if (place.asset === 'wick_house') this.flames.push({ at: front(3.1, -0.42, 2.5), power: 7, reach: 11, nightOnly: true })
    if (place.asset === 'lamp_tree') this.flames.push({ at: front(0.95, 0, 2.3), power: 7.5, reach: 12, nightOnly: true })
    if (place.asset === 'lamp_post') this.flames.push({ at: new THREE.Vector3(x + Math.cos(yaw) * 0.6, y + 2, z - Math.sin(yaw) * 0.6), power: 16, reach: 13, nightOnly: true })
  }

  /** Put up whatever finished quests have added to the world. Safe to call as often as you like. */
  follow(finished: (questId: string) => boolean): void {
    const ready = this.promised.filter((place) => finished(place.after!))
    if (!ready.length) return
    this.promised = this.promised.filter((place) => !ready.includes(place))
    ready.forEach((place) => this.place(place))
    this.physics.refresh()
    this.lastSweep = -1
  }

  /** Put up something extra for a while, such as a dungeon. Returns what takes it down again. */
  raise(pieces: Array<{ asset: string; at: Point; yaw: number; y?: number }>, torches: Array<{ at: Point; yaw: number }>): () => void {
    const batches = new Map<string, THREE.Matrix4[]>()
    const solids: Solid[] = []
    const matrix = ({ at, yaw, y = 0 }: { at: Point; yaw: number; y?: number }) => new THREE.Matrix4().makeRotationY(radians(yaw)).setPosition(at[0], y, at[1])
    for (const piece of [...pieces, ...torches.map((torch) => ({ ...torch, asset: 'wall_torch', y: 0 }))]) {
      batches.set(piece.asset, [...(batches.get(piece.asset) ?? []), matrix(piece)])
      solids.push(...this.physics.addBoxes(this.assets.colliders[piece.asset] ?? [], piece.at[0], piece.y ?? 0, piece.at[1], radians(piece.yaw)))
    }
    const meshes = [...batches].flatMap(([asset, matrices]) => this.instance(asset, matrices, true, false))
    const flames = torches.map(({ at, yaw }) => ({ at: new THREE.Vector3(at[0] + Math.sin(radians(yaw)) * 0.4, 2.1, at[1] + Math.cos(radians(yaw)) * 0.4), power: 9, reach: 13, nightOnly: false }))
    this.flames.push(...flames)
    this.physics.refresh()
    this.lastSweep = -1
    return () => {
      meshes.forEach((mesh) => {
        mesh.removeFromParent()
        mesh.dispose()
      })
      this.physics.remove(solids)
      flames.forEach((flame) => this.flames.splice(this.flames.indexOf(flame), 1))
      this.physics.refresh()
      this.lastSweep = -1
    }
  }

  /** Light some flames for a while. Returns what puts them out. */
  kindle(flames: WorldView['flames']): () => void {
    this.flames.push(...flames)
    this.lastSweep = -1
    return () => {
      flames.forEach((flame) => this.flames.splice(this.flames.indexOf(flame), 1))
      this.lastSweep = -1
    }
  }

  /** How far plants are drawn, as a fraction of the usual. */
  reach = 1

  /** Every fence panel on the map, instanced by neighbourhood. */
  private fences(lines: Point[][]): void {
    const batches = new Map<string, THREE.Matrix4[]>()
    const up = new THREE.Vector3(0, 1, 0)
    for (const line of lines) {
      for (let i = 0; i < line.length - 1; i++) {
        const [a, b] = [line[i], line[i + 1]]
        const count = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)
        const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count
          const [x, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
          const y = this.terrain.height(x, z)
          this.physics.addBoxes(this.assets.colliders.fence ?? [], x, y, z, yaw)
          const key = `${Math.floor(x / 120)}:${Math.floor(z / 120)}`
          const list = batches.get(key) ?? []
          batches.set(key, list)
          list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1)))
        }
      }
    }
    for (const matrices of batches.values()) this.instance('fence', matrices, true, false)
  }

  private readonly trunks = new Map<THREE.BufferGeometry, THREE.BufferGeometry>()

  /** A tree without its twigs, for far off, where the leaves hide them. */
  private boughs(whole: THREE.BufferGeometry): THREE.BufferGeometry {
    let bare = this.trunks.get(whole)
    if (!bare) {
      bare = new THREE.BufferGeometry()
      for (const [name, attribute] of Object.entries(whole.attributes)) bare.setAttribute(name, attribute)
      bare.setIndex(largeParts(whole, 20))
      this.trunks.set(whole, bare)
    }
    return bare
  }

  private instance(asset: string, matrices: THREE.Matrix4[], shadow: boolean, tree: boolean): THREE.InstancedMesh[] {
    const meshes: THREE.InstancedMesh[] = []
    this.assets.env.get(asset)!.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      const source = node.material as THREE.MeshStandardMaterial
      const leafy = source.alphaTest > 0 || source.transparent
      let material: THREE.Material = source
      if (leafy || tree || SWAYING.has(asset)) {
        const key = `${source.uuid}:${tree}`
        material = this.leaves.get(key) ?? foliage(source, tree ? 0.008 : 0.06, tree)
        this.leaves.set(key, material)
      }
      const mesh = new THREE.InstancedMesh(node.geometry, material, matrices.length)
      if (tree && !leafy) mesh.userData = { near: node.geometry, far: this.boughs(node.geometry) }
      matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
      mesh.castShadow = shadow
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      node.geometry.computeBoundingSphere()
      mesh.userData.size = node.geometry.boundingSphere!.radius
      this.scene.add(mesh)
      meshes.push(mesh)
    })
    return meshes
  }

  /** Fill every chunk around a point at once, before the player can see. */
  settle(focus: THREE.Vector3): void {
    while (this.stream(focus)) { /* one chunk at a time */ }
    this.sweep(focus)
    this.physics.refresh()
  }

  /** Plant the nearest missing chunk and clear those left behind. True if anything was planted. */
  private stream(focus: THREE.Vector3): boolean {
    const { bounds } = this.terrain.layout
    if (focus.x > bounds.maxX + 100) return false
    for (const layer of this.layers) {
      const size = layer.spacing * CELLS
      const [cx, cz] = [Math.floor((focus.x - bounds.minX) / size), Math.floor((focus.z - bounds.minZ) / size)]
      const away = (x: number, z: number) => Math.hypot(bounds.minX + (x + 0.5) * size - focus.x, bounds.minZ + (z + 0.5) * size - focus.z)
      for (const [key, chunk] of layer.live) {
        const [x, z] = key.split(':').map(Number)
        if (away(x, z) < layer.reach * this.reach + size) continue
        for (const mesh of chunk.meshes) {
          mesh.removeFromParent()
          mesh.dispose()
        }
        this.physics.remove(chunk.solids)
        layer.live.delete(key)
      }
      let best: [number, number] | null = null
      let nearest = layer.reach * this.reach
      const span = Math.ceil((layer.reach * this.reach) / size)
      for (let x = Math.max(0, cx - span); x <= cx + span; x++) {
        for (let z = Math.max(0, cz - span); z <= cz + span; z++) {
          const gap = away(x, z)
          if (gap < nearest && !layer.live.has(`${x}:${z}`)) [best, nearest] = [[x, z], gap]
        }
      }
      if (best) {
        layer.live.set(best.join(':'), this.plant(layer, ...best))
        return true
      }
    }
    return false
  }

  /** Scatter one chunk of plants on a jittered grid. The same chunk always grows the same way. */
  private plant(layer: Layer, cx: number, cz: number): { meshes: THREE.InstancedMesh[]; solids: Solid[] } {
    const { terrain } = this
    const { bounds, greens = [] } = terrain.layout
    const { rules, spacing, seed } = layer
    const batches = new Map<PlantRule, THREE.Matrix4[]>()
    const solids: Solid[] = []
    const [turn, up, scale, position] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3()]
    for (let gz = cz * CELLS; gz < (cz + 1) * CELLS; gz++) {
      for (let gx = cx * CELLS; gx < (cx + 1) * CELLS; gx++) {
        const roll = (n: number) => hash(gx * 7 + n * 131 + seed, gz * 13 + n * 17)
        const x = bounds.minX + (gx + 0.1 + roll(1) * 0.8) * spacing
        const z = bounds.minZ + (gz + 0.1 + roll(2) * 0.8) * spacing
        if (x > bounds.maxX || z > bounds.maxZ) continue
        const height = terrain.height(x, z)
        if (height < (layer.wet ? 0.3 : 1.2) || terrain.slope(x, z) > 0.75) continue
        const bank = height - terrain.waterLevel(x, z)
        if (bank < (layer.wet ? -0.35 : 0.25)) continue
        // A village green is grazed and walked over: grass, but no stones or bushes.
        if (greens.some(({ at, radius }) => Math.hypot((x - at[0]) / radius[0], (z - at[1]) / radius[1]) < 1.2)) continue
        const cover = terrain.coverAt(x, z)
        if (cover.dirt > 0.25 || cover.sand > 0.4 || this.isBuilt(x, z, layer.gap)) continue
        const crop = cover.field > 0.5 ? terrain.fieldAt(x, z) : null
        if ((crop !== null) !== (rules === CROPS)) continue
        const site: Site = { ...cover, x, z, height, bank, share: terrain.biomes(x, z), crop }
        let pick = roll(3)
        const rule = rules.find((entry) => (pick -= entry.chance(site)) < 0)
        if (!rule) continue
        const size = rule.size[0] + (rule.size[1] - rule.size[0]) * roll(4)
        const matrix = new THREE.Matrix4().compose(
          position.set(x, height - 0.05, z),
          turn.setFromAxisAngle(up, roll(5) * Math.PI * 2),
          scale.set(size, size * (0.9 + roll(6) * 0.2), size),
        )
        const batch = batches.get(rule)
        if (batch) batch.push(matrix)
        else batches.set(rule, [matrix])
        if (rule.trunk) solids.push(this.physics.addPost(x, height, z, rule.trunk * size * 0.8))
      }
    }
    return { meshes: [...batches].flatMap(([rule, matrices]) => this.instance(rule.asset, matrices, Boolean(rule.shadow), Boolean(rule.trunk))), solids }
  }

  private isBuilt(x: number, z: number, gap: number): boolean {
    for (let cx = Math.floor((x - gap) / 16); cx <= Math.floor((x + gap) / 16); cx++) {
      for (let cz = Math.floor((z - gap) / 16); cz <= Math.floor((z + gap) / 16); cz++) {
        if (this.occupied.get(`${cx}:${cz}`)?.some((at) => Math.abs(at[0] - x) < gap && Math.abs(at[1] - z) < gap)) return true
      }
    }
    return false
  }

  /** Hide what is too far to matter, draw the rest as plainly as its distance allows, and hand the few lights to the nearest flames. */
  private sweep(focus: THREE.Vector3): void {
    const drawn = (mesh: THREE.Mesh, middle: THREE.Vector3, radius: number, limit: number) => {
      const { near, far } = mesh.userData as { near?: THREE.BufferGeometry; far?: THREE.BufferGeometry }
      if (near && far) mesh.geometry = Math.hypot(middle.x - focus.x, middle.z - focus.z) - radius > limit ? far : near
    }
    for (const mesh of this.land) drawn(mesh, mesh.geometry.boundingSphere!.center, mesh.geometry.boundingSphere!.radius, FAR_LAND)
    for (const { meshes } of this.layers[0].live.values()) for (const mesh of meshes) drawn(mesh, mesh.boundingSphere!.center, mesh.boundingSphere!.radius, FAR_TREES * Math.min(1, this.reach))
    for (const { meshes } of this.layers[1].live.values()) {
      for (const mesh of meshes) {
        const { center, radius } = mesh.boundingSphere!
        mesh.visible = Math.hypot(center.x - focus.x, center.z - focus.z) - radius < mesh.userData.size * SPECK * this.reach
      }
    }
    for (const { object, reach } of this.placed) {
      // What is out of sight is taken out altogether: thousands of hidden things still cost time to walk past.
      const near = Math.hypot(object.position.x - focus.x, object.position.z - focus.z) < reach
      if (near !== (object.parent !== null)) near ? this.scene.add(object) : object.removeFromParent()
    }
    this.flames.sort((a, b) => a.at.distanceToSquared(focus) / a.reach - b.at.distanceToSquared(focus) / b.reach)
    this.lights.forEach((light, i) => {
      light.position.copy(this.flames[i].at)
      light.distance = this.flames[i].reach
    })
  }

  private buildGrass(): THREE.InstancedMesh {
    const blades: number[] = []
    const count = 11
    for (let i = 0; i < count; i++) {
      const [angle, away] = [hash(i, 1) * 6.28, Math.sqrt(hash(i, 2)) * 0.30]
      const [x, z] = [Math.cos(angle) * away, Math.sin(angle) * away]
      const facing = hash(i, 3) * 6.28
      const height = 0.55 + hash(i, 4) * 0.45
      const bend = 0.10 + hash(i, 5) * 0.34
      const lean = hash(i, 6) * 6.28
      const [wx, wz] = [Math.cos(facing) * 0.0105, Math.sin(facing) * 0.0105]
      // Two lengths and a point, bending further towards the tip.
      const at = (t: number, side: number) => [x + Math.cos(lean) * bend * t * t + wx * side * (1 - t * 0.55), height * t * (1 - bend * 0.25 * t), z + Math.sin(lean) * bend * t * t + wz * side * (1 - t * 0.55)]
      blades.push(...at(0, -1), ...at(0, 1), ...at(0.5, 1), ...at(0, -1), ...at(0.5, 1), ...at(0.5, -1), ...at(0.5, -1), ...at(0.5, 1), ...at(1, 0))
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3))
    geometry.computeVertexNormals()
    const mesh = new THREE.InstancedMesh(geometry, grassMaterial(), GRASS)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    mesh.setColorAt(0, new THREE.Color())
    this.scene.add(mesh)
    return mesh
  }

  /** Grass exists only around the player; refill it when they change cell. */
  private refillGrass(focus: THREE.Vector3): void {
    const cell = 6
    const thick = this.reach < 0.6 ? 0.6 : 1
    const [cx, cz] = [Math.floor(focus.x / cell), Math.floor(focus.z / cell)]
    if (this.grassCell.x === cx && this.grassCell.y === cz) return
    this.grassCell.set(cx, cz)
    const [spacing, reach] = [0.36, 39]
    const [matrix, color, turn, up, scale, position] = [new THREE.Matrix4(), new THREE.Color(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3()]
    let count = 0
    const from = Math.floor((focus.x - reach) / spacing)
    const fromZ = Math.floor((focus.z - reach) / spacing)
    const span = Math.ceil((reach * 2) / spacing)
    for (let iz = fromZ; iz < fromZ + span; iz++) {
      for (let ix = from; ix < from + span; ix++) {
        if (count >= this.grass.count && count >= GRASS) break
        const x = (ix + hash(ix, iz)) * spacing
        const z = (iz + hash(iz, ix + 9)) * spacing
        const away = Math.hypot(x - focus.x, z - focus.z)
        if (away > reach || (thick < 1 && hash(ix + 19, iz + 4) > thick) || (away > 20 && hash(ix + 3, iz) > 0.55)) continue
        const cover = this.lawn(x, z)
        if (hash(ix + 71, iz) > cover) continue
        const { heath, steppe } = this.terrain.coverAt(x, z)
        const size = (0.24 + hash(ix, iz + 5) * 0.30 + (noise(x * 0.09, z * 0.09) + 1) * 0.10) * (1 + steppe * 0.75)
        matrix.compose(position.set(x, this.terrain.height(x, z) - 0.02, z), turn.setFromAxisAngle(up, hash(ix, iz + 2) * 6.28), scale.set(size * 1.7, size, size * 1.7))
        this.grass.setMatrixAt(count, matrix)
        const dry = noise(x * 0.045, z * 0.045) * 0.5 + 0.5
        const own = 0.78 + hash(ix + 5, iz + 5) * 0.44
        color.setRGB((0.105 + dry * 0.115) * own, (0.150 + dry * 0.045) * own, (0.038 + dry * 0.030) * own)
        if (heath > 0.1) color.lerp(MOOR_GRASS, heath * 0.8)
        if (steppe > 0.1) color.lerp(GOLD_GRASS, steppe * 0.85)
        this.grass.setColorAt(count++, color)
      }
    }
    this.grass.count = count
    this.grass.instanceMatrix.needsUpdate = true
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true
  }

  /** Chance of a tuft at a point, cached on a 2 m grid. */
  private readonly lawnCache = new Map<number, number>()
  private lawn(x: number, z: number): number {
    const key = Math.round(x / 2) * 4096 + Math.round(z / 2)
    let chance = this.lawnCache.get(key)
    if (chance === undefined) {
      const mix = this.terrain.coverAt(x, z)
      const height = this.terrain.height(x, z)
      chance = height < 1 || this.terrain.waterLevel(x, z) > height - 0.2 ? 0 : (1 - mix.dirt * 1.6) * (1 - mix.sand * 1.4) * (1 - mix.rock * 1.5) * (1 - mix.forest * 0.72) * (1 - mix.field) * (1 - mix.snow) * (1 - Math.min(1, mix.ash * 1.12))
      this.lawnCache.set(key, chance)
    }
    return chance
  }

  /** `night` runs from 0 at noon to 1 after dark. */
  update(time: number, focus: THREE.Vector3, night: number): void {
    if (this.stream(focus)) this.physics.refresh()
    if (time - this.lastSweep > 0.4 || time < this.lastSweep) {
      this.lastSweep = time
      this.sweep(focus)
    }
    this.refillGrass(focus)
    for (const { object, y, phase } of this.bobbing) {
      object.position.y = y + Math.sin(time * 0.9 + phase) * 0.09
      object.rotation.z = Math.sin(time * 0.7 + phase) * 0.022
    }
    for (const { object, axis, rate } of this.turning) object.rotation[axis] = time * rate
    this.lights.forEach((light, i) => {
      const { power, nightOnly } = this.flames[i]
      light.intensity = power * (nightOnly ? night : 0.6 + night * 0.8) * (0.85 + 0.15 * Math.sin(time * 11 + i * 5) * Math.sin(time * 7.3 + i))
    })
    for (const material of this.windows) material.emissive.setRGB(night * 1.3, night * 0.62, night * 0.18)
    // By day you see through the glass. By night it hides the empty room and holds the firelight.
    for (const [clear, pane] of this.panes) {
      pane.opacity = THREE.MathUtils.lerp(clear.opacity, 0.88, night)
      pane.emissive.setRGB(night * 1.05, night * 0.50, night * 0.15)
    }
  }
}
