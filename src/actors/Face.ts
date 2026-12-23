import * as THREE from 'three'
import type { Look } from '../world/layout'

/** Shape keys that set one person apart from another. They are fixed when a person is made. */
const BUILD = ['wide', 'chin', 'nose', 'hook', 'gaunt', 'lips', 'ridge', 'apart'] as const
/** Shape keys that move while they live. */
const MOVES = ['blink', 'jaw', 'smile', 'purse', 'raise', 'frown'] as const
type Move = (typeof MOVES)[number]
export type Mood = 'plain' | 'warm' | 'grim' | 'fierce' | 'dead'
const MOODS: Record<Mood, Partial<Record<Move, number>>> = {
  plain: { smile: 0.08 },
  warm: { smile: 0.6, raise: 0.25 },
  grim: { frown: 0.55, purse: 0.15 },
  fierce: { frown: 1, jaw: 0.22 },
  dead: { blink: 0.86, jaw: 0.3 },
}
/** Linear colours, brown to grey. The first is what the model is painted with. */
const IRISES = [[0.085, 0.06, 0.038], [0.045, 0.026, 0.014], [0.1, 0.15, 0.2], [0.1, 0.13, 0.075], [0.15, 0.17, 0.18], [0.14, 0.09, 0.03]]
const MAX_TURN = 1.05
const MAX_NOD = 0.38

/** A number from what someone looks like, so that they have the same face every time you meet. */
export function faceSeed(look: Look): number {
  if (look.face !== undefined) return look.face
  let seed = 7
  for (const letter of JSON.stringify(look)) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) | 0
  return Math.abs(seed) || 1
}

/** How strongly each build key applies, -1..1. Seed 0 is the plain face, as modelled. */
export function faceBuild(seed: number): number[] {
  return BUILD.map((_, i) => {
    if (seed === 0) return 0
    const roll = Math.sin((seed % 100003) * 12.9898 + i * 78.233) * 43758.5453
    return THREE.MathUtils.clamp(((roll - Math.floor(roll)) * 2 - 1) * 1.25, -1, 1)
  })
}

/** One person's face: their own shape, and whatever it is doing. */
export class Face {
  mood: Mood = 'plain'
  talking = false
  /** What to look at, if anything. */
  gaze: THREE.Vector3 | null = null
  private readonly meshes: THREE.Mesh[] = []
  private readonly now: Record<Move, number> = { blink: 0, jaw: 0, smile: 0, purse: 0, raise: 0, frown: 0 }
  private readonly head: THREE.Object3D | null
  private blinkIn = Math.random() * 4
  private blinking = 0
  private syllable = 0
  private open = 0
  private round = 0
  private yaw = 0
  private nod = 0

  private constructor(private readonly root: THREE.Object3D, meshes: THREE.Mesh[], seed: number, private readonly human: boolean) {
    const build = faceBuild(seed)
    this.head = root.getObjectByName('Head') ?? null
    for (const mesh of meshes) this.settle(mesh, build, seed)
  }

  /** Null for bodies without a face of this kind. */
  static of(root: THREE.Object3D, look: Look): Face | null {
    const meshes: THREE.Mesh[] = []
    root.traverse((node) => {
      if (node instanceof THREE.Mesh && node.morphTargetDictionary) meshes.push(node)
    })
    return meshes.length ? new Face(root, meshes, faceSeed(look), look.body !== 'goblin' && look.body !== 'troll') : null
  }

  /** Work the build into the mesh, and keep only the shape keys that move. */
  private settle(mesh: THREE.Mesh, build: number[], seed: number): void {
    const names = mesh.morphTargetDictionary!
    const source = mesh.geometry as THREE.BufferGeometry
    const geometry = new THREE.BufferGeometry()
    geometry.setIndex(source.index)
    for (const name in source.attributes) geometry.setAttribute(name, source.attributes[name])
    geometry.morphTargetsRelative = true
    for (const kind of ['position', 'normal'] as const) {
      const morphs = source.morphAttributes[kind]
      if (!morphs) continue
      const values = (source.attributes[kind] as THREE.BufferAttribute).clone()
      const array = values.array as Float32Array
      BUILD.forEach((name, i) => {
        if (names[name] === undefined || build[i] === 0) return
        const shift = morphs[names[name]]
        for (let v = 0; v < values.count; v++) {
          array[v * 3] += shift.getX(v) * build[i]
          array[v * 3 + 1] += shift.getY(v) * build[i]
          array[v * 3 + 2] += shift.getZ(v) * build[i]
        }
      })
      geometry.setAttribute(kind, values)
      geometry.morphAttributes[kind] = MOVES.filter((name) => names[name] !== undefined).map((name) => morphs[names[name]])
    }
    if (this.human && (mesh.material as THREE.Material).name.startsWith('Eye')) this.dyeEyes(geometry, IRISES[seed % IRISES.length])
    mesh.geometry = geometry
    mesh.morphTargetDictionary = Object.fromEntries(MOVES.filter((name) => names[name] !== undefined).map((name, i) => [name, i]))
    mesh.morphTargetInfluences = Object.keys(mesh.morphTargetDictionary).map(() => 0)
    this.meshes.push(mesh)
  }

  private dyeEyes(geometry: THREE.BufferGeometry, iris: number[]): void {
    const colour = (geometry.attributes.color as THREE.BufferAttribute | undefined)?.clone()
    if (!colour) return
    for (let v = 0; v < colour.count; v++) if (Math.abs(colour.getX(v) - IRISES[0][0]) < 0.012) colour.setXYZ(v, iris[0], iris[1], iris[2])
    geometry.setAttribute('color', colour)
  }

  /** Call after the body is posed, as the head is turned on top of the pose. */
  update(delta: number): void {
    if ((this.blinkIn -= delta) < 0) {
      this.blinkIn = Math.random() < 0.15 ? 0.25 : 2 + Math.random() * 4
      this.blinking = 0.19
    }
    this.blinking = Math.max(0, this.blinking - delta)
    if (this.talking && (this.syllable -= delta) < 0) {
      // Words are runs of syllables, with a breath between.
      const breath = Math.random() < 0.13
      this.syllable = breath ? 0.22 + Math.random() * 0.2 : 0.075 + Math.random() * 0.1
      this.open = breath ? 0 : 0.18 + Math.random() * 0.62
      this.round = breath ? 0 : Math.max(0, Math.random() * 1.6 - 0.7)
    }
    const want: Partial<Record<Move, number>> = { ...MOODS[this.mood] }
    if (this.talking && this.mood !== 'dead') {
      want.jaw = this.open
      want.purse = this.round
      want.smile = (want.smile ?? 0) * 0.6
    }
    for (const move of MOVES) this.now[move] = THREE.MathUtils.damp(this.now[move], want[move] ?? 0, move === 'jaw' || move === 'purse' ? 24 : 7, delta)
    const lids = Math.max(this.now.blink, this.blinking > 0 && this.mood !== 'dead' ? Math.sin((this.blinking / 0.19) * Math.PI) : 0)
    for (const mesh of this.meshes) {
      for (const name in mesh.morphTargetDictionary) mesh.morphTargetInfluences![mesh.morphTargetDictionary[name]] = name === 'blink' ? lids : this.now[name as Move]
    }
    this.look(delta)
  }

  private look(delta: number): void {
    const { head } = this
    if (!head?.parent) return
    let [yaw, nod] = [0, 0]
    if (this.gaze && this.mood !== 'dead') {
      head.getWorldPosition(from)
      const forward = this.root.getWorldDirection(ahead)
      const turn = Math.atan2(this.gaze.x - from.x, this.gaze.z - from.z) - Math.atan2(forward.x, forward.z)
      yaw = Math.atan2(Math.sin(turn), Math.cos(turn))
      // Nobody can look behind them, so they do not try.
      if (Math.abs(yaw) > 1.9) yaw = 0
      else nod = Math.atan2(from.y - this.gaze.y, Math.hypot(this.gaze.x - from.x, this.gaze.z - from.z))
    }
    this.yaw = THREE.MathUtils.damp(this.yaw, THREE.MathUtils.clamp(yaw, -MAX_TURN, MAX_TURN), 5, delta)
    this.nod = THREE.MathUtils.damp(this.nod, THREE.MathUtils.clamp(nod, -MAX_NOD, MAX_NOD), 5, delta)
    if (Math.abs(this.yaw) + Math.abs(this.nod) < 0.004) return
    // Turn in the world, whatever way the neck's own axes run.
    this.root.getWorldDirection(ahead)
    side.set(ahead.z, 0, -ahead.x).normalize()
    turned.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).multiply(tilt.setFromAxisAngle(side, this.nod))
    head.parent.getWorldQuaternion(neck)
    head.quaternion.premultiply(neck).premultiply(turned).premultiply(neck.invert())
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.geometry.dispose()
  }
}

const [from, ahead, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const [turned, tilt, neck] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]
