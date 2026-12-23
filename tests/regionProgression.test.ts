import { describe, it, expect, beforeEach } from 'vitest'
import { RegionProgression } from '../src/core/RegionProgression'
import RegionManager from '../src/core/content/RegionManager'

async function makeProgression() {
  const regionManager = new RegionManager()
  await regionManager.load()
  return new RegionProgression(regionManager)
}

let progression: RegionProgression

beforeEach(async () => {
  progression = await makeProgression()
})

describe('RegionProgression (real regions.json)', () => {
  it('unlocks default regions on initialize and keeps gated ones locked', () => {
    progression.initialize('crydee')

    expect(progression.isRegionUnlocked('crydee')).toBe(true)
    expect(progression.isRegionUnlocked('forest_outskirts')).toBe(true)
    expect(progression.isRegionUnlocked('warfront_approach')).toBe(false)
    expect(progression.isRegionUnlocked('outer_roads_to_krondor')).toBe(false)
    expect(progression.getCurrentRegionId()).toBe('crydee')
  })

  it('unlocks the Grey Tower Road only after quest and POI requirements are both met', () => {
    progression.initialize('crydee')

    // Quest alone is not enough
    progression.onQuestsCompleted(['quest_forest_clear'])
    expect(progression.isRegionUnlocked('warfront_approach')).toBe(false)

    // Discovering the rift crystal completes the requirement pair
    const unlocked = progression.onPoiDiscovered('rift_crystal')
    expect(unlocked.map((region) => region.id)).toContain('warfront_approach')
    expect(progression.isRegionUnlocked('warfront_approach')).toBe(true)
  })

  it('unlocks Outer Roads only when quest AND world-state tag requirements are met', () => {
    progression.initialize('crydee')

    progression.onQuestsCompleted(['quest_culvert_breach'])
    expect(progression.isRegionUnlocked('outer_roads_to_krondor')).toBe(false)

    const unlocked = progression.setWorldStateTag('route_krondor_secured')
    expect(unlocked.map((region) => region.id)).toContain('outer_roads_to_krondor')
  })

  it('refuses to set current region to a locked region', () => {
    progression.initialize('crydee')
    progression.setCurrentRegion('warfront_approach')
    expect(progression.getCurrentRegionId()).toBe('crydee')

    progression.setCurrentRegion('forest_outskirts')
    expect(progression.getCurrentRegionId()).toBe('forest_outskirts')
  })

  it('round-trips full progression state through snapshot and restore', async () => {
    progression.initialize('crydee')
    progression.onQuestsCompleted(['quest_forest_clear'])
    progression.onPoiDiscovered('rift_crystal')
    progression.onPoiDiscovered('rift_site')
    progression.setWorldStateTag('route_krondor_secured')
    progression.markDungeonCleared('culvert_breach')
    progression.markEncounterResolved('encounter_rift_ritual')
    progression.setCurrentRegion('warfront_approach')

    const snapshot = progression.getSnapshot()

    const regionManager = new RegionManager()
    await regionManager.load()
    const fresh = new RegionProgression(regionManager)
    fresh.restoreFromSnapshot(snapshot)

    expect(fresh.getSnapshot()).toEqual(progression.getSnapshot())
    expect(fresh.getCurrentRegionId()).toBe('warfront_approach')
    expect(fresh.isDungeonCleared('culvert_breach')).toBe(true)
    expect(fresh.isEncounterResolved('encounter_rift_ritual')).toBe(true)
    expect(fresh.hasWorldStateTag('route_krondor_secured')).toBe(true)
  })

  it('drops snapshot region ids that no longer exist in content', async () => {
    progression.initialize('crydee')
    const snapshot = progression.getSnapshot()
    snapshot.unlockedRegionIds = ['crydee', 'region_deleted_long_ago']

    const regionManager = new RegionManager()
    await regionManager.load()
    const fresh = new RegionProgression(regionManager)
    fresh.restoreFromSnapshot(snapshot)
    expect(fresh.isRegionUnlocked('region_deleted_long_ago')).toBe(false)
    expect(fresh.isRegionUnlocked('crydee')).toBe(true)
  })

  it('falls back to an unlocked region when the saved current region is locked', async () => {
    const regionManager = new RegionManager()
    await regionManager.load()
    const fresh = new RegionProgression(regionManager)
    fresh.restoreFromSnapshot({
      unlockedRegionIds: ['crydee'],
      completedQuestIds: [],
      discoveredPoiIds: [],
      resolvedEncounterIds: [],
      clearedDungeonIds: [],
      claimedDungeonRewardIds: [],
      worldStateTags: [],
      currentRegionId: 'outer_roads_to_krondor',
    })
    expect(fresh.getCurrentRegionId()).toBe('crydee')
  })

  it('produces unlock hints for locked regions', () => {
    progression.initialize('crydee')
    const hint = progression.getUnlockHint('warfront_approach')
    expect(typeof hint).toBe('string')
    expect(hint.length).toBeGreaterThan(0)
    expect(hint).toContain('The Grey Tower Road')
  })
})
