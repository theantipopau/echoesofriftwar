import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { keyOf } from '../src/audio/speech'
import npcs from '../src/data/content/npcs.json'
import rivals from '../src/data/content/rivals.json'
import spoken from '../src/data/content/spoken.json'
import tales from '../src/data/content/tales.json'
import voices from '../src/data/content/voices.json'
import country from '../src/data/content/worlds/country.json'

const lines = new Map<string, string>()
for (const { id, dialogueTree } of npcs) for (const { text } of Object.values(dialogueTree) as Array<{ text: string }>) lines.set(keyOf(id, text), `${id}: ${text}`)
for (const { shots } of tales) for (const { text } of shots) lines.set(keyOf('narrator', text), `narrator: ${text}`)
for (const { id, lines: said, marks } of rivals.rivals) for (const text of [...Object.values(said), ...Object.values(marks)]) lines.set(keyOf(id, text), `${id}: ${text}`)
for (const [id, { arrive, part, barks }] of Object.entries(country.allies)) for (const text of [arrive, part, ...barks]) lines.set(keyOf(id, text), `${id}: ${text}`)

describe('recordings', () => {
  it('are of words somebody still says, and are really there', () => {
    for (const [key, seconds] of Object.entries(spoken)) {
      expect(lines.has(key), `${key} is said by nobody`).toBe(true)
      const words = lines.get(key)!.split(' ').length - 1
      expect(words / seconds, lines.get(key)).toBeGreaterThan(0.7) // neither dragged out,
      expect(words / seconds, lines.get(key)).toBeLessThan(5.2) // nor cut short
      const file = `public/assets/voice/${key}.ogg`
      expect(existsSync(file) && statSync(file).size, file).toBeGreaterThan(1500)
    }
  })
  it('cover every word of the people the war turns on, and of the tales', () => {
    for (const { id, dialogueTree } of npcs.filter((npc) => npc.id in voices.recorded))
      for (const { text } of Object.values(dialogueTree) as Array<{ text: string }>) expect(spoken, `${id}: ${text}`).toHaveProperty(keyOf(id, text))
    for (const [key, line] of lines) if (line.split(':')[0] in voices.recorded) expect(spoken, line).toHaveProperty(key)
    for (const { shots } of tales) for (const { text } of shots) expect(spoken, text).toHaveProperty(keyOf('narrator', text))
  })
})
