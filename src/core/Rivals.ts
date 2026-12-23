import type { EnemyData } from '../data/types'

/** How a meeting with a rival ended. `won` means that the rival did; `lost`, that they were beaten and got away. */
export type Ending = 'won' | 'lost' | 'fled' | 'spared' | 'slain'

/** What hurt them. It leaves its own mark, and they learn from it. */
export type Means = 'blade' | 'fire' | 'frost' | 'roots' | 'storm'

/** What lies between the player and one rival. */
export interface Grudge {
  bouts: number
  /** Times the rival was beaten, whether or not they were let go. */
  lost: number
  spared: number
  /** How the last meeting ended, which decides what is said at the next. */
  last: Ending
  /** What beat them last, which they are ready for now. */
  wary?: Means
  /** Everything that has ever beaten them. It shows. */
  scars?: Means[]
  /** The thing of yours they are carrying. */
  taken?: string
}
export type Grudges = Record<string, Grudge>

export interface RivalData<Look = unknown> {
  id: string
  /** The danger of the country they start to appear in. */
  from: number
  /** What they wear at first, and after each time they have been beaten. */
  stages: Look[]
  lines: Record<'meet' | 'won' | 'lost' | 'fled' | 'spared' | 'yield' | 'mercy' | 'friend' | 'slain' | 'wary' | 'took' | 'found', string>
  /** What they say when they come back marked by something other than a blade. */
  marks: Partial<Record<Means, string>>
  /** Where they rest, what people call it, what they fear, and what people say about them. */
  haunt: number[]
  place: string
  dread: string
  tale: string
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
  /** What is left of a blow they are ready for, and what comes of one they dread. */
  wary: number
  dread: number
  /** The share of their strength that a rival has when found at rest, and how near the player must come. */
  caught: number
  near: number
  /** What to ask a stranger, and the names of what leaves a mark. */
  ask: string
  means: Record<string, string>
}

/** `by` is what beat them, if they were, and `taken` what they made off with, if they won. */
export function settle(grudge: Grudge | undefined, last: Ending, by?: Means, taken?: string): Grudge {
  const { bouts, lost, spared, ...old }: Grudge = grudge ?? { bouts: 0, lost: 0, spared: 0, last }
  const beaten = last !== 'won' && last !== 'fled'
  const next: Grudge = { ...old, bouts: bouts + 1, lost: lost + (beaten ? 1 : 0), spared: spared + (last === 'spared' ? 1 : 0), last }
  if (beaten && by) Object.assign(next, { wary: by, scars: [...new Set([...(old.scars ?? []), by])] })
  if (beaten) delete next.taken
  else if (taken) next.taken = taken
  return next
}

/** How much of a blow tells. Being ready for the thing they dread only makes it an ordinary blow. */
export function tells(grudge: Grudge | undefined, dread: string, means: Means, rules: Pick<RivalRules, 'wary' | 'dread'>): number {
  const [ready, afraid] = [grudge?.wary === means, dread === means]
  return ready === afraid ? 1 : ready ? rules.wary : rules.dread
}

/** What they open with: how it went last time, or what it did to them. */
export function greeting({ lines, marks }: RivalData, grudge: Grudge | undefined, found: boolean): string {
  if (found) return lines.found
  if (!grudge || grudge.last === 'slain') return lines.meet
  return (grudge.last === 'lost' && grudge.wary && marks[grudge.wary]) || lines[grudge.last]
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
