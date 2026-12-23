import { beforeEach, describe, expect, it } from 'vitest'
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

/**
 * Plays the real content with no renderer. Every step goes through what a
 * player can do: walk to a place, kill something, or pick a dialogue option
 * that is actually on screen from an NPC who is actually there.
 */
async function startGame() {
  const items = new ItemManager()
  const npcs = new NPCManager()
  const enemies = new EnemyManager()
  const regions = new RegionManager()
  const quests = new QuestManager()
  const dungeons = new DungeonContentManager()
  await Promise.all([items, npcs, enemies, regions, quests, dungeons].map((manager) => manager.load()))

  const events = new EventBus()
  const log: string[] = []
  events.on('QuestStarted', ({ questId }) => log.push(`start:${questId}`))
  events.on('QuestCompleted', ({ questId }) => log.push(`done:${questId}`))
  events.on('RegionUnlocked', ({ regionId }) => log.push(`unlock:${regionId}`))
  events.on('DungeonCleared', ({ dungeonId }) => log.push(`cleared:${dungeonId}`))

  let options: string[] = []
  let choose: (id: string) => void = () => {}
  const ui: GameUi = {
    showNotification: () => {},
    showDialogue: (view, onChoice) => {
      options = view.options.map((option) => option.id)
      choose = onChoice
    },
    hideDialogue: () => {
      options = []
    },
  }

  const player = new PlayerState(events)
  const questJournal = new QuestJournal(quests, items, events)
  const regionProgression = new RegionProgression(regions, events)
  regionProgression.initialize('crydee')
  const shared = { itemManager: items, questJournal, regionProgression, onSaveRequested: () => {} }
  const dialogue = new DialogueController({ ...shared, uiManager: ui })
  dialogue.setPlayer(player)
  const session = new WorldSession({ ...shared, npcManager: npcs, dialogue, ui, events })

  let region = regions.getRegionById('crydee')!
  session.enterRegion(region)

  return {
    log,
    player,
    questJournal,
    regionProgression,
    session,
    travel(regionId: string) {
      expect(session.getRegionTransitions(region).map((route) => route.toRegionId)).toContain(regionId)
      expect(regionProgression.isRegionUnlocked(regionId)).toBe(true)
      region = regions.getRegionById(regionId)!
      session.enterRegion(region)
      regionProgression.setCurrentRegion(regionId)
    },
    visit(poiId: string) {
      const poi = region.pointsOfInterest.find((entry) => entry.id === poiId)
      expect(poi, `${poiId} in ${region.id}`).toBeDefined()
      return session.visitPoi(poi!, player)
    },
    kill(enemyId: string, count = 1, key = enemyId) {
      for (let index = 0; index < count; index++) {
        session.defeatEnemy(enemies.getEnemy(enemyId)!, key, player, () => 1)
      }
    },
    talk(npcId: string, ...choices: string[]) {
      const data = session.getRegionNpcs(region).find((npc) => npc.id === npcId)
      expect(data, `${npcId} in ${region.id}`).toBeDefined()
      dialogue.startDialogue({
        getData: () => data!,
        getName: () => data!.name,
        getRole: () => data!.role,
        getDialogueTree: () => data!.dialogueTree,
        endConversation: () => {},
      })
      for (const choice of choices) {
        expect(options, `${npcId} offers ${choice}`).toContain(choice)
        choose(choice)
      }
    },
    /** Clear a dungeon and use everything in it, in the order it is laid out. */
    clearDungeon(poiId: string) {
      const dungeon = dungeons.getByEntry(region.id, poiId)!
      const cache = dungeon.interactables.find((entry) => entry.kind === 'cache')!
      const spawns = session.enterDungeon(dungeon, player)
      expect(session.useInteractable(cache, player)).toBe('refused')
      spawns.forEach((spawn) => this.kill(spawn.enemyId, 1, spawn.key))
      dungeon.interactables
        .filter((entry) => entry.activation === 'auto')
        .forEach((entry) => session.approachInteractable(entry, player))
      expect(session.useInteractable(cache, player)).toBe('claimed')
      expect(session.useInteractable(dungeon.interactables.find((entry) => entry.kind === 'exit')!, player)).toBe('exit')
      session.enterRegion(region)
    },
  }
}

let game: Awaited<ReturnType<typeof startGame>>
beforeEach(async () => {
  game = await startGame()
})

function reachWarfront() {
  game.travel('forest_outskirts')
  game.talk('lost_scout', 'help')
  game.kill('corrupted_wolf', 3)
  game.visit('rift_crystal')
  game.travel('warfront_approach')
}

describe('the campaign, headless', () => {
  it('finds the outlanders camp, then goes back for its leader', () => {
    game.talk('village_elder', 'accept')
    expect(game.visit('rift_site')?.enemyId).toBe('tsurani_strike_leader')
    expect(game.log).toContain('done:quest_rift_rumor')
    game.kill('tsurani_strike_leader')
    expect(game.visit('rift_site')).toBeNull()

    game.talk('beren_thal', 'accept_camp')
    expect(game.visit('rift_site')?.enemyId).toBe('tsurani_strike_leader')
    game.kill('tsurani_strike_leader')
    expect(game.log).toContain('done:quest_rift_site')
    game.talk('beren_thal', 'leave')
  })

  it('runs from Crydee through the Old Drain dispatches to the barrow', () => {
    game.talk('beren_thal', 'ask_help', 'accept')
    game.kill('bandit', 3)
    game.visit('rift_site')
    expect(game.log).toContain('done:quest_guardians_help')
    expect(game.log).toContain('done:quest_rift_rumor')

    reachWarfront()
    expect(game.log).toContain('unlock:warfront_approach')

    game.talk('captain_rennic', 'accept_breach')
    game.visit('culvert_breach')
    game.clearDungeon('culvert_breach')
    expect(game.log).toContain('cleared:culvert_breach')
    expect(game.regionProgression.isEncounterResolved('encounter_culvert_breach')).toBe(true)
    expect(game.player.hasItem('krondor_dispatches')).toBe(true)
    expect(game.questJournal.hasCompletedQuest('quest_culvert_breach')).toBe(false)

    game.talk('captain_rennic', 'hand_dispatches')
    expect(game.player.hasItem('krondor_dispatches')).toBe(false)
    expect(game.log).toContain('done:quest_culvert_breach')
    expect(game.log).toContain('unlock:outer_roads_to_krondor')
    game.talk('relay_engineer_ves')

    game.travel('outer_roads_to_krondor')
    game.talk('relay_scout_miren', 'accept_relay')
    game.visit('north_relay_station')
    game.clearDungeon('north_relay_station')
    game.talk('relay_scout_miren', 'report_relay')
    expect(game.log).toContain('done:quest_outer_roads_relay')

    game.talk('dispatcher_galt', 'accept_rift')
    expect(game.visit('sealed_nexus')?.enemyId).toBe('rift_harbinger')
    game.kill('rift_harbinger')
    game.talk('dispatcher_galt', 'accept_thanks')
    expect(game.log).toContain('done:quest_rift_ritual')
    expect(game.player.getLevel()).toBeGreaterThan(3)
  })

  it('keeps the Culvert cache sealed until the overseer falls, and pays out once', () => {
    reachWarfront()
    game.talk('captain_rennic', 'accept_breach')
    game.visit('culvert_breach')
    game.clearDungeon('culvert_breach')
    const dispatches = game.player.getInventory().filter((item) => item.id === 'krondor_dispatches')
    expect(dispatches).toHaveLength(1)
  })

  it('can be finished after finding the breach before taking the quest', () => {
    reachWarfront()
    game.visit('culvert_breach')
    game.talk('captain_rennic', 'accept_breach')
    game.clearDungeon('culvert_breach')
    game.talk('captain_rennic', 'hand_dispatches')
    expect(game.log).toContain('done:quest_culvert_breach')
  })

  it('can be finished by walking into the breach with no quest at all', () => {
    reachWarfront()
    game.visit('culvert_breach')
    game.clearDungeon('culvert_breach')
    game.talk('captain_rennic', 'hand_dispatches')
    expect(game.log).toContain('done:quest_culvert_breach')
  })

  it('counts a return to a camp that was discovered long ago', () => {
    game.travel('forest_outskirts')
    game.visit('ranger_post')
    game.talk('herbalist_myla', 'ask_wolves', 'accept_wolves')
    game.visit('north_palisade')
    game.kill('corrupted_wolf', 4)
    game.visit('ranger_post')
    game.talk('herbalist_myla', 'report_wolves')
    expect(game.log).toContain('done:quest_wolves_memory')
  })

  it('brings the barrow wraith back for a quest taken after it was killed', () => {
    reachWarfront()
    game.talk('captain_rennic', 'accept_breach')
    game.visit('culvert_breach')
    game.clearDungeon('culvert_breach')
    game.talk('captain_rennic', 'hand_dispatches')
    game.travel('outer_roads_to_krondor')

    expect(game.visit('sealed_nexus')?.enemyId).toBe('rift_harbinger')
    expect(game.visit('sealed_nexus')).toBeNull()
    game.kill('rift_harbinger')
    expect(game.visit('sealed_nexus')).toBeNull()

    game.questJournal.startQuest('quest_rift_ritual')
    expect(game.visit('sealed_nexus')?.enemyId).toBe('rift_harbinger')
  })
})
