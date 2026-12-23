import SaveManager, { type GameSaveSnapshot, type SaveLoadResult } from './SaveManager'

export type SlotId = 'auto' | '1' | '2' | '3'
export const SLOTS: readonly SlotId[] = ['auto', '1', '2', '3']

/** One autosave and three slots the player fills. The autosave keeps the key that single saves used. */
export class SaveSlots {
  private readonly slots: Record<SlotId, SaveManager>

  constructor(key: string) {
    this.slots = {
      auto: new SaveManager(key),
      '1': new SaveManager(`${key}_slot1`),
      '2': new SaveManager(`${key}_slot2`),
      '3': new SaveManager(`${key}_slot3`),
    }
  }

  load(slot: SlotId): SaveLoadResult {
    return this.slots[slot].load()
  }

  save(slot: SlotId, snapshot: Omit<GameSaveSnapshot, 'version' | 'savedAtIso'>): boolean {
    return this.slots[slot].save(snapshot) !== null
  }

  clear(slot: SlotId): void {
    this.slots[slot].clear()
  }

  /** The most recently written slot that can still be read. */
  latest(): SlotId | null {
    let best: SlotId | null = null
    let when = ''
    for (const slot of SLOTS) {
      const found = this.slots[slot].inspect()
      if (found.status === 'ok' && found.summary.savedAtIso > when) [best, when] = [slot, found.summary.savedAtIso]
    }
    return best
  }

  /**
   * Before a new game takes over the autosave, keep the old one in an empty
   * slot. False when there is no room, so the player must agree to lose it.
   */
  shelveAutosave(): boolean {
    const auto = this.slots.auto.load()
    if (auto.status !== 'ok') return true
    const empty = SLOTS.find((slot) => slot !== 'auto' && this.slots[slot].inspect().status === 'missing')
    return empty !== undefined && this.slots[empty].save(auto.snapshot) !== null
  }
}
