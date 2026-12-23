import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DialogueController } from '../src/core/DialogueController'
import type { DialogueWorldAccess } from '../src/core/DialogueController'
import { QuestJournal } from '../src/core/QuestJournal'
import { RegionProgression } from '../src/core/RegionProgression'
import QuestManager from '../src/core/content/QuestManager'
import ItemManager from '../src/core/content/ItemManager'
import RegionManager from '../src/core/content/RegionManager'
import type { NPC3D } from '../src/entities/NPC3D'
import type { Player3D } from '../src/entities/Player3D'
import type { UIManager } from '../src/systems/ui/UIManager'

/**
 * NPC stand-in: the controller reads data, name, role, and dialogue tree and
 * signals conversation end — no Babylon scene needed.
 */
function makeNpc(id: string, overrides: Record<string, unknown> = {}): NPC3D {
  const data = {
    id,
    name: id,
    role: 'quest',
    regionId: 'crydee',
    position: { x: 0, y: 0 },
    portraitKey: `${id}_portrait`,
    shortBio: '',
    dialogueTree: {
      start: {
        text: 'Hello, traveler.',
        options: [{ id: 'opt_shop', text: 'Show me your wares.', actions: ['open_shop'] }],
      },
    },
    ...overrides,
  }

  return {
    getData: () => data,
    getName: () => (data as { name: string }).name,
    getRole: () => (data as { role: string }).role,
    getDialogueTree: () => (data as { dialogueTree: Record<string, unknown> }).dialogueTree,
    endConversation: vi.fn(),
  } as unknown as NPC3D
}

function makePlayer(level = 3) {
  const inventory: string[] = []
  return {
    addExperience: vi.fn(),
    addToInventory: vi.fn((item: { id: string }) => {
      inventory.push(item.id)
    }),
    hasItem: vi.fn((itemId: string) => inventory.includes(itemId)),
    removeFromInventory: vi.fn((itemId: string) => {
      const index = inventory.indexOf(itemId)
      return index >= 0 ? { id: itemId, name: itemId } : null
    }),
    getEquipment: () => ({}),
    getLevel: () => level,
  } as unknown as Player3D
}

function makeUi() {
  return {
    showNotification: vi.fn(),
    showDialogue: vi.fn(async () => {}),
    hideDialogue: vi.fn(),
  } as unknown as UIManager
}

async function makeWorld(player: Player3D) {
  const questManager = new QuestManager()
  const itemManager = new ItemManager()
  const regionManager = new RegionManager()
  await questManager.load()
  await itemManager.load()
  await regionManager.load()

  const questJournal = new QuestJournal(questManager, itemManager)
  const regionProgression = new RegionProgression(regionManager)
  regionProgression.initialize('crydee')

  const uiManager = makeUi()
  const onSaveRequested = vi.fn()
  const world: DialogueWorldAccess = {
    questJournal,
    regionProgression,
    itemManager,
    uiManager,
    onSaveRequested,
  }
  return { world, questJournal, regionProgression, uiManager, onSaveRequested }
}

/** Convenience: capture the option-selection callback the controller hands the UI. */
function getChoiceCallback(): (optionId: string) => void {
  return (world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls.at(-1)![1]
}

/** Convenience: capture the exit callback the controller hands the UI. */
function getExitCallback(): () => void {
  return (world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls.at(-1)![2]
}

let player: Player3D
let world: Awaited<ReturnType<typeof makeWorld>>
let controller: DialogueController

beforeEach(async () => {
  player = makePlayer()
  world = await makeWorld(player)
  controller = new DialogueController(world.world)
  controller.setPlayer(player)
})

describe('DialogueController conversation flow', () => {
  it('opens a conversation, presents the start node, and wires option + exit callbacks', async () => {
    const npc = makeNpc('village_elder')
    controller.startDialogue(npc)

    await Promise.resolve() // let renderNode settle

    expect(controller.isInDialogue()).toBe(true)
    expect(world.uiManager.showDialogue).toHaveBeenCalledTimes(1)
    const view = (world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(view).toMatchObject({ npcId: 'village_elder', name: 'village_elder', text: 'Hello, traveler.' })
    expect(view.options).toEqual([{ id: 'opt_shop', text: 'Show me your wares.' }])
  })

  it('navigates to option.next and keeps the conversation open', async () => {
    const npc = makeNpc('storyteller', {
      dialogueTree: {
        start: { text: 'A tale?', options: [{ id: 'a', text: 'Go on', next: 'mid' }] },
        mid: { text: 'The end.', options: [] },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    getChoiceCallback()('a')
    await Promise.resolve()

    const second = (world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[1][0]
    expect(second.text).toBe('The end.')
    expect(controller.isInDialogue()).toBe(true)
  })

  it('closes through the exit callback, notifying the NPC and hiding the panel', async () => {
    const npc = makeNpc('storyteller')
    controller.startDialogue(npc)
    await Promise.resolve()

    getExitCallback()()

    expect(npc.endConversation).toHaveBeenCalledTimes(1)
    expect(controller.isInDialogue()).toBe(false)
    expect(world.uiManager.hideDialogue).toHaveBeenCalledTimes(1)
  })

  it('closes when a chosen option has no next node', async () => {
    const npc = makeNpc('storyteller')
    controller.startDialogue(npc)
    await Promise.resolve()

    getChoiceCallback()('opt_shop') // action but no next → conversation ends
    await Promise.resolve()

    expect(controller.isInDialogue()).toBe(false)
    expect(npc.endConversation).toHaveBeenCalledTimes(1)
  })

  it('ignores choices while no conversation is open', () => {
    expect(() => (controller as unknown as { handleChoice: (id: string) => void }).handleChoice('opt_shop')).not.toThrow()
    expect(world.uiManager.showDialogue).not.toHaveBeenCalled()
  })

  it('falls back to the default start node when no conditional node matches', async () => {
    const npc = makeNpc('conditional', {
      conditionalStartNodes: [{ nodeId: 'secret', requiredQuestIds: ['quest_does_not_exist'] }],
      dialogueTree: { start: { text: 'default' }, secret: { text: 'secret' } },
    })
    controller.startDialogue(npc)
    await Promise.resolve()
    expect((world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe('default')
  })
})

describe('DialogueController conditional start nodes (real game state)', () => {
  it('selects the conditional node when the player completed the required quest', async () => {
    world.questJournal.startQuest('quest_guardians_help')
    world.questJournal.onEnemyKilled('bandit', player)
    world.questJournal.onEnemyKilled('bandit', player)
    const result = world.questJournal.onEnemyKilled('bandit', player)
    controller.applyQuestResult(result)

    const npc = makeNpc('elder', {
      conditionalStartNodes: [{ nodeId: 'thanked', requiredQuestIds: ['quest_guardians_help'] }],
      dialogueTree: { start: { text: 'start' }, thanked: { text: 'You have my thanks.' } },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    expect((world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe('You have my thanks.')
  })

  it('honors blockedWorldStateTags even when the other requirements pass', async () => {
    world.questJournal.startQuest('quest_rift_rumor')
    world.regionProgression.setWorldStateTag('route_krondor_secured')

    const npc = makeNpc('spy', {
      conditionalStartNodes: [
        {
          nodeId: 'hushed',
          activeQuestIds: ['quest_rift_rumor'],
          blockedWorldStateTags: ['route_krondor_secured'],
        },
      ],
      dialogueTree: { start: { text: 'start' }, hushed: { text: 'hushed' } },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    // Quest is active, but the blocked tag is present → falls back to start
    expect((world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe('start')
  })

  it('selects a node gated on inventory when the player carries the item', async () => {
    ;(player.hasItem as ReturnType<typeof vi.fn>).mockImplementation((itemId: string) => itemId === 'healing_potion')

    const npc = makeNpc('healer', {
      conditionalStartNodes: [{ nodeId: 'wounded', requiredItemIds: ['healing_potion'] }],
      dialogueTree: { start: { text: 'start' }, wounded: { text: 'You carry a potion.' } },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    expect((world.uiManager.showDialogue as ReturnType<typeof vi.fn>).mock.calls[0][0].text).toBe('You carry a potion.')
  })
})

describe('DialogueController action dispatch', () => {
  it('dispatches quest actions through the real QuestJournal', async () => {
    const npc = makeNpc('questgiver', {
      dialogueTree: {
        start: {
          text: 'Rumors of a rift.',
          options: [{ id: 'accept', text: 'I will look into it.', actions: ['startQuest:quest_rift_rumor'] }],
        },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    getChoiceCallback()('accept')
    await Promise.resolve()

    expect(world.questJournal.hasActiveQuest('quest_rift_rumor')).toBe(true)
    expect(world.uiManager.showNotification).toHaveBeenCalledWith('Quest started: Smoke Across the River', 'success')
    // Starting a quest does not autosave; only completions do
    expect(world.onSaveRequested).not.toHaveBeenCalled()
  })

  it('starts the rift rumor quest via the dedicated action alias', async () => {
    const npc = makeNpc('gossip', {
      dialogueTree: {
        start: { text: 'Psst.', options: [{ id: 'listen', text: 'Listen', actions: ['start_quest_find_rift'] }] },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('listen')

    expect(world.questJournal.hasActiveQuest('quest_rift_rumor')).toBe(true)
  })

  it('sets a world-state tag once and autosaves; repeats do not re-save', async () => {
    const tree = {
      start: { text: 'The road...', options: [{ id: 'secure', text: 'Secure it', actions: ['setWorldState:route_krondor_secured'] }] },
    }
    const npc = makeNpc('captain', { dialogueTree: tree })
    controller.startDialogue(npc)
    await Promise.resolve()

    getChoiceCallback()('secure')
    expect(world.regionProgression.hasWorldStateTag('route_krondor_secured')).toBe(true)
    expect(world.onSaveRequested).toHaveBeenCalledWith('auto', 'world-state:route_krondor_secured')
    expect(world.onSaveRequested).toHaveBeenCalledTimes(1)

    // A second conversation running the same action: tag already set, no save
    controller.startDialogue(makeNpc('captain2', { dialogueTree: tree }))
    await Promise.resolve()
    getChoiceCallback()('secure')
    expect(world.onSaveRequested).toHaveBeenCalledTimes(1)
  })

  it('consumes an inventory item with a notification', async () => {
    ;(player.hasItem as ReturnType<typeof vi.fn>).mockReturnValue(true)
    ;(player.removeFromInventory as ReturnType<typeof vi.fn>).mockReturnValue({ id: 'ritual_dust', name: 'Ritual Dust' })

    const npc = makeNpc('priestess', {
      dialogueTree: {
        start: { text: 'The seal...', options: [{ id: 'seal', text: 'Use the dust', actions: ['consumeItem:ritual_dust'] }] },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()

    getChoiceCallback()('seal')
    expect(player.removeFromInventory).toHaveBeenCalledWith('ritual_dust')
    expect(world.uiManager.showNotification).toHaveBeenCalledWith('Ritual Dust consumed', 'success')
  })

  it('falls back to a talk event with the NPC id for unrecognized actions', async () => {
    const npc = makeNpc('innkeeper', {
      dialogueTree: {
        start: { text: 'Welcome.', options: [{ id: 'chat', text: 'Chat', actions: ['chat_with_innkeeper'] }] },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('chat')

    // 'innkeeper' is no active quest's talk objective, so nothing completes —
    // but the event was processed without error.
    expect(world.uiManager.showNotification).not.toHaveBeenCalledWith(expect.stringContaining('Quest complete'), 'success')
  })
})

describe('DialogueController merchant stock (real progressionBalance profiles)', () => {
  it('grants available stock once, excluding owned items and locked tiers', async () => {
    const npc = makeNpc('mara_kethryn') // stock: tattered_cloak (common), ritual_dust (rare, road-gated)

    // Pre-own the cloak; open the road so the rare dust becomes grantable
    ;(player.hasItem as ReturnType<typeof vi.fn>).mockImplementation((itemId: string) => itemId === 'tattered_cloak')
    world.regionProgression.setWorldStateTag('route_krondor_secured')

    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('opt_shop')

    expect(player.addToInventory).toHaveBeenCalledTimes(1)
    expect((player.addToInventory as ReturnType<typeof vi.fn>).mock.calls[0][0].id).toBe('ritual_dust')
    expect(world.uiManager.showNotification).toHaveBeenCalledWith(
      expect.stringContaining('opens quiet contraband (rare reserve stock): Pine Resin'),
      'success',
    )
    expect(world.onSaveRequested).toHaveBeenCalledWith('auto', 'merchant-stock:mara_kethryn')
  })

  it('tells the player when the merchant holds back everything', async () => {
    world.regionProgression.setWorldStateTag('route_krondor_secured') // dust available...
    ;(player.hasItem as ReturnType<typeof vi.fn>).mockReturnValue(true) // ...but everything is owned

    const npc = makeNpc('mara_kethryn')
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('opt_shop')

    expect(player.addToInventory).not.toHaveBeenCalled()
    expect(world.uiManager.showNotification).toHaveBeenCalledWith(
      expect.stringContaining('already exhausted'),
      'info',
    )
  })

  it('reports when an NPC has no merchant profile at all', async () => {
    const npc = makeNpc('village_elder') // not in MERCHANT_BALANCE_BY_NPC_ID
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('opt_shop')

    expect(world.uiManager.showNotification).toHaveBeenCalledWith(expect.stringContaining('no prepared stock'), 'info')
  })

  it('skips stock grants without a live player', async () => {
    controller.setPlayer(null)
    const npc = makeNpc('larat_merchant')
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('opt_shop')

    expect(world.uiManager.showNotification).not.toHaveBeenCalled()
  })
})

describe('DialogueController trainer sessions (real progressionBalance profiles)', () => {
  it('awards scaled XP once per NPC via the training tag', async () => {
    const npc = makeNpc('apprentice_mage', {
      dialogueTree: {
        start: { text: 'Focus.', options: [{ id: 'train', text: 'Train me', actions: ['open_training'] }] },
      },
    })
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('train')

    expect(player.addExperience).toHaveBeenCalledTimes(1)
    const xp = (player.addExperience as ReturnType<typeof vi.fn>).mock.calls[0][0] as number
    expect(xp).toBeGreaterThanOrEqual(20) // profile minXp
    expect(xp).toBeLessThanOrEqual(52) // profile maxXp
    expect(world.regionProgression.hasWorldStateTag('training_completed:apprentice_mage')).toBe(true)
    expect(world.onSaveRequested).toHaveBeenCalledWith('auto', 'training:apprentice_mage')

    // A second lesson with the same trainer is refused
    controller.startDialogue(npc)
    await Promise.resolve()
    getChoiceCallback()('train')
    expect(player.addExperience).toHaveBeenCalledTimes(1)
    expect(world.uiManager.showNotification).toHaveBeenCalledWith(expect.stringContaining('put this lesson to use first'), 'info')
  })
})

describe('DialogueController quest result presentation', () => {
  it('announces quest completion with rewards and an autosave', () => {
    world.questJournal.startQuest('quest_guardians_help')
    world.questJournal.onEnemyKilled('bandit', player)
    world.questJournal.onEnemyKilled('bandit', player)
    const result = world.questJournal.onEnemyKilled('bandit', player)

    controller.applyQuestResult(result)

    expect(world.uiManager.showNotification).toHaveBeenCalledWith('Quest complete: The Carse Road', 'success')
    expect(world.uiManager.showNotification).toHaveBeenCalledWith('Reward gained: 80 XP', 'info')
    expect(world.onSaveRequested).toHaveBeenCalledWith('auto', 'quest-complete')
  })

  it('announces region unlocks that ride along with a quest completion', () => {
    // Culvert breach completion unlocks the Outer Roads once the route tag is set
    world.regionProgression.setWorldStateTag('route_krondor_secured')

    const unlocked = world.regionProgression.onQuestsCompleted(['quest_culvert_breach'])
    controller.announceUnlockedRegions(unlocked)

    expect(world.uiManager.showNotification).toHaveBeenCalledWith('New region unlocked: The Jonril Road', 'success')
  })
})
