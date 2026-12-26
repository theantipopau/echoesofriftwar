import { describe, expect, it } from 'vitest'
import clips from '../public/assets/characters/clips.json'
import tales from '../src/data/content/tales.json'
import country from '../src/data/content/worlds/country.json'

describe('the tales', () => {
  it('cast people who exist, doing what somebody can do', () => {
    const cast = tales.flatMap(({ shots }) => shots.flatMap((shot) => ('cast' in shot ? (shot.cast as Array<{ who: string[]; do?: string }>) : [])))
    expect(cast.length).toBeGreaterThan(8)
    for (const { who, do: clip } of cast) {
      for (const id of who) expect(id === 'hero' || id in country.looks || id in country.foes, id).toBe(true)
      if (clip) expect(clips).toHaveProperty(clip)
    }
  })
})
