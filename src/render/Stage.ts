import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Weather } from '../core/Weather'
import { noise, smoothstep } from '../world/terrain'
import { Downpour } from './Downpour'
import type { Quality } from '../ui/settings'
import { OcclusionPass } from './OcclusionPass'
import { UpscalePass } from './UpscalePass'
import { frameUniforms, plain, skyMaterial, type SkyColors } from './shaders'

export const SHADOW_REACH = 26
/** The second, coarser set of shadows, for everything further off. */
const FAR_REACH = 150
/** Frames between its redrawings: the sun is slow, and so are trees. */
const FAR_EVERY = 45
/** The smallest share of the usual sharpness that is still worth looking at. */
const LEAST_SHARE = 0.6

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

// The second light gives no light of its own, only its shadows, which take over where the first light's end.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap[^;]*?\)) : 1\.0;\s*#endif\s*(RE_Direct\([^;]*\);)/,
  (_, near: string, shine: string) => `
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
		if ( receiveShadow ) {
			vec2 off = abs( vDirectionalShadowCoord[ 0 ].xy / vDirectionalShadowCoord[ 0 ].w - 0.5 );
			float edge = smoothstep( 0.42, 0.49, max( off.x, off.y ) ), shade = edge < 1.0 ? ${near} : 1.0;
			if ( edge > 0.0 ) {
				DirectionalLightShadow wide = directionalLightShadows[ 1 ];
				shade = mix( shade, getShadow( directionalShadowMap[ 1 ], wide.shadowMapSize, wide.shadowIntensity, wide.shadowBias, wide.shadowRadius, vDirectionalShadowCoord[ 1 ] ), edge );
			}
			directLight.color *= shade;
		}
		#else
		directLight.color *= ( directLight.visible && receiveShadow ) ? ${near} : 1.0;
		#endif
		#endif
		#if NUM_DIR_LIGHT_SHADOWS < 2 || UNROLLED_LOOP_INDEX != 1
		${shine}
		#endif`)

// A lamp is worked out only where its light reaches. Most of the country is out of reach of all of them.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(/(getPointLightInfo\([^;]*;[\s\S]*?)(RE_Direct\([^;]*\);)/, '$1if ( directLight.visible ) { $2 }')

/** Renderer, light, sky and post-processing. */
export class Stage {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.3, 1400)
  readonly renderer: THREE.WebGLRenderer
  private readonly composer: EffectComposer
  private readonly occlusion = new OcclusionPass(this.camera)
  private readonly sun = new THREE.DirectionalLight(0xffdfb4, 3.5)
  private readonly far = new THREE.DirectionalLight(0x000000, 0)
  private farDue = 0
  private readonly upscale = new UpscalePass()
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private readonly fill = new THREE.HemisphereLight(0xbcd2e8, 0x4f4a34, 0.75)
  private readonly lit = new THREE.Scene()
  private readonly pmrem: THREE.PMREMGenerator
  private readonly fog = new THREE.FogExp2(0x9aa6a6, 0.0024)
  private readonly sunward = new THREE.Vector3(-0.56, 0.62, 0.52).normalize()
  private readonly now: Hour = { ...DAY, zenith: DAY.zenith.clone(), horizon: DAY.horizon.clone(), glow: DAY.glow.clone(), cloud: DAY.cloud.clone(), light: DAY.light.clone() }
  private environment: THREE.WebGLRenderTarget | null = null
  private litHour = NaN
  readonly downpour = new Downpour(this.scene)
  private readonly bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 6, 8), fog: false, side: THREE.DoubleSide }))
  private readonly dusty = new THREE.Color(0.40, 0.31, 0.19)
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
    // Nearest first, so that what is hidden is never painted. Leaves and ground are dear, and there are layers of them.
    this.renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id)

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), skyMaterial(this.sunward, this.now))
    this.sky.frustumCulled = false
    this.sky.renderOrder = 2 // after everything that stands before it
    this.pmrem = new THREE.PMREMGenerator(this.renderer)
    this.bolt.visible = this.bolt.frustumCulled = false
    this.scene.add(this.sky, this.bolt)
    this.scene.fog = this.fog

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.05
    this.sun.shadow.radius = 2.5
    const { camera } = this.sun.shadow
    camera.near = 1
    camera.far = 260
    this.far.castShadow = true
    this.far.shadow.mapSize.set(2048, 2048)
    this.far.shadow.bias = -0.0008
    this.far.shadow.normalBias = 0.25
    this.far.shadow.radius = 1.6
    this.far.shadow.autoUpdate = false
    Object.assign(this.far.shadow.camera, { left: -FAR_REACH, right: FAR_REACH, bottom: -FAR_REACH, top: FAR_REACH, near: 1, far: 520 })
    this.scene.add(this.sun, this.sun.target, this.far, this.far.target, this.fill)

    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.scene.addEventListener('childadded', ({ child }) => child.userData.cold && this.warm(child))
    this.composer.addPass(this.occlusion)
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.6, 1.0))
    this.composer.addPass(new OutputPass())
    this.composer.addPass(this.upscale)
    this.resize()
    window.addEventListener('resize', () => this.resize())
  }

  /** Most pixels to a point: on the screen, and in the picture before it is blown up to fit. */
  private sharpness = { screen: 1.5, picture: 1.5 }

  setQuality(quality: Quality): void {
    this.sharpness = { low: { screen: 1, picture: 0.7 }, medium: { screen: 1.5, picture: 1 }, high: { screen: 1.5, picture: 1.5 }, ultra: { screen: 2, picture: 2 } }[quality]
    this.shadowSize = { low: 1024, medium: 2048, high: 2048, ultra: 4096 }[quality]
    this.far.visible = quality !== 'low'
    this.far.shadow.mapSize.setScalar(quality === 'ultra' ? 4096 : 2048)
    this.far.shadow.map?.dispose()
    this.far.shadow.map = null
    this.farDue = 0
    this.sun.shadow.mapSize.set(this.shadowSize, this.shadowSize)
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.occlusion.colorsOnly = quality === 'low'
    const samples = { low: 0, medium: 2, high: 4, ultra: 4 }[quality]
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples === samples) continue
      target.samples = samples
      target.dispose()
    }
    if (plain.on !== (quality === 'low')) {
      plain.on = quality === 'low'
      this.scene.traverse((node) => {
        if (node instanceof THREE.Mesh) for (const material of [node.material].flat()) material.needsUpdate = true
      })
    }
    this.share = 1
    this.resize()
  }

  private shadowSize = 2048
  /** Rows of pixels in the picture, for things whose size is given in pixels. */
  lines = 1

  /** Of the setting's own sharpness, how much this machine can keep up with. */
  private share = 1
  private slow = 0
  private quick = 0

  /** Draw a smaller picture when frames come late, and a sharper one again when there is time to spare. False if that is no longer enough. */
  keepUp(seconds: number): boolean {
    if (seconds > 0.25) return true // a hitch, or a hidden page: it says nothing about the machine
    this.slow = seconds > 1 / 42 ? this.slow + seconds : Math.max(0, this.slow - seconds * 2)
    this.quick = seconds < 1 / 57 ? this.quick + seconds : Math.max(0, this.quick - seconds * 3)
    const share = this.slow > 1.5 ? Math.max(LEAST_SHARE, this.share - 0.12) : this.quick > this.patience ? Math.min(1, this.share + 0.12) : this.share
    const beaten = this.slow > 1.5 && this.share === LEAST_SHARE
    if (this.slow > 1.5 || this.quick > this.patience) this.slow = this.quick = 0
    if (share === this.share) return !beaten
    // Having gone up and had to come down again, be slower to try the next time.
    if (share < this.share && this.raised) this.patience = Math.min(240, this.patience * 3)
    this.raised = share > this.share
    this.share = share
    this.resize()
    return true
  }

  private patience = 8
  /** The low setting draws its shadows every other frame. */
  private odd = false
  private raised = false

  resize(): void {
    const { innerWidth: width, innerHeight: height } = window
    const { screen, picture } = this.sharpness
    const ratio = Math.min(window.devicePixelRatio, screen)
    // Low goes below the screen's own sharpness, and ultra above it.
    const drawn = this.share * (picture < 1 ? Math.min(ratio, 1) * picture : picture === 2 ? Math.min(2, ratio * 1.4) : Math.min(ratio, picture))
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(width, height)
    this.upscale.enabled = drawn !== ratio
    this.lines = height * drawn
    this.composer.setPixelRatio(drawn)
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
    this.occlusion.mist.color.copy(this.fog.color).multiplyScalar(1.25).lerp(now.glow, 0.10 * (1 - this.night))
    this.fill.intensity = now.fill * (this.indoors ? 2.6 : 1) * (1 + dull * 0.35) + this.flash * 9
    uniforms.uFlash.value = this.flash
    this.fog.color.copy(now.horizon).lerp(now.glow, 0.06).multiplyScalar(0.72)
    // A dust storm is lit by the day behind it, and is only dark at night.
    if (air?.dust) this.fog.color.lerp(this.grey.copy(this.downpour.loose.color).lerp(this.dusty, 0.5).multiplyScalar(0.12 + 0.75 * (1 - this.night)), air.dust * 0.85)
    // Mist lies on the ground for an hour or two after dawn.
    const dawn = underground ? 0 : smoothstep(4.5, 6, hourOfDay) * smoothstep(9, 7, hourOfDay)
    const haze = Math.min(1, (air?.fog ?? 0) + (air?.rain ?? 0) * 0.12)
    this.fog.density = now.fog * (1 + overcast * 0.5 + dawn * 1.3) + haze ** 1.5 * 0.019
    // It pools in low ground from evening until the sun is well up, and after rain.
    this.occlusion.mist.amount = underground || this.indoors ? 0 : (0.10 + 0.55 * Math.max(dawn, dark * 0.7, smoothstep(17.5, 19.5, hourOfDay) * 0.6) + 0.35 * (weather?.wet ?? 0)) * (1 - (air?.wind ?? 0) * 0.6)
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

  /** Lightning, so many metres off. Within a mile it can be seen coming down. */
  strike(metres = Infinity): void {
    this.flash = 1
    if (metres > 1600) return
    const { position: eye } = this.camera
    const ahead = this.camera.getWorldDirection(new THREE.Vector3())
    // Somewhere in front, or nobody would ever see one.
    const angle = Math.atan2(ahead.x, ahead.z) + (Math.random() - 0.5) * 1.1
    // Any further, and it falls behind hills that the rain has already hidden.
    const away = THREE.MathUtils.clamp(metres * 0.4, 110, 230)
    const [across, points] = [new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle)), [] as number[]]
    const fork = (from: THREE.Vector3, steps: number, wide: number, lean: number) => {
      const at = from.clone()
      for (let i = 0; i < steps; i++) {
        const to = at.clone().addScaledVector(across, (Math.random() - 0.5 + lean) * away * 0.055)
        to.y -= away * (0.035 + Math.random() * 0.03)
        const [a, b] = [across.clone().multiplyScalar(wide * (1 - i / steps * 0.6)), across.clone().multiplyScalar(wide * (1 - (i + 1) / steps * 0.6))]
        for (const p of [at.clone().sub(a), at.clone().add(a), to.clone().sub(b), at.clone().add(a), to.clone().add(b), to.clone().sub(b)]) points.push(p.x, p.y, p.z)
        at.copy(to)
        if (steps > 9 && Math.random() < 0.3) fork(at, 5, wide * 0.5, Math.random() < 0.5 ? -0.8 : 0.8)
      }
    }
    fork(new THREE.Vector3(eye.x + Math.sin(angle) * away, eye.y + away * 0.62, eye.z + Math.cos(angle) * away), 15, away * 0.0022, 0)
    this.bolt.geometry.dispose()
    this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    this.bolt.visible = true
  }

  /** Let the mist sink or rise to the height of the ground it would lie on, slowly unless it is far out. */
  settleMist(floor: number, delta: number): void {
    const { mist } = this.occlusion
    mist.floor = Math.abs(floor - mist.floor) > 25 ? floor : THREE.MathUtils.damp(mist.floor, floor, 0.4, delta)
  }

  private air: Weather['air'] | null = null
  private readonly STILL: Weather['air'] = { cover: 0, rain: 0, snow: 0, fog: 0, wind: 0, storm: 0, hail: 0, dust: 0 }

  /** How far from the focus shadows fall. Wide views need more, and get softer edges for it. */
  setShadowReach(reach: number): void {
    const { camera } = this.sun.shadow
    if (camera.right === reach) return
    camera.left = camera.bottom = -reach
    camera.right = camera.top = reach
    camera.updateProjectionMatrix()
  }

  /** Build the shaders of somebody new in the background. Built on sight, they would hold up the game. */
  private warm(root: THREE.Object3D): void {
    // Shaders differ by what they are drawn into, so ask for the ones the scene is drawn with.
    this.renderer.setRenderTarget(this.composer.readBuffer)
    const ready = this.renderer.compileAsync(root, this.camera, this.scene)
    this.renderer.setRenderTarget(null)
    root.userData.cold = ready.then(() => void (root.userData.cold = false))
  }

  render(focus: THREE.Vector3, delta: number): void {
    frameUniforms.uTime.value += delta
    frameUniforms.uFocus.value.copy(focus).y += 1.1
    // Snap to whole shadow texels, or edges crawl as the player walks.
    const texel = (this.sun.shadow.camera.right * 2) / this.shadowSize
    this.sun.target.position.set(Math.round(focus.x / texel) * texel, Math.round(focus.y), Math.round(focus.z / texel) * texel)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunward, 120)
    if (this.far.visible && this.farDue-- <= 0) {
      this.farDue = FAR_EVERY
      const grain = (FAR_REACH * 2) / this.far.shadow.mapSize.x
      this.far.target.position.set(Math.round(focus.x / grain) * grain, Math.round(focus.y), Math.round(focus.z / grain) * grain)
      this.far.position.copy(this.far.target.position).addScaledVector(this.sunward, 260)
      this.far.shadow.needsUpdate = true
    }
    if (plain.on) {
      this.sun.shadow.autoUpdate = false
      this.sun.shadow.needsUpdate = this.odd = !this.odd
    } else this.sun.shadow.autoUpdate = true
    this.sky.position.copy(this.camera.position)
    // A strike flickers: down, up again, and away.
    this.flash = Math.max(0, this.flash - delta * (this.flash > 0.55 && this.flash < 0.7 ? 0.9 : 2.4))
    if (this.flash < 0.35) this.bolt.visible = false
    this.grey.copy(this.fog.color).multiplyScalar(1.5).addScalar(0.03 + this.flash * 0.5)
    this.downpour.update(this.renderer, delta, this.camera.position, this.air ?? this.STILL, this.grey, this.lines / (2 * Math.tan((this.camera.fov * Math.PI) / 360)))
    this.renderer.info.reset()
    this.composer.render(delta)
  }
}
