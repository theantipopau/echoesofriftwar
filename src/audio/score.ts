import music from '../data/content/music.json'

export type TuneName = keyof typeof music.tunes
export type CueName = keyof typeof music.cues
export interface Note {
  degree: number
  beats: number
  voice: 'harp' | 'pipe' | 'horns'
}
/** Something for one instrument to play, `late` seconds from now. Degrees are steps of the country's scale. */
export interface Part {
  instrument: string
  degree: number
  late: number
  gain: number
  seconds: number
}
/** Beats to a phrase. Every phrase fills exactly this. */
export const BAR = 16

/** What starts on each beat of a tune, one list to a beat. Our own tunes, written as steps of the country's scale. */
export function arrange(name: TuneName): Note[][] {
  const { voices, phrases } = music.tunes[name]
  return phrases.flatMap((phrase, i) => {
    const bar: Note[][] = Array.from({ length: BAR }, () => [])
    let at = 0
    for (const [degree, beats] of phrase) {
      for (const voice of voices[i] === 'both' ? (['harp', 'pipe'] as const) : [voices[i] as Note['voice']]) bar[at].push({ degree, beats, voice })
      at += beats
    }
    return bar
  })
}

/** The chord a tune stands on at a beat, or null between changes. */
export const harmony = (name: TuneName, beat: number): number | null => (beat % (BAR / 2) ? null : music.tunes[name].chords[Math.floor(beat / BAR)][(beat % BAR) / (BAR / 2)])

/** Company calls for a dance, the dark for something slow, the war for its own tune, and the road for the road. */
export function choose(biome: string, underground: boolean, night: number, company: number, war = false): TuneName {
  if (war) return 'well'
  if (underground || music.gloomy.includes(biome)) return 'embers'
  if (company > 2 && night < 0.8) return 'hearth'
  return night > 0.6 ? 'embers' : 'road'
}

export const BATTLE_BEAT = music.battle.beat
const CALL = music.battle.call.reduce<{ at: number; notes: Map<number, [number, number]> }>(({ at, notes }, [degree, beats]) => ({ at: at + beats, notes: notes.set(at, [degree, beats]) }), { at: 0, notes: new Map() })
/** Beats before the horns come round again. */
export const CALL_BEATS = CALL.at

/**
 * One beat of a fight. `threat` runs from 0 to 1 and brings the band in by sections:
 * drums and running basses, then strings and rims, then horns and voices for the worst of it.
 */
export function battle(beat: number, threat: number): Part[] {
  const { chords, drums, rim, ostinato, beat: seconds } = music.battle
  const n = beat % BAR
  const chord = chords[Math.floor(beat / BAR) % chords.length]
  const parts: Part[] = []
  const play = (instrument: string, degree: number, gain: number, beats = 1) => parts.push({ instrument, degree, late: 0, gain, seconds: beats * seconds })
  if (drums[n] !== '.') play('taiko', 0, drums[n] === 'X' ? 0.6 + threat * 0.2 : 0.3 + threat * 0.15, 6)
  play('spiccato', chord + ostinato[n], n % 4 ? 0.12 : 0.2)
  if (n === 0) play('basses', chord, 0.28, BAR)
  if (threat > 0.35) {
    if (rim[n] !== '.') play('rim', 0, 0.16, 2)
    if (n === 0) for (const step of [0, 2, 4]) play('section', chord + step, 0.13, BAR)
    if (n % 2 === 0) play('spiccato', chord + ostinato[n] + 7, 0.08)
  }
  if (threat > 0.7) {
    const called = CALL.notes.get(beat % CALL_BEATS)
    if (called) play('horns', called[0], 0.22, called[1])
    if (n === 0) play('choir', chord, 0.13, BAR)
    if (beat % (BAR * 4) === BAR * 4 - 10) play('cymbal', 0, 0.12, 20)
  }
  return parts
}

export const cue = (name: CueName): Part[] => (music.cues[name] as Array<[string, number, number, number, number]>).map(([instrument, degree, late, gain, seconds]) => ({ instrument, degree, late, gain, seconds }))
