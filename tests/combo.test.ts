import { describe, expect, it } from 'vitest'
import { Combo } from '../src/core/Combo'
import { EnemyState } from '../src/core/EnemyState'
import enemies from '../src/data/content/enemies.json'
import type { EnemyData } from '../src/data/types'

const swings = [
  { clip: 'a', duration: 0.6, hit: [0.16, 0.28] as const, damage: 1 },
  { clip: 'b', duration: 0.6, hit: [0.14, 0.26] as const, damage: 1 },
  { clip: 'c', duration: 0.9, hit: [0.32, 0.42] as const, damage: 1.7 },
]

function play(pressAt: number[], seconds: number) {
  const combo = new Combo(swings)
  const started: string[] = []
  const presses = [...pressAt]
  let hitting = 0
  for (let time = 0; time < seconds; time += 1 / 60) {
    if (presses.length && time >= presses[0]) {
      presses.shift()
      combo.press()
    }
    const swing = combo.tick(1 / 60)
    if (swing) started.push(swing.clip)
    if (combo.isHitting()) hitting++
  }
  return { started, hitting, combo }
}

describe('Combo', () => {
  it('chains three swings when mashed, then starts again', () => {
    expect(play([0, 0.1, 0.3, 0.5, 0.7, 0.9, 1.1, 1.3, 1.5], 1.65).started).toEqual(['a', 'b', 'c', 'a'])
  })

  it('swings once per press, and the blade is live only in its window', () => {
    const { started, hitting, combo } = play([0], 1)
    expect(started).toEqual(['a'])
    expect(hitting / 60).toBeCloseTo(0.12, 1)
    expect(combo.current()).toBeNull()
  })

  it('continues after a short pause and restarts after a long one', () => {
    expect(play([0, 0.8], 1.2).started).toEqual(['a', 'b'])
    expect(play([0, 1.3], 1.7).started).toEqual(['a', 'a'])
  })
})

describe('Poise', () => {
  it('lets a heavy foe swing through a light hit', () => {
    const troll = new EnemyState(enemies.find((enemy) => enemy.id === 'mountain_troll') as unknown as EnemyData)
    expect(troll.tryAttack(0)).toBe('windup')
    troll.takeDamage(5, false)
    expect(troll.isWindingUp()).toBe(true)
    troll.takeDamage(5)
    expect(troll.isWindingUp()).toBe(false)
  })
})
