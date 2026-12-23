import * as THREE from 'three'
import type { Air } from '../core/Weather'

const BOX = new THREE.Vector3(34, 20, 34)
/** Whatever stands on this layer keeps the rain off. */
export const ROOFS = 1
/** Metres across the map of roofs, and how far the camera goes before it is drawn again. */
const SPREAD = 44
const STEP = 4
const DROPS = 7000
const FLAKES = 14000
const STONES = 2600
const MOTES = 5000
/** Rings on the ground at once, how long each lasts, and how far out they are worth drawing. */
const RINGS = 420
const RING_SECONDS = 0.42
const RING_REACH = 13

/** Where a drop is: it falls for ever through a box that goes with the camera, and wraps round at its sides. */
const WRAP = /* glsl */ `
  uniform vec3 uFallen, uEye, uBox, uRoofAt; uniform float uShare; uniform sampler2D uRoofs;
  /** 0 under a roof, 1 in the open. */
  float open_(vec3 at) { return step(texture2D(uRoofs, vec2(at.x - uRoofAt.x, uRoofAt.z - at.z) / ${SPREAD.toFixed(1)} + 0.5).r, at.y + 0.05); }
  vec3 wrapped(vec3 seed) { return mod(seed * uBox + uFallen * (0.85 + 0.3 * fract(seed.x * 91.7)) - uEye, uBox) - uBox * 0.5 + uEye; }`

/** Rain, snow, hail and whatever the wind picks up, about the camera. The graphics card moves every drop, so each costs one draw. */
export class Downpour {
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly hail: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly motes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly rings: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly landed: THREE.InstancedBufferAttribute
  private readonly lie: THREE.InstancedBufferAttribute
  private clock = 0
  private due = 0
  private next = 0
  /** Height of the ground or the water on it. Rings wait until somebody says. */
  ground: ((x: number, z: number) => number) | null = null
  /** What is loose here for the wind to take. */
  readonly loose = { color: new THREE.Color(0xb79a6e), size: 0.03, amount: 0 }
  private readonly shared = { uEye: { value: new THREE.Vector3() }, uBox: { value: BOX }, uLight: { value: new THREE.Color() }, uRoofs: { value: null as THREE.Texture | null }, uRoofAt: { value: new THREE.Vector3(Infinity, 0, 0) } }
  private readonly roofs = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
  private readonly above = new THREE.OrthographicCamera(-SPREAD / 2, SPREAD / 2, SPREAD / 2, -SPREAD / 2, 1, 200)
  private readonly height = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'varying float vY; void main() { vec4 at = modelMatrix * vec4(position, 1.0); vY = at.y; gl_Position = projectionMatrix * viewMatrix * at; }',
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }',
  })

  constructor(private readonly scene: THREE.Scene) {
    this.shared.uRoofs.value = this.roofs.texture
    this.above.layers.set(ROOFS)
    this.above.up.set(0, 0, -1)
    const seeds = (count: number, copies: number) => {
      const seed = new Float32Array(count * copies * 4)
      for (let i = 0; i < count; i++) {
        const [x, y, z, rank] = [Math.random(), Math.random(), Math.random(), i / count]
        for (let c = 0; c < copies; c++) seed.set([x, y, z, rank + (c ? 2 : 0)], (i * copies + c) * 4)
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * copies * 3), 3))
      geometry.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4))
      return geometry
    }
    const material = (vertexShader: string, fragmentShader: string) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...this.shared, uFallen: { value: new THREE.Vector3() }, uSpeed: { value: new THREE.Vector3() }, uShare: { value: 0 }, uScale: { value: 1 } },
      vertexShader, fragmentShader,
    })
    this.rain = new THREE.LineSegments(seeds(DROPS, 2), material(/* glsl */ `
      attribute vec4 aSeed; varying float vShow; uniform vec3 uSpeed; ${WRAP}
      void main() {
        float tail = step(1.5, aSeed.w), rank = aSeed.w - tail * 2.0;
        vec3 at = wrapped(aSeed.xyz) - uSpeed * 0.032 * tail;
        vec4 view = viewMatrix * vec4(at, 1.0);
        vShow = open_(at) * step(rank, uShare) * (1.0 - tail) * smoothstep(0.6, 2.5, -view.z) * (1.0 - smoothstep(12.0, 19.0, -view.z));
        gl_Position = projectionMatrix * view;
      }`, 'varying float vShow; uniform vec3 uLight; void main() { if (vShow < 0.01) discard; gl_FragColor = vec4(uLight, vShow * 0.42); }'))
    this.snow = new THREE.Points(seeds(FLAKES, 1), material(/* glsl */ `
      attribute vec4 aSeed; varying float vShow; uniform float uScale; ${WRAP}
      void main() {
        vec3 at = wrapped(aSeed.xyz);
        at.xz += vec2(sin(at.y * 1.3 + aSeed.x * 40.0), cos(at.y * 1.1 + aSeed.z * 40.0)) * 0.35;
        vec4 view = viewMatrix * vec4(at, 1.0);
        vShow = open_(at) * step(aSeed.w, uShare) * smoothstep(0.6, 2.0, -view.z) * (1.0 - smoothstep(13.0, 20.0, -view.z));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.028 + 0.036 * fract(aSeed.x * 57.3)) * uScale / max(0.1, -view.z);
      }`, 'varying float vShow; uniform vec3 uLight; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = vShow * (1.0 - smoothstep(0.3, 1.0, d)); if (a < 0.01) discard; gl_FragColor = vec4(uLight * 1.25, a * 0.9); }'))
    this.hail = new THREE.Points(seeds(STONES, 1), material(/* glsl */ `
      attribute vec4 aSeed; varying float vShow; uniform float uScale; ${WRAP}
      void main() {
        vec3 at = wrapped(aSeed.xyz);
        vec4 view = viewMatrix * vec4(at, 1.0);
        vShow = open_(at) * step(aSeed.w, uShare) * smoothstep(0.6, 2.0, -view.z) * (1.0 - smoothstep(13.0, 19.0, -view.z));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.022 + 0.03 * fract(aSeed.x * 57.3)) * uScale / max(0.1, -view.z);
      }`, 'varying float vShow; uniform vec3 uLight; void main() { vec2 p = gl_PointCoord - 0.5; p.y *= 0.45; float a = vShow * (1.0 - smoothstep(0.18, 0.25, length(p))); if (a < 0.01) discard; gl_FragColor = vec4(uLight * 1.7, a); }'))
    // Leaves, dust and ash go sideways, tumble, and turn over as they go.
    this.motes = new THREE.Points(seeds(MOTES, 1), material(/* glsl */ `
      attribute vec4 aSeed; varying float vShow; varying vec2 vTurn; uniform float uScale, uTime, uSize; ${WRAP}
      void main() {
        vec3 at = wrapped(aSeed.xyz);
        float own = aSeed.x * 40.0;
        at += vec3(sin(uTime * 1.7 + own), sin(uTime * 2.3 + own * 1.7) * 0.8, cos(uTime * 1.9 + own)) * 0.45;
        vec4 view = viewMatrix * vec4(at, 1.0);
        vShow = open_(at) * step(aSeed.w, uShare) * smoothstep(0.8, 3.0, -view.z) * (1.0 - smoothstep(12.0, 18.0, -view.z));
        float spin = uTime * (2.0 + 5.0 * fract(aSeed.z * 31.0)) + own;
        vTurn = vec2(cos(spin), sin(spin));
        gl_Position = projectionMatrix * view;
        gl_PointSize = uSize * (0.6 + 0.8 * fract(aSeed.z * 57.3)) * uScale / max(0.1, -view.z);
      }`, 'varying float vShow; varying vec2 vTurn; uniform vec3 uLight, uTint; void main() { vec2 p = (gl_PointCoord - 0.5) * 2.0; p = vec2(p.x * vTurn.x - p.y * vTurn.y, (p.x * vTurn.y + p.y * vTurn.x) * (1.4 + abs(vTurn.x) * 1.8)); float a = vShow * (1.0 - smoothstep(0.75, 1.0, length(p))); if (a < 0.01) discard; gl_FragColor = vec4(uTint * (uLight * 1.6 + 0.02), a * 0.85); }'))
    Object.assign(this.motes.material.uniforms, { uTime: { value: 0 }, uSize: { value: 0.03 }, uTint: { value: this.loose.color } })

    const flat = new THREE.InstancedBufferGeometry()
    flat.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3))
    flat.setIndex([0, 1, 2, 0, 2, 3])
    this.landed = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4).fill(-99), 4).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('aLanded', this.landed)
    this.lie = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 2), 2).setUsage(THREE.DynamicDrawUsage)
    flat.setAttribute('aLie', this.lie)
    this.rings = new THREE.Mesh(flat, material(/* glsl */ `
      attribute vec4 aLanded; attribute vec2 aLie; varying float vShow, vAge; varying vec2 vAt; uniform float uTime; ${WRAP}
      void main() {
        vAge = (uTime - aLanded.w) / ${RING_SECONDS.toFixed(2)};
        vAt = position.xz;
        vec4 view = viewMatrix * vec4(aLanded.xyz + vec3(position.x, dot(position.xz, aLie), position.z) * (0.03 + 0.11 * vAge), 1.0);
        vShow = open_(aLanded.xyz) * step(0.0, vAge) * step(vAge, 1.0) * (1.0 - smoothstep(8.0, ${RING_REACH.toFixed(1)}, -view.z));
        view.z += 0.05; // clear of the ground it lies on
        gl_Position = projectionMatrix * view;
      }`, 'varying float vShow, vAge; varying vec2 vAt; uniform vec3 uLight; void main() { float d = length(vAt); float ring = smoothstep(0.55, 0.8, d) * (1.0 - smoothstep(0.85, 1.0, d)); float splash = (1.0 - smoothstep(0.0, 0.5, d)) * (1.0 - smoothstep(0.0, 0.35, vAge)); float a = vShow * (ring * (1.0 - vAge) * 0.5 + splash * 0.8); if (a < 0.01) discard; gl_FragColor = vec4(uLight * 1.3, a); }'))
    Object.assign(this.rings.material.uniforms, { uTime: { value: 0 } })
    for (const fall of [this.rain, this.snow, this.hail, this.motes, this.rings]) {
      fall.frustumCulled = false
      fall.renderOrder = 6
      scene.add(fall)
    }
  }

  /** Look down on the roofs about the camera, and note how high they are. */
  private survey(renderer: THREE.WebGLRenderer, eye: THREE.Vector3): void {
    const at = this.shared.uRoofAt.value
    if (Math.abs(eye.x - at.x) < STEP && Math.abs(eye.z - at.z) < STEP) return
    at.set(Math.round(eye.x / STEP) * STEP, eye.y, Math.round(eye.z / STEP) * STEP)
    this.above.position.set(at.x, at.y + 90, at.z)
    this.above.lookAt(at)
    const { scene } = this
    const before = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), color: renderer.getClearColor(new THREE.Color()), background: scene.background, shadows: renderer.shadowMap.autoUpdate }
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.roofs)
    renderer.setClearColor(new THREE.Color().setRGB(-999, 0, 0), 1)
    scene.overrideMaterial = this.height
    renderer.clear()
    renderer.render(scene, this.above)
    scene.overrideMaterial = null
    renderer.setClearColor(before.color, before.alpha)
    renderer.setRenderTarget(before.target)
    renderer.shadowMap.autoUpdate = before.shadows
  }

  /** Drops reaching the ground. Only where they land is worked out here; the card draws the ring. */
  private patter(delta: number, eye: THREE.Vector3, share: number): void {
    this.clock += delta
    this.rings.visible = share > 0.02 && this.ground !== null
    if (!this.rings.visible) return
    this.rings.material.uniforms.uTime.value = this.clock
    // After a long frame, no more than one of each.
    for (this.due = Math.min(RINGS, this.due + (delta * RINGS * share) / RING_SECONDS); this.due >= 1; this.due--) {
      const [angle, away] = [Math.random() * 6.283, Math.sqrt(Math.random()) * RING_REACH]
      const [x, z] = [eye.x + Math.cos(angle) * away, eye.z + Math.sin(angle) * away]
      const y = this.ground!(x, z)
      this.landed.setXYZW(this.next, x, y + 0.02, z, this.clock)
      // How the ground tilts, so that the ring lies on a slope and is not cut in half by it.
      this.lie.setXY(this.next, (this.ground!(x + 0.2, z) - y) / 0.2, (this.ground!(x, z + 0.2) - y) / 0.2)
      this.next = (this.next + 1) % RINGS
    }
    this.landed.needsUpdate = this.lie.needsUpdate = true
  }

  update(renderer: THREE.WebGLRenderer, delta: number, eye: THREE.Vector3, air: Air, light: THREE.Color, pixels: number): void {
    this.shared.uEye.value.copy(eye)
    const blown = Math.max(air.dust, Math.max(0, air.wind - 0.45) * 0.18 * this.loose.amount)
    if (Math.max(air.rain, air.snow, air.hail, blown) > 0.02) this.survey(renderer, eye)
    this.patter(delta, eye, Math.max(air.rain, air.hail * 0.7))
    this.motes.material.uniforms.uTime.value = this.clock
    this.motes.material.uniforms.uSize.value = this.loose.size
    this.shared.uLight.value.copy(light)
    for (const [fall, share, speed] of [[this.rain, air.rain, 17], [this.snow, air.snow, 1.7], [this.hail, air.hail, 15], [this.motes, blown, 1.1]] as const) {
      fall.visible = share > 0.02
      const { uFallen, uSpeed, uShare, uScale } = fall.material.uniforms
      uShare.value = share
      uScale.value = pixels
      if (fall === this.motes) uSpeed.value.set(0.4 + air.wind * 7.5, -0.5, 0.2 + air.wind * 3.1)
      else uSpeed.value.set(air.wind * speed * 0.38, -speed, air.wind * speed * 0.16)
      uFallen.value.addScaledVector(uSpeed.value, delta)
    }
  }
}
