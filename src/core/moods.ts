import data from '../data/content/moods.json'

export type Tone = keyof typeof data

const TONES = (Object.entries(data) as Array<[Tone, string[]]>).map(([tone, words]) => [tone, new RegExp(`\\b(?:${words.map((word) => word.replace('!', '\\!')).join('|')})`, 'gi')] as const)

/** How somebody means a line, going by the words in it. Null if it is said flatly. A tie goes to the graver. */
export function toneOf(text: string): Tone | null {
  let [best, most]: [Tone | null, number] = [null, 0]
  for (const [tone, words] of TONES) {
    const count = text.match(words)?.length ?? 0
    if (count > most) [best, most] = [tone, count]
  }
  return best
}
