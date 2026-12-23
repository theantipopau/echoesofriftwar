import { beforeEach, describe, expect, it } from 'vitest'
import { EnemyState } from '../src/core/EnemyState'
import EnemyManager from '../src/core/content/EnemyManager'
import ItemManager from '../src/core/content/ItemManager'
import { EventBus, type GameEvents } from '../src/core/events'
import { PlayerState } from '../src/core/PlayerState'

let items: ItemManager
let events: EventBus
let player: PlayerState
beforeEach(async () => {
  items = new ItemManager()
  await items.load()
  events = new EventBus()
  player = new PlayerState(events)
})

describe('PlayerState', () => {
  it('lands one hit per swing, when the windup ends', () => {
    expect(player.tryAttack()).toBe(true)
    expect(player.tryAttack()).toBe(false)
    player.tick(0.05)
    expect(player.consumeAttackHit()).toBe(false)
    player.tick(0.1)
    expect(player.consumeAttackHit()).toBe(true)
    expect(player.consumeAttackHit()).toBe(false)
  })

  it('ignores damage while the dodge is invulnerable, then takes it', () => {
    expect(player.tryDodge()).toBe(true)
    expect(player.takeDamage(20)).toBe(0)
    player.tick(0.2)
    expect(player.takeDamage(20)).toBe(19)
    expect(player.getHealth()).toBe(81)
  })

  it('announces damage and defeat exactly once', () => {
    const seen: GameEvents['EntityDefeated'][] = []
    events.on('EntityDefeated', (event) => seen.push(event))
    player.takeDamage(999)
    player.takeDamage(999)
    expect(seen).toEqual([{ kind: 'player', id: 'player' }])
    player.revive()
    expect(player.getHealth()).toBe(100)
  })

  it('swaps equipment, applies its stats, and survives a save', () => {
    for (const id of ['bronze_sword', 'iron_dagger', 'leather_armor']) player.addToInventory(items.getItem(id)!)
    player.equipFromInventory('bronze_sword')
    const withSword = player.getDerivedStats().attack
    expect(withSword).toBe(10 + (items.getItem('bronze_sword')!.stats.attack ?? 0))
    player.equipFromInventory('iron_dagger')
    expect(player.hasItem('bronze_sword')).toBe(true)
    player.addExperience(150)

    const copy = new PlayerState()
    copy.restoreFromSnapshot(player.getSnapshot({ x: 1, y: 2, z: 3 }), (id) => items.getItem(id))
    expect(copy.getSnapshot({ x: 1, y: 2, z: 3 })).toEqual(player.getSnapshot({ x: 1, y: 2, z: 3 }))
    expect(copy.getLevel()).toBe(2)
  })
})

describe('EnemyState', () => {
  it('winds up, strikes once, and is interrupted by a hit', async () => {
    const enemies = new EnemyManager()
    await enemies.load()
    const goblin = new EnemyState(enemies.getEnemy('goblin')!)
    expect(goblin.tryAttack(99)).toBe('none')
    expect(goblin.tryAttack(1)).toBe('windup')
    goblin.tick(1)
    expect(goblin.tryAttack(1)).toBe('strike')
    expect(goblin.tryAttack(1)).toBe('none')

    goblin.tick(5)
    expect(goblin.tryAttack(1)).toBe('windup')
    goblin.takeDamage(1)
    expect(goblin.isWindingUp()).toBe(false)
  })
})
