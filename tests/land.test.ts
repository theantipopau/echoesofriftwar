import { describe, expect, it } from 'vitest'
import { present, reached } from '../src/core/Land'
import quests from '../src/data/content/quests.json'
import { worldLayout as layout } from '../src/world/layout'
import { Terrain } from '../src/world/terrain'

const all = () => true
const none = () => false

describe('what the war does to the land', () => {
  it('follows the last stage that has been reached', () => {
    const stages = [{ to: 1 }, { after: 'a', to: 0.5 }, { after: 'b', to: 0 }]
    expect([none, (id: string) => id === 'a', all].map((finished) => reached(stages, finished, 9))).toEqual([1, 0.5, 0])
    expect(reached(undefined, all, 9)).toBe(9)
    expect([present({ until: 'a' }, none), present({ until: 'a' }, all), present({ after: 'a' }, none), present({ after: 'a' }, all)]).toEqual([true, false, false, true])
  })

  it('names only quests that exist', () => {
    const known = new Set((quests as Array<{ id: string }>).map(({ id }) => id))
    const stages = [...layout.streams, ...layout.lakes].flatMap(({ fall = [] }) => fall).concat(layout.places.flatMap(({ open = [] }) => open))
    const spans = [...layout.places, ...layout.townsfolk, ...Object.values(layout.stays)].flatMap(({ after, until }) => [after, until])
    const named = [...stages.map(({ after }) => after), ...spans, ...layout.fields.map(({ withers }) => withers), ...Object.keys(layout.tidings), ...layout.deeds.map(({ quest }) => quest)].filter(Boolean) as string[]
    expect(named.filter((id) => !known.has(id))).toEqual([])
    expect(named.length).toBeGreaterThan(40)
  })

  it('lowers the water, leaves some in every river, and gives it all back', () => {
    const land = new Terrain(layout)
    for (const kind of ['streams', 'lakes'] as const) layout[kind].forEach(({ fall }, i) => (land.low[kind][i] = reached(fall, none, 0)))
    layout.streams.forEach(({ path, fall }) => {
      for (const [x, z] of fall ? path : []) {
        expect(land.waterLevel(x, z), `river at ${x},${z}`).toBeLessThanOrEqual(land.brim(x, z))
        expect(land.waterLevel(x, z), `river dry at ${x},${z}`).toBeGreaterThan(land.height(x, z) + 0.2)
      }
    })
    const [x, z] = layout.streams[1].path[2]
    expect(land.brim(x, z) - land.waterLevel(x, z)).toBeCloseTo(1)
    // The mouth of a river stands no higher than the lake it runs into.
    const mouth = layout.streams[4].path.at(-1)!
    expect(land.streamNow(4, layout.streams[4].path.length - 1)).toBeCloseTo(land.waterLevel(...layout.lakes[6].at))
    expect(land.brim(...mouth)).toBeCloseTo(19)
    for (const kind of ['streams', 'lakes'] as const) layout[kind].forEach(({ fall }, i) => expect(reached(fall, all, 0), `${kind} ${i}`).toBe(0))
  })
})
