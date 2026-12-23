import type { ItemData } from '../data/types'
import type { Look } from '../world/layout'

/** Everything the player chooses about their own appearance. */
export interface HeroLook {
  body: 'man' | 'woman'
  skin: string
  /** One of the numbered faces. */
  face: number
  hairStyle: string
  hair: string
  beard: string
  hat: string
  /** What is worn when no armour is. */
  clothes: string
  cloth: string
  legs: string
  cloak: string
  tabard: boolean
  field: string
  ink: string
  emblem: string
}

export const DEFAULT_HERO: HeroLook = {
  body: 'man', skin: '#d0a07e', face: 0, hairStyle: 'hair_short', hair: '#4a2f1c', beard: '', hat: '', clothes: 'kit_wayfarer',
  cloth: '#4a5a5c', legs: '#4a3a2c', cloak: '#5a3a2c', tabard: false, field: '#6a3a2c', ink: '#e6d8b4', emblem: 'gate',
}

const TOPS = new Set(['kit_mail', 'kit_gambeson', 'kit_ringcoat', 'kit_plates', 'kit_jerkin', 'kit_robe'])

/** The hero as a body to draw: their choices, and what they carry. */
export function composeHero(hero: HeroLook, equipment: Array<ItemData | undefined>): Look {
  const parts = equipment.flatMap((item) => (item?.visual.part ? [item.visual.part] : []))
  const armour = parts.find((part) => TOPS.has(part))
  const top = armour ?? hero.clothes
  // A robe is tied with its own cord, and the wayfarer's belt carries a purse.
  const over = hero.tabard ? 'kit_tabard' : top === 'kit_robe' || top === 'kit_wayfarer' ? '' : 'kit_belt'
  const wear = [
    hero.hairStyle, hero.body === 'man' ? hero.beard : '', parts.some((part) => part.startsWith('hat_')) ? '' : hero.hat,
    top, over,
    ...parts.filter((part) => part !== armour),
    parts.some((part) => part.startsWith('held_')) ? '' : 'held_sword',
  ].filter(Boolean)
  const { cloth, cloak, field } = hero
  const worn = equipment.filter((item) => item !== undefined)
  return {
    body: hero.body, wear, skin: hero.skin, hair: hero.hair, face: hero.face, emblem: hero.emblem, glow: worn.find((item) => item.visual.glow)?.visual.glow,
    colors: { Tunic: cloth, Robe: cloth, Jerkin: cloth, Skirt: hero.legs, Hat: cloak, Cloak: cloak, Gambeson: '#8a7a5c', Tabard: field, Shield: field, Emblem: hero.ink, Plates: '#5a4a3a', Harness: '#8f9196', Glove: '#5a4230', Fur: '#8a7a66',
      ...Object.assign({}, ...worn.map((item) => item.visual.colors)) },
  }
}
