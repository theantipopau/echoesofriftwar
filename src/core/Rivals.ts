import type { EnemyData } from '../data/types'

/** How a meeting with a rival ended. `won` means that the rival did; `lost`, that they were beaten and got away. */
export type Ending = 'won' | 'lost' | 'fled' | 'spared' | 'slain'

/** What lies between the player and one rival. */
export interface Grudge {
  bouts: number
  /** Times the rival was beaten, whether or not they were let go. */
  lost: number
  spared: number
  /** How the last meeting ended, which decides what is said at the next. */
  last: Ending
}
export type Grudges = Record<string, Grudge>

export interface RivalData<Look = unknown> {
  id: string
  /** The danger of the country they start to appear in. */
  from: number
  /** What they wear at first, and after each time they have been beaten. */
  stages: Look[]
  lines: Record<'meet' | 'won' | 'lost' | 'fled' | 'spared' | 'yield' | 'mercy' | 'friend' | 'slain', string>
}

export interface RivalRules {
  /** Seconds between meetings, at least and at most. */
  every: number[]
  /** The share of their health at which they give in, and how long they wait to hear what happens to them. */
  mercy: number
  think: number
  /** What each meeting adds to their strength, and the most it can come to. */
  stronger: number
  strongest: number
  /** Mercies that make a friend of a rival, and seconds before a friend can help again. */
  friendAfter: number
  aidRest: number
}

export function settle(grudge: Grudge | undefined, last: Ending): Grudge {
  const { bouts, lost, spared } = grudge ?? { bouts: 0, lost: 0, spared: 0 }
  return { bouts: bouts + 1, lost: lost + (last === 'won' || last === 'fled' ? 0 : 1), spared: spared + (last === 'spared' ? 1 : 0), last }
}

export const isFriend = (grudge: Grudge | undefined, friendAfter: number): boolean => !!grudge && grudge.last !== 'slain' && grudge.spared >= friendAfter

/** Who might be met next: anyone alive and still a rival who belongs in country this dangerous, the least met first. */
export function nextRival<T extends RivalData>(rivals: readonly T[], grudges: Grudges, danger: number, friendAfter: number): T | undefined {
  return rivals
    .filter(({ id, from }) => from <= danger && grudges[id]?.last !== 'slain' && !isFriend(grudges[id], friendAfter))
    .sort((a, b) => (grudges[a.id]?.bouts ?? 0) - (grudges[b.id]?.bouts ?? 0))[0]
}

/** They learn from every meeting, and keep pace with the country they are met in, up to a limit. */
export function hardened(enemy: EnemyData, bouts: number, further: number, { stronger, strongest }: RivalRules): EnemyData {
  const by = Math.min(strongest, 1 + bouts * stronger + Math.max(0, further) * 0.09)
  const { stats } = enemy
  return { ...enemy, stats: { ...stats, maxHealth: Math.round(stats.maxHealth * by), attack: Math.round(stats.attack * (1 + (by - 1) * 0.6)) } }
}
