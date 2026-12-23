export const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const
export type Quality = (typeof QUALITIES)[number]

export interface Settings {
  quality: Quality
  cameraSpeed: number
  shake: boolean
  textSize: number
  /** 0..1. Music and voices are shares of the whole. */
  volume: number
  music: number
  voice: number
}

const KEY = 'echoes_of_riftwar_three_settings'
export const settings: Settings = { quality: 'high', cameraSpeed: 1, shake: true, textSize: 1, volume: 0.8, music: 0.6, voice: 0.9 }

try {
  // A phone starts with the plainer picture. What the player chooses is kept.
  if (matchMedia('(pointer: coarse)').matches) settings.quality = 'low'
  Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? '{}'))
} catch {
  // Unreadable settings are not worth stopping for: the defaults stand.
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
