import { describe, expect, it } from 'vitest'
import { PathFinder } from '../src/world/PathFinder'
import enemies from '../src/data/content/enemies.json'
import npcs from '../src/data/content/npcs.json'
import regions from '../src/data/content/regions.json'
import { worldLayout as layout } from '../src/world/layout'
import { Terrain, type Point } from '../src/world/terrain'

const land = new Terrain(layout)

/** Every fact here is in docs/LORE_BIBLE.md. */
describe('the coast keeps its shape', () => {
  it('has the town west of a castle on a hill above it', () => {
    const [castle, town] = [layout.flats[0], layout.flats[1]]
    expect(town.at[0]).toBeLessThan(castle.at[0])
    expect(land.height(...castle.at) - land.height(...town.at)).toBeGreaterThan(15)
  })

  it('has open sea west of the harbour, and the island reached by its causeway', () => {
    expect(land.height(-100, 20)).toBeLessThan(-1)
    for (const [x, z] of layout.causeway.path) expect(land.height(x, z)).toBeGreaterThan(1)
    expect(land.height(...layout.island.at)).toBeGreaterThan(3)
    expect(land.height(-150, -20)).toBeLessThan(-2)
  })

  it('has a river that falls to the sea without a dry stretch', () => {
    let previous = Infinity
    for (const [x, z] of layout.river.path.slice(1, -1)) {
      const level = land.waterLevel(x, z)
      expect(level).toBeLessThanOrEqual(previous)
      expect(level - land.height(x, z)).toBeGreaterThan(1)
      previous = level
    }
    expect(previous).toBeLessThan(0.3)
  })
})

describe('the country beyond', () => {
  it('has rivers that only run downhill, and lakes that hold water', () => {
    for (const { path, levels } of layout.streams) {
      expect(levels).toHaveLength(path.length)
      expect([...levels].sort((a, b) => b - a)).toEqual(levels)
      for (const [x, z] of path) expect(land.height(x, z), `river bed at ${x},${z}`).toBeLessThan(land.waterLevel(x, z) - 0.5)
    }
    for (const { name, at, level } of layout.lakes.filter((lake) => !lake.islets)) expect(land.height(...at), name).toBeLessThan(level - 1)
  })

  it('has roads that stay dry, or cross on a bridge, and can be walked', () => {
    const bridges = layout.places.filter((place) => place.deck).map((place) => place.at)
    for (const road of layout.roads) {
      for (let i = 0; i < road.length - 1; i++) {
        const [a, b] = [road[i], road[i + 1]]
        const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)
        for (let k = 0; k < steps; k++) {
          const [x, z] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
          if (bridges.some((at) => Math.hypot(at[0] - x, at[1] - z) < 9)) continue
          expect(land.height(x, z), `dry at ${x.toFixed()},${z.toFixed()}`).toBeGreaterThan(Math.max(0.5, land.waterLevel(x, z)))
          expect(land.slope(x, z), `slope at ${x.toFixed()},${z.toFixed()}`).toBeLessThan(0.85)
        }
      }
    }
  })

  it('has a wall of mountains with three ways through', () => {
    const highest = (z: number) => Math.max(...Array.from({ length: 36 }, (_, i) => land.height(1100 + i * 12, z)))
    for (const z of [-800, -300, 400, 800, 1600, 2000]) expect(highest(z), `z ${z}`).toBeGreaterThan(110)
    const passes = land.layout.roads.filter((road) => road.some(([x]) => x < 1250) && road.some(([x]) => x > 1450))
    expect(passes).toHaveLength(3)
    for (const road of passes) expect(Math.max(...road.map(([x, z]) => land.height(x, z)))).toBeLessThan(80)
    expect(land.coverAt(1880, -100).steppe).toBeGreaterThan(0.5)
  })
  it('places every point of interest, NPC and foe from real content', () => {
    const everyPoi = regions.flatMap((region) => region.pointsOfInterest.map((poi) => poi.id))
    expect(Object.keys(layout.pois).sort()).toEqual(everyPoi.sort())
    for (const region of regions) {
      const residents = [...region.npcPool, ...('stateVariants' in region ? region.stateVariants!.flatMap((variant) => variant.additionalNpcIds ?? []) : [])]
      for (const id of residents) expect(layout.npcs[id] ?? layout.routines[id], id).toBeTruthy()
      for (const poi of region.pointsOfInterest) expect(land.zoneAt(...layout.pois[poi.id].at).region, poi.id).toBe(region.id)
    }
    for (const id of [...Object.keys(layout.npcs), ...Object.keys(layout.routines)]) expect(npcs.some((npc) => npc.id === id), id).toBe(true)
    for (const { foes, at } of layout.encounters) {
      expect(land.height(at[0], at[1]), `foes at ${at}`).toBeGreaterThan(land.waterLevel(...at))
      for (const id of Object.keys(foes)) {
        expect(enemies.some((enemy) => enemy.id === id), id).toBe(true)
        expect(layout.foes, id).toHaveProperty(id)
      }
    }
  })

  it('keeps everyday life out of the water', () => {
    const spots = [...layout.townsfolk.flatMap((person) => person.routine), ...Object.values(layout.routines).flat()]
    for (const { at } of spots) expect(land.height(...at), `spot ${at}`).toBeGreaterThan(land.waterLevel(...at))
  })
})

describe('PathFinder', () => {
  it('walks round a wall, and gives up on a sealed yard', () => {
    const wall = new PathFinder((x, z) => Math.abs(z) < 1 && x > -12 && x < 12)
    const path = wall.find([0, -6], [0, 6])!
    expect(path[path.length - 1]).toEqual([0, 6])
    expect(path.some(([x]) => Math.abs(x) >= 11)).toBe(true)
    const sealed = new PathFinder((x, z) => Math.max(Math.abs(x), Math.abs(z)) > 4 && Math.max(Math.abs(x), Math.abs(z)) < 7)
    expect(sealed.find([0, 0], [20, 0])).toBeNull()
  })
})
