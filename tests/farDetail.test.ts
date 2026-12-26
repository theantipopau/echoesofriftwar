import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import dungeons from '../src/data/content/dungeons.json'
import type { DungeonData } from '../src/data/types'
import { FarTrees } from '../src/render/FarTrees'
import { planDungeon } from '../src/world/Dungeon'

describe('trees far off', () => {
  it('are each drawn once, whole when near and as a picture when not', () => {
    // No graphics card here: only the sorting is under test.
    const far = Object.create(FarTrees.prototype) as FarTrees
    Object.assign(far, { kinds: new Map([['oak', 0], ['pine', 1]]), quad: new THREE.PlaneGeometry(1, 1), material: new THREE.Material(), shade: new THREE.Material() })
    const tree = (kind: string, x: number) => ({ kind, matrix: new THREE.Matrix4().makeTranslation(x, 0, 0) })
    const stand = far.plant([tree('oak', 0), tree('pine', 40), tree('oak', 80)])
    const near: Record<string, number> = {}
    const sortAt = (x: number) => (far.sort(stand, new THREE.Vector3(x, 0, 0), 50, (kind, list) => (near[kind] = list.length)), [near.oak, near.pine, stand.far.geometry.instanceCount])
    expect(sortAt(0)).toEqual([1, 1, 1])
    expect(sortAt(40)).toEqual([2, 1, 0])
    expect(sortAt(500)).toEqual([0, 0, 3])
    expect(sortAt(0)).toEqual([1, 1, 1])
  })
})

it('every dungeon room has a standing light on its floor', () => {
  for (const dungeon of dungeons as unknown as DungeonData[]) {
    const { stands, floors } = planDungeon(dungeon)
    expect(stands.length).toBeGreaterThanOrEqual(dungeon.rooms.length * 2)
    for (const [x, z] of stands) expect(floors.some((at) => Math.abs(at[0] - x) <= 2 && Math.abs(at[1] - z) <= 2), `${dungeon.id} ${x},${z}`).toBe(true)
  }
})
