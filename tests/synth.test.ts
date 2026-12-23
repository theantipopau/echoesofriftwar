import { describe, expect, it } from 'vitest'
import { INSTRUMENTS, level, LOOPS, RATE, render, SOUNDS } from '../src/audio/synth'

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
  it('has an instrument for every part, in tune with the note it stands for', () => {
    for (const [name, { as }] of Object.entries(INSTRUMENTS)) {
      const wave = render(`play:${name}`)
      expect(wave.every(Number.isFinite), name).toBe(true)
      expect(loudness(wave), name).toBeGreaterThan(0.02)
      // A true note repeats itself after a whole number of its own cycles; an octave either way will do.
      const [from, cycle] = [Math.round(0.35 * RATE), RATE / as]
      const alike = [1, 2].map((many) => {
        const lag = Math.round(cycle * many)
        let [same, a, b] = [0, 0, 0]
        for (let i = from; i < from + 4000; i++) {
          same += wave[i] * wave[i + lag]
          a += wave[i] ** 2
          b += wave[i + lag] ** 2
        }
        return same / Math.sqrt(a * b)
      })
      expect(Math.max(...alike), name).toBeGreaterThan(0.6)
    }
  })
  it('tells one kind of ground from another', () => {
    // How often a wave crosses nothing says how bright it sounds.
    const bright = (name: string) => {
      const wave = render(`${name}:1`)
      return wave.reduce((sum, v, i) => sum + (i && v * wave[i - 1] < 0 ? 1 : 0), 0) / wave.length
    }
    expect(bright('step_leaves')).toBeGreaterThan(bright('step_mud') * 1.5)
    expect(bright('step_crust')).toBeGreaterThan(bright('step_snow'))
  })
})
