export const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const
export type Quality = (typeof QUALITIES)[number]

export interface Settings {
  quality: Quality
  /** The game picks the quality, and lowers it if this machine cannot keep up. */
  auto: boolean
  cameraSpeed: number
  shake: boolean
  textSize: number
  /** 0..1. Music and voices are shares of the whole. */
  volume: number
  music: number
  voice: number
}

/** What a graphics card can be expected to manage, going by its name. */
export function guessQuality(card: string): Quality {
  if (/SwiftShader|Basic Render|llvmpipe|Mali|Adreno|PowerVR/i.test(card)) return 'low'
  if (/Intel/i.test(card) && !/Iris|Arc/i.test(card)) return 'low'
  if (/Radeon(\(TM\))? (Graphics|Vega \d+ Graphics|R\d Graphics)/i.test(card)) return 'low'
  return /Iris|Arc(\(TM\))? (?![AB]\d{3})|Radeon(\(TM\))? \d{3}M|Apple|GTX (6|7|9|10|16)\d\d|MX\d{3}/i.test(card) ? 'medium' : 'high'
}

const KEY = 'echoes_of_riftwar_three_settings'
export const settings: Settings = { quality: 'high', auto: true, cameraSpeed: 1, shake: true, textSize: 1, volume: 0.8, music: 0.6, voice: 0.9 }

try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>
  // Before there was an automatic choice, everybody was given high. Only something else was chosen.
  if (saved.auto === undefined && saved.quality) {
    if (saved.quality === 'high') delete saved.quality
    else saved.auto = false
  }
  Object.assign(settings, saved)
  if (!saved.quality) settings.quality = firstQuality()
} catch {
  // Unreadable settings are not worth stopping for: the defaults stand.
}

/** A phone, or a computer that draws with its main processor's own graphics, starts plainer. What the player chooses is kept. */
export function firstQuality(): Quality {
  if (matchMedia('(pointer: coarse)').matches) return 'low'
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' })
  const card = String(gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? '')
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return guessQuality(card)
}

const listeners: Array<(settings: Settings) => void> = []

/** Run now, and again whenever a setting changes. */
export function onSettings(apply: (settings: Settings) => void): void {
  listeners.push(apply)
  apply(settings)
}

export function changeSettings(change: Partial<Settings>): void {
  Object.assign(settings, change)
  localStorage.setItem(KEY, JSON.stringify(settings))
  listeners.forEach((apply) => apply(settings))
}
