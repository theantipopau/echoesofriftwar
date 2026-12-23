import fortune from '../data/content/fortune.json'
import type { ItemData, ItemPower, ItemRarity, ItemStats } from '../data/types'

export type Source = keyof typeof fortune.sources
type Tier = keyof typeof fortune.strength
interface Mark {
  id: string
  name: string
  for: string[]
  only?: string
  stats: ItemStats
  power?: ItemPower
}
const marks = fortune.marks as Mark[]
const PLAIN: ItemRarity[] = ['common', 'uncommon', 'rare']

/** The plain thing a find was made from. A find's id is `thing~mark~rarity`, so a save needs nothing more to bring it back. */
export const baseOf = (id: string): string => id.split('~')[0]

/** Make a find from its id, or give nothing if no such thing could be found. */
export function forge(id: string, getItem: (id: string) => ItemData | undefined): ItemData | undefined {
  const [base, markId, rarity] = id.split('~')
  const [item, mark, strength] = [getItem(base), marks.find((entry) => entry.id === markId), fortune.strength[rarity as Tier]]
  if (!item || !mark || !strength) return undefined
  const stats: ItemStats = { ...item.stats }
  for (const [stat, value] of Object.entries(mark.stats) as Array<[keyof ItemStats, number]>) {
    const more = value * strength
    stats[stat] = Math.round(((stats[stat] ?? 0) + (value < 1 ? more : Math.max(1, Math.round(more)))) * 100) / 100
  }
  return { ...item, id, name: mark.name.replace('{item}', item.name), rarity: rarity as Tier, stats, power: mark.power ?? item.power }
}

const worth = ({ stats }: ItemData): number => (stats.attack ?? 0) * 1.4 + (stats.defense ?? 0) * 2 + (stats.maxHealth ?? 0) / 6 + (stats.focus ?? 0) / 6 + (stats.spellPower ?? 0) * 30

/**
 * What turns up in a place of this danger, if anything does. Only plain things are marked: whatever is already famous is
 * earned where it lies. `luck` lifts the chance that something is there at all.
 */
export function rollFind(source: Source, danger: number, items: ItemData[], random: () => number = Math.random, luck = 0): ItemData | undefined {
  const { chance, tiers } = fortune.sources[source]
  if (random() >= chance * (1 + luck)) return undefined
  let left = random()
  const tier = (Object.keys(tiers) as Tier[]).find((name) => (left -= tiers[name]) < 0) ?? 'rare'
  const plain = items.filter((item) => !item.power && PLAIN.includes(item.rarity) && marks.some((mark) => mark.for.includes(item.type)) && worth(item) > 0).sort((a, b) => worth(a) - worth(b))
  const reach = Math.min(1, 0.3 + danger * 0.09)
  const base = plain[Math.floor(random() * Math.ceil(plain.length * reach))]
  if (!base) return undefined
  const all = marks.filter((mark) => mark.for.includes(base.type) && (tier === 'legendary' ? mark.only === tier : !mark.only))
  const mark = all[Math.floor(random() * all.length)]
  return forge(`${base.id}~${mark.id}~${tier}`, (id) => items.find((item) => item.id === id))
}

/** Whether a chest is hidden in this house, in this story. Each new story hides them somewhere else. */
export function isHidden(seed: number, house: number): boolean {
  let h = Math.imul(seed ^ (house + 1), 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32 < fortune.houses
}
