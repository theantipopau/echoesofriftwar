import { describe, expect, it } from 'vitest'
import { arrange, BAR, choose } from '../src/audio/score'
import { Lessons } from '../src/core/Lessons'
import lessons from '../src/data/content/lessons.json'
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
    expect([choose('farm', false, 0, 5), choose('farm', false, 0, 0), choose('farm', false, 1, 0), choose('farm', true, 0, 9)]).toEqual(['hearth', 'road', 'embers', 'embers'])
  })
})
