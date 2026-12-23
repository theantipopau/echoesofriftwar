import * as THREE from 'three'
import type { Air } from '../core/Weather'

const BOX = new THREE.Vector3(34, 20, 34)
const DROPS = 7000
const FLAKES = 14000

/** Where a drop is: it falls for ever through a box that goes with the camera, and wraps round at its sides. */
const WRAP = /* glsl */ `
  uniform vec3 uFallen, uEye, uBox; uniform float uShare;
  vec3 wrapped(vec3 seed) { return mod(seed * uBox + uFallen * (0.85 + 0.3 * fract(seed.x * 91.7)) - uEye, uBox) - uBox * 0.5 + uEye; }`

/** Rain and snow about the camera. The graphics card moves every drop, so a storm costs two draws. */
export class Downpour {
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly shared = { uEye: { value: new THREE.Vector3() }, uBox: { value: BOX }, uLight: { value: new THREE.Color() } }

  constructor(scene: THREE.Scene) {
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
        vShow = step(rank, uShare) * (1.0 - tail) * smoothstep(0.6, 2.5, -view.z) * (1.0 - smoothstep(12.0, 19.0, -view.z));
        gl_Position = projectionMatrix * view;
      }`, 'varying float vShow; uniform vec3 uLight; void main() { if (vShow < 0.01) discard; gl_FragColor = vec4(uLight, vShow * 0.42); }'))
    this.snow = new THREE.Points(seeds(FLAKES, 1), material(/* glsl */ `
      attribute vec4 aSeed; varying float vShow; uniform float uScale; ${WRAP}
      void main() {
        vec3 at = wrapped(aSeed.xyz);
        at.xz += vec2(sin(at.y * 1.3 + aSeed.x * 40.0), cos(at.y * 1.1 + aSeed.z * 40.0)) * 0.35;
        vec4 view = viewMatrix * vec4(at, 1.0);
        vShow = step(aSeed.w, uShare) * smoothstep(0.6, 2.0, -view.z) * (1.0 - smoothstep(13.0, 20.0, -view.z));
        gl_Position = projectionMatrix * view;
        gl_PointSize = (0.028 + 0.036 * fract(aSeed.x * 57.3)) * uScale / max(0.1, -view.z);
      }`, 'varying float vShow; uniform vec3 uLight; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = vShow * (1.0 - smoothstep(0.3, 1.0, d)); if (a < 0.01) discard; gl_FragColor = vec4(uLight * 1.25, a * 0.9); }'))
    for (const fall of [this.rain, this.snow]) {
      fall.frustumCulled = false
      fall.renderOrder = 6
      scene.add(fall)
    }
  }

  update(delta: number, eye: THREE.Vector3, air: Air, light: THREE.Color, pixels: number): void {
    this.shared.uEye.value.copy(eye)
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
