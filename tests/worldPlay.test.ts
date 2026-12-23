import { describe, expect, it } from 'vitest'
import { DialogueController } from '../src/core/DialogueController'
import { EventBus } from '../src/core/events'
import { PlayerState } from '../src/core/PlayerState'
import dungeons from '../src/data/content/dungeons.json'
import npcs from '../src/data/content/npcs.json'
import skillTree from '../src/data/content/skills.json'
import type { DungeonData, NpcData, SkillData } from '../src/data/types'
import { planDungeon } from '../src/world/Dungeon'

describe('dungeon plans', () => {
  for (const dungeon of dungeons as unknown as DungeonData[]) {
    it(`${dungeon.id} is one connected place with everything in it standing on floor`, () => {
      const { floors, walls, toWorld } = planDungeon(dungeon)
      const on = ([x, z]: [number, number]) => floors.findIndex(([fx, fz]) => Math.abs(fx - x) <= 2 && Math.abs(fz - z) <= 2)
      // Walls run east-west when they face north or south.
      const buried = ([x, z]: [number, number]) => walls.some(({ at, yaw }) => {
        const [along, across] = yaw % 180 === 0 ? [x - at[0], z - at[1]] : [z - at[1], x - at[0]]
        return Math.abs(along) < 2 && Math.abs(across) < 0.75
      })
      const spots = [dungeon.startPosition, ...dungeon.interactables.map((entry) => entry.position), ...dungeon.encounters.flatMap((entry) => entry.spawnPoints ?? [])]
      for (const spot of spots) {
        expect(on(toWorld(spot)), JSON.stringify(spot)).toBeGreaterThanOrEqual(0)
        expect(buried(toWorld(spot)), `${JSON.stringify(spot)} is inside a wall`).toBe(false)
      }

      const reached = new Set([0])
      const waiting = [0]
      while (waiting.length) {
        const [x, z] = floors[waiting.pop()!]
        floors.forEach(([fx, fz], i) => {
          if (reached.has(i) || Math.abs(fx - x) + Math.abs(fz - z) > 4.1) return
          reached.add(i)
          waiting.push(i)
        })
      }
      expect(reached.size).toBe(floors.length)
    })
  }
})

describe('skills', () => {
  const skills = (skillTree as { skills: SkillData[] }).skills
  it('cost a point each, need what comes before them, and survive a save', () => {
    const player = new PlayerState(new EventBus(), skills)
    const late = skills.find((skill) => skill.requires)!
    const early = skills.find((skill) => skill.id === late.requires)!
    expect(player.learn(early)).toBe(false)
    player.addExperience(1000)
    const points = player.getSkillPoints()
    expect(player.learn(late)).toBe(false)
    expect(player.learn(early)).toBe(true)
    expect(player.learn(late)).toBe(true)
    expect(player.getSkillPoints()).toBe(points - 2)

    const again = new PlayerState(new EventBus(), skills)
    again.restoreFromSnapshot(player.getSnapshot({ x: 0, y: 0, z: 0 }), () => undefined)
    expect(again.getSkillRank(late.id)).toBe(1)
    expect(again.getSkillPoints()).toBe(points - 2)
  })
})

describe('marks over heads', () => {
  const elder = (npcs as unknown as NpcData[]).find((npc) => JSON.stringify(npc.dialogueTree).includes('startQuest:'))!
  const markWith = (active: string[], open: Array<{ type: string; targetId: string; open: boolean; complete: boolean }> = []) => {
    const questJournal = { hasActiveQuest: (id: string) => active.includes(id), hasCompletedQuest: () => false, getViewState: () => [{ complete: false, objectives: open }] }
    return new DialogueController({ questJournal, regionProgression: { hasWorldStateTag: () => false } } as never).getQuestMark(elder)
  }
  it('show an offer until it is taken, and a question when somebody is waited for', () => {
    const offered = [...JSON.stringify(elder.dialogueTree).matchAll(/startQuest:(\w+)/g)].map((match) => match[1])
    expect(markWith([])).toBe('offer')
    expect(markWith(offered)).toBeNull()
    expect(markWith(offered, [{ type: 'talk', targetId: elder.id, open: true, complete: false }])).toBe('return')
    expect(markWith(offered, [{ type: 'talk', targetId: elder.id, open: false, complete: false }])).toBeNull()
  })
})
