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

/** Where a drop is: it falls for ever through a box that goes with the camera, and wraps round at its sides. */
const WRAP = /* glsl */ `
  uniform vec3 uFallen, uEye, uBox, uRoofAt; uniform float uShare; uniform sampler2D uRoofs;
  /** 0 under a roof, 1 in the open. */
  float open_(vec3 at) { return step(texture2D(uRoofs, vec2(at.x - uRoofAt.x, uRoofAt.z - at.z) / ${SPREAD.toFixed(1)} + 0.5).r, at.y + 0.05); }
  vec3 wrapped(vec3 seed) { return mod(seed * uBox + uFallen * (0.85 + 0.3 * fract(seed.x * 91.7)) - uEye, uBox) - uBox * 0.5 + uEye; }`

/** Rain and snow about the camera. The graphics card moves every drop, so a storm costs two draws. */
export class Downpour {
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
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
    for (const fall of [this.rain, this.snow]) {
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

  update(renderer: THREE.WebGLRenderer, delta: number, eye: THREE.Vector3, air: Air, light: THREE.Color, pixels: number): void {
    this.shared.uEye.value.copy(eye)
    if (air.rain > 0.02 || air.snow > 0.02) this.survey(renderer, eye)
    this.shared.uLight.value.copy(light)
    for (const [fall, share, speed] of [[this.rain, air.rain, 17], [this.snow, air.snow, 1.7]] as const) {
      fall.visible = share > 0.02
      const { uFallen, uSpeed, uShare, uScale } = fall.material.uniforms
      uShare.value = share
      uScale.value = pixels
      uSpeed.value.set(air.wind * speed * 0.38, -speed, air.wind * speed * 0.16)
      uFallen.value.addScaledVector(uSpeed.value, delta)
    }
  }
}
