import type { Biome } from '../world/terrain'
import { arrange, choose, type Note } from './score'
import { drone, level, LOOPS, pipe, pluck, RATE, SOUNDS, type Wave } from './synth'

export interface Spot {
  x: number
  z: number
}

/** What there is to hear from where you stand. Levels are 0..1. */
export interface Surroundings {
  wind: number
  /** How hard it is raining, and whether it is blowing a gale. */
  rain: number
  gale: number
  leaves: number
  night: number
  biome: Biome
  underground: boolean
  /** Under a roof, with the weather outside. */
  indoors: boolean
  hour: number
  /** Nearest of each, if near enough to hear. */
  sea: Spot | null
  stream: Spot | null
  fire: Spot | null
  crowd: Spot | null
  crowdSize: number
  anvil: Spot | null
  animal: { kind: string; at: Spot } | null
  fighting: boolean
}

const VARIATIONS = 4
/** Metres at which a sound has faded to nothing. */
const REACH: Record<string, number> = { howl: 120, anvil: 75, gull: 90, cow: 70, horse: 70, sheep: 60, owl: 90, bird: 60, shout: 45, growl: 40, thunder: 110, burst: 55 }
const LOUD: Record<string, number> = {
  step_grass: 0.16, step_dirt: 0.2, step_stone: 0.24, step_wood: 0.27, step_sand: 0.16, step_snow: 0.2, step_water: 0.3, roll: 0.22, swing: 0.3, hit: 0.6, clang: 0.26, anvil: 0.4, fall: 0.5,
  bird: 0.14, owl: 0.26, gull: 0.24, frog: 0.18, drip: 0.18, tap: 0.18, page: 0.2, pickup: 0.3, quest: 0.42, complete: 0.45, level: 0.5, growl: 0.45, hurt: 0.4, howl: 0.35,
  gather: 0.3, flare: 0.4, burst: 0.65, frost: 0.45, ward: 0.42, mend: 0.36, roots: 0.5, thunder: 0.8, treasure: 0.4, rumble: 0.75,
}
/** Notes of the scale each country improvises on, in semitones above its own low string. */
const MODES: Record<Biome | 'under', { root: number; scale: number[]; pace: number }> = {
  coast: { root: 146.8, scale: [0, 2, 3, 5, 7, 9, 10], pace: 0.42 },
  wood: { root: 130.8, scale: [0, 2, 3, 5, 7, 9, 10], pace: 0.5 },
  scar: { root: 123.5, scale: [0, 1, 3, 5, 7, 8, 10], pace: 0.62 },
  high: { root: 130.8, scale: [0, 2, 3, 5, 7, 8, 10], pace: 0.55 },
  moor: { root: 116.5, scale: [0, 3, 5, 7, 10], pace: 0.6 },
  pine: { root: 123.5, scale: [0, 2, 3, 7, 8], pace: 0.6 },
  snow: { root: 130.8, scale: [0, 2, 3, 7, 9], pace: 0.7 },
  marsh: { root: 110, scale: [0, 2, 3, 5, 6, 9, 10], pace: 0.58 },
  farm: { root: 146.8, scale: [0, 2, 4, 5, 7, 9, 10], pace: 0.36 },
  elder: { root: 138.6, scale: [0, 2, 4, 6, 7, 9, 11], pace: 0.66 },
  ash: { root: 103.8, scale: [0, 1, 4, 5, 7, 8, 11], pace: 0.72 },
  steppe: { root: 130.8, scale: [0, 2, 4, 7, 9], pace: 0.46 },
  under: { root: 98, scale: [0, 1, 5, 7, 8], pace: 0.9 },
}
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]

/** The ears of the game. Silent until the first key or click, as browsers insist. */
export class Sound {
  /** What was last played, newest last, for tests. */
  readonly heard: string[] = []
  private context: AudioContext | null = null
  private effects!: GainNode
  private music!: GainNode
  private echo!: GainNode
  private readonly buffers = new Map<string, AudioBuffer>()
  private readonly loops = new Map<string, { gain: GainNode; pan: StereoPannerNode }>()
  private readonly ear = { x: 0, z: 0, yaw: 0 }
  private volume = 0
  private tunes = 0
  private callIn = 3
  private anvilIn = 1
  private restFor = 6
  private beatIn = 0
  private beat = 0

  constructor() {
    const wake = () => {
      this.open()
      void this.context?.resume()
    }
    for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, wake, { capture: true })
    document.addEventListener('visibilitychange', () => void (document.hidden ? this.context?.suspend() : this.context?.resume()))
  }

  get running(): boolean {
    return this.context?.state === 'running'
  }

  /** How loud each endless sound is now, for tests. */
  get levels(): Record<string, number> {
    return Object.fromEntries([...this.loops].map(([name, { gain }]) => [name, gain.gain.value]))
  }

  setVolumes(volume: number, music: number): void {
    ;[this.volume, this.tunes] = [volume, music]
    if (!this.context) return
    this.effects.gain.setTargetAtTime(volume, this.context.currentTime, 0.05)
    this.music.gain.setTargetAtTime(volume * music, this.context.currentTime, 0.05)
  }

  private open(): void {
    if (this.context || !window.AudioContext) return
    const context = (this.context = new AudioContext())
    // Many blows at once must not crackle.
    const limiter = context.createDynamicsCompressor()
    limiter.connect(context.destination)
    this.effects = context.createGain()
    this.music = context.createGain()
    this.echo = context.createGain()
    const hall = context.createConvolver()
    // Unlike other sounds, an echo must be at the device's own rate.
    const rate = context.sampleRate
    const tail = context.createBuffer(2, rate * 1.8, rate)
    for (const side of [0, 1]) tail.getChannelData(side).forEach((_, i, all) => (all[i] = (Math.random() * 2 - 1) * Math.exp(-i / (rate * 0.38))))
    hall.buffer = tail
    this.echo.gain.value = 0.05
    this.effects.connect(limiter)
    this.music.connect(limiter)
    this.effects.connect(this.echo).connect(hall).connect(limiter)
    const air = context.createGain()
    air.gain.value = 0.16
    this.music.connect(air).connect(hall)
    this.effects.gain.value = this.music.gain.value = 0
    this.setVolumes(this.volume, this.tunes)
  }

  private buffer(key: string, make: () => Wave): AudioBuffer {
    let buffer = this.buffers.get(key)
    if (!buffer) {
      const wave = make()
      buffer = this.context!.createBuffer(1, wave.length, RATE)
      buffer.getChannelData(0).set(wave)
      this.buffers.set(key, buffer)
    }
    return buffer
  }

  /** Loudness and side of something at a distance. */
  private place(at: Spot, reach: number): { gain: number; pan: number } {
    const [dx, dz] = [at.x - this.ear.x, at.z - this.ear.z]
    const gap = Math.hypot(dx, dz)
    const near = Math.max(0, 1 - gap / reach)
    // Right of the view is -cos, +sin, as it is for the player's own steps.
    const side = gap < 0.5 ? 0 : (-dx * Math.cos(this.ear.yaw) + dz * Math.sin(this.ear.yaw)) / gap
    return { gain: near * near, pan: side * Math.min(1, gap / 6) * 0.8 }
  }

  /** Play something once. Without a place, it is in your head: menus and good news. */
  play(name: string, at?: Spot, loudness = 1): void {
    this.heard.push(name)
    if (this.heard.length > 200) this.heard.shift()
    if (!this.context || !this.running || !SOUNDS[name]) return
    const spot = at ? this.place(at, REACH[name] ?? 32) : { gain: 1, pan: 0 }
    const gain = spot.gain * loudness * (LOUD[name] ?? 0.35)
    if (gain < 0.004) return
    const v = Math.floor(Math.random() * VARIATIONS)
    this.start(this.buffer(`${name}${v}`, () => level(SOUNDS[name](v), 0.95)), gain, spot.pan, 0.94 + Math.random() * 0.12, 0, this.effects)
  }

  /** `hold` lets go of a long sound after so many seconds. */
  private start(buffer: AudioBuffer, gain: number, pan: number, rate: number, late: number, into: AudioNode, hold = 0): void {
    const context = this.context!
    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const [volume, side] = [context.createGain(), context.createStereoPanner()]
    volume.gain.value = gain
    side.pan.value = pan
    source.connect(volume).connect(side).connect(into)
    source.start(context.currentTime + late)
    if (!hold) return
    const end = context.currentTime + late + hold
    volume.gain.setTargetAtTime(0, end, 0.09)
    source.stop(end + 0.6)
  }

  private loop(name: string, loudness: number, pan = 0): void {
    let voice = this.loops.get(name)
    if (!voice) {
      if (loudness < 0.005) return
      const context = this.context!
      const source = context.createBufferSource()
      source.buffer = this.buffer(name, () => level(LOOPS[name](), 0.9, false))
      source.loop = true
      voice = { gain: context.createGain(), pan: context.createStereoPanner() }
      voice.gain.gain.value = 0
      source.connect(voice.gain).connect(voice.pan).connect(this.effects)
      source.start(0, Math.random() * source.buffer.duration)
      this.loops.set(name, voice)
    }
    voice.gain.gain.setTargetAtTime(loudness, this.context!.currentTime, 0.6)
    voice.pan.pan.setTargetAtTime(pan, this.context!.currentTime, 0.2)
  }

  update(delta: number, ear: Spot & { yaw: number }, around: Surroundings): void {
    Object.assign(this.ear, { x: ear.x, z: ear.z, yaw: ear.yaw })
    if (!this.context || !this.running) return
    const { underground: under, indoors, night, biome } = around
    const open = under ? 0 : 1
    // Wind comes and goes. Two slow waves that never fall into step.
    this.clock += delta
    const gust = 0.72 + 0.28 * Math.sin(this.clock * 0.37) * Math.sin(this.clock * 0.131 + 1)
    const from = (at: Spot | null, reach: number, loudness: number, name: string) => {
      const { gain, pan } = at ? this.place(at, reach) : { gain: 0, pan: 0 }
      this.loop(name, gain * loudness, pan * 0.8)
    }
    this.loop('wind', open * around.wind * 0.3 * gust)
    this.loop('rain', open * around.rain * 0.34)
    this.loop('roof', indoors ? around.rain * 0.4 : 0)
    this.loop('gale', (indoors ? 0.3 : open) * around.gale * 0.26 * gust)
    this.loop('leaves', open * around.leaves * (0.10 + 0.16 * around.gale))
    this.loop('crickets', open * Math.max(0, night - 0.35) * (biome === 'snow' || around.rain > 0.2 ? 0 : biome === 'high' || biome === 'moor' ? 0.02 : 0.06))
    this.loop('deep', under && !indoors ? 0.4 : 0)
    from(around.sea, 130, 0.4, 'sea')
    from(around.stream, 34, 0.34, 'stream')
    from(around.fire, 16, 0.5, 'fire')
    from(around.crowd, 30, Math.min(1, around.crowdSize / 7) * 0.16, 'murmur')
    this.echo.gain.setTargetAtTime(indoors ? 0.09 : under ? 0.5 : 0.05, this.context.currentTime, 0.3)

    if ((this.anvilIn -= delta) < 0) {
      this.anvilIn = 1.05 + (Math.random() < 0.15 ? 2.5 : 0)
      if (around.anvil) this.play('anvil', around.anvil)
    }
    if ((this.callIn -= delta) < 0) {
      // The birds are loudest at first light.
      this.callIn = (1.6 + Math.random() * 4) * (around.hour > 4.5 && around.hour < 8 ? 0.4 : 1)
      this.call(around)
    }
    this.score(delta, around)
  }

  /** Whatever is about says something: a beast, a bird, or water off a roof of stone. */
  private call({ underground, indoors, hour, night, biome, animal, leaves, sea, rain, gale }: Surroundings): void {
    const angle = Math.random() * 6.28
    const near = (reach: number) => ({ x: this.ear.x + Math.cos(angle) * reach, z: this.ear.z + Math.sin(angle) * reach })
    if (indoors) return
    if (underground) return this.play('drip', near(8 + Math.random() * 10))
    const calls: Record<string, string> = { sheep: 'sheep', cow: 'cow', hen: 'hen', horse: 'horse', horse_grey: 'horse' }
    if (animal && calls[animal.kind] && Math.random() < 0.45) return this.play(calls[animal.kind], animal.at)
    if (biome === 'marsh' && Math.random() < 0.3 + night * 0.5) return this.play('frog', near(10))
    if (night > 0.55) {
      if (Math.random() < 0.18) this.play(biome === 'moor' || biome === 'high' || biome === 'snow' ? 'howl' : 'owl', near(45))
      return
    }
    // Birds sit out bad weather.
    if (Math.max(rain, gale) > 0.4) return
    if (sea && Math.random() < 0.4) return this.play('gull', near(30))
    if (Math.random() < 0.25 + leaves * 0.7 + (hour > 4.5 && hour < 8 ? 0.4 : 0)) this.play('bird', near(12 + Math.random() * 18))
  }

  /** Music: a drum while you fight; otherwise one of our tunes on harp and pipe over a bowed string, then a rest. */
  private score(delta: number, { fighting, underground, indoors, biome, night, crowdSize }: Surroundings): void {
    if ((this.beatIn -= delta) > 0) return
    if (this.volume * this.tunes < 0.01) return void (this.beatIn = 1)
    const { root, scale, pace } = MODES[underground && !indoors ? 'under' : biome]
    const note = (degree: number, gain: number, late = 0) => {
      const semitones = Math.floor(degree / scale.length) * 12 + scale[((degree % scale.length) + scale.length) % scale.length]
      const octave = Math.max(0, Math.min(2, Math.floor(semitones / 12)))
      const buffer = this.buffer(`string${octave}`, () => level(pluck(110 * 2 ** octave, 3.2, 0.42 - octave * 0.08, octave + 5), 0.9))
      this.start(buffer, gain, (Math.random() - 0.5) * 0.4, ((root / 110) * 2 ** (semitones / 12)) / 2 ** octave, late, this.music)
    }
    const sing = (name: string, make: () => Wave, at: number, degree: number, gain: number, seconds: number) => {
      const semitones = Math.floor(degree / scale.length) * 12 + scale[degree % scale.length]
      this.start(this.buffer(name, () => level(make(), 0.9)), gain, name === 'pipe' ? 0.18 : -0.1, (root * 2 ** (semitones / 12)) / at, 0, this.music, seconds)
    }
    if (fighting) {
      if (this.beat % 32 === 0) sing('drone', () => drone(73.4, 9), 146.8, 0, 0.30, 6)
      this.tune = null
      const n = this.beat++ % 16
      if ([0, 3, 6, 8, 11, 14].includes(n)) this.start(this.buffer(`drum${n % 3}`, () => level(SOUNDS.drum(n % 3), 0.95)), n % 8 ? 0.42 : 0.7, 0, 1, 0, this.music)
      if (n % 8 === 0) note(n ? -3 : 0, 0.32)
      if (n % 4 === 2 && Math.random() < 0.6) note(Math.floor(Math.random() * 4), 0.2)
      this.restFor = 9
      this.beatIn = 0.21
      return
    }
    if (this.restFor > 0) {
      this.restFor -= 0.5
      this.beatIn = 0.5
      this.beat = 0
      return
    }
    // Sixteen beats to a phrase, four phrases to a tune. Biomes with fewer notes in their scale bend it to suit.
    const n = this.beat++
    this.tune ??= arrange(choose(biome, underground && !indoors, night, crowdSize))
    const beatSeconds = pace * (night > 0.6 ? 1.3 : 1)
    if (n % 8 === 0) {
      note(0, 0.24)
      note(scale.length > 5 ? 4 : 3, 0.12, 0.04)
    }
    if (n % 16 === 0) sing('drone', () => drone(73.4, 9), 146.8, 0, 0.17, beatSeconds * 15)
    for (const { degree, beats, voice } of this.tune[n]) {
      if (voice === 'harp') note(degree, 0.26)
      else sing('pipe', () => pipe(293.7, 5), 146.8, degree, 0.13, beatSeconds * beats * 0.92)
    }
    // Now and then the harp fills a gap, so no two hearings are the same.
    if (!this.tune[n].length && Math.random() < 0.14) note(any([0, 2, 4]), 0.10)
    const over = n === this.tune.length - 1
    this.beatIn = beatSeconds * (n % 16 === 15 ? 1.5 : 1)
    if (!over) return
    this.tune = null
    this.restFor = 16 + Math.random() * 26
  }

  private tune: Note[][] | null = null
  private clock = 0
}
