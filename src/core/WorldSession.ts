import type {
  DungeonData,
  DungeonInteractableData,
  EnemyData,
  ItemData,
  NpcData,
  RegionData,
  RegionPOI,
  RegionSpecialEncounter,
  RegionStateVariant,
  RegionTransition,
} from '../data/types'
import type ItemManager from './content/ItemManager'
import type NPCManager from './content/NPCManager'
import type { DialogueController, GameUi } from './DialogueController'
import { rollLoot } from './EnemyState'
import { EventBus } from './events'
import type { PlayerState } from './PlayerState'
import type { QuestJournal } from './QuestJournal'
import type { RegionProgression } from './RegionProgression'

const EXPERIENCE_PER_KILL = 10

export interface DungeonRuntimeSnapshot {
  dungeonId: string
  clearedEncounterIds: string[]
  resolvedInteractableIds: string[]
}

export interface WorldRuntimeSnapshot {
  environmentMode: 'region' | 'dungeon'
  activeDungeon?: DungeonRuntimeSnapshot | null
  dungeonAutoVisitedIds: string[]
}

export interface DungeonEnemySpawn {
  /** Instance key. Pass it back to `defeatEnemy` so the encounter is credited. */
  key: string
  enemyId: string
  position: { x: number; y: number }
}

export interface WorldSessionDeps {
  readonly itemManager: ItemManager
  readonly npcManager: NPCManager
  readonly questJournal: QuestJournal
  readonly regionProgression: RegionProgression
  readonly dialogue: Pick<DialogueController, 'applyQuestResult' | 'announceUnlockedRegions'>
  readonly ui: Pick<GameUi, 'showNotification'>
  readonly onSaveRequested: (reason: 'auto' | 'checkpoint', source: string) => void
  readonly events?: EventBus
  /** Experience for a kill. Omitted: the same for every foe. */
  readonly experienceFor?: (enemy: EnemyData) => number
}

/** One visit to a dungeon. */
interface DungeonRun {
  dungeon: DungeonData
  clearedEncounterIds: Set<string>
  resolvedInteractableIds: Set<string>
  autoVisitedIds: Set<string>
  /** Live enemies by instance key, mapped to the encounter they belong to. */
  liveEnemies: Map<string, string>
}

type Recipient = Pick<PlayerState, 'addExperience' | 'addToInventory'>

/**
 * What happens in the world, minus where things are and how they look. The
 * renderer decides that the player is close enough to something, then calls in
 * here to find out what that means for quests, unlocks, encounters and saves.
 */
export class WorldSession {
  private region: RegionData | null = null
  private run: DungeonRun | null = null
  private readonly visitedPoiIds = new Set<string>()
  /** Spawned special encounters, by the enemy that ends them. */
  private readonly specialEncounters = new Map<string, RegionSpecialEncounter>()
  private readonly events: EventBus

  constructor(private readonly deps: WorldSessionDeps) {
    this.events = deps.events ?? new EventBus()
  }

  // --- Regions -------------------------------------------------------------

  enterRegion(region: RegionData): void {
    this.region = region
    this.run = null
    this.specialEncounters.clear()
    this.visitedPoiIds.clear()
    region.pointsOfInterest
      .filter((poi) => this.deps.regionProgression.hasDiscoveredPoi(poi.id))
      .forEach((poi) => this.visitedPoiIds.add(poi.id))
  }

  /** NPCs present in a region under the current world state. */
  getRegionNpcs(region: RegionData): NpcData[] {
    const { regionProgression, npcManager } = this.deps
    const residents = region.npcPool
      .map((id) => npcManager.getNpc(id))
      .filter((npc): npc is NpcData => Boolean(npc))
      .filter((npc) => (npc.requiredWorldStateTags ?? []).every((tag) => regionProgression.hasWorldStateTag(tag)))
      .filter((npc) => !(npc.blockedWorldStateTags ?? []).some((tag) => regionProgression.hasWorldStateTag(tag)))
    const arrivals = this.getActiveVariants(region)
      .flatMap((variant) => variant.additionalNpcIds ?? [])
      .map((id) => npcManager.getNpc(id))
      .filter((npc): npc is NpcData => Boolean(npc))
    return [...residents, ...arrivals]
  }

  /** Routes out of a region under the current world state, one per POI. */
  getRegionTransitions(region: RegionData): RegionTransition[] {
    const transitions = [...(region.transitionPoints ?? [])]
    this.getActiveVariants(region)
      .flatMap((variant) => variant.additionalTransitionPoints ?? [])
      .filter((extra) => !transitions.some((transition) => transition.poiId === extra.poiId))
      .forEach((extra) => transitions.push(extra))
    return transitions
  }

  hasVisitedPoi(poiId: string): boolean {
    return this.visitedPoiIds.has(poiId)
  }

  /**
   * The player is at a point of interest. Call every frame they are in range:
   * discovery happens once, but being there always counts towards quests, so a
   * quest taken after finding the place can still be finished. Returns a
   * special encounter whose enemy must now be spawned, if there is one.
   */
  visitPoi(poi: RegionPOI, player: Recipient): RegionSpecialEncounter | null {
    const firstVisit = !this.visitedPoiIds.has(poi.id)
    if (firstVisit) {
      this.visitedPoiIds.add(poi.id)
      this.deps.ui.showNotification(`Discovered ${poi.name}`, 'info')
    }

    this.deps.dialogue.applyQuestResult(this.deps.questJournal.onVisit(poi.id, player))
    if (!firstVisit) {
      const encounter = this.findSpecialEncounter(poi.id)
      return encounter?.enemyId ? this.triggerSpecialEncounter(poi.id) : null
    }

    this.deps.dialogue.announceUnlockedRegions(this.deps.regionProgression.onPoiDiscovered(poi.id))
    const encounter = this.triggerSpecialEncounter(poi.id)
    this.deps.onSaveRequested('auto', `poi-discovery:${poi.id}`)
    return encounter
  }

  /** Start the unresolved encounter at a POI. Returns it when an enemy must be spawned. */
  triggerSpecialEncounter(poiId: string): RegionSpecialEncounter | null {
    const encounter = this.findSpecialEncounter(poiId)
    if (!encounter || this.isSettled(encounter)) {
      return null
    }

    const spawnsEnemy = !encounter.dungeonId && Boolean(encounter.enemyId)
    if (!encounter.dungeonId && (!encounter.enemyId || this.specialEncounters.has(encounter.enemyId))) {
      return null
    }

    if (encounter.enemyId && spawnsEnemy) {
      this.specialEncounters.set(encounter.enemyId, encounter)
    }
    this.deps.ui.showNotification(`${encounter.title}: ${encounter.description}`, 'warning')
    return spawnsEnemy ? encounter : null
  }

  // --- Combat outcomes -----------------------------------------------------

  /** Credit a kill everywhere it counts. Returns the loot to drop. */
  defeatEnemy(enemy: EnemyData, instanceKey: string, player: Recipient, random?: () => number): ItemData[] {
    player.addExperience(this.deps.experienceFor?.(enemy) ?? EXPERIENCE_PER_KILL)
    this.deps.dialogue.applyQuestResult(this.deps.questJournal.onEnemyKilled(enemy.id, player))
    this.deps.ui.showNotification(`${enemy.name} defeated`, 'success')
    this.creditDungeonKill(instanceKey)
    this.creditSpecialEncounter(enemy.id)
    return rollLoot(enemy, (itemId) => this.deps.itemManager.getItem(itemId), random)
  }

  // --- Dungeons ------------------------------------------------------------

  getMode(): 'region' | 'dungeon' {
    return this.run ? 'dungeon' : 'region'
  }

  getActiveDungeon(): DungeonData | null {
    return this.run?.dungeon ?? null
  }

  /** Enter a dungeon, fresh or from a save. Returns the enemies to spawn. */
  enterDungeon(dungeon: DungeonData, player: Recipient, restore?: WorldRuntimeSnapshot): DungeonEnemySpawn[] {
    const { regionProgression } = this.deps
    if (dungeon.questId && !restore) {
      this.deps.dialogue.applyQuestResult(this.deps.questJournal.startQuest(dungeon.questId))
    }

    // Standing at the entrance is reaching it, even if the quest began on the way in.
    if (!restore) {
      this.deps.dialogue.applyQuestResult(this.deps.questJournal.onVisit(dungeon.entryPoiId, player))
    }

    this.specialEncounters.clear()
    const cleared = regionProgression.isDungeonCleared(dungeon.id)
      ? dungeon.encounters.map((encounter) => encounter.id)
      : restore?.activeDungeon?.clearedEncounterIds
    this.run = {
      dungeon,
      clearedEncounterIds: new Set(cleared),
      resolvedInteractableIds: new Set(restore?.activeDungeon?.resolvedInteractableIds),
      autoVisitedIds: new Set(restore?.dungeonAutoVisitedIds),
      liveEnemies: new Map(),
    }

    if (regionProgression.hasClaimedDungeonReward(dungeon.id)) {
      dungeon.interactables
        .filter((interactable) => interactable.oneTime && interactable.grantsItemId)
        .forEach((interactable) => this.run?.resolvedInteractableIds.add(interactable.id))
    }

    const spawns = dungeon.encounters
      .filter((encounter) => !this.run?.clearedEncounterIds.has(encounter.id))
      .flatMap((encounter) =>
        encounter.enemyIds.map((enemyId, index) => {
          const angle = (Math.PI * 2 * index) / encounter.enemyIds.length
          const radius = encounter.enemyIds.length > 1 ? 4.5 : 0
          const key = `${encounter.id}_${index}`
          this.run?.liveEnemies.set(key, encounter.id)
          return {
            key,
            enemyId,
            position: {
              x: encounter.position.x + Math.cos(angle) * radius,
              y: encounter.position.y + Math.sin(angle) * radius,
            },
          }
        }),
      )
    return spawns
  }

  isInteractableResolved(interactableId: string): boolean {
    return this.run?.resolvedInteractableIds.has(interactableId) ?? false
  }

  /** The player came near an `auto` interactable. Only the first call counts. */
  approachInteractable(interactable: DungeonInteractableData, player: Recipient): void {
    if (!this.run || this.run.autoVisitedIds.has(interactable.id)) {
      return
    }

    this.run.autoVisitedIds.add(interactable.id)
    if (interactable.questVisitId) {
      this.deps.dialogue.applyQuestResult(this.deps.questJournal.onVisit(interactable.questVisitId, player))
    }
    if (interactable.message) {
      this.deps.ui.showNotification(interactable.message, 'warning')
    }
  }

  /** Use an `interact` interactable. The renderer must act on 'exit' and 'claimed'. */
  useInteractable(interactable: DungeonInteractableData, player: Recipient): 'refused' | 'exit' | 'claimed' {
    const { ui, regionProgression } = this.deps
    if (!this.run) {
      return 'refused'
    }

    if (interactable.requiresEncounterId && !this.run.clearedEncounterIds.has(interactable.requiresEncounterId)) {
      ui.showNotification('Someone still holds this chamber. Clear it first.', 'warning')
      return 'refused'
    }

    if (interactable.kind === 'exit') {
      if (interactable.message) {
        ui.showNotification(interactable.message, 'info')
      }
      return 'exit'
    }

    if (interactable.kind !== 'cache') {
      return 'refused'
    }

    const dungeonId = this.run.dungeon.id
    if (interactable.oneTime && regionProgression.hasClaimedDungeonReward(dungeonId)) {
      ui.showNotification('The cache is already empty.', 'info')
      return 'refused'
    }

    const item = interactable.grantsItemId ? this.deps.itemManager.getItem(interactable.grantsItemId) : undefined
    if (item) {
      player.addToInventory(item)
      ui.showNotification(`Recovered ${item.name}`, 'success')
    }
    if (interactable.questVisitId) {
      this.deps.dialogue.applyQuestResult(this.deps.questJournal.onVisit(interactable.questVisitId, player))
    }
    if (interactable.message) {
      ui.showNotification(interactable.message, 'info')
    }

    regionProgression.markDungeonRewardClaimed(dungeonId)
    this.run.resolvedInteractableIds.add(interactable.id)
    ui.showNotification('The breach falls silent for the first time in days.', 'success')
    this.deps.onSaveRequested('auto', `dungeon-reward:${dungeonId}`)
    return 'claimed'
  }

  /** Where the player surfaces in the region when leaving the active dungeon. */
  getDungeonReturnPoint(): { x: number; y: number } | undefined {
    const dungeon = this.run?.dungeon
    const poi = this.region?.pointsOfInterest.find((entry) => entry.id === dungeon?.entryPoiId)
    return poi && {
      x: poi.position.x + (dungeon?.returnOffset?.x ?? -14),
      y: poi.position.y + (dungeon?.returnOffset?.y ?? 8),
    }
  }

  getRuntimeSnapshot(): WorldRuntimeSnapshot {
    return {
      environmentMode: this.getMode(),
      activeDungeon: this.run && {
        dungeonId: this.run.dungeon.id,
        clearedEncounterIds: [...this.run.clearedEncounterIds],
        resolvedInteractableIds: [...this.run.resolvedInteractableIds],
      },
      dungeonAutoVisitedIds: [...(this.run?.autoVisitedIds ?? [])],
    }
  }

  private findSpecialEncounter(poiId: string): RegionSpecialEncounter | undefined {
    return this.region?.specialEncounters?.find((entry) => entry.poiId === poiId)
  }

  /** Beaten, and no quest taken since then needs its enemy again. */
  private isSettled(encounter: RegionSpecialEncounter): boolean {
    return this.deps.regionProgression.isEncounterResolved(encounter.id)
      && !(encounter.enemyId && this.deps.questJournal.needsKill(encounter.enemyId))
  }

  private getActiveVariants(region: RegionData): RegionStateVariant[] {
    return (region.stateVariants ?? []).filter((variant) =>
      variant.requiredWorldStateTags.every((tag) => this.deps.regionProgression.hasWorldStateTag(tag)))
  }

  private creditDungeonKill(instanceKey: string): void {
    const encounterId = this.run?.liveEnemies.get(instanceKey)
    if (!this.run || !encounterId) {
      return
    }

    this.run.liveEnemies.delete(instanceKey)
    if ([...this.run.liveEnemies.values()].includes(encounterId)) {
      return
    }

    const { dungeon } = this.run
    this.run.clearedEncounterIds.add(encounterId)
    this.events.emit('EncounterCleared', { encounterId })
    this.deps.ui.showNotification(`Encounter cleared: ${encounterId.replace(/_/g, ' ')}`, 'success')
    if (dungeon.completionEncounterId !== encounterId) {
      return
    }

    this.deps.regionProgression.markDungeonCleared(dungeon.id)
    this.region?.specialEncounters
      ?.filter((encounter) => encounter.dungeonId === dungeon.id)
      .forEach((encounter) => this.deps.regionProgression.markEncounterResolved(encounter.id))
    this.events.emit('DungeonCleared', { dungeonId: dungeon.id })
    this.deps.ui.showNotification('The last of them is down. You can search the place now.', 'success')
    this.deps.onSaveRequested('auto', `dungeon-complete:${dungeon.id}`)
  }

  private creditSpecialEncounter(enemyId: string): void {
    const encounter = this.specialEncounters.get(enemyId)
    this.specialEncounters.delete(enemyId)
    if (!encounter || this.deps.regionProgression.isEncounterResolved(encounter.id)) {
      return
    }

    this.deps.regionProgression.markEncounterResolved(encounter.id)
    this.events.emit('EncounterCleared', { encounterId: encounter.id })
    this.deps.ui.showNotification(`Special encounter cleared: ${encounter.title}`, 'success')
    this.deps.onSaveRequested('auto', `special-encounter:${encounter.id}`)
  }
}
