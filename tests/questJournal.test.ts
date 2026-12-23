import { describe, it, expect, vi, beforeEach } from 'vitest'
import { QuestJournal } from '../src/core/QuestJournal'
import QuestManager from '../src/core/content/QuestManager'
import ItemManager from '../src/core/content/ItemManager'
import type { Player3D } from '../src/entities/Player3D'

/**
 * Minimal Player3D stand-in: QuestJournal only calls addExperience and
 * addToInventory when granting rewards.
 */
function makePlayer() {
  return {
    addExperience: vi.fn(),
    addToInventory: vi.fn(),
  } as unknown as Player3D
}

async function makeJournal() {
  const questManager = new QuestManager()
  const itemManager = new ItemManager()
  await questManager.load()
  await itemManager.load()
  return new QuestJournal(questManager, itemManager)
}

let journal: QuestJournal
let player: Player3D

beforeEach(async () => {
  journal = await makeJournal()
  player = makePlayer()
})

describe('QuestJournal (real content)', () => {
  it('starts a known quest with all objectives at zero progress', () => {
    const result = journal.startQuest('quest_guardians_help')

    expect(result.started).toBe('The Carse Road')
    const view = journal.getViewState()
    expect(view).toHaveLength(1)
    expect(view[0].objectives[0]).toMatchObject({ current: 0, target: 3, complete: false })
  })

  it('ignores unknown quest ids and duplicate starts', () => {
    expect(journal.startQuest('quest_does_not_exist')).toEqual({})
    journal.startQuest('quest_guardians_help')
    expect(journal.startQuest('quest_guardians_help')).toEqual({})
    expect(journal.getViewState()).toHaveLength(1)
  })

  it('completes a kill quest and grants rewards exactly once', () => {
    journal.startQuest('quest_guardians_help')

    journal.onEnemyKilled('bandit', player)
    journal.onEnemyKilled('bandit', player)
    const result = journal.onEnemyKilled('bandit', player)

    expect(result.completedIds).toEqual(['quest_guardians_help'])
    expect(player.addExperience).toHaveBeenCalledWith(80)
    expect(player.addToInventory).toHaveBeenCalledTimes(1)
    expect(journal.hasCompletedQuest('quest_guardians_help')).toBe(true)

    // Further kills of the same enemy must not re-grant rewards
    const extra = journal.onEnemyKilled('bandit', player)
    expect(extra.completedIds).toEqual([])
    expect(extra.rewards).toEqual([])
    expect(player.addExperience).toHaveBeenCalledTimes(1)
  })

  it('does not overflow progress past the objective target', () => {
    journal.startQuest('quest_guardians_help')
    for (let i = 0; i < 6; i++) {
      journal.onEnemyKilled('bandit', player)
    }
    const view = journal.getViewState()
    expect(view[0].objectives[0].current).toBe(3)
  })

  it('ignores kills of non-target enemies', () => {
    journal.startQuest('quest_guardians_help')
    const result = journal.onEnemyKilled('goblin', player)
    expect(result.completedIds).toEqual([])
    expect(journal.getViewState()[0].objectives[0].current).toBe(0)
  })

  it('blocks talk objectives until their required objective is complete', () => {
    journal.startQuest('quest_culvert_breach')

    // Talking to Rennic before recovering the dispatches does nothing
    let result = journal.onTalk('captain_rennic_return', player)
    expect(result.completedIds).toEqual([])

    // Complete the visit/kill/visit chain except the dispatch cache
    journal.onVisit('culvert_breach', player)
    journal.onVisit('culvert_heart', player)
    journal.onEnemyKilled('culvert_overseer', player)
    result = journal.onTalk('captain_rennic_return', player)
    expect(result.completedIds).toEqual([])

    // Recovering the dispatch cache unblocks the talk objective
    journal.onVisit('culvert_dispatch_cache', player)
    result = journal.onTalk('captain_rennic_return', player)
    expect(result.completedIds).toEqual(['quest_culvert_breach'])
    expect(player.addExperience).toHaveBeenCalledWith(320)
  })

  it('completes a mixed quest when all objectives are satisfied in any order', () => {
    journal.startQuest('quest_rift_site')
    journal.onEnemyKilled('tsurani_strike_leader', player)
    let result = journal.onVisit('rift_site', player)
    expect(result.completedIds).toEqual(['quest_rift_site'])
  })

  it('round-trips progress through snapshot and restore, clamping invalid values', async () => {
    journal.startQuest('quest_guardians_help')
    journal.onEnemyKilled('bandit', player)
    journal.onEnemyKilled('bandit', player)

    const snapshot = journal.getSnapshot()

    const fresh = await makeJournal()
    fresh.restoreFromSnapshot(snapshot)

    const view = fresh.getViewState()
    expect(view[0].objectives[0].current).toBe(2)
    expect(view[0].complete).toBe(false)
    expect(fresh.hasCompletedQuest('quest_guardians_help')).toBe(false)

    // Clamping: progress beyond the target is normalized on restore
    fresh.restoreFromSnapshot({
      completedQuestIds: [],
      activeQuests: [
        { questId: 'quest_guardians_help', progress: { kill_bandits: 99 }, completed: false, rewarded: false },
      ],
    })
    expect(fresh.getViewState()[0].objectives[0].current).toBe(3)
    expect(fresh.hasCompletedQuest('quest_guardians_help')).toBe(true)
  })

  it('skips unknown quest ids when restoring a snapshot', () => {
    journal.restoreFromSnapshot({
      completedQuestIds: ['quest_legacy_removed'],
      activeQuests: [{ questId: 'quest_removed_content', progress: {}, completed: false, rewarded: false }],
    })
    expect(journal.getViewState()).toHaveLength(0)
    expect(journal.hasCompletedQuest('quest_legacy_removed')).toBe(true)
  })
})

describe('Forest Folklore quest chain', () => {
  it('runs the Hollow Choir kill objectives and gates the Myla turn-in', () => {
    expect(journal.startQuest('quest_hollow_choir').started).toBe('The Hollow Choir')

    // Reporting to Myla before the pack is broken must not complete anything.
    expect(journal.onTalk('herbalist_myla_return', player).completedIds).toEqual([])

    journal.onVisit('rift_crystal', player)
    journal.onEnemyKilled('forest_spider', player)
    journal.onEnemyKilled('forest_spider', player)
    expect(journal.onTalk('herbalist_myla_return', player).completedIds).toEqual([])

    // Third spider completes the hive objective, but the hounds still gate it.
    journal.onEnemyKilled('forest_spider', player)
    journal.onEnemyKilled('rift_hound', player)
    expect(journal.onTalk('herbalist_myla_return', player).completedIds).toEqual([])

    const result = journal.onEnemyKilled('rift_hound', player)
    expect(result.completedIds).toEqual([])

    const finished = journal.onTalk('herbalist_myla_return', player)
    expect(finished.completedIds).toEqual(['quest_hollow_choir'])
    expect(player.addExperience).toHaveBeenCalledWith(180)
    expect(player.addToInventory).toHaveBeenCalledTimes(2)
  })

  it('does not count wrong creatures toward the Hollow Choir', () => {
    journal.startQuest('quest_hollow_choir')
    journal.onEnemyKilled('corrupted_wolf', player)
    journal.onEnemyKilled('goblin', player)

    const view = journal.getViewState()
    const spider = view[0].objectives.find((o) => o.id === 'clear_hives')
    const hound = view[0].objectives.find((o) => o.id === 'break_the_call')
    expect(spider?.current).toBe(0)
    expect(hound?.current).toBe(0)
  })

  it('chains What the Wolves Kept through palisade, cull, and report', () => {
    expect(journal.startQuest('quest_wolves_memory').started).toBe('What the Wolves Kept')

    // The cull objective is locked behind reaching the palisade.
    journal.onEnemyKilled('corrupted_wolf', player)
    let view = journal.getViewState()
    expect(view[0].objectives.find((o) => o.id === 'cull_the_pack')?.current).toBe(0)

    journal.onVisit('north_palisade', player)
    for (let i = 0; i < 4; i++) {
      journal.onEnemyKilled('corrupted_wolf', player)
    }

    // The ranger post visit is gated behind the cull; once the pack is driven
    // off the road the visit lands and the report can complete the quest.
    expect(journal.onVisit('ranger_post', player).completedIds).toEqual([])
    view = journal.getViewState()
    expect(view[0].objectives.find((o) => o.id === 'return_to_camp')?.current).toBe(1)

    const result = journal.onTalk('herbalist_myla_findings', player)
    expect(result.completedIds).toEqual(['quest_wolves_memory'])
    expect(player.addExperience).toHaveBeenCalledWith(260)
    expect(player.addToInventory).toHaveBeenCalledTimes(2)
  })
})
