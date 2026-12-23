import { beforeEach, describe, expect, it } from 'vitest'
import ItemManager from '../src/core/content/ItemManager'
import { PlayerState } from '../src/core/PlayerState'
import setData from '../src/data/content/sets.json'
import skillTree from '../src/data/content/skills.json'
import spellData from '../src/data/content/spells.json'
import type { SetData, SkillData, SpellData } from '../src/data/types'
import { EventBus } from '../src/core/events'

const spells = spellData as SpellData[]
const skills = skillTree.skills as SkillData[]
const items = new ItemManager()
let player: PlayerState
beforeEach(async () => {
  await items.load()
  player = new PlayerState(new EventBus(), skills, setData as SetData[])
})
const wear = (id: string) => {
  player.addToInventory(items.getItem(id)!)
  player.equipFromInventory(id)
}

describe('spells', () => {
  const dart = spells.find(({ id }) => id === 'emberdart')!
  const skill = skills.find(({ spell }) => spell === 'emberdart')!

  it('must be learned, cost focus, and need time between', () => {
    expect(player.tryCast(dart)).toBe('unknown')
    player.addExperience(1000)
    expect(player.learn(skill)).toBe(true)
    const before = player.getFocus()
    expect(player.tryCast(dart)).toBe('cast')
    expect(player.getFocus()).toBe(before - dart.cost)
    expect(player.tryCast(dart)).toBe('waiting')
    player.tick(dart.cooldown)
    for (let n = 0; n < 20 && player.getFocus() >= dart.cost; n++) {
      player.tryCast(dart)
      player.tick(dart.cooldown)
    }
    expect(player.tryCast(dart)).toBe('tired')
  })

  it('grow with each rank', () => {
    player.addExperience(1000)
    player.learn(skill)
    const first = player.getSpellStrength('emberdart')
    player.learn(skill)
    expect(player.getSpellStrength('emberdart')).toBeGreaterThan(first)
  })

  it('a ward takes the blow first, and runs out', () => {
    player.raiseWard(30, 5)
    expect(player.takeDamage(21)).toBe(0)
    expect(player.takeDamage(21)).toBe(10)
    player.raiseWard(30, 5)
    player.tick(5)
    expect(player.takeDamage(21)).toBe(20)
  })
})

describe('sets', () => {
  it('give their bonuses at the count they say, and take them back', () => {
    for (const set of setData as SetData[]) {
      player = new PlayerState(new EventBus(), skills, setData as SetData[])
      set.pieces.forEach(wear)
      expect(player.getWornSets()).toEqual([{ set, count: set.pieces.length }])
    }
    player = new PlayerState(new EventBus(), skills, setData as SetData[])
    const bare = player.getDerivedStats().attack
    wear('lists_helm')
    expect(player.getDerivedStats().attack).toBe(bare)
    wear('lists_greaves')
    expect(player.getDerivedStats().attack).toBe(bare + 3)
    player.unequipToInventory('head')
    expect(player.getDerivedStats().attack).toBe(bare)
  })
})
