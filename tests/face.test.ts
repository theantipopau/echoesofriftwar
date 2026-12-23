import { describe, expect, it } from 'vitest'
import { faceAge, faceBuild, faceSeed, faceStubble } from '../src/actors/Face'
import country from '../src/data/content/worlds/country.json'
import type { Look } from '../src/world/layout'

describe('faces', () => {
  it('are the same for one person each time, and differ from one person to the next', () => {
    const looks = country.townsfolk.map((folk) => folk.look as unknown as Look)
    expect(faceSeed(looks[0])).toBe(faceSeed(structuredClone(looks[0])))
    const builds = looks.map((look) => faceBuild(faceSeed(look)))
    expect(builds.flat().every((v) => v >= -1 && v <= 1)).toBe(true)
    expect(new Set(builds.map((build) => build.map((v) => v.toFixed(1)).join())).size).toBeGreaterThan(looks.length * 0.95)
    expect(faceBuild(0).every((v) => v === 0)).toBe(true)
  })

  it('are old under grey hair, and never unshaven on a woman', () => {
    const look = (body: Look['body'], hair: string): Look => ({ body, hair, skin: '#d0a07e', wear: [] })
    for (let seed = 1; seed < 40; seed++) {
      expect(faceAge(look('man', '#9a9894'), seed)).toBeGreaterThanOrEqual(0.75)
      expect(faceAge(look('man', '#4a2f1c'), seed)).toBeLessThanOrEqual(0.5)
      expect(faceAge(look('woman', '#b8853c'), seed)).toBeLessThanOrEqual(0.5)
      expect(faceStubble(look('woman', '#4a2f1c'), seed)).toBe(0)
    }
    expect([1, 2, 3, 4, 5, 6].some((seed) => faceStubble(look('man', '#4a2f1c'), seed) > 0.3)).toBe(true)
  })
})
