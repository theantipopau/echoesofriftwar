import { describe, expect, it } from 'vitest'
import { arrange, BAR, battle, CALL_BEATS, choose, cue, harmony } from '../src/audio/score'
import { Lessons } from '../src/core/Lessons'
import lessons from '../src/data/content/lessons.json'
import { INSTRUMENTS, SOUNDS } from '../src/audio/synth'
import music from '../src/data/content/music.json'

describe('lessons', () => {
  it('teaches every control once, in order, and lets you run ahead', () => {
    const known = new Set<string>()
    const teacher = new Lessons(lessons, (id) => known.has(id), (id) => known.add(id))
    expect(teacher.current()?.id).toBe('move')
    teacher.did('roll')
    const order: string[] = []
    for (let lesson = teacher.current(); lesson; lesson = teacher.current()) {
      order.push(lesson.id)
      teacher.did(lesson.done)
    }
    expect(order).toEqual(['move', 'talk', 'sprint', 'journal', 'strike', 'pack', 'map'])
  })
})

describe('music', () => {
  it('fills every bar exactly and ends each tune at home', () => {
    for (const [name, { phrases, voices }] of Object.entries(music.tunes)) {
      expect(voices, name).toHaveLength(phrases.length)
      for (const phrase of phrases) expect(phrase.reduce((sum, [, beats]) => sum + beats, 0), name).toBe(BAR)
      expect(phrases.at(-1)!.at(-1)![0], name).toBe(0)
      expect(arrange(name as 'road')).toHaveLength(phrases.length * BAR)
    }
    expect([choose('farm', false, 0, 5), choose('farm', false, 0, 0), choose('farm', false, 1, 0), choose('farm', true, 0, 9), choose('farm', false, 0, 9, true)]).toEqual(['hearth', 'road', 'embers', 'embers', 'well'])
  })
  it('has a chord for every half phrase, and nobody playing what is not in the band', () => {
    for (const name of Object.keys(music.tunes) as Array<'road'>) for (let beat = 0; beat < arrange(name).length; beat++) expect(harmony(name, beat) === null, `${name} ${beat}`).toBe(beat % 8 !== 0)
    const parts = [...Object.keys(music.cues).flatMap((name) => cue(name as 'won')), ...Array.from({ length: 256 }, (_, beat) => battle(beat, 1)).flat()]
    for (const { instrument, gain, seconds } of parts) {
      expect(instrument in INSTRUMENTS || instrument in SOUNDS, instrument).toBe(true)
      expect(gain * seconds).toBeGreaterThan(0)
    }
    for (const line of [music.battle.drums, music.battle.rim, music.battle.ostinato]) expect(line).toHaveLength(BAR)
    expect(CALL_BEATS % BAR).toBe(0)
  })
  it('brings the band in as a fight gets worse', () => {
    const band = (threat: number) => new Set(Array.from({ length: 64 }, (_, beat) => battle(beat, threat)).flat().map(({ instrument }) => instrument))
    expect([...band(0.2)].sort()).toEqual(['basses', 'spiccato', 'taiko'])
    expect(band(0.5).has('section') && !band(0.5).has('horns')).toBe(true)
    expect(band(1).has('horns') && band(1).has('choir')).toBe(true)
  })
})
