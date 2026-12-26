/**
 * Every sound in the game, made from arithmetic: there are no recordings.
 * Nothing here touches the browser, so the tests can listen to it.
 */
export const RATE = 24000
export type Wave = Float32Array
type Over = number | ((t: number) => number)

/** Repeatable randomness, so that a sound is the same sound on every visit. */
function dice(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1)
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61)
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296
  }
}
const at = (value: Over, t: number) => (typeof value === 'number' ? value : value(t))
const make = (seconds: number, sample: (t: number, i: number) => number): Wave => Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => sample(i / RATE, i))
const hiss = (seconds: number, roll: () => number): Wave => make(seconds, () => roll() * 2 - 1)
/** Rises for `attack` seconds, then dies away, losing two thirds every `decay`. */
const hit = (t: number, attack: number, decay: number) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay))
const shape = (wave: Wave, gain: (t: number) => number): Wave => wave.map((v, i) => v * gain(i / RATE))
/** Nothing, up to 1 and back to nothing over `seconds`. */
const swell = (t: number, seconds: number) => (t < 0 || t > seconds ? 0 : Math.sin((Math.PI * t) / seconds))

function mix(...waves: Array<[Wave, number, number?]>): Wave {
  const out = new Float32Array(Math.max(...waves.map(([wave, , from = 0]) => wave.length + Math.round(from * RATE))))
  for (const [wave, gain, from = 0] of waves) {
    const start = Math.round(from * RATE)
    for (let i = 0; i < wave.length; i++) out[start + i] += wave[i] * gain
  }
  return out
}

/** A two-pole filter whose pitch may move as it goes. */
function filter(wave: Wave, kind: 'low' | 'band' | 'high', pitch: Over, q = 0.8): Wave {
  const out = new Float32Array(wave.length)
  let [low, band] = [0, 0]
  for (let i = 0; i < wave.length; i++) {
    const g = Math.tan((Math.PI * Math.min(RATE * 0.45, Math.max(20, at(pitch, i / RATE)))) / RATE)
    const high = (wave[i] - low - (g + 1 / q) * band) / (1 + g / q + g * g)
    const middle = band + g * high
    const bottom = low + g * middle
    band = middle + g * high
    low = bottom + g * middle
    out[i] = kind === 'low' ? bottom : kind === 'band' ? middle / q : high
  }
  return out
}

function tone(seconds: number, pitch: Over, harmonics: readonly number[] = [1]): Wave {
  let phase = 0
  return make(seconds, (t) => {
    phase += at(pitch, t) / RATE
    return harmonics.reduce((sum, gain, n) => sum + gain * Math.sin(2 * Math.PI * phase * (n + 1)), 0)
  })
}

/** A throat: a buzz shaped by the resonances of a mouth. */
function voice(seconds: number, pitch: Over, mouth: Array<[pitch: Over, gain: number, q: number]>, breath: number, roll: () => number): Wave {
  let phase = 0
  const source = make(seconds, (t) => {
    phase = (phase + at(pitch, t) / RATE) % 1
    return (phase < 0.4 ? Math.sin((phase / 0.4) * Math.PI) : 0) - 0.25 + (roll() * 2 - 1) * breath
  })
  return mix(...mouth.map(([f, gain, q]): [Wave, number] => [filter(source, 'band', f, q), gain]))
}

/** A plucked string: a burst of noise going round a loop that dulls it. */
export function pluck(pitch: number, seconds: number, dull = 0.5, seed = 1): Wave {
  const roll = dice(seed)
  const size = RATE / pitch
  const loop = Float32Array.from({ length: Math.ceil(size) + 1 }, () => roll() * 2 - 1)
  const out = new Float32Array(Math.round(seconds * RATE))
  let last = 0
  for (let i = 0; i < out.length; i++) {
    const back = i - size
    const v = back < 0 ? loop[i % loop.length] : out[Math.floor(back)] * (1 - (back % 1)) + out[Math.min(i - 1, Math.floor(back) + 1)] * (back % 1)
    last = last * dull + v * (1 - dull)
    out[i] = last * 0.997
  }
  return shape(out, (t) => Math.min(1, (seconds - t) * 8))
}

/** A wooden pipe: mostly one tone, a little breath, and a waver that comes in late. */
export function pipe(pitch: number, seconds: number): Wave {
  const breath = filter(hiss(seconds, dice(501)), 'band', pitch * 2, 2)
  const body = tone(seconds, (t) => pitch * (1 + 0.005 * Math.min(1, t / 0.7) * Math.sin(t * 31)), [1, 0.26, 0.10, 0.03])
  return shape(mix([body, 0.8], [breath, 0.16]), (t) => Math.min(1, t / 0.07) * Math.min(1, (seconds - t) * 5))
}

/** Two low strings bowed together, a fifth apart. */
export function drone(pitch: number, seconds: number): Wave {
  const bow = (f: number) => tone(seconds, (t) => f * (1 + 0.0016 * Math.sin(t * 4.1)), [1, 0.5, 0.36, 0.22, 0.15, 0.09])
  return shape(filter(mix([bow(pitch), 1], [bow(pitch * 1.4983), 0.55], [bow(pitch * 1.003), 0.6]), 'low', (t) => 420 + 260 * swell(t, seconds)), (t) => swell(t, seconds) ** 0.7)
}

const bell = (seconds: number, base: number, partials: Array<[ratio: number, gain: number, decay: number]>): Wave =>
  mix(...partials.map(([ratio, gain, decay]): [Wave, number] => [shape(tone(seconds, base * ratio), (t) => hit(t, 0.001, decay)), gain]))

const step = (roll: () => number, thud: number, scuff: number, pitch: number, grain: number): Wave => {
  const gravel = make(0.24, () => (roll() < grain ? roll() * 2 - 1 : 0) + (roll() * 2 - 1) * 0.12)
  return mix(
    [shape(tone(0.12, (t) => 95 - t * 380), (t) => hit(t, 0.004, 0.022)), thud],
    [shape(filter(gravel, 'band', pitch, 0.9), (t) => hit(t, 0.008, 0.035) + 0.6 * hit(t - 0.07, 0.01, 0.03)), scuff],
  )
}

const chirp = (from: number, to: number, seconds: number, wobble = 0): Wave =>
  shape(tone(seconds, (t) => from + (to - from) * (t / seconds) + Math.sin(t * 190) * wobble), (t) => swell(t, seconds))

/** One-shot sounds. `v` picks a variation, so no two footsteps need match. */
export const SOUNDS: Record<string, (v: number) => Wave> = {
  /** Thunder across the hills: no crack left in it, only the roll. */
  rumble: (v) => {
    const roll = dice(620 + v)
    const claps = Array.from({ length: 7 }, (_, i) => [0.2 + i * (0.35 + roll() * 0.35), 0.4 + roll() * 0.6] as const)
    return shape(filter(hiss(5.5, roll), 'low', (t) => 190 - t * 18), (t) => claps.reduce((sum, [from, gain]) => sum + gain * hit(t - from, 0.09, 0.55), 0))
  },
  step_grass: (v) => step(dice(v + 1), 0.5, 1.3, 2600 + v * 260, 0.25),
  step_dirt: (v) => step(dice(v + 11), 0.9, 1, 1250 + v * 120, 0.2),
  /** A shod foot: a clop with some weight of earth behind it. */
  hoof: (v) => mix([bell(0.14, 205 + v * 22, [[1, 1, 0.028], [2.6, 0.45, 0.016], [4.3, 0.16, 0.008]]), 0.75], [step(dice(v + 41), 1.1, 0.7, 760 + v * 70, 0.12), 0.8]),
  whistle: (v) => shape(tone(0.62, (t) => (t < 0.24 ? 1500 + t * 2600 : 2250 - (t - 0.24) * 2100) + v * 12, [1, 0.05]), (t) => swell(t, 0.24) * 0.9 + swell(Math.max(0, t - 0.27), 0.34)),
  step_stone: (v) => mix([step(dice(v + 21), 0.7, 0.8, 2100 + v * 150, 0.1), 1], [shape(tone(0.05, 820 + v * 60), (t) => hit(t, 0.001, 0.008)), 0.35]),
  step_wood: (v) => mix([step(dice(v + 31), 0.6, 0.35, 900, 0.1), 1], [bell(0.2, 170 + v * 14, [[1, 1, 0.035], [2.3, 0.4, 0.02], [3.9, 0.2, 0.01]]), 0.9]),
  step_sand: (v) => step(dice(v + 41), 0.35, 1.2, 1700 + v * 100, 0.5),
  step_snow: (v) => step(dice(v + 51), 0.5, 1.5, 720 + v * 70, 0.6),
  step_water: (v) => {
    const roll = dice(v + 61)
    const drops = Array.from({ length: 7 }, (_, i): [Wave, number, number] => [chirp(500 + roll() * 500, 1100 + roll() * 900, 0.04), 0.25, 0.05 + i * 0.03 + roll() * 0.03])
    return mix([shape(filter(hiss(0.4, roll), 'band', (t) => 1500 - t * 2200, 0.7), (t) => hit(t, 0.02, 0.08)), 1], ...drops)
  },
  roll: (v) => shape(filter(hiss(0.5, dice(v + 71)), 'low', (t) => 900 + swell(t, 0.5) * 900), (t) => swell(t, 0.5) * (0.6 + 0.4 * Math.sin(t * 40))),
  swing: (v) => shape(filter(hiss(0.3, dice(v + 81)), 'band', (t) => 500 + swell(t, 0.26) * (1700 + v * 260), 1.6), (t) => swell(t, 0.26) ** 2),
  hit: (v) => mix(
    [shape(tone(0.25, (t) => 150 - t * 380 + v * 8), (t) => hit(t, 0.002, 0.05)), 1.1],
    [shape(filter(hiss(0.2, dice(v + 91)), 'band', 900 + v * 120, 0.7), (t) => hit(t, 0.001, 0.028)), 1.4],
  ),
  clang: (v) => mix(
    [bell(0.9, 1150 + v * 130, [[1, 0.5, 0.12], [1.47, 0.4, 0.2], [2.09, 0.35, 0.11], [2.76, 0.3, 0.08], [3.9, 0.2, 0.05]]), 0.8],
    [shape(filter(hiss(0.1, dice(v + 101)), 'high', 2500), (t) => hit(t, 0.001, 0.012)), 0.7],
  ),
  anvil: (v) => bell(1.1, 1480 + v * 25, [[1, 0.6, 0.26], [1.52, 0.35, 0.17], [2.4, 0.25, 0.1], [0.5, 0.2, 0.05], [4.1, 0.15, 0.03]]),
  fall: (v) => mix([shape(tone(0.35, (t) => 85 - t * 110), (t) => hit(t, 0.006, 0.09)), 1.2], [shape(filter(hiss(0.5, dice(v + 111)), 'low', 700), (t) => hit(t, 0.02, 0.1)), 1]),
  bow: (v) => mix([shape(pluck(150 + v * 9, 0.4, 0.35, v + 3), (t) => hit(t, 0.001, 0.07)), 1], [shape(filter(hiss(0.35, dice(v + 121)), 'band', (t) => 2600 - t * 3000, 1.5), (t) => swell(t - 0.03, 0.3)), 0.4]),
  gather: (v) => shape(mix([tone(0.45, (t) => 190 + t * 520 + v * 8, [1, 0.4, 0.3]), 0.5], [filter(hiss(0.45, dice(v + 401)), 'band', (t) => 700 + t * 4200, 3), 0.8]), (t) => (t / 0.45) ** 1.6 * Math.min(1, (0.45 - t) * 14)),
  flare: (v) => shape(filter(hiss(0.7, dice(v + 411)), 'band', (t) => 1900 - t * 1900 + v * 60, 0.8), (t) => hit(t, 0.012, 0.16)),
  burst: (v) => mix([shape(tone(0.7, (t) => 120 * Math.exp(-t * 5) + 34, [1, 0.5]), (t) => hit(t, 0.004, 0.16)), 1.2], [shape(filter(hiss(0.9, dice(v + 421)), 'low', (t) => 2600 * Math.exp(-t * 6) + 240), (t) => hit(t, 0.004, 0.2)), 1]),
  frost: (v) => mix([shape(filter(hiss(1.1, dice(v + 431)), 'high', 2600), (t) => swell(t, 0.8)), 0.6], ...Array.from({ length: 9 }, (_, i): [Wave, number, number] => [bell(0.3, 1900 + dice(v * 17 + i + 1)() * 2600, [[1, 1, 0.05], [2.7, 0.4, 0.02]]), 0.24, 0.08 + i * 0.055])),
  ward: (v) => mix([bell(1.8, 147 + v * 3, [[1, 1, 0.6], [1.5, 0.6, 0.5], [2.02, 0.4, 0.3], [3.1, 0.2, 0.15]]), 0.8], [shape(filter(hiss(0.7, dice(v + 441)), 'low', 420), (t) => hit(t, 0.05, 0.2)), 0.9]),
  mend: () => mix(...[392, 494, 587, 784].map((f, i): [Wave, number, number] => [pluck(f, 1.6, 0.4, i + 1), 0.5, i * 0.12])),
  roots: (v) => {
    const roll = dice(v + 451)
    return mix([shape(filter(hiss(1.1, roll), 'low', 520), (t) => swell(t, 0.9)), 1.1], ...Array.from({ length: 9 }, (_, i): [Wave, number, number] => [bell(0.12, 260 + roll() * 420, [[1, 1, 0.014], [2.3, 0.5, 0.008]]), 0.55, 0.03 + i * 0.05 + roll() * 0.04]))
  },
  thunder: (v) => mix([shape(filter(hiss(0.25, dice(v + 461)), 'high', 900), (t) => hit(t, 0.001, 0.035)), 1.3], [shape(filter(hiss(2.6, dice(v + 471)), 'low', (t) => 900 * Math.exp(-t * 2.4) + 80), (t) => hit(t, 0.006, 0.6) * (0.7 + 0.3 * Math.sin(t * 23 + v))), 1.4]),
  treasure: () => mix(...[523, 659, 784, 1047].map((f, i): [Wave, number, number] => [bell(1.4, f, [[1, 1, 0.45], [2, 0.3, 0.25], [3, 0.12, 0.12]]), 0.4, i * 0.075])),
  door: (v) => mix([shape(filter(tone(0.5, (t) => 90 + t * 60, [1, 0.7, 0.6, 0.4]), 'band', 600, 2), (t) => swell(t, 0.4) * (0.4 + 0.6 * dice(v + Math.floor(t * 45))())), 0.45], [bell(0.25, 95, [[1, 1, 0.08], [2.3, 0.4, 0.04]]), 0.8]),
  chest: (v) => mix([bell(0.3, 210, [[1, 1, 0.06], [2.7, 0.4, 0.03]]), 0.9], [shape(filter(tone(0.7, (t) => 60 + t * 50, [1, 0.8, 0.7, 0.6, 0.5, 0.4]), 'band', 900, 2), (t) => swell(t - 0.08, 0.55) * (0.4 + 0.6 * dice(v + Math.floor(t * 70))())), 0.6]),
  page: (v) => shape(filter(hiss(0.32, dice(v + 131)), 'band', (t) => 2300 + swell(t, 0.3) * 2400, 0.8), (t) => swell(t, 0.3) * (0.5 + 0.5 * Math.sin(t * 120 + v))),
  tap: () => mix([bell(0.09, 640, [[1, 1, 0.012], [2.6, 0.3, 0.006]]), 1]),
  pickup: () => mix([pluck(587, 0.7, 0.4), 0.8], [pluck(880, 0.8, 0.4, 2), 0.8, 0.09]),
  quest: () => mix([pluck(294, 1.8, 0.45), 0.9], [pluck(440, 1.8, 0.45, 2), 0.8, 0.16], [pluck(587, 2, 0.45, 3), 0.8, 0.32]),
  complete: () => mix([pluck(294, 2, 0.45), 0.8], [pluck(370, 2, 0.45, 2), 0.8, 0.13], [pluck(440, 2, 0.45, 3), 0.8, 0.26], [pluck(587, 2.4, 0.4, 4), 1, 0.45], [pluck(220, 2.4, 0.5, 5), 0.8, 0.45]),
  level: () => mix(...[220, 330, 440, 554, 659, 880].map((f, i): [Wave, number, number] => [pluck(f, 2.4, 0.42, i + 1), 0.7, i * 0.1])),
  hurt: (v) => shape(voice(0.32, (t) => 150 - t * 170 + v * 9, [[620, 1, 5], [1080, 0.6, 7], [2450, 0.25, 8]], 0.25, dice(v + 141)), (t) => hit(t, 0.02, 0.09)),
  shout: (v) => shape(voice(0.55, (t) => 165 + swell(t, 0.5) * 60 - v * 10, [[(t) => 500 + swell(t, 0.5) * 260, 1, 5], [1150, 0.7, 7], [2500, 0.3, 8]], 0.18, dice(v + 151)), (t) => swell(t, 0.5) ** 0.6),
  growl: (v) => shape(voice(1, (t) => 62 + Math.sin(t * 7) * 6 + v * 4, [[340, 1, 3], [820, 0.7, 4], [1700, 0.3, 4]], 0.6, dice(v + 161)), (t) => swell(t, 1) * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 24))),
  yelp: (v) => shape(tone(0.3, (t) => 1150 - t * 1900 + v * 70, [1, 0.5, 0.3, 0.12]), (t) => swell(t, 0.28)),
  howl: (v) => shape(tone(2.8, (t) => 330 + v * 14 + 190 * Math.min(1, t * 2.2) - Math.max(0, t - 1.9) * 150 + Math.sin(t * 31) * 4, [1, 0.32, 0.12, 0.05]), (t) => Math.min(1, t * 4) * Math.min(1, (2.8 - t) * 1.1)),
  skitter: (v) => {
    const roll = dice(v + 171)
    return mix([shape(filter(hiss(0.7, roll), 'high', 3200), (t) => swell(t, 0.7) * 0.5), 1], ...Array.from({ length: 14 }, (_, i): [Wave, number, number] => [bell(0.03, 1700 + roll() * 1500, [[1, 1, 0.004]]), 0.7, i * 0.045 + roll() * 0.02]))
  },
  cackle: (v) => mix(...[0, 0.13, 0.25, 0.38].map((from, i): [Wave, number, number] => [shape(voice(0.12, (t) => 330 - i * 28 + v * 15 - t * 500, [[780, 1, 4], [1650, 0.8, 6], [3000, 0.3, 6]], 0.3, dice(v + i + 181)), (t) => swell(t, 0.12)), 1 - i * 0.12, from])),
  sheep: (v) => shape(voice(0.9, (t) => 300 + v * 34 + Math.sin(t * 2 * Math.PI * 9) * 22, [[760, 1, 5], [1500, 0.7, 6], [2700, 0.35, 7]], 0.1, dice(v + 191)), (t) => swell(t, 0.9) ** 0.5 * (0.72 + 0.28 * Math.sin(t * 2 * Math.PI * 9))),
  cow: (v) => shape(voice(1.9, (t) => 92 + swell(t, 1.9) * 34 + v * 5, [[(t) => 260 + swell(t, 1.9) * 240, 1, 4], [900, 0.35, 6]], 0.08, dice(v + 201)), (t) => swell(t, 1.9) ** 0.6),
  hen: (v) => mix(...[0, 0.2, 0.37, 0.6].map((from, i): [Wave, number, number] => [shape(voice(0.11, (t) => 470 + v * 30 + (i === 3 ? 230 : 0) - t * 900, [[1050, 1, 5], [2200, 0.6, 6]], 0.12, dice(v + i + 211)), (t) => swell(t, 0.11)), 0.8, from])),
  horse: (v) => shape(voice(1.3, (t) => 760 - t * 330 + v * 25 + Math.sin(t * 2 * Math.PI * 13) * 60, [[900, 1, 4], [1900, 0.8, 5], [3300, 0.3, 6]], 0.25, dice(v + 221)), (t) => Math.min(1, t * 9) * Math.max(0, 1 - t / 1.3) * (0.7 + 0.3 * Math.sin(t * 2 * Math.PI * 13))),
  gull: (v) => mix(...[0, 0.42, 0.75].map((from, i): [Wave, number, number] => [shape(tone(0.34, (t) => 1050 + v * 60 + swell(t, 0.34) * 520 - t * 500, [1, 0.6, 0.35, 0.2]), (t) => swell(t, 0.34)), 1 - i * 0.2, from])),
  bird: (v) => {
    const roll = dice(v + 231)
    const base = 2300 + roll() * 1700
    let when = 0
    return mix(...Array.from({ length: 4 + Math.floor(roll() * 6) }, (): [Wave, number, number] => {
      const long = 0.05 + roll() * 0.11
      const from = when
      when += long + 0.03 + roll() * 0.09
      return [chirp(base * (0.8 + roll() * 0.5), base * (0.8 + roll() * 0.5), long, roll() < 0.35 ? 260 : 0), 0.6 + roll() * 0.4, from]
    }))
  },
  owl: (v) => mix(...([[0, 0.28], [0.55, 0.16], [0.78, 0.55]] as const).map(([from, long]): [Wave, number, number] => [shape(tone(long, (t) => 365 + v * 12 - t * 40, [1, 0.12, 0.05]), (t) => swell(t, long) ** 0.7), 1, from])),
  frog: (v) => mix(...[0, 0.36].map((from): [Wave, number, number] => [shape(tone(0.26, 640 + v * 90, [1, 0.5, 0.3]), (t) => swell(t, 0.26) * (0.5 + 0.5 * Math.sin(t * 2 * Math.PI * (38 + v * 4)))), 1, from])),
  drip: (v) => mix([chirp(900 + v * 170, 1700 + v * 210, 0.05), 1], [chirp(1000 + v * 170, 1500 + v * 200, 0.04), 0.4, 0.13]),
  /** Marsh and sodden ground: a slap going in, and a suck coming out. */
  step_mud: (v) => mix(
    [step(dice(v + 501), 0.9, 0.5, 520 + v * 60, 0.15), 1],
    [shape(filter(hiss(0.3, dice(v + 505)), 'band', (t) => 380 + t * 2600, 3), (t) => swell(t - 0.07, 0.17)), 1.5],
  ),
  /** Leaf litter: a tread with a dozen dry things breaking under it. */
  step_leaves: (v) => {
    const roll = dice(v + 511)
    const crackle = Array.from({ length: 13 }, (): [Wave, number, number] => [shape(filter(hiss(0.03, roll), 'band', 2400 + roll() * 3600, 1.6), (t) => hit(t, 0.0008, 0.005)), 0.4 + roll() * 1.3, roll() * 0.17])
    return mix([step(roll, 0.45, 0.9, 3000 + v * 200, 0.3), 1], ...crackle)
  },
  /** Salt crust, clinker and dry steppe: thin and brittle. */
  step_crust: (v) => {
    const roll = dice(v + 521)
    const breaks = Array.from({ length: 7 }, (): [Wave, number, number] => [bell(0.04, 1500 + roll() * 1900, [[1, 1, 0.005], [1.7, 0.5, 0.003]]), 0.25 + roll() * 0.4, roll() * 0.09])
    return mix([step(roll, 0.55, 1.2, 1900 + v * 140, 0.55), 1], ...breaks)
  },
  /** Standing water thrown up by a boot. It goes over the top of whatever is underneath. */
  puddle: (v) => shape(filter(hiss(0.26, dice(v + 531)), 'band', (t) => 2700 - t * 6200 + v * 160, 0.8), (t) => hit(t, 0.012, 0.045)),
  /** Mail, buckles and leather, moving with whoever wears them. */
  gear: (v) => {
    const roll = dice(v + 541)
    const links = Array.from({ length: 10 }, (): [Wave, number, number] => [bell(0.05, 3100 + roll() * 3400, [[1, 1, 0.008], [1.43, 0.6, 0.005]]), 0.12 + roll() * 0.3, roll() * 0.11])
    return mix([shape(filter(hiss(0.2, roll), 'band', 700 + v * 60, 1.4), (t) => swell(t, 0.16)), 0.5], ...links)
  },
  land: (v) => mix([shape(tone(0.3, (t) => 105 - t * 210), (t) => hit(t, 0.004, 0.06)), 1.3], [shape(filter(hiss(0.3, dice(v + 551)), 'low', 1300), (t) => hit(t, 0.006, 0.05)), 1]),
  /** Out of breath: in, and out. */
  pant: (v) => {
    const air = (seed: number, f: number, long: number) => shape(filter(filter(hiss(long, dice(seed)), 'band', f, 1.5), 'low', 3400), (t) => swell(t, long) ** 1.4)
    return mix([air(v + 561, 1500 + v * 50, 0.3), 0.7], [air(v + 565, 950 + v * 40, 0.42), 1, 0.36])
  },
  /** The last of three blows, with the shoulder behind it. */
  heave: (v) => mix(
    [shape(filter(hiss(0.46, dice(v + 571)), 'band', (t) => 260 + swell(t, 0.42) * (1050 + v * 120), 1.5), (t) => swell(t, 0.42) ** 2.2), 1],
    [shape(filter(hiss(0.46, dice(v + 575)), 'low', 240), (t) => swell(t, 0.42) ** 2), 0.9],
  ),
  /** The hero, putting everything into it. */
  grunt: (v) => shape(voice(0.26, (t) => 128 + v * 9 - t * 150, [[540, 1, 4], [980, 0.6, 6], [2300, 0.2, 8]], 0.35, dice(v + 581)), (t) => hit(t, 0.03, 0.07)),
  /** Fired clay and bundled reed, which is what the Dry Host has instead of armour. */
  clay: (v) => {
    const roll = dice(v + 591)
    const shards = Array.from({ length: 8 }, (_, i): [Wave, number, number] => [bell(0.09, 1250 + roll() * 2300, [[1, 1, 0.012], [1.61, 0.6, 0.008], [2.9, 0.3, 0.005]]), 0.7 - i * 0.05, 0.004 + roll() * 0.16])
    return mix([bell(0.2, 420 + v * 35, [[1, 1, 0.03], [1.58, 0.7, 0.02], [2.75, 0.4, 0.01]]), 1], [shape(filter(hiss(0.12, roll), 'band', 2100, 0.8), (t) => hit(t, 0.0008, 0.016)), 1.1], ...shards)
  },
  /** Into hide and what is under it. */
  flesh: (v) => mix(
    [shape(filter(hiss(0.24, dice(v + 601)), 'low', (t) => 900 - t * 2600), (t) => hit(t, 0.002, 0.04)), 1.4],
    [shape(filter(hiss(0.22, dice(v + 605)), 'band', (t) => 700 + t * 1800, 2.5), (t) => hit(t - 0.02, 0.02, 0.03)), 0.7],
  ),
  /** Felt more than heard, under a finishing blow. */
  slam: (v) => mix([shape(tone(0.9, (t) => 38 + 62 * Math.exp(-t * 16) + v), (t) => hit(t, 0.004, 0.2)), 1.4], [shape(filter(hiss(0.5, dice(v + 611)), 'low', (t) => 1500 * Math.exp(-t * 14) + 110), (t) => hit(t, 0.002, 0.09)), 0.9]),
  /** A blade that did not find you. */
  pass: (v) => shape(filter(hiss(0.34, dice(v + 615)), 'band', (t) => 2600 - t * 5200 + v * 140, 3), (t) => swell(t, 0.3) ** 3),
  /** A war horn a field away. One note, and a second that thinks better of it. */
  horn: (v) => {
    const blow = (long: number, f: number) => shape(filter(tone(long, (t) => f * (0.94 + 0.06 * Math.min(1, t * 9)) * (1 + 0.004 * Math.sin(t * 27)), [1, 0.8, 0.62, 0.5, 0.36, 0.24, 0.15]), 'low', (t) => 260 + 900 * swell(t, long)), (t) => Math.min(1, t * 9) * Math.min(1, (long - t) * 5))
    return mix([blow(1.1, 138 + v * 3), 1], [blow(1.5, 207 + v * 4), 0.8, 1.0])
  },
  /** Blood in the ears, when there is not much left. */
  heart: () => mix([shape(tone(0.22, (t) => 62 - t * 60), (t) => hit(t, 0.012, 0.045)), 1], [shape(tone(0.22, (t) => 54 - t * 50), (t) => hit(t, 0.012, 0.05)), 0.7, 0.27]),
  /** An old tree leaning on the wind. */
  creak: (v) => shape(filter(tone(1.5, (t) => 58 + v * 9 + swell(t, 1.5) * 30 + Math.sin(t * 13) * 6, [1, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4]), 'band', (t) => 620 + v * 70 + swell(t, 1.5) * 380, 5), (t) => swell(t, 1.5) * (0.45 + 0.55 * dice(v + Math.floor(t * 38))())),
  /** A gust with leaves in it, going by. */
  flurry: (v) => shape(filter(filter(hiss(2.4, dice(v + 621)), 'high', 1100), 'low', (t) => 1500 + swell(t, 2.3) * 4200), (t) => swell(t, 2.3) ** 2 * (0.75 + 0.25 * Math.sin(t * 19 + v))),
  /** Bowstring-tight ice, or stone, a long way down. */
  crackle: (v) => mix(...Array.from({ length: 6 }, (_, i): [Wave, number, number] => [bell(0.5, 300 + dice(v * 9 + i + 631)() * 900, [[1, 1, 0.03], [2.4, 0.5, 0.015]]), 0.6, i * 0.06 + dice(v + i + 641)() * 0.1])),
  /** A skin drum as wide as a door, and the rim of it. */
  taiko: (v) => mix([shape(tone(1.3, (t) => 46 + 40 * Math.exp(-t * 22) + v * 2, [1, 0.25]), (t) => hit(t, 0.004, 0.27)), 1.3], [shape(filter(hiss(0.2, dice(v + 651)), 'low', 900), (t) => hit(t, 0.001, 0.02)), 0.7]),
  rim: (v) => mix([bell(0.12, 420 + v * 24, [[1, 1, 0.014], [1.9, 0.5, 0.009]]), 0.8], [shape(filter(hiss(0.06, dice(v + 655)), 'band', 2600, 1), (t) => hit(t, 0.0008, 0.009)), 0.8]),
  /** Bronze, rolled softly and let go: up for two seconds, away for two. */
  cymbal: (v) => shape(filter(hiss(4.4, dice(v + 661)), 'high', (t) => 5200 - 2400 * Math.min(1, t / 2)), (t) => (t < 2 ? (t / 2) ** 3 : Math.exp(-(t - 2) / 0.6)) * Math.min(1, (4.4 - t) * 4)),
  drum: (v) => mix([shape(tone(0.6, (t) => 74 + 46 * Math.exp(-t * 30) + v * 3), (t) => hit(t, 0.003, 0.14)), 1.2], [shape(filter(hiss(0.1, dice(v + 241)), 'low', 1500), (t) => hit(t, 0.001, 0.014)), 0.5]),
}

/** Fold the tail over the start, so that the end runs into the beginning. */
function seamless(wave: Wave, overlap = 1): Wave {
  const over = Math.round(overlap * RATE)
  const out = wave.slice(0, wave.length - over)
  for (let i = 0; i < over; i++) {
    const t = i / over
    out[i] = wave[i] * Math.sqrt(t) + wave[out.length + i] * Math.sqrt(1 - t)
  }
  return out
}

/** Sounds that never stop, only grow and fade. */
export const LOOPS: Record<string, () => Wave> = {
  wind: () => seamless(shape(filter(hiss(12, dice(301)), 'band', (t) => 330 + 170 * Math.sin(t * 0.9) + 90 * Math.sin(t * 2.3), 1.1), (t) => 0.65 + 0.35 * Math.sin(t * 0.8 + 1))),
  /** Rain on earth and roofs: a wash, with drops near enough to count. */
  rain: () => {
    const roll = dice(309)
    const drops = Array.from({ length: 520 }, (): [Wave, number, number] => {
      const f = 1300 + roll() * 3600
      return [shape(filter(hiss(0.03, roll), 'band', f, 3), (t) => hit(t, 0.0006, 0.004 + roll() * 0.004)), 0.4 + roll() ** 3 * 3, roll() * 8.9]
    })
    return seamless(mix([filter(filter(hiss(9, roll), 'high', 700), 'low', 5200), 0.30], [filter(hiss(9, roll), 'low', 420), 0.22], ...drops))
  },
  /** The same rain from indoors: a dull drumming overhead, and one drip off the eaves. */
  roof: () => {
    const roll = dice(313)
    const taps = Array.from({ length: 300 }, (): [Wave, number, number] => [shape(tone(0.05, 170 + roll() * 260), (t) => hit(t, 0.001, 0.011)), 0.12 + roll() ** 3 * 0.8, roll() * 8.9])
    return seamless(mix([filter(hiss(9, roll), 'low', 520), 0.55], ...taps))
  },
  /** A wind strong enough to howl in the gaps. */
  gale: () => {
    const howl = (seed: number, f: number, late: number) => shape(filter(hiss(13, dice(seed)), 'band', (t) => f + f * 0.35 * Math.sin((t + late) * 0.97) + f * 0.12 * Math.sin((t + late) * 2.9), 9), (t) => 0.35 + 0.65 * Math.max(0, Math.sin((t + late) * 0.97)) ** 2)
    return seamless(mix([shape(filter(hiss(13, dice(310)), 'low', (t) => 420 + 260 * Math.sin(t * 0.97)), (t) => 0.6 + 0.4 * Math.sin(t * 0.97)), 0.7], [howl(311, 420, 0), 1.3], [howl(312, 690, 1.7), 0.7]))
  },
  leaves: () => seamless(shape(filter(filter(hiss(10, dice(302)), 'high', 1500), 'low', 5200), (t) => 0.5 + 0.3 * Math.sin(t * 1.1) + 0.2 * Math.sin(t * 2.9))),
  sea: () => {
    const wash = (seed: number, late: number) => shape(filter(hiss(15, dice(seed)), 'low', (t) => 380 + 1500 * Math.max(0, Math.sin(((t + late) * 2 * Math.PI) / 7)) ** 2), (t) => 0.25 + Math.max(0, Math.sin(((t + late) * 2 * Math.PI) / 7)) ** 2)
    return seamless(mix([wash(303, 0), 1], [wash(304, 3.1), 0.7]))
  },
  stream: () => {
    const roll = dice(305)
    const bubbles = Array.from({ length: 190 }, (): [Wave, number, number] => {
      const f = 420 + roll() * 900
      return [chirp(f, f * (1.2 + roll() * 0.6), 0.03 + roll() * 0.06), 0.1 + roll() * 0.25, roll() * 6.8]
    })
    return seamless(mix([filter(hiss(7, roll), 'band', 950, 0.5), 0.55], ...bubbles))
  },
  fire: () => {
    const roll = dice(306)
    const cracks = Array.from({ length: 60 }, (): [Wave, number, number] => [shape(filter(hiss(0.05, roll), 'band', 1400 + roll() * 2600, 1.4), (t) => hit(t, 0.0008, 0.006)), 0.5 + roll() * 2.2, roll() * 6.9])
    return seamless(mix([shape(filter(hiss(7, roll), 'low', 330), (t) => 0.8 + 0.2 * Math.sin(t * 5)), 0.6], ...cracks))
  },
  crickets: () => {
    const one = (pitch: number, rate: number, late: number) => shape(tone(7, pitch), (t) => Math.max(0, Math.sin((t + late) * 2 * Math.PI * rate)) ** 3 * (0.5 + 0.5 * Math.sin((t + late) * 2 * Math.PI * 27)))
    return seamless(mix([one(4350, 2.1, 0), 1], [one(4720, 1.7, 0.3), 0.6], [one(3980, 2.6, 0.9), 0.4]))
  },
  /** People talking, too far off to follow. */
  murmur: () => {
    const roll = dice(307)
    const words = Array.from({ length: 70 }, (): [Wave, number, number] => {
      const [long, base, open] = [0.1 + roll() * 0.16, 95 + roll() * 125, 330 + roll() * 420]
      return [shape(voice(long, (t) => base - t * 90, [[open, 1, 5], [open * 2.3, 0.5, 7]], 0.1, roll), (t) => swell(t, long)), 0.3 + roll() * 0.5, roll() * 8.7]
    })
    return seamless(filter(mix(...words, [new Float32Array(9 * RATE), 0]), 'low', 1300))
  },
  /** A hole in the sky: two low notes that beat against each other, wind from a dry place, and something like a voice far down. */
  rift: () => {
    const far = (seed: number, pitch: number, late: number) => shape(filter(hiss(13, dice(seed)), 'band', (t) => pitch + 60 * Math.sin(t * 0.97 + late), 14), (t) => 0.5 + 0.5 * Math.sin(t * 0.48 + late))
    return seamless(mix(
      [shape(mix([tone(13, 49, [1, 0.5, 0.2]), 1], [tone(13, 49.7, [1, 0.5, 0.2]), 1]), () => 1), 0.16],
      [filter(hiss(13, dice(811)), 'low', (t) => 300 + 170 * Math.sin(t * 0.97)), 0.8], [far(812, 523, 0), 1.6], [far(813, 784, 2.1), 1.1]))
  },
  /** Ice on earth: hundreds of hard little knocks, and the roar behind them. */
  hail: () => {
    const roll = dice(701)
    const stones = Array.from({ length: 620 }, (): [Wave, number, number] => [bell(0.03, 1900 + roll() * 3600, [[1, 1, 0.003], [1.7, 0.4, 0.002]]), 0.15 + roll() ** 4 * 2.4, roll() * 7.9])
    return seamless(mix([filter(filter(hiss(8, roll), 'high', 1600), 'low', 6500), 0.3], ...stones))
  },
  /** Grit on the wind. It hisses along the ground and never quite stops. */
  grit: () => seamless(shape(filter(filter(hiss(11, dice(702)), 'high', 2300), 'low', (t) => 5200 + 2600 * Math.sin(t * 1.14)), (t) => 0.55 + 0.3 * Math.sin(t * 1.71) + 0.15 * Math.sin(t * 5.7))),
  deep: () => seamless(mix([filter(hiss(9, dice(308)), 'low', (t) => 130 + 40 * Math.sin(t * 0.7)), 1], [shape(tone(9, 55, [1, 0.4]), () => 1), 0.05])),
}

const saw = (count: number) => Array.from({ length: count }, (_, n) => 1 / (n + 1))
/** Many players on one note: none of them quite agree, and that is what makes it sound like a room full. */
function together(pitch: number, seconds: number, parts: readonly number[], bright: (t: number) => number, seed: number, rise: number): Wave {
  const roll = dice(seed)
  const players = [-0.0062, -0.0027, 0.0008, 0.0035, 0.0071].map((off): [Wave, number] => {
    const [rate, late] = [4.6 + roll() * 1.6, roll() * 6]
    return [tone(seconds, (t) => pitch * (1 + off + 0.0022 * Math.min(1, t) * Math.sin((t + late) * rate * 6.283)), parts), 0.4]
  })
  return shape(filter(mix(...players), 'low', bright), (t) => Math.min(1, t / rise) ** 1.3 * Math.min(1, (seconds - t) / 0.7))
}

/**
 * What the band plays. `as` is the pitch each sample stands for: the player bends it from there.
 * Strings are kept in three registers, for one bent too far sounds like a toy.
 */
export const INSTRUMENTS: Record<string, { as: number; make: () => Wave }> = {
  string0: { as: 110, make: () => pluck(110, 3.2, 0.42, 5) },
  string1: { as: 220, make: () => pluck(220, 3.2, 0.34, 6) },
  string2: { as: 440, make: () => pluck(440, 3.2, 0.26, 7) },
  pipe: { as: 146.8, make: () => pipe(293.7, 5) },
  drone: { as: 146.8, make: () => drone(73.4, 9) },
  /** Violas and cellos, swelling into the note. */
  section: { as: 146.8, make: () => together(146.8, 7, saw(12), (t) => 520 + 900 * swell(t, 7), 801, 1.1) },
  /** Basses an octave under them. */
  basses: { as: 146.8, make: () => together(73.4, 7, saw(14), (t) => 260 + 330 * swell(t, 7), 803, 0.6) },
  /** Short bows, for running. */
  spiccato: { as: 146.8, make: () => shape(together(146.8, 0.9, saw(12), (t) => 500 + 2300 * Math.exp(-t * 11), 805, 0.012), (t) => hit(t, 0.008, 0.11)) },
  /** Four horns across a valley. They brighten as they are blown. */
  horns: { as: 146.8, make: () => together(146.8, 4.5, [1, 0.85, 0.7, 0.5, 0.36, 0.24, 0.16, 0.1], (t) => 330 + 1500 * Math.min(1, t * 2.4) * Math.min(1, (4.5 - t) / 2.6), 807, 0.09) },
  /** People singing one open vowel. */
  choir: {
    as: 146.8,
    make: () => {
      const roll = dice(809)
      const singer = (off: number): [Wave, number] => {
        const [rate, late] = [4.9 + roll(), roll() * 5]
        return [voice(6.5, (t) => 293.6 * (1 + off + 0.006 * Math.min(1, t / 1.5) * Math.sin((t + late) * rate * 6.283)), [[640, 1, 5], [1080, 0.6, 7], [2700, 0.16, 8]], 0.12, roll), 0.5]
      }
      return shape(mix(singer(-0.007), singer(-0.002), singer(0.003), singer(0.008)), (t) => Math.min(1, t / 0.9) * Math.min(1, (6.5 - t) / 1.2))
    },
  },
}

/** Make a sound by its key: `hit:2`, `loop:wind` or `play:horns`. This is all the workshop thread does. */
export function render(key: string): Wave {
  const [kind, name] = key.split(':')
  if (kind === 'loop') return level(LOOPS[name](), 0.9, false)
  if (kind === 'play') return level(INSTRUMENTS[name].make(), 0.9)
  return level(SOUNDS[kind](Number(name)), 0.95)
}

/** Loudest sample brought to `peak`, with a hair of fade so nothing clicks. */
export function level(wave: Wave, peak: number, fade = true): Wave {
  const top = wave.reduce((most, v) => Math.max(most, Math.abs(v)), 1e-6)
  const edge = fade ? 60 : 0
  return wave.map((v, i) => (v / top) * peak * (fade ? Math.min(1, i / 8, (wave.length - 1 - i) / edge) : 1))
}
