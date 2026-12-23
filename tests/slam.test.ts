import { describe, expect, it } from 'vitest'
import { EnemyState, SLAM_WINDUP_SECONDS } from '../src/core/EnemyState'
import enemies from '../src/data/content/enemies.json'
import type { EnemyData } from '../src/data/types'

const leader = (enemies as unknown as EnemyData[]).find((enemy) => enemy.id === 'captain_averley')!

/** The next `count` blows it strikes at someone within reach: whether each was a slam, and how long the warning was. */
function blows(state: EnemyState, count: number, canSlam: boolean): Array<{ slam: boolean; warning: number }> {
  const struck: Array<{ slam: boolean; warning: number }> = []
  let warning = 0
  for (let i = 0; i < 3000 && struck.length < count; i++) {
    const result = state.tryAttack(0, canSlam)
    if (result === 'windup') warning = 0
    if (result === 'strike') struck.push({ slam: state.isSlam(), warning })
    state.tick(0.02)
    warning += 0.02
  }
  return struck
}

describe('a leader at half its health', () => {
  it('slams with its first blow and every third after, and warns you for longer', () => {
    const state = new EnemyState(leader)
    expect(blows(state, 3, true).some(({ slam }) => slam)).toBe(false)
    state.takeDamage(Math.ceil(leader.stats.maxHealth * 0.6), false)
    expect(state.rally()).toBe(true)
    const struck = blows(state, 6, true)
    expect(struck.map(({ slam }) => slam)).toEqual([true, false, false, true, false, false])
    expect(struck[0].warning).toBeGreaterThanOrEqual(SLAM_WINDUP_SECONDS - 0.03)
  })

  it('does not, if it fights from far off', () => {
    const state = new EnemyState(leader)
    state.takeDamage(Math.ceil(leader.stats.maxHealth * 0.6), false)
    state.rally()
    expect(blows(state, 4, false).some(({ slam }) => slam)).toBe(false)
  })
})
