import { expect, it } from 'vitest'
import { BoxGeometry, CylinderGeometry } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import dungeons from '../src/data/content/dungeons.json'
import type { DungeonData } from '../src/data/types'
import { largeParts } from '../src/render/WorldView'
import { planDungeon } from '../src/world/Dungeon'

it('a far tree keeps its trunk and loses its twigs', () => {
  const trunk = new CylinderGeometry(1, 1, 5, 12)
  const twigs = [3, 6, 9].map((x) => new BoxGeometry(0.1, 1, 0.1).translate(x, 0, 0))
  const kept = largeParts(mergeGeometries([trunk, ...twigs]), 20)
  expect(kept.length).toBe(trunk.index!.count)
  expect(Math.max(...kept)).toBeLessThan(trunk.getAttribute('position').count)
})

it('every dungeon room has a standing light on its floor', () => {
  for (const dungeon of dungeons as unknown as DungeonData[]) {
    const { stands, floors } = planDungeon(dungeon)
    expect(stands.length).toBeGreaterThanOrEqual(dungeon.rooms.length * 2)
    for (const [x, z] of stands) expect(floors.some((at) => Math.abs(at[0] - x) <= 2 && Math.abs(at[1] - z) <= 2), `${dungeon.id} ${x},${z}`).toBe(true)
  }
})
