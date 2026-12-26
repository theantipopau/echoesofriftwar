import type { Biome } from '../world/terrain'
import { arrange, battle, BATTLE_BEAT, choose, cue, harmony, type CueName, type Note, type Part, type TuneName } from './score'
import { INSTRUMENTS, LOOPS, RATE, SOUNDS, type Wave } from './synth'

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
  hail: number
  /** Dust or ash on the wind. */
  grit: number
  /** Rain that has stopped falling but not finished dripping. */
  wet: number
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
  rift: Spot | null
  /** How wide it stands, 0 to 1. */
  riftOpen: number
  crowd: Spot | null
  crowdSize: number
  anvil: Spot | null
  animal: { kind: string; at: Spot } | null
  /** How bad the fight is, from 0 for none to 1 for the worst. */
  threat: number
  /** Whether this is a place the war has reached. */
  war: boolean
}

const VARIATIONS = 4
/** Metres at which a sound has faded to nothing. */
const REACH: Record<string, number> = { howl: 120, anvil: 75, gull: 90, cow: 70, horse: 70, sheep: 60, owl: 90, bird: 60, shout: 45, growl: 40, thunder: 110, burst: 55, horn: 150, slam: 45, creak: 40, flurry: 40, step_dirt: 22, hoof: 45 }
const LOUD: Record<string, number> = {
  hoof: 0.3, whistle: 0.2, step_grass: 0.16, step_dirt: 0.2, step_stone: 0.24, step_wood: 0.27, step_sand: 0.16, step_snow: 0.2, step_water: 0.3, roll: 0.22, swing: 0.3, hit: 0.6, clang: 0.26, anvil: 0.4, fall: 0.5,
  bird: 0.14, owl: 0.26, gull: 0.24, frog: 0.18, drip: 0.18, tap: 0.18, page: 0.2, pickup: 0.3, quest: 0.42, complete: 0.45, level: 0.5, growl: 0.45, hurt: 0.4, howl: 0.35,
  gather: 0.3, flare: 0.4, burst: 0.65, frost: 0.45, ward: 0.42, mend: 0.36, roots: 0.5, thunder: 0.8, treasure: 0.4, rumble: 0.75,
  step_mud: 0.26, step_leaves: 0.2, step_crust: 0.2, puddle: 0.2, gear: 0.07, land: 0.34, pant: 0.12, heave: 0.42, grunt: 0.24, clay: 0.42, flesh: 0.5, slam: 0.7, pass: 0.34, horn: 0.5,
  heart: 0.5, creak: 0.16, flurry: 0.22, crackle: 0.3,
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
/** What a blow sounds like, by what it lands on. */
const STRUCK: Record<string, string> = { clay: 'clay', hide: 'flesh' }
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
  /** Sounds are made off to one side, for a long one takes longer than a frame. */
  private readonly workshop = new Worker(new URL('./workshop.ts', import.meta.url), { type: 'module' })
  private readonly ordered = new Set<string>()
  private readonly loops = new Map<string, { gain: GainNode; pan: StereoPannerNode }>()
  private readonly ear = { x: 0, z: 0, yaw: 0 }
  private volume = 0
  private tunes = 0
  private callIn = 3
  private anvilIn = 1
  private restFor = 2
  private beatIn = 0
  private beat = 0
  private foot = 1
  private ducked = 1
  /** What the last fight was like, so that winning it can be marked. */
  private worst = 0

  constructor() {
    this.workshop.onmessage = ({ data: { key, wave } }: MessageEvent<{ key: string; wave: Wave }>) => {
      const buffer = this.context!.createBuffer(1, wave.length, RATE)
      buffer.getChannelData(0).set(wave)
      this.buffers.set(key, buffer)
    }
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
    this.mix(0.05)
  }

  /** Stand back while somebody is speaking. */
  duck(speaking: boolean): void {
    this.ducked = speaking ? 0.4 : 1
    if (this.context) this.mix(speaking ? 0.15 : 0.7)
  }

  private mix(seconds: number): void {
    const now = this.context!.currentTime
    this.effects.gain.setTargetAtTime(this.volume * (0.4 + 0.6 * this.ducked), now, seconds)
    this.music.gain.setTargetAtTime(this.volume * this.tunes * this.ducked, now, seconds)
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
    // One of everything, the band first. Other variations are made as they are wanted.
    for (const name of Object.keys(INSTRUMENTS)) this.buffer(`play:${name}`)
    for (const name of Object.keys(SOUNDS)) this.buffer(`${name}:0`)
    for (const name of Object.keys(LOOPS)) this.buffer(`loop:${name}`)
  }

  /** A sound, if it has been made. If not, it is ordered, and will be there next time. */
  private buffer(key: string): AudioBuffer | undefined {
    if (!this.ordered.has(key)) {
      this.ordered.add(key)
      this.workshop.postMessage(key)
    }
    return this.buffers.get(key)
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
  play(name: string, at?: Spot, loudness = 1, pitch = 1, side = 0): void {
    this.heard.push(name)
    if (this.heard.length > 200) this.heard.shift()
    if (!this.context || !this.running || !SOUNDS[name]) return
    const spot = at ? this.place(at, REACH[name] ?? 32) : { gain: 1, pan: 0 }
    const gain = spot.gain * loudness * (LOUD[name] ?? 0.35)
    if (gain < 0.004) return
    const v = Math.floor(Math.random() * VARIATIONS)
    const buffer = this.buffer(`${name}:${v}`) ?? this.buffer(`${name}:0`)
    if (buffer) this.start(buffer, gain, spot.pan + side, pitch * (0.94 + Math.random() * 0.12), 0, this.effects)
  }

  /** A footfall. `effort` is 0 at a walk and 1 at a sprint; `wet` is how much rain is lying. Your own feet need no place. */
  step(ground: string, effort: number, wet: number, at?: Spot, weight = 1): void {
    this.foot = -this.foot
    const side = at ? 0 : this.foot * 0.09
    // Harder feet are louder and lower, and so are heavier ones.
    const pitch = (1.05 - effort * 0.1) / Math.sqrt(weight)
    this.play(ground, at, (0.62 + effort * 0.75) * weight, pitch, side)
    if (wet > 0.35 && !['step_water', 'step_snow', 'step_wood', 'step_mud'].includes(ground)) this.play('puddle', at, wet * (0.5 + effort * 0.7), 1, side)
    if (!at) this.play('gear', undefined, 0.35 + effort * 1.1, 1, side)
    if (weight > 1.3) this.play('land', at, (weight - 1) * 0.6, 0.8)
  }

  /** A blow landing: the edge on what they wear, the weight behind it, and the ground under a finisher. */
  blow(at: Spot, struck: string, finisher: boolean): void {
    this.play('hit', at, finisher ? 1 : 0.8, finisher ? 0.86 : 1)
    this.play(STRUCK[struck] ?? 'clang', at, finisher ? 1.1 : 0.7, finisher ? 0.9 : 1)
    if (finisher) this.play('slam', at)
  }

  /** A few bars to mark a moment. Whatever tune was playing gives way. */
  cue(name: CueName): void {
    this.heard.push(`cue_${name}`)
    if (!this.context || !this.running) return
    const parts = cue(name)
    this.tune = null
    this.beat = 0
    this.restFor = Math.max(this.restFor, 4)
    for (const part of parts) this.perform(part)
  }

  /** The country's own scale, which every part is written in. */
  private mode = MODES.farm

  private perform({ instrument, degree, late, gain, seconds }: Part): void {
    const { root, scale } = this.mode
    const played = INSTRUMENTS[instrument]
    const buffer = this.buffer(played ? `play:${instrument}` : `${instrument}:${Math.floor(Math.random() * 2)}`) ?? this.buffer(`${instrument}:0`)
    if (!buffer) return
    const semitones = Math.floor(degree / scale.length) * 12 + scale[((degree % scale.length) + scale.length) % scale.length]
    const pitch = played ? (root * 2 ** (semitones / 12)) / played.as : 1
    // Where they sit: low strings and drums in the middle, the rest to either side.
    const seat = { section: -0.35, spiccato: -0.25, horns: 0.35, choir: 0.1, pipe: 0.18, rim: 0.3, cymbal: 0.4 }[instrument] ?? 0
    this.start(buffer, gain, seat, pitch, late, this.music, Math.min(seconds, buffer.duration / pitch - 0.3))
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
      const buffer = this.buffer(`loop:${name}`)
      if (!buffer) return
      const source = context.createBufferSource()
      source.buffer = buffer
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
    this.loop('hail', open * around.hail * 0.42)
    this.loop('grit', open * around.grit * 0.3 * gust)
    this.loop('roof', indoors ? Math.max(around.rain, around.hail) * 0.4 : 0)
    this.loop('gale', (indoors ? 0.3 : open) * around.gale * 0.26 * gust)
    this.loop('leaves', open * around.leaves * (0.10 + 0.16 * around.gale))
    this.loop('crickets', open * Math.max(0, night - 0.35) * (biome === 'snow' || around.rain > 0.2 ? 0 : biome === 'high' || biome === 'moor' ? 0.02 : 0.06))
    from(around.rift, 60, open * 0.55 * around.riftOpen, 'rift')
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
    if ((this.gustIn -= delta) < 0) {
      this.gustIn = 5 + Math.random() * 9
      this.stir(around)
    }
    this.score(delta, around)
  }

  private gustIn = 4
  /** What the wind and the wet do to things: old trees lean, leaves go by, and eaves drip for a while after rain. */
  private stir({ underground, indoors, leaves, gale, rain, wet }: Surroundings): void {
    if (underground || indoors) return
    const angle = Math.random() * 6.28
    const near = { x: this.ear.x + Math.cos(angle) * 9, z: this.ear.z + Math.sin(angle) * 9 }
    if (gale > 0.3 && leaves > 0.3) this.play(Math.random() < 0.5 ? 'creak' : 'flurry', near, 0.6 + gale)
    else if (gale > 0.3) this.play('flurry', near, gale, 0.8)
    if (rain < 0.1 && wet > 0.25) for (const late of [0, 0.7, 1.9]) setTimeout(() => this.play('drip', near, wet), late * 1000)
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

  /** Music: the band while you fight, and otherwise one of our tunes over slow strings, then a rest. */
  private score(delta: number, { threat, underground, indoors, biome, night, crowdSize, war }: Surroundings): void {
    this.mode = MODES[underground && !indoors ? 'under' : biome]
    if ((this.beatIn -= delta) > 0) return
    if (this.volume * this.tunes < 0.01) return void (this.beatIn = 1)
    const { scale, pace } = this.mode
    const play = (instrument: string, degree: number, gain: number, seconds: number, late = 0) => this.perform({ instrument, degree, gain, seconds, late })
    const harp = (degree: number, gain: number, late = 0) => play(`string${Math.max(0, Math.min(2, Math.floor(degree / scale.length)))}`, degree, gain, 3, late)
    if (threat > 0) {
      if (!this.worst) {
        this.cue('roused')
        this.beat = 0
        this.worst = threat
        this.beatIn = BATTLE_BEAT * 4
        return
      }
      this.worst = Math.max(this.worst, threat)
      for (const part of battle(this.beat++, threat)) this.perform(part)
      this.beatIn = Math.max(-BATTLE_BEAT, this.beatIn) + BATTLE_BEAT
      return
    }
    if (this.worst) {
      // A skirmish just stops. Something worse is worth a chord.
      if (this.worst > 0.35) this.cue('won')
      this.worst = this.beat = 0
      this.tune = null
      this.restFor = 9
    }
    if (this.restFor > 0) {
      this.restFor -= 0.5
      this.beatIn = 0.5
      this.beat = 0
      return
    }
    // Sixteen beats to a phrase, four phrases to a tune. Biomes with fewer notes in their scale bend it to suit.
    const n = this.beat++
    if (!this.tune) this.tune = arrange((this.playing = choose(biome, underground && !indoors, night, crowdSize, war)))
    const beatSeconds = pace * (night > 0.6 ? 1.3 : 1)
    if (n % 8 === 0) {
      harp(0, 0.2)
      harp(scale.length > 5 ? 4 : 3, 0.1, 0.04)
    }
    const chord = harmony(this.playing, n)
    if (chord !== null) {
      // The strings come in under the second phrase, and stay. The war's tune has them all the way through.
      const full = war || n >= 16 ? 1 : 0.45
      play('basses', chord, 0.13 * full, beatSeconds * 7.6)
      play('section', chord + 2, 0.09 * full, beatSeconds * 7.6)
      play('section', chord + 4, 0.08 * full, beatSeconds * 7.6)
      if (war && n >= 32) play('choir', chord, 0.07, beatSeconds * 7.2)
    }
    for (const { degree, beats, voice } of this.tune[n]) {
      if (voice === 'harp') harp(degree, 0.26)
      else play(voice, degree, voice === 'horns' ? 0.17 : 0.13, beatSeconds * beats * 0.92)
    }
    // Now and then the harp fills a gap, so no two hearings are the same.
    if (!this.tune[n].length && Math.random() < 0.14) harp(any([0, 2, 4]), 0.10)
    const over = n === this.tune.length - 1
    this.beatIn = beatSeconds * (n % 16 === 15 ? 1.5 : 1)
    if (!over) return
    this.tune = null
    this.restFor = 14 + Math.random() * 20
  }

  private playing: TuneName = 'road'
  private tune: Note[][] | null = null
  private clock = 0
}
