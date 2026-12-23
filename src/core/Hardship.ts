import type { EnemyData } from '../data/types'

/** How hard the war is, as the player has chosen it. All of them are in game.json. */
export interface Hardship {
  id: string
  name: string
  text: string
  /** Times a foe's health, and so also what is learned by beating it. */
  health: number
  /** Times a foe's blows. */
  attack: number
  /** Times the chance that it leaves something. */
  loot: number
}

/** The same foe under a harder sky. */
export function harden(enemy: EnemyData, by: Hardship | undefined): EnemyData {
  if (!by) return enemy
  const { stats, lootTable } = enemy
  return {
    ...enemy,
    stats: { ...stats, maxHealth: Math.round(stats.maxHealth * by.health), attack: Math.round(stats.attack * by.attack) },
    lootTable: lootTable.map((drop) => ({ ...drop, chance: Math.min(1, drop.chance * by.loot) })),
  }
}
