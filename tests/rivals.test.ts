import { describe, expect, it } from 'vitest'
import { hardened, isFriend, nextRival, settle, type Grudges } from '../src/core/Rivals'
import enemies from '../src/data/content/enemies.json'
import data from '../src/data/content/rivals.json'
import type { EnemyData } from '../src/data/types'

const { rivals, friendAfter } = data
const next = (grudges: Grudges, danger = 9) => nextRival(rivals, grudges, danger, friendAfter)?.id

describe('grudges', () => {
  it('keep count of how each meeting ended', () => {
    const beaten = settle(settle(undefined, 'won'), 'lost')
    expect(beaten).toEqual({ bouts: 2, lost: 1, spared: 0, last: 'lost' })
    expect(isFriend(settle(beaten, 'spared'), friendAfter)).toBe(false)
    const friend = settle(settle(beaten, 'spared'), 'spared')
    expect(isFriend(friend, friendAfter)).toBe(true)
    expect(isFriend(settle(friend, 'slain'), friendAfter)).toBe(false)
  })

  it('send whoever has been met least, but never the dead, friends, or anyone out of their depth', () => {
    const [first, second] = rivals
    expect(next({}, first.from - 1)).toBeUndefined()
    expect(next({}, first.from)).toBe(first.id)
    expect(next({ [first.id]: settle(undefined, 'won') })).toBe(second.id)
    const gone = Object.fromEntries(rivals.map(({ id }, i) => [id, i ? settle(undefined, 'slain') : settle(settle(undefined, 'spared'), 'spared')]))
    expect(next(gone)).toBeUndefined()
  })

  it('make them stronger, up to a limit', () => {
    const enemy = (enemies as unknown as EnemyData[]).find(({ id }) => id === rivals[0].id)!
    const health = (bouts: number) => hardened(enemy, bouts, 0, data).stats.maxHealth
    expect(health(0)).toBe(enemy.stats.maxHealth)
    expect(health(2)).toBeGreaterThan(health(1))
    expect(health(50)).toBe(Math.round(enemy.stats.maxHealth * data.strongest))
  })

  it('have a foe, an outfit and a line for everything', () => {
    for (const { id, stages, lines } of rivals) {
      expect(enemies.some((enemy) => enemy.id === id), id).toBe(true)
      expect(stages.length).toBeGreaterThan(1)
      for (const ending of ['meet', 'won', 'lost', 'fled', 'spared', 'yield', 'mercy', 'friend', 'slain'] as const) expect(lines[ending]?.length, `${id} ${ending}`).toBeGreaterThan(5)
    }
  })
})
