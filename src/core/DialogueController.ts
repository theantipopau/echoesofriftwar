import type ItemManager from './content/ItemManager'
import type { PlayerState } from './PlayerState'
import type { QuestEventResult, QuestJournal } from './QuestJournal'
import type { RegionProgression } from './RegionProgression'
import type { DialogueViewState } from './viewTypes'
import {
  MERCHANT_BALANCE_BY_NPC_ID,
  TRAINER_BALANCE_BY_NPC_ID,
  calculateTrainingXp,
  getMerchantTierLabel,
  resolveMerchantStock,
} from '../config/progressionBalance'
import type { DialogueOption, DialogueStartCondition, NpcData } from '../data/types'

/** What a conversation needs from the player. */
export type DialoguePlayer = Pick<
  PlayerState,
  'addExperience' | 'addToInventory' | 'hasItem' | 'removeFromInventory' | 'getEquipment' | 'getLevel'
>

/** What a conversation needs from the NPC standing in the world. */
export interface DialogueNpc {
  getData(): NpcData
  getName(): string
  getRole(): string
  getDialogueTree(): NpcData['dialogueTree']
  endConversation(): void
}

/** How the core talks to whatever UI is on screen. */
export interface GameUi {
  showNotification(message: string, type?: 'info' | 'success' | 'warning' | 'error'): void
  showDialogue(
    dialogue: DialogueViewState,
    onChoice: (optionId: string) => void,
    onClose: () => void,
  ): void | Promise<void>
  hideDialogue(): void
}

/**
 * Read-only view of the services dialogue needs. Decouples the controller
 * from WorldManager and makes dialogue rules testable without a scene.
 */
export interface DialogueWorldAccess {
  readonly questJournal: QuestJournal
  readonly regionProgression: RegionProgression
  readonly itemManager: ItemManager
  readonly uiManager: GameUi
  readonly onSaveRequested: (reason: 'auto' | 'checkpoint', source: string) => void
}

/**
 * Owns the conversation state machine and everything a conversation can do:
 * node rendering and navigation, conditional start-node selection, world-state
 * condition evaluation, dialogue-action dispatch (quests, world-state tags,
 * item consumption), merchant stock grants, trainer sessions, and quest
 * result presentation (notifications + region-unlock announcements).
 *
 * Extracted from WorldManager so dialogue and NPC economy flows can grow
 * without inflating world generation and lifecycle code.
 */
export class DialogueController {
  private currentNpc: DialogueNpc | null = null
  private currentNodeId = 'start'
  private player: DialoguePlayer | null = null

  constructor(private readonly world: DialogueWorldAccess) {}

  /** Track the live player; WorldManager calls this on spawn and on clear. */
  setPlayer(player: DialoguePlayer | null): void {
    this.player = player
  }

  /** True while a conversation is open. */
  isInDialogue(): boolean {
    return this.currentNpc !== null
  }

  /** True when the given NPC is the active conversation partner. */
  isTalkingWith(npc: DialogueNpc): boolean {
    return this.currentNpc === npc
  }

  /** What an NPC would open with: a quest to offer, or a finished errand to hear about. */
  getQuestMark(data: NpcData): 'offer' | 'return' | null {
    const { questJournal } = this.world
    const actions = Object.values(data.dialogueTree).flatMap((node) => (node.options ?? []).flatMap((option) => option.actions ?? []))
    const awaited = questJournal.getViewState().flatMap((quest) => (quest.complete ? [] : quest.objectives))
      .filter((objective) => objective.type === 'talk' && objective.open && !objective.complete)
    if (awaited.some(({ targetId }) => targetId === data.id || actions.includes(`talk:${targetId}`))) {
      return 'return'
    }

    // Walk the conversation from its first line, looking for a quest not yet taken.
    const waiting = [this.selectStartNode(data)]
    const seen = new Set<string>()
    while (waiting.length > 0) {
      const id = waiting.pop()!
      if (seen.has(id)) continue
      seen.add(id)
      for (const option of data.dialogueTree[id]?.options ?? []) {
        const starts = (option.actions ?? []).find((action) => action.startsWith('startQuest:'))
        if (starts && !questJournal.hasActiveQuest(starts.split(':')[1])) return 'offer'
        if (option.next) waiting.push(option.next)
      }
    }
    return null
  }

  /** Open a conversation with an NPC, resolving its conditional start node. */
  startDialogue(npc: DialogueNpc): void {
    this.currentNpc = npc
    this.currentNodeId = this.selectStartNode(npc.getData())
    void this.renderNode()
  }

  /** Present one dialogue node and wire the option/exit callbacks. */
  private async renderNode(): Promise<void> {
    if (!this.currentNpc) {
      return
    }

    const node = this.currentNpc.getDialogueTree()[this.currentNodeId]
    if (!node) {
      this.close()
      return
    }

    await this.world.uiManager.showDialogue(
      {
        npcId: this.currentNpc.getData().id,
        name: this.currentNpc.getName(),
        role: this.currentNpc.getRole(),
        text: node.text,
        options: (node.options ?? []).map((option: DialogueOption) => ({ id: option.id, text: option.text })),
        portraitKey: this.currentNpc.getData().portraitKey,
      },
      (optionId) => this.handleChoice(optionId),
      () => this.close(),
    )
  }

  private handleChoice(optionId: string): void {
    if (!this.currentNpc) {
      return
    }

    const node = this.currentNpc.getDialogueTree()[this.currentNodeId]
    const option = node?.options?.find((entry: DialogueOption) => entry.id === optionId)
    if (!option) {
      return
    }

    this.runActions(option.actions ?? [], this.currentNpc)

    if (option.next) {
      this.currentNodeId = option.next
      void this.renderNode()
      return
    }

    this.close()
  }

  private close(): void {
    if (this.currentNpc) {
      this.currentNpc.endConversation()
    }
    this.currentNpc = null
    this.currentNodeId = 'start'
    this.world.uiManager.hideDialogue()
  }

  /** First matching conditional start node, or the default 'start'. */
  private selectStartNode(npcData: NpcData): string {
    if (!npcData.conditionalStartNodes || npcData.conditionalStartNodes.length === 0) {
      return 'start'
    }

    for (const condition of npcData.conditionalStartNodes) {
      if (this.checkConditions(condition)) {
        return condition.nodeId
      }
    }

    return 'start'
  }

  /**
   * Evaluate a dialogue condition: world-state tags, quest completion/actives,
   * and inventory requirements. All present requirement groups must pass.
   */
  private checkConditions(condition: DialogueStartCondition): boolean {
    // Check required world state tags (all must be present)
    if (condition.requiredWorldStateTags && condition.requiredWorldStateTags.length > 0) {
      if (!condition.requiredWorldStateTags.every((tag: string) => this.world.regionProgression.hasWorldStateTag(tag))) {
        return false
      }
    }

    // Check blocked world state tags (none can be present)
    if (condition.blockedWorldStateTags && condition.blockedWorldStateTags.length > 0) {
      if (condition.blockedWorldStateTags.some((tag: string) => this.world.regionProgression.hasWorldStateTag(tag))) {
        return false
      }
    }

    // Check required quest IDs (all must be completed)
    if (condition.requiredQuestIds && condition.requiredQuestIds.length > 0) {
      if (!condition.requiredQuestIds.every((questId: string) => this.world.questJournal.hasCompletedQuest(questId))) {
        return false
      }
    }

    // Check active quest IDs (at least one must be active)
    if (condition.activeQuestIds && condition.activeQuestIds.length > 0) {
      if (!condition.activeQuestIds.some((questId: string) => this.world.questJournal.hasActiveQuest(questId))) {
        return false
      }
    }

    // Check blocked quest IDs (none may be completed)
    if (condition.blockedQuestIds?.some((questId: string) => this.world.questJournal.hasCompletedQuest(questId))) {
      return false
    }

    // Check required item IDs (all must be in inventory)
    if (condition.requiredItemIds && condition.requiredItemIds.length > 0) {
      if (!this.player || !condition.requiredItemIds.every((itemId: string) => this.player!.hasItem(itemId))) {
        return false
      }
    }

    return true
  }

  /** Execute a dialogue option's action list. */
  private runActions(actions: string[], npc: DialogueNpc): void {
    if (!this.player) {
      return
    }

    actions.forEach((action) => {
      if (action === 'open_shop') {
        this.openMerchantShop(npc)
        return
      }

      if (action === 'open_training') {
        this.runTrainingSession(npc)
        return
      }

      if (action === 'start_quest_find_rift') {
        this.applyQuestResult(this.world.questJournal.startQuest('quest_rift_rumor'))
        return
      }

      if (action.startsWith('startQuest:')) {
        const [, questId, again] = action.split(':')
        this.applyQuestResult(this.world.questJournal.startQuest(questId, again === 'again'))
        return
      }

      if (action.startsWith('talk:')) {
        this.applyQuestResult(this.world.questJournal.onTalk(action.split(':')[1], this.player!))
        return
      }

      if (action.startsWith('setWorldState:')) {
        const tag = action.split(':')[1]
        if (tag && !this.world.regionProgression.hasWorldStateTag(tag)) {
          this.world.regionProgression.setWorldStateTag(tag)
          this.world.onSaveRequested('auto', `world-state:${tag}`)
        }
        return
      }

      if (action.startsWith('clearWorldState:')) {
        this.world.regionProgression.clearWorldStateTag(action.split(':')[1])
        return
      }

      if (action.startsWith('consumeItem:')) {
        const itemId = action.split(':')[1]
        if (itemId && this.player) {
          const removed = this.player.removeFromInventory(itemId)
          if (removed) {
            this.world.uiManager.showNotification(`${removed.name} consumed`, 'success')
          }
        }
        return
      }

      this.applyQuestResult(this.world.questJournal.onTalk(npc.getData().id, this.player!))
    })
  }

  /** Grant the merchant's currently available stock to the player. */
  private openMerchantShop(npc: DialogueNpc): void {
    if (!this.player) {
      return
    }

    const npcId = npc.getData().id
    const profile = MERCHANT_BALANCE_BY_NPC_ID[npcId]
    if (!profile) {
      this.world.uiManager.showNotification(`${npc.getData().name} has no prepared stock yet.`, 'info')
      return
    }

    const resolvedStock = resolveMerchantStock(
      profile,
      (tag) => this.world.regionProgression.hasWorldStateTag(tag),
    )

    if (resolvedStock.available.length === 0) {
      this.world.uiManager.showNotification(
        `${npc.getData().name} is holding back better ${profile.specialty} until the road opens further.`,
        'info',
      )
      return
    }

    const grantedItems = resolvedStock.available.flatMap((entry) => {
      const item = this.world.itemManager.getItem(entry.itemId)
      if (!item || this.playerOwnsItem(item.id)) {
        return []
      }

      this.player!.addToInventory(item)
      return [{ item, tier: entry.tier }]
    })

    if (grantedItems.length > 0) {
      const names = grantedItems.map(({ item }) => item.name).join(', ')
      const highestGrantedTier = grantedItems.reduce<'common' | 'uncommon' | 'rare'>((highest, current) => {
        if (highest === 'rare' || current.tier === highest) {
          return highest
        }
        if (current.tier === 'rare' || highest === 'common') {
          return current.tier
        }
        return highest
      }, 'common')

      this.world.uiManager.showNotification(
        `${npc.getData().name} opens ${profile.specialty} (${getMerchantTierLabel(highestGrantedTier)}): ${names}.`,
        'success',
      )
      this.world.onSaveRequested('auto', `merchant-stock:${npc.getData().id}`)
      return
    }

    const lockedTier = getMerchantTierLabel(resolvedStock.highestAvailableTier)
    this.world.uiManager.showNotification(
      `${npc.getData().name}'s ${lockedTier} is already exhausted for your current standing.`,
      'info',
    )
  }

  /** Run a once-per-NPC training lesson, awarding scaled XP. */
  private runTrainingSession(npc: DialogueNpc): void {
    if (!this.player) {
      return
    }

    const trainingTag = `training_completed:${npc.getData().id}`
    if (this.world.regionProgression.hasWorldStateTag(trainingTag)) {
      this.world.uiManager.showNotification(`${npc.getData().name} says to put this lesson to use first.`, 'info')
      return
    }

    const profile = TRAINER_BALANCE_BY_NPC_ID[npc.getData().id] ?? {
      focus: 'field discipline',
      tier: 1,
      recommendedLevel: 1,
      baseXp: 36,
      minXp: 18,
      maxXp: 48,
      aboveLevelPenalty: 0.14,
      belowLevelBonus: 0.05,
    }
    const xpGain = calculateTrainingXp(profile, this.player.getLevel())
    this.player.addExperience(xpGain)
    this.world.regionProgression.setWorldStateTag(trainingTag)
    this.world.uiManager.showNotification(
      `${npc.getData().name} drills your ${profile.focus} (+${xpGain} XP, tier ${profile.tier} lesson).`,
      'success',
    )
    this.world.onSaveRequested('auto', `training:${npc.getData().id}`)
  }

  private playerOwnsItem(itemId: string): boolean {
    if (!this.player) {
      return false
    }

    if (this.player.hasItem(itemId)) {
      return true
    }

    return Object.values(this.player.getEquipment()).some((item) => item?.id === itemId)
  }

  /** Present a quest event: start/complete/reward notifications, region unlocks, autosave. */
  public applyQuestResult(result: QuestEventResult): void {
    if (result.started) {
      this.world.uiManager.showNotification(`Quest started: ${result.started}`, 'success')
    }

    result.completed?.forEach((quest) => {
      this.world.uiManager.showNotification(`Quest complete: ${quest}`, 'success')
    })

    const unlockedRegions = this.world.regionProgression.onQuestsCompleted(result.completedIds ?? [])
    this.announceUnlockedRegions(unlockedRegions)

    result.rewards?.forEach((reward) => {
      this.world.uiManager.showNotification(`Reward gained: ${reward}`, 'info')
    })

    if ((result.completedIds?.length ?? 0) > 0) {
      this.world.onSaveRequested('auto', 'quest-complete')
    }
  }

  /** Announce newly unlocked regions (also used by POI discovery outside dialogue). */
  public announceUnlockedRegions(unlockedRegions: Awaited<ReturnType<RegionProgression['onQuestsCompleted']>>): void {
    unlockedRegions.forEach((region) => {
      this.world.uiManager.showNotification(`New region unlocked: ${region.name}`, 'success')
    })
  }
}
