import music from '../data/content/music.json'

export type TuneName = keyof typeof music.tunes
export interface Note {
  degree: number
  beats: number
  voice: 'harp' | 'pipe'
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

/** Company calls for a dance, the dark for something slow, and the road for the road. */
export function choose(biome: string, underground: boolean, night: number, company: number): TuneName {
  if (underground || music.gloomy.includes(biome)) return 'embers'
  if (company > 2 && night < 0.8) return 'hearth'
  return night > 0.6 ? 'embers' : 'road'
}
