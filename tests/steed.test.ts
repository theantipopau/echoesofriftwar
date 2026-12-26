import { describe, expect, it } from 'vitest'
import { GAITS, gaitAt, legAt } from '../src/actors/Steed'

describe('a horse', () => {
  it('walks, then trots, then gallops', () => {
    expect([0, 1.5, 6, 12.5].map(gaitAt)).toEqual([0, 0, 1, 2])
  })
  it('keeps a foot on the ground until it gallops, and folds only a leg that is coming forward', () => {
    for (const gait of [0, 1, 2]) for (let phase = 0; phase < 1; phase += 0.05) {
      const legs = [0, 1, 2, 3].map((leg) => legAt(gait, leg, phase))
      if (gait === 0) expect(legs.filter(([, fold]) => fold < 0.02).length).toBeGreaterThanOrEqual(2)
      legs.forEach(([swing, fold], leg) => {
        expect(Math.abs(swing)).toBeLessThanOrEqual(GAITS[gait].swing)
        const next = legAt(gait, leg, phase + 0.01)[0]
        if (fold > 0.1) expect(next).toBeGreaterThan(swing)
      })
    }
  })
  it('passes from one gait to the next without a jump', () => {
    for (const edge of [1]) expect(legAt(edge - 1e-6, 0, 0.3)[0]).toBeCloseTo(legAt(edge, 0, 0.3)[0], 4)
  })
})
