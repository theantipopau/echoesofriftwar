import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import SaveManager, { type GameSaveSnapshot } from '../src/core/SaveManager'

/**
 * Minimal localStorage stand-in so SaveManager's browser guards see a
 * storage implementation without pulling jsdom into the project.
 */
class MemoryStorage {
  private map = new Map<string, string>()
  getItem(key: string): string | null {
    return this.map.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  clear(): void {
    this.map.clear()
  }
}

function validSnapshot(): Omit<GameSaveSnapshot, 'version' | 'savedAtIso'> {
  return {
    currentRegionId: 'crydee',
    player: {
      level: 2,
      experience: 140,
      health: 82,
      mana: 40,
      position: { x: 440, y: 0, z: 320 },
      inventoryItemIds: ['bronze_sword', 'healing_potion'],
      equipmentItemIds: { weapon: 'bronze_sword' },
    },
    questJournal: {
      completedQuestIds: ['quest_rift_rumor'],
      activeQuests: [
        { questId: 'quest_guardians_help', progress: { kill_bandits: 2 }, completed: false, rewarded: false },
      ],
    },
    regionProgression: {
      unlockedRegionIds: ['crydee', 'forest_outskirts'],
      completedQuestIds: ['quest_rift_rumor'],
      discoveredPoiIds: ['rift_site'],
      resolvedEncounterIds: [],
      clearedDungeonIds: [],
      claimedDungeonRewardIds: [],
      worldStateTags: [],
      currentRegionId: 'crydee',
    },
    world: {
      environmentMode: 'region',
      activeDungeon: null,
      dungeonAutoVisitedIds: [],
    },
  }
}

let manager: SaveManager

beforeAll(() => {
  ;(globalThis as Record<string, unknown>).window = { localStorage: undefined }
  ;(globalThis as Record<string, unknown>).localStorage = new MemoryStorage()
})

beforeEach(() => {
  ;(globalThis.localStorage as unknown as MemoryStorage).clear()
  manager = new SaveManager()
})

describe('SaveManager', () => {
  it('reports missing when no save exists', () => {
    expect(manager.inspect()).toEqual({ status: 'missing' })
    expect(manager.load()).toEqual({ status: 'missing' })
  })

  it('round-trips a snapshot through save and load', () => {
    const snapshot = validSnapshot()
    const summary = manager.save(snapshot)

    expect(summary).not.toBeNull()
    expect(summary!.version).toBe(SaveManager.SAVE_VERSION)
    expect(summary!.currentRegionId).toBe('crydee')
    expect(typeof summary!.savedAtIso).toBe('string')

    const inspection = manager.inspect()
    expect(inspection.status).toBe('ok')

    const result = manager.load()
    expect(result.status).toBe('ok')
    if (result.status === 'ok') {
      expect(result.snapshot.version).toBe(SaveManager.SAVE_VERSION)
      expect(result.snapshot.player).toEqual(snapshot.player)
      expect(result.snapshot.questJournal).toEqual(snapshot.questJournal)
      expect(result.snapshot.regionProgression).toEqual(snapshot.regionProgression)
      expect(result.snapshot.world).toEqual(snapshot.world)
    }
  })

  it('reports corrupt for malformed JSON', () => {
    localStorage.setItem('echoes_of_riftwar_save', '{not valid json')
    expect(manager.inspect()).toEqual({ status: 'corrupt' })
    expect(manager.load()).toEqual({ status: 'corrupt' })
  })

  it('reports version-mismatch with found and expected versions', () => {
    localStorage.setItem(
      'echoes_of_riftwar_save',
      JSON.stringify({ ...validSnapshot(), version: 1, savedAtIso: new Date().toISOString() }),
    )
    const inspection = manager.inspect()
    expect(inspection).toEqual({
      status: 'version-mismatch',
      foundVersion: 1,
      expectedVersion: SaveManager.SAVE_VERSION,
    })
  })

  it('reports corrupt when the snapshot is missing required sections', () => {
    localStorage.setItem(
      'echoes_of_riftwar_save',
      JSON.stringify({ version: SaveManager.SAVE_VERSION, savedAtIso: 'x', currentRegionId: '' }),
    )
    expect(manager.inspect()).toEqual({ status: 'corrupt' })
  })

  it('reports corrupt when required fields have wrong types', () => {
    localStorage.setItem(
      'echoes_of_riftwar_save',
      JSON.stringify({
        version: SaveManager.SAVE_VERSION,
        savedAtIso: 42,
        currentRegionId: 'crydee',
        player: {},
        questJournal: {},
        regionProgression: {},
        world: {},
      }),
    )
    expect(manager.inspect()).toEqual({ status: 'corrupt' })
  })

  it('clear removes the save', () => {
    manager.save(validSnapshot())
    expect(manager.inspect().status).toBe('ok')
    manager.clear()
    expect(manager.inspect()).toEqual({ status: 'missing' })
  })
})
