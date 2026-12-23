import { describe, expect, it } from 'vitest'
import { lean, nextBox } from '../src/ui/Pad'

const box = (left: number, top: number, width = 100, height = 30) => ({ left, top, right: left + width, bottom: top + height })

describe('controller', () => {
  it('ignores a resting stick, then grows evenly to one in any direction', () => {
    expect(lean(0.1, -0.1)).toEqual({ x: 0, y: 0 })
    const slight = lean(0.2, 0)
    expect(slight.x).toBeGreaterThan(0)
    expect(slight.x).toBeLessThan(0.1)
    expect(Math.hypot(...Object.values(lean(1, 1)))).toBeCloseTo(1)
    expect(lean(0, -1).y).toBeCloseTo(-1)
  })

  it('moves to the control you would expect, and stays put at the edge', () => {
    const grid = [box(0, 40), box(120, 0), box(120, 40), box(0, 300, 400)]
    expect(nextBox(box(0, 0), grid, 1, 0)).toBe(1)
    expect(nextBox(box(0, 0), grid, 0, 1)).toBe(0)
    expect(nextBox(box(120, 40), grid, 0, 1)).toBe(3)
    expect(nextBox(box(0, 0), grid, -1, 0)).toBe(-1)
  })
})
