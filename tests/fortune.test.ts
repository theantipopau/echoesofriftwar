import { describe, expect, it } from 'vitest'
import ItemManager from '../src/core/content/ItemManager'
import { forge, isHidden, rollFind } from '../src/core/Fortune'
import interiors from '../src/data/content/worlds/interiors.json'
import { planRoom, type RoomData } from '../src/world/Dungeon'
import { worldLayout as layout } from '../src/world/layout'
import { Terrain } from '../src/world/terrain'

const items = new ItemManager()
await items.load()
const many = (source: Parameters<typeof rollFind>[0], danger: number) => Array.from({ length: 4000 }, () => rollFind(source, danger, items.getItems())).filter((item) => item !== undefined)

describe('rare finds', () => {
  it('come back from a save exactly as they were', () => {
    for (const find of many('boss', 8).slice(0, 300)) expect(items.getItem(find.id)).toEqual(find)
  })
  it('are better than the plain thing, and never made from something famous', () => {
    for (const find of many('boss', 8).slice(0, 300)) {
      const plain = items.getItem(find.id.split('~')[0])!
      expect(['common', 'uncommon', 'rare']).toContain(plain.rarity)
      for (const [stat, value] of Object.entries(plain.stats)) expect(find.stats[stat as 'attack']!).toBeGreaterThanOrEqual(value)
    }
  })
  it('are seldom on common foes, always on leaders, and seldom legendary', () => {
    expect(many('foe', 5).length).toBeLessThan(320)
    const boss = many('boss', 5)
    expect(boss.length).toBe(4000)
    const legends = boss.filter(({ rarity }) => rarity === 'legendary').length
    expect(legends).toBeGreaterThan(300)
    expect(legends).toBeLessThan(700)
  })
  it('cannot be made up', () => {
    for (const id of ['nothing', 'iron_dagger~nothing~epic', 'iron_dagger~keen~common', '~~']) expect(forge(id, (base) => items.getItem(base))).toBeUndefined()
  })
})

describe('hidden chests', () => {
  it('are in some houses, and in others for another story', () => {
    const [one, two] = [1, 2].map((seed) => layout.places.map((_, i) => isHidden(seed, i)))
    const share = one.filter(Boolean).length / one.length
    expect(share).toBeGreaterThan(0.22)
    expect(share).toBeLessThan(0.38)
    expect(one).not.toEqual(two)
  })
  it('have room to stand in every kind of house', () => {
    for (const [name, data] of Object.entries(interiors.houses as unknown as Record<string, RoomData>)) {
      const { nook } = planRoom(data)
      expect(Math.min(...[...data.goods.map(({ at }) => at), data.stand].map(([x, z]) => Math.hypot(x - nook[0], z - nook[1]))), name).toBeGreaterThan(0.9)
    }
  })
})

it('no ruin stands in water or hangs off a slope', () => {
  const land = new Terrain(layout)
  const ruins = layout.places.filter(({ asset }) => ['burnt_wagon', 'stake_row', 'helm_posts', 'bolt_thrower', 'broken_wall', 'summer_stone'].includes(asset))
  expect(ruins.length).toBeGreaterThan(60)
  const bad = ruins.filter(({ at: [x, z] }) => {
    const heights = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([a, b]) => land.height(x + a, z + b))
    return Math.max(...heights) - Math.min(...heights) > 2.2 || land.waterLevel(x, z) > heights[0] - 0.3
  })
  expect(bad.map(({ at }) => at.join(','))).toEqual([])
})
