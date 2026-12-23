import { describe, expect, it } from 'vitest'
import { level, LOOPS, SOUNDS } from '../src/audio/synth'

const loudness = (wave: Float32Array) => Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length)

describe('synthesised sound', () => {
  it('is finite, audible, and ends in silence', () => {
    for (const [name, make] of Object.entries(SOUNDS)) {
      for (const v of [0, 3]) {
        const wave = level(make(v), 0.9)
        expect(wave.every(Number.isFinite), name).toBe(true)
        expect(loudness(wave), name).toBeGreaterThan(0.015)
        expect(Math.abs(wave[wave.length - 1]), name).toBeLessThan(0.01)
      }
    }
  })
  it('loops without a jump where the end meets the start', () => {
    for (const [name, make] of Object.entries(LOOPS)) {
      const wave = level(make(), 0.9, false)
      expect(wave.every(Number.isFinite), name).toBe(true)
      expect(loudness(wave), name).toBeGreaterThan(0.02)
      const jump = wave.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - wave[i - 1])) : 0), 0)
      expect(Math.abs(wave[0] - wave[wave.length - 1]), name).toBeLessThanOrEqual(jump)
    }
  })
})
