/**
 * Everything the core announces to whoever is presenting the game. Renderers
 * subscribe; the core never knows who is listening.
 */
export interface GameEvents {
  QuestStarted: { questId: string; title: string }
  QuestCompleted: { questId: string; title: string; rewards: string[] }
  RegionUnlocked: { regionId: string; name: string }
  WorldStateChanged: { tag: string }
  PoiDiscovered: { poiId: string }
  EncounterCleared: { encounterId: string }
  DungeonCleared: { dungeonId: string }
  EntityDamaged: { kind: 'player' | 'enemy'; id: string; amount: number; health: number }
  EntityDefeated: { kind: 'player' | 'enemy'; id: string }
  PlayerLeveledUp: { level: number }
}

type Listener<K extends keyof GameEvents> = (payload: GameEvents[K]) => void

export class EventBus {
  private listeners = new Map<keyof GameEvents, Set<Listener<never>>>()

  /** Subscribe. Returns the matching unsubscribe function. */
  on<K extends keyof GameEvents>(type: K, listener: Listener<K>): () => void {
    const set = this.listeners.get(type) ?? new Set()
    this.listeners.set(type, set)
    set.add(listener as Listener<never>)
    return () => {
      set.delete(listener as Listener<never>)
    }
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    // Copy first, so a listener may unsubscribe while the event is in flight.
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      ;(listener as Listener<K>)(payload)
    }
  }
}
