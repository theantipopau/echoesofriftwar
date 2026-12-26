import * as THREE from 'three'
import type { Look } from '../world/layout'

/** Shape keys that set one person apart from another. They are fixed when a person is made. */
const BUILD = ['wide', 'chin', 'nose', 'hook', 'gaunt', 'lips', 'ridge', 'apart'] as const
/** Shape keys that move while they live. */
const MOVES = ['blink', 'jaw', 'smile', 'purse', 'raise', 'frown', 'grieve', 'stare', 'snarl', 'glance', 'lift'] as const
type Move = (typeof MOVES)[number]
export type Mood = 'plain' | 'warm' | 'merry' | 'grim' | 'fierce' | 'sad' | 'afraid' | 'pained' | 'awed' | 'weary' | 'dead'
const MOODS: Record<Mood, Partial<Record<Move, number>>> = {
  plain: { smile: 0.05 },
  warm: { smile: 0.6, raise: 0.25 },
  merry: { smile: 1, raise: 0.35, snarl: 0.3, blink: 0.2, jaw: 0.3 },
  grim: { frown: 0.55, purse: 0.15 },
  fierce: { frown: 1, jaw: 0.22, snarl: 0.75 },
  sad: { grieve: 0.9, blink: 0.2 },
  afraid: { grieve: 0.7, stare: 1, raise: 0.55, jaw: 0.2 },
  pained: { frown: 0.8, snarl: 1, grieve: 0.35, blink: 0.62, jaw: 0.3 },
  awed: { raise: 0.9, stare: 0.8, jaw: 0.26 },
  weary: { grieve: 0.3, blink: 0.3, jaw: 0.24 },
  dead: { blink: 0.86, jaw: 0.3 },
}
/** Linear colours, brown to grey. The first is what the model is painted with. */
const IRISES = [[0.085, 0.06, 0.038], [0.045, 0.026, 0.014], [0.1, 0.15, 0.2], [0.1, 0.13, 0.075], [0.15, 0.17, 0.18], [0.14, 0.09, 0.03]]
/** The middle of a man's head at rest, in metres: `CENTRE`, less how far `seat` lowers it, in `build_people.py`. */
const HEAD_HEIGHT = 1.679
const MAX_TURN = 1.05
const MAX_NOD = 0.38
/** Radians an eye rolls at the full strength of `glance` or `lift`. */
const EYE_ROLL = 0.3
/** Metres from the camera within which a face can be read. Beyond it, nothing moves but the head. */
const LEGIBLE = 11

/** A number from what someone looks like, so that they have the same face every time you meet. */
export function faceSeed(look: Look): number {
  if (look.face !== undefined) return look.face
  let seed = 7
  for (const letter of JSON.stringify(look)) seed = (Math.imul(seed, 31) + letter.charCodeAt(0)) | 0
  return Math.abs(seed) || 1
}

/** How old someone looks, 0..1: grey hair says so, and the rest is chance. */
export function faceAge(look: Look, seed: number): number {
  const { s, l } = new THREE.Color(look.hair).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace)
  const luck = Math.abs(Math.sin(seed * 4.898 + 1.7))
  if (s < 0.22 && l > 0.38) return 0.75 + 0.25 * luck
  return seed === 0 ? 0 : luck * luck * 0.5
}

/** How long since a man shaved, 0..1. Half of them have. */
export function faceStubble(look: Look, seed: number): number {
  if (look.body !== 'man' || seed === 0) return 0
  return Math.max(0, Math.sin(seed * 7.31 + 0.4))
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
  /** How wide the voice being heard would open the mouth, and how round, each 0..1. Null when there is only a guess. */
  voice: readonly [open: number, round: number] | null = null
  /** Looks somebody in the eye, but not without a break. */
  polite = false
  /** What to look at, if anything. */
  gaze: THREE.Vector3 | null = null
  private readonly meshes: THREE.Mesh[] = []
  private readonly plain: THREE.BufferGeometry[] = []
  private readonly mobile: THREE.BufferGeometry[] = []
  private near = true
  private readonly now = Object.fromEntries(MOVES.map((move) => [move, 0])) as Record<Move, number>
  private passing: { mood: Mood; left: number } | null = null
  private readonly dart = { left: 0, x: 0, y: 0 }
  private readonly head: THREE.Object3D | null
  private blinkIn = Math.random() * 4
  private blinking = 0
  private syllable = 0
  private open = 0
  private round = 0
  private yaw = 0
  private nod = 0

  private constructor(private readonly root: THREE.Object3D, meshes: THREE.Mesh[], look: Look, private readonly human: boolean) {
    const seed = faceSeed(look)
    const build = [...faceBuild(seed), human ? faceAge(look, seed) : 0]
    this.head = root.getObjectByName('Head') ?? null
    for (const mesh of meshes) this.settle(mesh, build, seed, faceStubble(look, seed), look.hair, look.scars ?? [])
  }

  /** Let something cross the face for a moment, whatever the mood. */
  show(mood: Mood, seconds: number): void {
    this.passing = { mood, left: seconds }
  }

  /**
   * Moving a face costs far more than drawing it, and across a street nobody can see it move.
   * Returns whether this one can be read from `metres` away.
   */
  read(metres: number): boolean {
    const near = metres < (this.near ? LEGIBLE + 1.5 : LEGIBLE)
    if (near !== this.near) this.meshes.forEach((mesh, i) => (mesh.geometry = near ? this.mobile[i] : this.plain[i]))
    return (this.near = near)
  }

  /** Null for bodies without a face of this kind. */
  static of(root: THREE.Object3D, look: Look): Face | null {
    const meshes: THREE.Mesh[] = []
    root.traverse((node) => {
      if (node instanceof THREE.Mesh && node.morphTargetDictionary) meshes.push(node)
    })
    return meshes.length ? new Face(root, meshes, look, look.body !== 'goblin' && look.body !== 'troll') : null
  }

  /** Work the build into the mesh, and keep only the shape keys that move. */
  private settle(mesh: THREE.Mesh, build: number[], seed: number, stubble: number, hair: string, scars: string[]): void {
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
      ;[...BUILD, 'old'].forEach((name, i) => {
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
    if (stubble > 0 && (mesh.material as THREE.Material).name.startsWith('Skin')) this.unshaven(geometry, stubble, hair)
    if (scars.length && (mesh.material as THREE.Material).name.startsWith('Skin')) this.scarred(geometry, scars)
    mesh.geometry = geometry
    mesh.morphTargetDictionary = Object.fromEntries(MOVES.filter((name) => names[name] !== undefined).map((name, i) => [name, i]))
    mesh.morphTargetInfluences = Object.keys(mesh.morphTargetDictionary).map(() => 0)
    this.meshes.push(mesh)
    this.mobile.push(geometry)
    const plain = new THREE.BufferGeometry()
    plain.setIndex(geometry.index)
    for (const name in geometry.attributes) plain.setAttribute(name, geometry.attributes[name])
    this.plain.push(plain)
  }

  /** Shade the jaw and lip with the colour of the hair. Measured from the middle of the head, as `beards` in `build_people.py` is. */
  private unshaven(geometry: THREE.BufferGeometry, amount: number, hair: string): void {
    const colour = (geometry.attributes.color as THREE.BufferAttribute | undefined)?.clone()
    if (!colour) return
    const { position } = geometry.attributes
    const tint = new THREE.Color(hair)
    const { smoothstep, lerp } = THREE.MathUtils
    for (let v = 0; v < colour.count; v++) {
      from.fromBufferAttribute(position as THREE.BufferAttribute, v)
      from.y -= HEAD_HEIGHT
      from.normalize()
      const round = Math.atan2(Math.abs(from.x), from.z)
      const top = -0.26 - 0.10 * Math.exp(-((round / 0.42) ** 2)) + smoothstep(round, 0.75, 1.25) * 0.34
      const lips = Math.exp(-((round / 0.26) ** 4) - ((from.y + 0.45) / 0.075) ** 2)
      const grown = amount * smoothstep(top - from.y, 0, 0.16) * (1 - smoothstep(round, 1.15, 1.45)) * smoothstep(from.y, -0.95, -0.8) * (1 - lips)
      if (grown <= 0) continue
      const grain = 0.82 + 0.36 * Math.abs((Math.sin(v * 12.9898) * 43758.5453) % 1) // short hairs, not a stain
      const shade = (skin: number, dark: number) => skin * lerp(1, Math.min(1, (0.34 + dark * 0.5) * grain), grown)
      colour.setXYZ(v, shade(colour.getX(v), tint.r), shade(colour.getY(v), tint.g + 0.08), shade(colour.getZ(v), tint.b + 0.18))
    }
    geometry.setAttribute('color', colour)
  }

  /** Old hurts, each with its own shape and side of the face, so that several can be read at once. */
  private scarred(geometry: THREE.BufferGeometry, scars: string[]): void {
    const colour = (geometry.attributes.color as THREE.BufferAttribute | undefined)?.clone()
    if (!colour) return
    const { smoothstep, lerp } = THREE.MathUtils
    for (let v = 0; v < colour.count; v++) {
      from.fromBufferAttribute(geometry.attributes.position as THREE.BufferAttribute, v)
      from.y -= HEAD_HEIGHT
      const { x, y, z } = from.normalize()
      if (z < 0) continue
      const rough = Math.abs((Math.sin(v * 12.9898) * 43758.5453) % 1)
      const blot = (cx: number, cy: number, size: number) => 1 - smoothstep(Math.hypot(x - cx, y - cy) + rough * 0.06, size * 0.55, size)
      const line = (x0: number, y0: number, x1: number, y1: number) => {
        const t = THREE.MathUtils.clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2), 0, 1)
        return 1 - smoothstep(Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)), 0.02, 0.055)
      }
      const shapes: Record<string, [number, number[]]> = {
        blade: [line(0.2, 0.34, 0.5, -0.34), [0.86, 0.42, 0.38]],
        fire: [blot(-0.62, -0.2, 0.42), [0.8, 0.42, 0.36]],
        frost: [Math.max(blot(0, -0.22, 0.2), blot(0.62, -0.12, 0.26)), [0.42, 0.34, 0.5]],
        roots: [Math.max(line(-0.42, -0.42, 0.05, -0.7), line(-0.5, -0.56, 0, -0.84), line(0.2, -0.5, 0.45, -0.66)), [0.75, 0.4, 0.34]],
        storm: [Math.max(line(-0.3, 0.5, -0.42, 0), line(-0.42, 0, -0.3, -0.3), line(-0.42, 0, -0.62, -0.25), line(-0.3, -0.3, -0.42, -0.55)), [0.62, 0.24, 0.22]],
      }
      for (const scar of scars) {
        const [much, [r, g, b]] = shapes[scar] ?? [0, [1, 1, 1]]
        if (much > 0) colour.setXYZ(v, colour.getX(v) * lerp(1, r, much), colour.getY(v) * lerp(1, g, much), colour.getZ(v) * lerp(1, b, much))
      }
    }
    geometry.setAttribute('color', colour)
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
    if (this.passing && (this.passing.left -= delta) <= 0) this.passing = null
    const mood = this.mood === 'dead' ? 'dead' : this.passing?.mood ?? this.mood
    if (!this.near) return this.look(delta)
    if (this.talking && (this.syllable -= delta) < 0) {
      // Words are runs of syllables, with a breath between.
      const breath = Math.random() < 0.13
      this.syllable = breath ? 0.22 + Math.random() * 0.2 : 0.075 + Math.random() * 0.1
      this.open = breath ? 0 : 0.18 + Math.random() * 0.62
      this.round = breath ? 0 : Math.max(0, Math.random() * 1.6 - 0.7)
    }
    const want: Partial<Record<Move, number>> = { ...MOODS[mood] }
    if (this.talking && mood !== 'dead') {
      want.jaw = this.voice ? this.voice[0] : this.open
      want.purse = this.voice ? this.voice[1] : this.round
      want.smile = (want.smile ?? 0) * 0.6
    }
    ;[want.glance, want.lift] = this.dartAbout(delta, mood)
    for (const move of MOVES) this.now[move] = THREE.MathUtils.damp(this.now[move], want[move] ?? 0, PACE[move] ?? (this.passing ? 16 : 7), delta)
    // A shape at nought costs nothing to draw, and a trace of one costs as much as the whole.
    for (const move of MOVES) if (Math.abs(this.now[move]) < 0.02 && !want[move]) this.now[move] = 0
    const lids = Math.max(this.now.blink, this.blinking > 0 && this.mood !== 'dead' ? Math.sin((this.blinking / 0.19) * Math.PI) : 0)
    for (const mesh of this.meshes) {
      for (const name in mesh.morphTargetDictionary) mesh.morphTargetInfluences![mesh.morphTargetDictionary[name]] = name === 'blink' ? lids : this.now[name as Move]
    }
    this.look(delta)
  }

  /** The eyes get there before the head does, and never keep still. */
  private dartAbout(delta: number, mood: Mood): [number, number] {
    if (mood === 'dead') return [0, 0]
    const { dart } = this
    if ((dart.left -= delta) < 0) {
      const away = this.gaze ? this.polite && Math.random() < 0.22 : Math.random() < 0.4
      dart.left = away ? 0.4 + Math.random() * 0.7 : 0.5 + Math.random() * (mood === 'afraid' ? 0.4 : 2)
      dart.x = (Math.random() - 0.5) * (away ? 1.7 : 0.22)
      dart.y = (Math.random() - 0.6) * (away ? 0.8 : 0.16)
      if (away && Math.random() < 0.4) this.blinkIn = 0
    }
    const { clamp } = THREE.MathUtils
    return [clamp((this.aimed.yaw - this.yaw) / EYE_ROLL + dart.x, -1, 1), clamp((this.nod - this.aimed.nod) / EYE_ROLL + dart.y, -1, 1)]
  }

  /** Where the gaze is, from straight ahead of the body. The head follows. */
  private readonly aimed = { yaw: 0, nod: 0 }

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
    Object.assign(this.aimed, { yaw, nod })
    // A small turn is left to the eyes.
    yaw = Math.sign(yaw) * Math.max(0, Math.abs(yaw) - 0.09)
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
    for (const geometry of [...this.mobile, ...this.plain]) geometry.dispose()
  }
}

/** How quickly each part answers, where it differs from the rest. */
const PACE: Partial<Record<Move, number>> = { jaw: 24, purse: 24, glance: 34, lift: 34 }
const [from, ahead, side] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
const [turned, tilt, neck] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()]
