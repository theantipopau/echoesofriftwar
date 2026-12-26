import { expect, it } from 'vitest'
import DungeonContentManager from '../src/core/content/DungeonContentManager'
import EnemyManager from '../src/core/content/EnemyManager'
import ItemManager from '../src/core/content/ItemManager'
import NPCManager from '../src/core/content/NPCManager'
import QuestManager from '../src/core/content/QuestManager'
import RegionManager from '../src/core/content/RegionManager'
import { DialogueController, type GameUi } from '../src/core/DialogueController'
import { EventBus } from '../src/core/events'
import { PlayerState } from '../src/core/PlayerState'
import { QuestJournal } from '../src/core/QuestJournal'
import { RegionProgression } from '../src/core/RegionProgression'
import { WorldSession } from '../src/core/WorldSession'
import questsData from '../src/data/content/quests.json'
import type { NpcData } from '../src/data/types'
import { worldLayout as layout } from '../src/world/layout'

/**
 * Wanders the whole world doing whatever anyone asks, until nobody asks for more.
 * It may only pick options that are on screen, from people who are really there,
 * go to places that are on the map, and fight what lives somewhere.
 */
// Twice, two quests are the two answers to one question, so the world is walked once for each side.
it.each([[['quest_no_quarter', 'quest_millbrook_assize']], [['quest_shared_fire', 'quest_two_for_one']]])('every quest but %s can be taken and finished by a player', async (refused) => {
  const asked = questsData.filter(({ id }) => !refused.includes(id))
  const [items, npcs, enemies, regions, quests, dungeons] = [new ItemManager(), new NPCManager(), new EnemyManager(), new RegionManager(), new QuestManager(), new DungeonContentManager()]
  await Promise.all([items, npcs, enemies, regions, quests, dungeons].map((manager) => manager.load()))
  const events = new EventBus()
  let options: string[] = []
  let choose: (id: string) => void = () => {}
  const ui: GameUi = {
    showNotification: () => {},
    showDialogue: (view, onChoice) => {
      options = view.options.map((option) => option.id)
      choose = onChoice
    },
    hideDialogue: () => (options = []),
  }
  const player = new PlayerState(events)
  const questJournal = new QuestJournal(quests, items, events)
  const regionProgression = new RegionProgression(regions, events)
  regionProgression.initialize('crydee')
  const shared = { itemManager: items, questJournal, regionProgression, onSaveRequested: () => {} }
  const dialogue = new DialogueController({ ...shared, uiManager: ui })
  dialogue.setPlayer(player)
  const session = new WorldSession({ ...shared, npcManager: npcs, dialogue, ui, events })

  const living = new Set([
    ...layout.encounters.flatMap(({ foes }) => Object.keys(foes)),
    ...dungeons.getDungeons().flatMap(({ encounters }) => encounters.flatMap(({ enemyIds }) => enemyIds)),
    ...regions.getRegions().flatMap((region) => (region.specialEncounters ?? []).map(({ enemyId }) => enemyId)),
  ])
  const inside = new Set(dungeons.getDungeons().flatMap(({ interactables }) => interactables.flatMap(({ questVisitId }) => questVisitId ?? [])))
  const wanted = () => questJournal.getViewState().flatMap((quest) => (quest.complete ? [] : quest.objectives.filter((objective) => objective.open !== false && !objective.complete)))

  /** Every way through a conversation, as the options picked, from its first line. */
  const ways = (data: NpcData, start: string) => {
    const found: Array<{ path: string[]; actions: string[] }> = []
    const waiting = [{ node: start, path: [] as string[] }]
    const seen = new Set<string>()
    while (waiting.length) {
      const { node, path } = waiting.shift()!
      if (seen.has(node)) continue
      seen.add(node)
      for (const option of data.dialogueTree[node]?.options ?? []) {
        found.push({ path: [...path, option.id], actions: option.actions ?? [] })
        if (option.next) waiting.push({ node: option.next, path: [...path, option.id] })
      }
    }
    return found
  }
  const talk = (data: NpcData) => {
    // Being spoken to at all is enough for an errand that only sends you to somebody.
    dialogue.applyQuestResult(questJournal.onTalk(data.id, player))
    // Its opening line depends on what has happened, so ask the controller which it is.
    const start = (dialogue as unknown as { selectStartNode: (npc: NpcData) => string }).selectStartNode(data)
    const useful = ways(data, start).find(({ actions }) => actions.some((action) => {
      const [verb, target] = action.split(':')
      return (verb === 'startQuest' && !refused.includes(target) && !questJournal.hasActiveQuest(target) && !questJournal.hasCompletedQuest(target)) || (verb === 'talk' && wanted().some((objective) => objective.type === 'talk' && objective.targetId === target))
    }))
    if (!useful) return
    dialogue.startDialogue({ getData: () => data, getName: () => data.name, getRole: () => data.role, getDialogueTree: () => data.dialogueTree, endConversation: () => {} })
    for (const choice of useful.path) {
      expect(options, `${data.id} offers ${choice}`).toContain(choice)
      choose(choice)
    }
  }

  for (const id of layout.boards.flatMap(({ bounties }) => bounties)) dialogue.applyQuestResult(questJournal.startQuest(id))
  const unmet = new Set<string>()
  for (let round = 0; round < 60; round++) {
    for (const region of regions.getRegions()) {
      session.enterRegion(region)
      for (const npc of session.getRegionNpcs(region)) {
        if (!layout.npcs[npc.id] && !layout.routines[npc.id]) unmet.add(`${npc.id} stands nowhere`)
        for (let turn = 0; turn < 4; turn++) talk(npc)
      }
    }
    for (const { type, targetId, id, target, current } of wanted()) {
      if (!targetId) continue
      if (type === 'kill') {
        if (living.has(targetId)) for (let n = current; n < target; n++) session.defeatEnemy(enemies.getEnemy(targetId)!, targetId, player, () => 1)
        else unmet.add(`${id}: ${targetId} lives nowhere`)
      } else if (type === 'visit') {
        const region = regions.getRegions().find(({ pointsOfInterest }) => pointsOfInterest.some((poi) => poi.id === targetId))
        const poi = region?.pointsOfInterest.find((entry) => entry.id === targetId)
        if (poi && layout.pois[targetId]) {
          session.enterRegion(region!)
          session.visitPoi(poi, player)
        } else if (inside.has(targetId)) {
          dialogue.applyQuestResult(questJournal.onVisit(targetId, player))
          // What the chest at the end holds.
          const chest = dungeons.getDungeons().flatMap(({ interactables }) => interactables).find((entry) => entry.questVisitId === targetId)
          if (chest?.grantsItemId) player.addToInventory(items.getItem(chest.grantsItemId)!)
        } else unmet.add(`${id}: ${targetId} is not on the map`)
      }
    }
    if (asked.every(({ id }) => questJournal.hasCompletedQuest(id))) break
  }
  const unfinished = asked.filter(({ id }) => !questJournal.hasCompletedQuest(id)).map(({ id }) => `${id} (${questJournal.hasActiveQuest(id) ? 'stuck' : 'never offered'})`)
  expect({ unfinished, unmet: unfinished.length ? [...unmet] : [] }).toEqual({ unfinished: [], unmet: [] })
})
