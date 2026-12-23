import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Weather } from '../core/Weather'
import { noise, smoothstep } from '../world/terrain'
import { Downpour } from './Downpour'
import { OcclusionPass } from './OcclusionPass'
import { frameUniforms, skyMaterial, type SkyColors } from './shaders'

export const SHADOW_REACH = 34

interface Hour extends SkyColors {
  light: THREE.Color
  power: number
  fill: number
  fog: number
}
const hour = (zenith: number[], horizon: number[], glow: number[], cloud: number[], light: number, power: number, fill: number, fog: number, stars: number): Hour => {
  const color = ([r, g, b]: number[]) => new THREE.Color(r, g, b)
  return { zenith: color(zenith), horizon: color(horizon), glow: color(glow), cloud: color(cloud), light: new THREE.Color(light), power, fill, fog, stars }
}
const DAY = hour([0.13, 0.27, 0.50], [0.58, 0.62, 0.62], [1.05, 0.76, 0.48], [1.0, 0.92, 0.80], 0xffdfb4, 3.5, 0.75, 0.0024, 0)
const DUSK = hour([0.10, 0.13, 0.28], [0.52, 0.40, 0.33], [1.25, 0.56, 0.26], [0.90, 0.52, 0.42], 0xff9a5a, 2.3, 0.6, 0.0029, 0.1)
const NIGHT = hour([0.008, 0.016, 0.045], [0.035, 0.052, 0.088], [0.04, 0.05, 0.08], [0.05, 0.065, 0.10], 0x9db6e6, 0.85, 0.42, 0.0034, 1)
const CAVE = hour([0, 0, 0], [0.012, 0.011, 0.012], [0, 0, 0], [0, 0, 0], 0x5a6b8a, 0.35, 0.62, 0.026, 0)

// Distant hills keep a trace of their own colour, so the country has a skyline, until mist takes them.
THREE.ShaderChunk.fog_fragment = THREE.ShaderChunk.fog_fragment.replace('gl_FragColor.rgb = mix(', 'fogFactor = min(fogFactor, mix(0.90, 1.0, smoothstep(0.004, 0.011, fogDensity)));\n\tgl_FragColor.rgb = mix(')

/** Renderer, light, sky and post-processing. */
export class Stage {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.3, 1400)
  readonly renderer: THREE.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly occlusion = new OcclusionPass(this.camera)
  private readonly sun = new THREE.DirectionalLight(0xffdfb4, 3.5)
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private readonly fill = new THREE.HemisphereLight(0xbcd2e8, 0x4f4a34, 0.75)
  private readonly lit = new THREE.Scene()
  private readonly pmrem: THREE.PMREMGenerator
  private readonly fog = new THREE.FogExp2(0x9aa6a6, 0.0024)
  private readonly sunward = new THREE.Vector3(-0.56, 0.62, 0.52).normalize()
  private readonly now: Hour = { ...DAY, zenith: DAY.zenith.clone(), horizon: DAY.horizon.clone(), glow: DAY.glow.clone(), cloud: DAY.cloud.clone(), light: DAY.light.clone() }
  private environment: THREE.WebGLRenderTarget | null = null
  private litHour = NaN
  private readonly downpour = new Downpour(this.scene)
  private readonly grey = new THREE.Color()
  /** Lightning: 1 as it strikes, gone in half a second. */
  private flash = 0
  /** 0 at noon, 1 after dark. */
  night = 0

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.AgXToneMapping
    this.renderer.toneMappingExposure = 1.4
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.info.autoReset = false

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), skyMaterial(this.sunward, this.now))
    this.sky.frustumCulled = false
    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.add(this.sky)
    this.scene.fog = this.fog

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.05
    this.sun.shadow.radius = 2.5
    const { camera } = this.sun.shadow
    camera.near = 1
    camera.far = 260
    this.scene.add(this.sun, this.sun.target, this.fill)

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(this.occlusion)
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.0))
    this.composer.addPass(new OutputPass())
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  private sharpness = 1.5

  setQuality(quality: 'low' | 'medium' | 'high'): void {
    this.sharpness = { low: 0.75, medium: 1, high: 1.5 }[quality]
    this.shadowSize = quality === 'low' ? 1024 : 2048
    this.sun.shadow.mapSize.set(this.shadowSize, this.shadowSize)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.occlusion.enabled = quality !== 'low'
    this.resize()
  }

  private shadowSize = 2048

  resize(): void {
    const { innerWidth: width, innerHeight: height } = window
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.sharpness))
    this.renderer.setSize(width, height)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(width, height)
    this.camera.aspect = width / Math.max(1, height)
    this.camera.updateProjectionMatrix()
  }

  /** Set the light for a time of day, 0 to 24. Underground there is no time of day. */
  setHour(hourOfDay: number, underground = false, weather: Weather | null = null): void {
    const angle = ((hourOfDay - 6) / 12) * Math.PI
    const height = Math.sin(angle)
    const [day, dark] = [smoothstep(0.02, 0.36, height), smoothstep(0.02, -0.20, height)]
    this.night = underground ? 1 : dark
    const air = underground ? null : weather?.air
    // A little drift from hour to hour, whatever the weather.
    const overcast = underground ? 0 : Math.max(air?.cover ?? 0, smoothstep(0.30, 0.75, noise(hourOfDay * 0.42, 5)) * 0.55)
    const { now } = this
    const base = underground ? CAVE : DUSK
    const blend = (pick: (from: Hour) => THREE.Color) => {
      pick(now).copy(pick(base))
      if (!underground) pick(now).lerp(pick(DAY), day).lerp(pick(NIGHT), dark)
    }
    const mix = (key: 'power' | 'fill' | 'fog' | 'stars') => (now[key] = underground ? CAVE[key] : THREE.MathUtils.lerp(THREE.MathUtils.lerp(DUSK[key], DAY[key], day), NIGHT[key], dark))
    blend((h) => h.zenith)
    blend((h) => h.horizon)
    blend((h) => h.glow)
    blend((h) => h.cloud)
    blend((h) => h.light)
    ;(['power', 'fill', 'fog', 'stars'] as const).forEach(mix)
    // By night the moon follows the sun's road half a day behind.
    const side = height < -0.08 ? -1 : 1
    this.sunward.set(Math.cos(angle) * side, Math.max(0.16, Math.abs(height) * 0.82), 0.5).normalize()

    // Under thick cloud every colour goes to grey.
    const dull = smoothstep(0.35, 0.9, overcast)
    for (const [color, share] of [[now.zenith, 0.75], [now.horizon, 0.6], [now.glow, 0.85], [now.cloud, 0.6], [now.light, 0.7]] as const) {
      const tone = color.r * 0.3 + color.g * 0.59 + color.b * 0.11
      color.lerp(this.grey.setRGB(tone * 0.80, tone * 0.86, tone * 0.93), dull * share).multiplyScalar(color === now.light ? 1 : 1 - dull * 0.32)
    }
    const { uniforms } = this.sky.material
    uniforms.uStars.value = now.stars
    uniforms.uCover.value = overcast
    this.sun.color.copy(now.light)
    // The light swaps from sun to moon near the horizon, so it fades out and in.
    this.sun.intensity = now.power * (1 - overcast * 0.55 - dull * 0.30) * (1 - (air?.fog ?? 0) * 0.45) * (underground ? 1 : smoothstep(0, 0.10, Math.abs(height + 0.08)))
    const { sun } = this.occlusion
    sun.toward.copy(this.sunward)
    sun.strength = underground || this.indoors ? 0 : Math.min(1, this.sun.intensity / 3)
    sun.glow.copy(now.glow)
    this.fill.intensity = now.fill * (this.indoors ? 2.6 : 1) * (1 + dull * 0.35) + this.flash * 9
    uniforms.uFlash.value = this.flash
    this.fog.color.copy(now.horizon).lerp(now.glow, 0.06).multiplyScalar(0.72)
    // Mist lies on the ground for an hour or two after dawn.
    const dawn = underground ? 0 : smoothstep(4.5, 6, hourOfDay) * smoothstep(9, 7, hourOfDay)
    const haze = Math.min(1, (air?.fog ?? 0) + (air?.rain ?? 0) * 0.12)
    this.fog.density = now.fog * (1 + overcast * 0.5 + dawn * 1.3) + haze ** 1.5 * 0.019
    uniforms.uHaze.value = smoothstep(0.25, 1, haze) * 0.96
    uniforms.uHazeColor.value.copy(this.fog.color)
    frameUniforms.uWet.value = underground ? 0 : (weather?.wet ?? 0)
    frameUniforms.uRain.value = air?.rain ?? 0
    frameUniforms.uGust.value = 0.7 + (air?.wind ?? 0.3) * 2.1
    this.air = air ?? null

    // Relight from the sky a few times an hour. It is too dear to do every frame.
    const stamp = underground ? -1 : Math.floor(hourOfDay * 5) + Math.round(overcast * 6) * 1000 + Math.round(haze * 4) * 10000
    if (stamp === this.litHour) return
    this.litHour = stamp
    this.lit.add(this.sky)
    this.sky.position.set(0, 0, 0)
    const target = this.pmrem.fromScene(this.lit, 0.02, 1, 2000)
    this.scene.add(this.sky)
    this.scene.environment = target.texture
    this.scene.environmentIntensity = 0.78
    this.environment?.dispose()
    this.environment = target
  }

  /** In a house, where daylight finds its way in. */
  indoors = false

  strike(): void {
    this.flash = 1
  }

  private air: Weather['air'] | null = null
  private readonly STILL: Weather['air'] = { cover: 0, rain: 0, snow: 0, fog: 0, wind: 0, storm: 0 }

  /** How far from the focus shadows fall. Wide views need more, and get softer edges for it. */
  setShadowReach(reach: number): void {
    const { camera } = this.sun.shadow
    if (camera.right === reach) return
    camera.left = camera.bottom = -reach
    camera.right = camera.top = reach
    camera.updateProjectionMatrix()
  }

  render(focus: THREE.Vector3, delta: number): void {
    frameUniforms.uTime.value += delta
    frameUniforms.uFocus.value.copy(focus).y += 1.1
    // Snap to whole shadow texels, or edges crawl as the player walks.
    const texel = (this.sun.shadow.camera.right * 2) / this.shadowSize
    this.sun.target.position.set(Math.round(focus.x / texel) * texel, Math.round(focus.y), Math.round(focus.z / texel) * texel)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunward, 120)
    this.sky.position.copy(this.camera.position)
    // A strike flickers: down, up again, and away.
    this.flash = Math.max(0, this.flash - delta * (this.flash > 0.55 && this.flash < 0.7 ? 0.9 : 2.4))
    this.grey.copy(this.fog.color).multiplyScalar(1.5).addScalar(0.03 + this.flash * 0.5)
    this.downpour.update(this.renderer, delta, this.camera.position, this.air ?? this.STILL, this.grey, this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)))
    this.renderer.info.reset()
    this.composer.render(delta)
  }
}
