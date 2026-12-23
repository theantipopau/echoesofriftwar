import { describe, expect, it, vi } from 'vitest'
import ItemManager from '../src/core/content/ItemManager'
import QuestManager from '../src/core/content/QuestManager'
import { harden } from '../src/core/Hardship'
import type { PlayerState } from '../src/core/PlayerState'
import { QuestJournal } from '../src/core/QuestJournal'
import enemies from '../src/data/content/enemies.json'
import game from '../src/data/content/game.json'
import layout from '../src/data/content/worlds/country.json'
import type { EnemyData } from '../src/data/types'

describe('hardship', () => {
  it('makes foes tougher and more generous, step by step, and leaves the originals alone', () => {
    const boar = enemies.find((enemy) => enemy.lootTable.length) as EnemyData
    const before = JSON.stringify(boar)
    const steps = game.hardships.map((step) => harden(boar, step))
    expect(steps[0]).toEqual(boar)
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i].stats.maxHealth).toBeGreaterThan(steps[i - 1].stats.maxHealth)
      expect(steps[i].stats.attack).toBeGreaterThanOrEqual(steps[i - 1].stats.attack)
      expect(steps[i].lootTable[0].chance).toBeGreaterThanOrEqual(steps[i - 1].lootTable[0].chance)
      expect(steps[i].lootTable[0].chance).toBeLessThanOrEqual(1)
    }
    expect(JSON.stringify(boar)).toBe(before)
  })
})

describe('a notice board', () => {
  it('puts its notices up again once all are done, and pays each time, in nothing but experience', async () => {
    const [quests, items] = [new QuestManager(), new ItemManager()]
    await Promise.all([quests.load(), items.load()])
    const journal = new QuestJournal(quests, items)
    const player = { addExperience: vi.fn(), addToInventory: vi.fn() } as unknown as PlayerState
    const { bounties } = layout.boards.find((board) => board.bounties.length > 1)!
    const finish = (id: string) => {
      for (const { type, targetId, count } of quests.getQuest(id)!.objectives) for (let i = 0; i < (count ?? 1); i++) journal[type === 'kill' ? 'onEnemyKilled' : type === 'visit' ? 'onVisit' : 'onTalk'](targetId, player)
    }
    expect(journal.offered(bounties)).toEqual(bounties)
    journal.startQuest(bounties[0])
    finish(bounties[0])
    expect(journal.offered(bounties)).toEqual(bounties.slice(1))
    for (const id of bounties.slice(1)) { journal.startQuest(id); finish(id) }
    expect(journal.offered(bounties)).toEqual(bounties)

    const paid = vi.mocked(player.addExperience).mock.calls.length
    for (const id of bounties) {
      expect(journal.startQuest(id, true).started).toBeTruthy()
      expect(journal.hasCompletedQuest(id), 'a story that waited on it still knows').toBe(true)
      finish(id)
    }
    expect(vi.mocked(player.addExperience).mock.calls.length).toBe(paid * 2)
    // A thing that came round again would soon fill the pack.
    for (const board of layout.boards) for (const id of board.bounties) expect(quests.getQuest(id)!.rewards.every((reward) => !reward.itemId), id).toBe(true)
  })
  it('does not let a finished story be started over', async () => {
    const quests = new QuestManager()
    await quests.load()
    const journal = new QuestJournal(quests, new ItemManager())
    journal.restoreFromSnapshot({ completedQuestIds: [game.quest], activeQuests: [{ questId: game.quest, progress: {}, completed: true, rewarded: true }] })
    expect(journal.startQuest(game.quest)).toEqual({})
  })
})
