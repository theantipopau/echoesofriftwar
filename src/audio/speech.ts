import data from '../data/content/voices.json'

export interface Manner {
  timbre: string
  pitch: number
  rate: number
}
/** The parts of a browser's voice that matter to the choice. */
export interface Speaker {
  name: string
  lang: string
  localService: boolean
}
const people = data.people as Record<string, Manner>
const timbres = data.timbres as Record<string, string[]>

/** How somebody speaks, or null for the many whose words are only read. */
export const mannerOf = (id: string | undefined): Manner | null => (id && people[id]) || null

/**
 * The best voice this machine has for a manner: the right timbre first, then the nearest accent.
 * Only voices that live on the machine will do. The others send every line to somebody's server.
 */
export function cast<T extends Speaker>(voices: readonly T[], timbre: string): T | null {
  const rank = ({ name, lang }: T) => {
    // "Female" holds "Male", so names are matched as whole words.
    const known = (list: string[]) => list.some((word) => new RegExp(`\\b${word}\\b`, 'i').test(name))
    const others = Object.keys(timbres).filter((key) => key !== timbre).flatMap((key) => timbres[key])
    const accent = data.accents.findIndex((tag) => lang.replace('_', '-').toLowerCase().startsWith(tag.toLowerCase()))
    return (known(timbres[timbre] ?? []) ? 0 : known(others) ? 200 : 100) + accent
  }
  return voices.filter((voice) => voice.localService && /^en/i.test(voice.lang)).sort((a, b) => rank(a) - rank(b))[0] ?? null
}

/** A speech in breaths: a long one is cut off by some browsers, and a pause between sentences sounds like thought. */
export const breaths = (text: string): string[] => (text.match(/[^.!?]+(?:[.!?]+["'’”]*|$)/g) ?? []).map((part) => part.trim()).filter((part) => /\w/.test(part))

/** The name a recording is filed under: who says it, and every word of it. `scripts/record_voices.py` does the same sum. */
export function keyOf(who: string, text: string): string {
  let h = 0x811c9dc5
  for (const c of [who, '|', text]) for (let i = 0; i < c.length; i++) h = Math.imul(h ^ c.charCodeAt(i), 0x01000193) >>> 0
  return h.toString(16).padStart(8, '0')
}

/** Seconds a line takes to say, near enough to hold a picture for. */
export const lengthOf = (text: string, rate: number): number => (text.split(/\s+/).length / 2.7 + breaths(text).length * 0.35) / rate

/**
 * The shape of the mouth through a recording, a pair for every sixtieth of a second: how open, by how loud it is,
 * and how round, by how low it sounds. Hisses are loud and high, and are made with the teeth together.
 */
export function lipsOf(samples: Float32Array, rate: number): Float32Array {
  const step = Math.floor(rate / 60)
  const count = Math.floor(samples.length / step)
  const [loud, high] = [new Float32Array(count), new Float32Array(count)]
  for (let i = 0; i < count; i++) {
    let [sum, crossings] = [0, 0]
    for (let s = i * step; s < (i + 1) * step; s++) {
      sum += samples[s] ** 2
      if (s > 0 && samples[s] >= 0 !== samples[s - 1] >= 0) crossings++
    }
    loud[i] = Math.sqrt(sum / step)
    high[i] = (crossings * 30) / 1000 // thousands of hertz, near enough
  }
  const full = [...loud].sort((a, b) => a - b)[Math.floor(count * 0.95)] || 1
  const lips = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const open = Math.min(1, loud[i] / full)
    const hiss = Math.min(1, Math.max(0, (high[i] - 1.6) / 1.6))
    lips[i * 2] = open < 0.08 ? 0 : 0.85 * Math.sqrt(open) * (1 - hiss * 0.8)
    lips[i * 2 + 1] = open < 0.08 ? 0 : Math.max(0, 1 - high[i] / 0.55) * 0.8
  }
  return lips
}
