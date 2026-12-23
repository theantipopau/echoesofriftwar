import { describe, expect, it } from 'vitest'
import { greeting, hardened, isFriend, nextRival, settle, tells, type Grudges } from '../src/core/Rivals'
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

  it('leave a mark, a lesson, and something to get back', () => {
    const [rival] = rivals
    const burned = settle(settle(undefined, 'won', undefined, 'old_ring'), 'lost', 'fire')
    expect(burned).toMatchObject({ wary: 'fire', scars: ['fire'] })
    expect(burned.taken).toBeUndefined()
    expect(settle(settle(undefined, 'won', undefined, 'old_ring'), 'fled').taken).toBe('old_ring')
    const twice = settle(settle(burned, 'lost', 'blade'), 'spared', 'fire')
    expect(twice).toMatchObject({ wary: 'fire', scars: ['fire', 'blade'] })
    expect(tells(burned, 'frost', 'fire', data)).toBe(data.wary)
    expect(tells(burned, 'frost', 'frost', data)).toBe(data.dread)
    expect([tells(burned, 'fire', 'fire', data), tells(burned, 'frost', 'blade', data)]).toEqual([1, 1])
    expect(greeting(rival, burned, false)).toBe(rival.marks.fire)
    expect(greeting(rival, settle(undefined, 'lost', 'blade'), false)).toBe(rival.lines.lost)
    expect(greeting(rival, burned, true)).toBe(rival.lines.found)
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
      for (const ending of ['meet', 'won', 'lost', 'fled', 'spared', 'yield', 'mercy', 'friend', 'slain', 'wary', 'took', 'found'] as const) expect(lines[ending]?.length, `${id} ${ending}`).toBeGreaterThan(5)
    }
    for (const { dread, tale, place, marks } of rivals) expect([dread in data.means, tale.includes(place), Object.keys(marks).length]).toEqual([true, true, 4])
  })
})
