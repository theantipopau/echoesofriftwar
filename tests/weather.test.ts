import { describe, expect, it } from 'vitest'
import { Weather } from '../src/core/Weather'
import data from '../src/data/content/weather.json'
import country from '../src/data/content/worlds/country.json'

const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

describe('weather', () => {
  it('knows every sort of country, and only names weather that exists', () => {
    for (const { biome } of country.zones) expect(Object.keys(data.biomes)).toContain(biome)
    for (const odds of Object.values(data.biomes)) for (const kind of Object.keys(odds)) expect(Object.keys(data.kinds)).toContain(kind)
    for (const biome of Object.keys(data.carried)) expect([...Object.keys(data.biomes), 'default']).toContain(biome)
    for (const kind of Object.keys(data.remarks)) expect(Object.keys(data.kinds)).toContain(kind)
  })

  it('changes over the days, keeps to its country, and never jumps', () => {
    const weather = new Weather(data, dice(7))
    const seen = new Set<string>()
    let before = { ...weather.air }
    for (let n = 0; n < 40000; n++) {
      weather.update(0.5, 0.5 / 60, 'coast')
      seen.add(weather.kind)
      expect(Math.abs(weather.air.cover - before.cover)).toBeLessThan(0.05)
      before = { ...weather.air }
    }
    expect([...seen].sort()).toEqual(Object.keys(data.biomes.coast).sort())
  })

  it('leaves snow behind at the border, soaks the ground, and strikes only in storms', () => {
    const weather = new Weather(data, dice(3))
    weather.set('blizzard', 5, true)
    weather.update(1, 0.01, 'snow')
    expect(weather.kind).toBe('blizzard')
    weather.update(1, 0.01, 'farm')
    expect(weather.kind).not.toBe('blizzard')
    let bolts = 0
    weather.set('storm', 5, true)
    for (let n = 0; n < 60; n++) if (weather.update(1, 0.01, 'farm') !== null) bolts++
    expect(bolts).toBeGreaterThan(3)
    expect(weather.wet).toBeGreaterThan(0.9)
    weather.set('clear', 5, true)
    for (let n = 0; n < 60; n++) expect(weather.update(1, 0.01, 'farm')).toBeNull()
  })

  it('is the same sky after a save, and shrugs off weather it has never heard of', () => {
    const before = new Weather(data, dice(5))
    before.set('storm', 3, true)
    const after = new Weather(data, dice(9))
    after.restore(JSON.parse(JSON.stringify(before.getSnapshot())))
    expect(after.getSnapshot()).toEqual(before.getSnapshot())
    expect(after.air).toEqual(before.air)
    after.restore({ kind: 'frogs', left: 2, wet: 1 })
    expect(after.kind).toBe('storm')
  })
})
