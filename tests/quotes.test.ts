import { describe, expect, it } from 'vitest'
import { breaths, cast } from '../src/audio/speech'
import music from '../src/data/content/music.json'
import npcs from '../src/data/content/npcs.json'
import quests from '../src/data/content/quests.json'
import rivals from '../src/data/content/rivals.json'
import voices from '../src/data/content/voices.json'
import country from '../src/data/content/worlds/country.json'
import quotes from '../src/data/content/quotes.json'
import { worldLayout } from '../src/world/layout'

it('every quoted place is on the map, and every quote says who said it', () => {
  const names = new Set(worldLayout.landmarks.map(({ name }) => name))
  expect(Object.keys(quotes.places).filter((name) => !names.has(name))).toEqual([])
  expect([...quotes.loading, ...Object.values(quotes.places)].every(({ text, by }) => text && by)).toBe(true)
})

describe('voices and the war', () => {
  it('casts only people who exist, and marks only places and quests that do', () => {
    const [folk, places, tasks] = [[...npcs, ...rivals.rivals].map(({ id }) => id), country.landmarks.map(({ name }) => name), quests.map(({ id }) => id)]
    for (const id of Object.keys(voices.people)) expect(folk).toContain(id)
    for (const name of music.war) expect(places).toContain(name)
    for (const id of music.triumphs) expect(tasks).toContain(id)
  })
  it('takes the right timbre and the nearest accent, and never a voice that is not on the machine', () => {
    const on = (name: string, lang: string, localService = true) => ({ name, lang, localService })
    const machine = [on('Microsoft Zira', 'en-US'), on('Microsoft David', 'en-US'), on('Microsoft Hazel', 'en-GB'), on('Google UK English Male', 'en-GB', false), on('Hedda', 'de-DE')]
    expect(cast(machine, 'high')?.name).toBe('Microsoft Hazel')
    expect(cast(machine, 'low')?.name).toBe('Microsoft David')
    expect(cast([on('English Female', 'en-GB'), on('English Male', 'en-US')], 'low')?.name).toBe('English Male')
    expect(cast([on('Google UK English Male', 'en-GB', false)], 'low')).toBeNull()
  })
  it('takes a breath at the end of each sentence and loses no words', () => {
    const text = 'No. No spear. See? My hands are empty; I have only this cup... and you may have it'
    expect(breaths(text)).toEqual(['No.', 'No spear.', 'See?', 'My hands are empty; I have only this cup...', 'and you may have it'])
  })
})
