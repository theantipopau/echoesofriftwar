import { describe, expect, it } from 'vitest'
import { faceBuild, faceSeed } from '../src/actors/Face'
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
})
