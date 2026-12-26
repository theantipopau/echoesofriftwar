import * as THREE from 'three'
import type { Terrain } from '../world/terrain'

const POOL = 2400
const TRAIL = 18

interface Particle {
  life: number
  span: number
  drag: number
  gravity: number
  size: number
  grow: number
  alpha: number
  velocity: THREE.Vector3
}

interface BurstOptions {
  count: number
  color: [number, number, number]
  speed: [number, number]
  life: [number, number]
  size: number
  grow?: number
  drag?: number
  gravity?: number
  alpha?: number
  /** Direction the burst leans in, and how much. */
  lean?: THREE.Vector3
  up?: number
}

// Shapes and stuffs shared by every spell of a kind.
const DISC = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
const FLAT = 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const SHARD = new THREE.ConeGeometry(0.16, 1, 5).translate(0, 0.5, 0)
const ICE = new THREE.MeshStandardMaterial({ color: 0xa8dcf4, emissive: 0x2a6f96, emissiveIntensity: 0.7, roughness: 0.12, flatShading: true, transparent: true, opacity: 0.82 })
const ROD = new THREE.CylinderGeometry(1, 1, 1, 6)
const BARK = new THREE.MeshStandardMaterial({ color: 0x4c3a22, roughness: 1 })
/** One root, thick at the ground and hooked inward at the tip. */
const ROOT = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, -0.2, 0], [0.12, 0.35, 0.05], [0.02, 0.8, -0.06], [0.3, 1.2, 0.04], [0.55, 1.15, 0]].map((p) => new THREE.Vector3(...p))), 14, 0.075, 6)
{
  // A tube is one width all along, so pinch it towards the tip.
  const position = ROOT.getAttribute('position')
  const path = ROOT.parameters.path
  const [centre, point] = [new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < position.count; i++) {
    const along = Math.floor(i / 7) / 14
    path.getPointAt(along, centre)
    point.fromBufferAttribute(position, i).sub(centre).multiplyScalar(1 - along * 0.88).add(centre)
    position.setXYZ(i, point.x, point.y, point.z)
  }
  ROOT.computeVertexNormals()
}

const between = ([low, high]: [number, number]) => low + Math.random() * (high - low)

/** One pooled particle system, blade trails and ground telegraphs. */
export class Effects {
  private readonly particles: Particle[] = []
  private readonly position = new Float32Array(POOL * 3)
  private readonly color = new Float32Array(POOL * 4)
  private readonly size = new Float32Array(POOL)
  private readonly geometry = new THREE.BufferGeometry()
  private readonly material: THREE.ShaderMaterial
  private next = 0
  /** Things that live a while and then go: called each frame with their age, until they answer false. */
  private readonly passing: Array<{ age: number; tick: (age: number, delta: number) => boolean }> = []
  /** Always in the scene, so that lighting one never means building every shader again. */
  private readonly lights = [0, 1].map(() => new THREE.PointLight(0xffffff, 0, 14, 1.6))
  private lit = 0
  private readonly ward: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>

  constructor(private readonly scene: THREE.Scene, private readonly terrain: Terrain) {
    for (let i = 0; i < POOL; i++) this.particles.push({ life: 0, span: 1, drag: 0, gravity: 0, size: 0, grow: 0, alpha: 1, velocity: new THREE.Vector3() })
    const live = (array: Float32Array, width: number) => new THREE.BufferAttribute(array, width).setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', live(this.position, 3))
    this.geometry.setAttribute('aColor', live(this.color, 4))
    this.geometry.setAttribute('aSize', live(this.size, 1))
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // Premultiplied: glowing sparks (alpha 0) add, smoke and dust cover.
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uScale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aColor; attribute float aSize; varying vec4 vColor; uniform float uScale;
        void main() {
          vColor = aColor;
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * view;
          gl_PointSize = aSize * uScale / max(0.1, -view.z);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float mask = 1.0 - smoothstep(0.25, 1.0, d);
          if (mask * (vColor.a + dot(vColor.rgb, vec3(1.0))) < 0.004) discard;
          gl_FragColor = vColor * mask;
        }`,
    })
    const points = new THREE.Points(this.geometry, this.material)
    points.frustumCulled = false
    points.renderOrder = 5
    scene.add(points, ...this.lights)
    this.ward = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uShow: { value: 0 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 v = modelViewMatrix * vec4(position, 1.0); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
      fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uTime; uniform float uShow;
        void main() {
          float rim = pow(1.0 - abs(dot(vN, vV)), 2.6);
          float a = atan(vP.z, vP.x) * 6.0 / 3.14159;
          float row = vP.y * 5.0 + uTime * 0.12;
          vec2 cell = abs(fract(vec2(a + 0.5 * mod(floor(row), 2.0), row)) - 0.5);
          float mortar = smoothstep(0.42, 0.49, max(cell.x, cell.y));
          float pulse = 0.7 + 0.3 * sin(uTime * 2.0 + vP.y * 5.0);
          gl_FragColor = vec4(vec3(1.0, 0.66, 0.26) * (rim * 1.1 + mortar * 0.20 * pulse) * uShow, 1.0);
        }`,
    }))
    this.ward.scale.set(0.95, 1.2, 0.95)
    this.ward.visible = false
    scene.add(this.ward)
  }

  // --- Spells ----------------------------------------------------------------

  private pass(tick: (age: number, delta: number) => boolean): void {
    this.passing.push({ age: 0, tick })
  }

  /** A moment of coloured light on the world around. */
  private flash(at: THREE.Vector3, color: THREE.Color, strength: number, seconds: number): void {
    const light = this.lights[(this.lit = (this.lit + 1) % this.lights.length)]
    light.color.copy(color)
    light.position.copy(at)
    light.position.y += 0.6
    const turn = this.lit
    this.pass((age) => {
      if (light !== this.lights[turn]) return false
      light.intensity = Math.max(0, strength * (1 - age / seconds) ** 2)
      return age < seconds
    })
  }

  private tint(color: THREE.Color, strength: number): [number, number, number] {
    return [color.r * strength, color.g * strength, color.b * strength]
  }

  /** Motes drawn in to the hand before a spell. */
  gather(hand: () => THREE.Vector3, color: THREE.Color, seconds: number): void {
    const glow = this.tint(color, 2.2)
    this.flash(hand(), color.clone(), 10, seconds + 0.2)
    this.pass((age, delta) => {
      const at = hand()
      for (let n = Math.random() < delta * 90 ? 2 : 1; n > 0; n--) {
        const from = new THREE.Vector3().randomDirection().multiplyScalar(0.55)
        this.burst(at.clone().add(from), { count: 1, color: glow, speed: [0, 0.1], life: [0.14, 0.22], size: 0.06, drag: 0, alpha: 0, lean: from.multiplyScalar(-55) })
      }
      this.burst(at, { count: 1, color: this.tint(color, 0.7), speed: [0, 0.1], life: [0.05, 0.08], size: 0.3 + age * 0.6, alpha: 0 })
      return age < seconds
    })
  }

  /** A light that follows a point for as long as it flies. Call what it returns to put it out. */
  orb(at: THREE.Vector3, color: THREE.Color): () => void {
    const light = this.lights[(this.lit = (this.lit + 1) % this.lights.length)]
    let out = false
    this.pass(() => {
      light.color.copy(color)
      light.position.copy(at)
      light.intensity = out ? 0 : 22
      return !out
    })
    return () => (out = true)
  }

  /** The tail of something burning as it flies. */
  ember(at: THREE.Vector3, delta: number, color: [number, number, number] = [3.4, 1.25, 0.3]): void {
    this.burst(at, { count: 1, color: color.map((c) => c * 0.9) as [number, number, number], speed: [0, 0.2], life: [0.07, 0.1], size: 0.55, alpha: 0 })
    this.burst(at, { count: Math.ceil(delta * 200), color, speed: [0.1, 1.1], life: [0.12, 0.45], size: 0.17, grow: -0.25, alpha: 0, up: 0.6 })
    if (Math.random() < 0.4) this.burst(at, { count: 1, color: [0.12, 0.11, 0.10], speed: [0.1, 0.4], life: [0.5, 1], size: 0.3, grow: 0.6, alpha: 0.22, up: 0.5 })
  }

  blast(at: THREE.Vector3): void {
    this.flash(at, new THREE.Color(1, 0.5, 0.16), 60, 0.4)
    this.burst(at, { count: 1, color: [3, 1.5, 0.5], speed: [0, 0.1], life: [0.09, 0.12], size: 1.7, grow: 9, alpha: 0 })
    this.burst(at, { count: 38, color: [3, 0.95, 0.2], speed: [1, 5], life: [0.2, 0.6], size: 0.42, grow: -0.3, drag: 4, up: 1.4, alpha: 0 })
    this.burst(at, { count: 26, color: [3.4, 1.5, 0.4], speed: [3, 9], life: [0.3, 0.9], size: 0.055, gravity: -11, drag: 1, up: 2, alpha: 0 })
    this.burst(at, { count: 9, color: [0.10, 0.09, 0.085], speed: [0.4, 1.6], life: [0.9, 1.9], size: 0.7, grow: 0.9, drag: 2, up: 1.4, alpha: 0.32 })
    this.scorch(at, 1.3)
  }

  /** A burnt patch that fades. */
  private scorch(at: THREE.Vector3, radius: number): void {
    const floor = this.terrain.height(at.x, at.z)
    if (at.y - floor > 2.5) return
    const mark = new THREE.Mesh(DISC, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      uniforms: { uAge: { value: 0 } },
      vertexShader: FLAT,
      fragmentShader: 'varying vec2 vAt; uniform float uAge; void main() { float r = length(vAt); float a = atan(vAt.y, vAt.x); float edge = 0.72 + 0.12 * sin(a * 5.0) + 0.09 * sin(a * 11.0 + 1.0); float ink = (1.0 - smoothstep(edge * 0.4, edge, r)) * 0.7 * (1.0 - uAge); float hot = (1.0 - smoothstep(0.0, 0.5, abs(r - edge * 0.55) * 4.0)) * max(0.0, 1.0 - uAge * 6.0); gl_FragColor = vec4(vec3(0.02, 0.016, 0.012) + vec3(2.0, 0.5, 0.08) * hot, ink); }',
    }))
    this.lay(mark, at, radius)
    this.pass((age) => {
      mark.material.uniforms.uAge.value = Math.min(1, age / 7)
      return this.keep(mark, age < 7)
    })
  }

  /** Put something flat on the ground, along its slope. */
  private lay(mesh: THREE.Mesh, at: THREE.Vector3, radius: number): void {
    const height = (x: number, z: number) => this.terrain.height(x, z)
    mesh.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, new THREE.Vector3(height(at.x - 1, at.z) - height(at.x + 1, at.z), 2, height(at.x, at.z - 1) - height(at.x, at.z + 1)).normalize())
    mesh.position.set(at.x, height(at.x, at.z) + 0.06, at.z)
    mesh.scale.setScalar(radius)
    this.scene.add(mesh)
  }

  private keep(mesh: THREE.Mesh, still: boolean): boolean {
    if (!still) {
      mesh.removeFromParent()
      ;(mesh.material as THREE.Material).dispose()
    }
    return still
  }

  /** A circle that draws itself on the ground round a spell. */
  ring(at: THREE.Vector3, color: THREE.Color, radius: number, seconds: number): void {
    this.flash(at, color, 18, seconds)
    const mark = new THREE.Mesh(DISC, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { uAge: { value: 0 }, uColor: { value: color.clone() } },
      vertexShader: FLAT,
      fragmentShader: `varying vec2 vAt; uniform float uAge; uniform vec3 uColor;
        float line(float r, float at, float wide) { return 1.0 - smoothstep(0.0, wide, abs(r - at)); }
        void main() {
          float r = length(vAt), a = atan(vAt.y, vAt.x) + uAge * 0.8;
          float grow = 1.0 - pow(1.0 - min(1.0, uAge * 3.0), 3.0);
          r /= max(0.05, grow);
          float turn = fract(a / 6.28318 + 0.5);
          float drawn = step(turn, uAge * 4.0);
          float ticks = step(0.5, fract(a * 24.0 / 6.28318)) * step(0.80, r) * step(r, 0.86);
          float petal = line(r, 0.50 + 0.17 * abs(sin(a * 3.0)), 0.022);
          float glow = line(r, 0.94, 0.03) * drawn + line(r, 0.74, 0.016) + ticks * 0.6 + petal * 0.8 + (1.0 - smoothstep(0.0, 1.0, r)) * 0.14;
          gl_FragColor = vec4(uColor * glow * 1.9 * (1.0 - smoothstep(0.55, 1.0, uAge)) * step(r, 1.0), 1.0);
        }`,
    }))
    this.lay(mark, at, radius)
    this.pass((age) => {
      mark.material.uniforms.uAge.value = age / seconds
      return this.keep(mark, age < seconds)
    })
  }

  /** A breath of ice along a line, with shards standing where it passed. */
  frost(from: THREE.Vector3, way: THREE.Vector3, reach: number): void {
    this.flash(from.clone().addScaledVector(way, 2), new THREE.Color(0.5, 0.8, 1), 34, 0.6)
    const spread = (wide: number) => way.clone().applyAxisAngle(THREE.Object3D.DEFAULT_UP, (Math.random() - 0.5) * wide)
    this.pass((age) => {
      for (let n = 0; n < 5; n++) {
        this.burst(from, { count: 1, color: [0.42, 0.62, 0.78], speed: [0, 0.5], life: [0.35, 0.65], size: 0.34, grow: 1.7, drag: 1.6, alpha: 0.20, lean: spread(1.1).multiplyScalar(48) })
        this.burst(from, { count: 2, color: [1.2, 2, 2.8], speed: [0.1, 0.6], life: [0.3, 0.8], size: 0.05, drag: 1.2, gravity: -2, alpha: 0, lean: spread(1.25).multiplyScalar(40) })
      }
      return age < 0.28
    })
    for (let i = 0; i < 15; i++) {
      const gap = 1.3 + (i / 15) * (reach - 1.6)
      const at = from.clone().addScaledVector(spread(1.1), gap)
      const shard = new THREE.Mesh(SHARD, ICE)
      shard.position.set(at.x, this.terrain.height(at.x, at.z) - 0.05, at.z)
      shard.rotation.set((Math.random() - 0.5) * 0.7, Math.random() * 6, (Math.random() - 0.5) * 0.7)
      const size = 0.35 + Math.random() * 0.5
      const born = gap * 0.035
      shard.visible = false
      this.scene.add(shard)
      this.pass((age) => {
        const up = Math.min(1, Math.max(0, age - born) * 9) * Math.min(1, Math.max(0, 2.6 - age) * 2.5)
        shard.visible = up > 0
        shard.scale.set(size * 0.8, size * up * 1.5, size * 0.8)
        if (age > 2.6) shard.removeFromParent()
        return age <= 2.6
      })
    }
  }

  /** Roots that rise, clutch and sink. */
  roots(at: THREE.Vector3, radius: number, seconds: number): void {
    for (let i = 0; i < 20; i++) {
      const angle = i * 2.4
      const gap = radius * Math.sqrt((i + 0.6) / 20)
      const [x, z] = [at.x + Math.cos(angle) * gap, at.z + Math.sin(angle) * gap]
      const root = new THREE.Mesh(ROOT, BARK)
      root.castShadow = true
      root.position.set(x, this.terrain.height(x, z) - 0.05, z)
      root.rotation.y = -angle + Math.PI
      const size = 0.7 + Math.random() * 0.7
      const born = gap * 0.05
      this.scene.add(root)
      this.burst(root.position, { count: 3, color: [0.20, 0.15, 0.09], speed: [0.5, 1.6], life: [0.4, 0.8], size: 0.2, grow: 0.6, gravity: -6, up: 2, alpha: 0.5 })
      this.pass((age) => {
        const up = Math.min(1, Math.max(0, age - born) * 5) * Math.min(1, Math.max(0, seconds + 0.4 - age) * 2.5)
        root.scale.set(size, Math.max(0.01, size * up * (1 + Math.sin(age * 5 + i) * 0.03)), size)
        if (age > seconds + 0.4) root.removeFromParent()
        return age <= seconds + 0.4
      })
    }
  }

  /** Lightning, with branches, struck from high above. */
  lightning(at: THREE.Vector3, color: THREE.Color): void {
    this.flash(at.clone().setY(at.y + 2), color, 260, 0.45)
    const material = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    const bolt = new THREE.Group()
    const fork = (from: THREE.Vector3, to: THREE.Vector3, width: number, split: boolean) => {
      const steps = 11
      const line = [from.clone()]
      for (let i = 1; i <= steps; i++) {
        const point = from.clone().lerp(to, i / steps)
        if (i < steps) point.add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 0, (Math.random() - 0.5) * 1.5).multiplyScalar(split ? 1 : 0.6))
        const [a, length] = [line[i - 1], point.distanceTo(line[i - 1])]
        const part = new THREE.Mesh(ROD, material)
        part.position.copy(a).lerp(point, 0.5)
        part.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, point.clone().sub(a).normalize())
        part.scale.set(width, length * 1.04, width)
        bolt.add(part)
        line.push(point)
      }
      if (split) for (const i of [3, 5, 7, 8]) fork(line[i], line[i].clone().add(new THREE.Vector3((Math.random() - 0.5) * 7, -3 - Math.random() * 2, (Math.random() - 0.5) * 7)), width * 0.4, false)
    }
    fork(at.clone().add(new THREE.Vector3(2, 19, -2)), at, 0.075, true)
    this.scene.add(bolt)
    this.pass((age) => {
      material.opacity = age < 0.05 ? 1 : age < 0.08 ? 0.25 : Math.max(0, 1 - (age - 0.08) / 0.24)
      if (age > 0.32) {
        bolt.removeFromParent()
        material.dispose()
      }
      return age <= 0.32
    })
    this.burst(at, { count: 1, color: this.tint(color, 1.6), speed: [0, 0.1], life: [0.1, 0.14], size: 2.4, grow: 12, alpha: 0 })
    this.burst(at, { count: 44, color: this.tint(color, 3.4), speed: [3, 11], life: [0.2, 0.7], size: 0.06, gravity: -12, up: 4, alpha: 0 })
    this.dust(at, 18)
    this.scorch(at, 1.9)
  }

  motes(at: THREE.Vector3, color: THREE.Color, delta: number): void {
    if (Math.random() > delta * 34) return
    const angle = Math.random() * 6.28
    this.burst(new THREE.Vector3(at.x + Math.cos(angle) * 0.6, at.y + 0.1, at.z + Math.sin(angle) * 0.6), { count: 1, color: this.tint(color, 2), speed: [0.05, 0.25], life: [0.8, 1.5], size: 0.085, up: 1.5, drag: 0.3, alpha: 0 })
  }

  /** Show the ward round someone, or let it fade. */
  shell(at: THREE.Vector3 | null, delta: number): void {
    const { uTime, uShow } = this.ward.material.uniforms
    uTime.value += delta
    uShow.value = THREE.MathUtils.damp(uShow.value, at ? 1 : 0, 7, delta)
    this.ward.visible = uShow.value > 0.02
    if (at) this.ward.position.set(at.x, at.y + 0.95, at.z)
  }

  /** What still troubles someone after a spell. */
  cling(at: THREE.Vector3, height: number, kind: 'flame' | 'frost', delta: number): void {
    if (Math.random() > delta * (kind === 'flame' ? 32 : 14)) return
    const spot = new THREE.Vector3(at.x + (Math.random() - 0.5) * 0.6, at.y + height * (0.2 + Math.random() * 0.6), at.z + (Math.random() - 0.5) * 0.6)
    if (kind === 'flame') this.burst(spot, { count: 1, color: [2.8, 0.95, 0.2], speed: [0.1, 0.3], life: [0.25, 0.55], size: 0.3, grow: -0.35, up: 1.8, alpha: 0 })
    else this.burst(spot, { count: 1, color: [0.5, 0.72, 0.9], speed: [0.05, 0.3], life: [0.5, 1], size: 0.16, grow: 0.3, gravity: -0.8, alpha: 0.35 })
  }

  /** A shaft of light over something worth picking up. */
  beam(at: THREE.Vector3, color: THREE.ColorRepresentation, height: number): THREE.Object3D {
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(color) } },
      vertexShader: 'varying float vUp; varying vec3 vN; varying vec3 vV; void main() { vUp = uv.y; vN = normalize(normalMatrix * normal); vec4 v = modelViewMatrix * vec4(position, 1.0); vV = normalize(-v.xyz); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying float vUp; varying vec3 vN; varying vec3 vV; uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor * pow(1.0 - vUp, 2.0) * pow(abs(dot(vN, vV)), 2.0) * 0.9, 1.0); }',
    })
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, height, 14, 1, true).translate(0, height / 2, 0), material)
    mesh.position.copy(at)
    this.scene.add(mesh)
    return mesh
  }

  private burst(at: THREE.Vector3, options: BurstOptions): void {
    const { count, color, speed, life, size, grow = 0, drag = 1, gravity = 0, alpha = 1, lean, up = 0 } = options
    for (let n = 0; n < count; n++) {
      const i = (this.next = (this.next + 1) % POOL)
      const particle = this.particles[i]
      particle.velocity.randomDirection().multiplyScalar(between(speed))
      if (lean) particle.velocity.addScaledVector(lean, between(speed) * 0.9)
      particle.velocity.y += up * (0.5 + Math.random() * 0.5)
      particle.life = particle.span = between(life)
      Object.assign(particle, { size: size * (0.6 + Math.random() * 0.8), grow, drag, gravity, alpha })
      this.position.set([at.x + (Math.random() - 0.5) * 0.12, at.y + (Math.random() - 0.5) * 0.12, at.z + (Math.random() - 0.5) * 0.12], i * 3)
      this.color.set([...color, 0], i * 4)
    }
  }

  /** Steel biting: hot sparks along the cut and a short flare. */
  sparks(at: THREE.Vector3, lean: THREE.Vector3, power: number): void {
    this.burst(at, { count: Math.round(12 * power), color: [3.2, 1.7, 0.6], speed: [2, 7.5 * power], life: [0.12, 0.38], size: 0.085, gravity: -14, drag: 2.5, lean, up: 1.5, alpha: 0 })
    this.burst(at, { count: 1, color: [0.75, 0.5, 0.28], speed: [0, 0.2], life: [0.06, 0.09], size: 0.7 * power, grow: 4, alpha: 0 })
    this.burst(at, { count: Math.round(5 * power), color: [0.20, 0.012, 0.010], speed: [1, 3], life: [0.25, 0.5], size: 0.11, gravity: -12, lean, up: 1 })
  }

  dust(at: THREE.Vector3, count = 6): void {
    this.burst(at, { count, color: [0.34, 0.28, 0.20], speed: [0.3, 1.5], life: [0.35, 0.8], size: 0.34, grow: 1.1, drag: 3, up: 0.5, alpha: 0.32 })
  }

  splash(at: THREE.Vector3): void {
    this.burst(at, { count: 5, color: [0.65, 0.75, 0.76], speed: [0.5, 1.5], life: [0.2, 0.45], size: 0.12, gravity: -9, up: 2.4, alpha: 0.6 })
  }

  heal(at: THREE.Vector3): void {
    this.burst(at, { count: 9, color: [0.9, 1.2, 0.45], speed: [0.3, 1.3], life: [0.5, 1.1], size: 0.10, gravity: 1.8, alpha: 0 })
  }

  /** Round a rift: red dust blown out of it, and drops of water going up. */
  rift(at: THREE.Vector3, delta: number): void {
    const angle = Math.random() * 6.28
    if (Math.random() < delta * 9) this.burst(new THREE.Vector3(at.x, at.y + 1 + Math.random() * 6, at.z), { count: 1, color: [0.5, 0.24, 0.13], speed: [0.5, 1.8], life: [2, 4.5], size: 0.5, gravity: -0.12, up: 0.2, drag: 0.35, alpha: 0.16 })
    if (Math.random() < delta * 26) this.burst(new THREE.Vector3(at.x + Math.cos(angle) * (0.6 + Math.random() * 3), at.y + 0.1, at.z + Math.sin(angle) * (0.6 + Math.random() * 3)), { count: 1, color: [0.7, 1.5, 1.8], speed: [0.05, 0.2], life: [1.6, 3], size: 0.055, gravity: 1.3, up: 0.6, alpha: 0 })
  }

  fire(at: THREE.Vector3, delta: number): void {
    if (Math.random() < delta * 26) this.burst(at, { count: 1, color: [2.6, 0.95, 0.22], speed: [0.1, 0.3], life: [0.3, 0.7], size: 0.42, grow: -0.4, up: 1.7, alpha: 0 })
    if (Math.random() < delta * 5) this.burst(at, { count: 1, color: [0.16, 0.15, 0.14], speed: [0.1, 0.3], life: [1.6, 3.2], size: 0.5, grow: 0.8, up: 1.7, drag: 0.2, alpha: 0.20 })
    if (Math.random() < delta * 6) this.burst(at, { count: 1, color: [3, 1.1, 0.3], speed: [0.2, 0.7], life: [0.7, 1.7], size: 0.05, up: 2.2, drag: 0.3, alpha: 0 })
  }

  update(delta: number, viewportHeight: number, fov: number): void {
    for (let i = this.passing.length - 1; i >= 0; i--) {
      const entry = this.passing[i]
      entry.age += delta
      if (!entry.tick(entry.age, delta)) this.passing.splice(i, 1)
    }
    this.material.uniforms.uScale.value = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)))
    for (let i = 0; i < POOL; i++) {
      const particle = this.particles[i]
      if (particle.life <= 0) {
        this.size[i] = 0
        continue
      }
      particle.life -= delta
      const { velocity } = particle
      velocity.multiplyScalar(Math.max(0, 1 - particle.drag * delta))
      velocity.y += particle.gravity * delta
      const p = i * 3
      this.position[p] += velocity.x * delta
      this.position[p + 1] += velocity.y * delta
      this.position[p + 2] += velocity.z * delta
      const floor = this.terrain.height(this.position[p], this.position[p + 2]) + 0.02
      if (particle.gravity < 0 && this.position[p + 1] < floor) {
        this.position[p + 1] = floor
        velocity.multiplyScalar(0.4).y *= -0.6
      }
      const left = Math.max(0, particle.life / particle.span)
      particle.size = Math.max(0.01, particle.size + particle.grow * delta)
      this.size[i] = particle.size
      // The stored colour is scaled by how much life was lost since last frame.
      const fade = left / Math.max(0.001, Math.min(1, (particle.life + delta) / particle.span))
      const c = i * 4
      if (this.color[c + 3] === 0 && particle.alpha > 0) {
        for (let k = 0; k < 3; k++) this.color[c + k] *= particle.alpha
        this.color[c + 3] = particle.alpha
      }
      for (let k = 0; k < 4; k++) this.color[c + k] *= fade
    }
    for (const name of ['position', 'aColor', 'aSize']) this.geometry.getAttribute(name).needsUpdate = true
  }

  createTrail(color: THREE.ColorRepresentation): Trail {
    const trail = new Trail(color)
    this.scene.add(trail.mesh)
    return trail
  }

  /** A ring on the ground that fills as a foe winds up. */
  createTelegraph(): Telegraph {
    const telegraph = new Telegraph(this.terrain)
    this.scene.add(telegraph.mesh)
    return telegraph
  }
}

export class Trail {
  readonly mesh: THREE.Mesh
  private readonly samples: Array<{ base: THREE.Vector3; tip: THREE.Vector3; age: number }> = []
  private readonly position = new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly color = new THREE.BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly tint: THREE.Color

  constructor(color: THREE.ColorRepresentation) {
    this.tint = new THREE.Color(color)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('color', this.color)
    const index: number[] = []
    for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    geometry.setIndex(index)
    this.mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    this.mesh.frustumCulled = false
  }

  /** Call every frame; pass null when the blade is not live. */
  update(delta: number, blade: { base: THREE.Vector3; tip: THREE.Vector3 } | null): void {
    for (const sample of this.samples) sample.age += delta
    while (this.samples.length && this.samples[this.samples.length - 1].age > 0.15) this.samples.pop()
    if (blade) {
      this.samples.unshift({ base: blade.base.clone(), tip: blade.tip.clone(), age: 0 })
      this.samples.length = Math.min(this.samples.length, TRAIL)
    }
    this.mesh.visible = this.samples.length > 1
    if (!this.mesh.visible) return
    for (let i = 0; i < TRAIL; i++) {
      const sample = this.samples[Math.min(i, this.samples.length - 1)]
      const glow = Math.max(0, 1 - sample.age / 0.15) ** 1.6
      this.position.setXYZ(i * 2, sample.base.x, sample.base.y, sample.base.z)
      this.position.setXYZ(i * 2 + 1, sample.tip.x, sample.tip.y, sample.tip.z)
      this.color.setXYZ(i * 2, 0, 0, 0)
      this.color.setXYZ(i * 2 + 1, this.tint.r * glow, this.tint.g * glow, this.tint.b * glow)
    }
    this.position.needsUpdate = this.color.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}

const WEDGE = new THREE.CircleGeometry(1, 40, -Math.PI / 2 - 0.8, 1.6).rotateX(-Math.PI / 2)
const WHOLE = new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2)

export class Telegraph {
  readonly mesh: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>

  constructor(private readonly terrain: Terrain) {
    this.mesh = new THREE.Mesh(
      WEDGE,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: { uFill: { value: 0 } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vAt; uniform float uFill;
          void main() {
            float r = length(vAt);
            float edge = smoothstep(0.90, 0.97, r) * 0.55;
            float fill = step(r, uFill) * (0.16 + 0.34 * smoothstep(uFill - 0.25, uFill, r));
            gl_FragColor = vec4(0.95, 0.20, 0.06, max(edge, fill) * smoothstep(0.0, 0.2, uFill));
          }`,
      }),
    )
    this.mesh.visible = false
  }

  /** Progress 0 hides it. Lies along the slope of the ground. */
  show(progress: number, at: THREE.Vector3, yaw: number, reach: number, round = false): void {
    this.mesh.geometry = round ? WHOLE : WEDGE
    this.mesh.visible = progress > 0
    if (!this.mesh.visible) return
    const { terrain } = this
    const normal = new THREE.Vector3(terrain.height(at.x - 1, at.z) - terrain.height(at.x + 1, at.z), 2, terrain.height(at.x, at.z - 1) - terrain.height(at.x, at.z + 1)).normalize()
    this.mesh.position.set(at.x, at.y + 0.07, at.z)
    this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw))
    this.mesh.scale.setScalar(reach)
    this.mesh.material.uniforms.uFill.value = progress
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.material.dispose()
  }
}
