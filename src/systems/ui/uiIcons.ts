/**
 * Registry for the generated UI icon set.
 *
 * Blender never appears here: `npm run generate:ui-icons -- --apply` only has to
 * leave PNGs in public/icons/ui/, and every name below is a key the screens ask
 * for rather than a filename they hard-code.
 *
 * Fallback discipline, which is the whole point of this module: an icon is never
 * load-bearing. The field map's coloured dot, the inventory card's text and the
 * objective's count all carry the information on their own, so a missing or
 * corrupt file must cost the picture and nothing else. Two mechanisms enforce
 * that -- a legacy hand-drawn SVG where one exists for the same meaning, and an
 * error handler that unhooks the image rather than leaving a broken-image glyph.
 */

import { assetPath } from '../../utils/assetPaths'

const GENERATED_FOLDER = 'icons/ui/'

/** Every key the screens request. Keep in step with generate_ui_icons.py. */
export const UI_ICON_FILES = {
  // Field map: one per POI type in regions.json.
  'poi-town': 'poi-town.png',
  'poi-dungeon': 'poi-dungeon.png',
  'poi-rift': 'poi-rift.png',
  'poi-road': 'poi-road.png',
  'poi-camp': 'poi-camp.png',
  'poi-fort': 'poi-fort.png',
  'marker-hostile': 'marker-hostile.png',
  'marker-elite': 'marker-elite.png',

  // Inventory: the `type` field of the items in items.json.
  'item-weapon': 'item-weapon.png',
  'item-armor': 'item-armor.png',
  'item-consumable': 'item-consumable.png',
  'item-material': 'item-material.png',
  'item-quest': 'item-quest.png',
  'item-mount': 'item-mount.png',
  'item-relic': 'item-relic.png',

  // Equipment: the slots GameManager hands the inventory panel.
  'slot-weapon': 'slot-weapon.png',
  'slot-chest': 'slot-chest.png',
  'slot-accessory': 'slot-accessory.png',

  // Quest journal.
  'quest-panel': 'quest-panel.png',
  'objective-pending': 'objective-pending.png',
  'objective-complete': 'objective-complete.png',
} as const

export type UiIconKey = keyof typeof UI_ICON_FILES

/**
 * Pre-existing hand-drawn art that means the same thing, used when the
 * generated file will not load. Only a few meanings had one to start with;
 * the rest fall back to the text and colour already on screen.
 */
const LEGACY_FALLBACK: Partial<Record<UiIconKey, string>> = {
  'quest-panel': 'icons/quest.svg',
  'poi-town': 'icons/poi-town.svg',
  'poi-camp': 'icons/poi-camp.svg',
  'poi-dungeon': 'icons/poi-dungeon.svg',
  'poi-rift': 'icons/poi-rift.svg',
}

export function uiIconSrc(key: UiIconKey): string {
  return assetPath(`${GENERATED_FOLDER}${UI_ICON_FILES[key]}`)
}

export function legacyIconSrc(key: UiIconKey): string | null {
  const legacy = LEGACY_FALLBACK[key]
  return legacy ? assetPath(legacy) : null
}

/**
 * Where a key resolved to, learned the first time an <img> for it settled.
 *
 * The navigation shell rebuilds every 180ms, so without this a single missing
 * file re-requested itself ~5x/second for the whole session. One entry per key
 * means the expensive failure is paid once, and every later icon for that key
 * goes straight to whatever worked.
 */
const resolvedSrc = new Map<UiIconKey, string | null>()

/**
 * Build an <img> for a key, already wired so it cannot fail visibly.
 *
 * The handler runs once: it swaps in the legacy file if there is one, otherwise
 * it unhooks the element. Either way the surrounding text, colour or count
 * carries on doing the job, which is what makes this fallback load-bearing
 * rather than decorative.
 */
export function createUiIcon(key: UiIconKey, className = ''): HTMLImageElement {
  const image = document.createElement('img')
  image.className = `ui-icon ${className}`.trim()
  image.alt = ''
  image.decoding = 'async'

  const learned = resolvedSrc.get(key)
  if (learned !== undefined) {
    if (learned === null) {
      image.classList.add('ui-icon--missing')
    } else {
      image.src = learned
    }
    return image
  }

  image.src = uiIconSrc(key)

  let settled = false
  image.addEventListener('error', () => {
    if (settled) return
    settled = true
    const legacy = legacyIconSrc(key)
    if (legacy) {
      image.addEventListener('error', () => {
        resolvedSrc.set(key, null)
        image.classList.add('ui-icon--missing')
        image.removeAttribute('src')
      }, { once: true })
      resolvedSrc.set(key, legacy)
      image.src = legacy
      return
    }
    resolvedSrc.set(key, null)
    image.classList.add('ui-icon--missing')
    image.removeAttribute('src')
  })

  return image
}

/** Item type -> icon key, with an explicit bucket for anything unrecognised. */
const ITEM_TYPE_ICONS: Record<string, UiIconKey> = {
  weapon: 'item-weapon',
  armor: 'item-armor',
  consumable: 'item-consumable',
  material: 'item-material',
  quest: 'item-quest',
  mount: 'item-mount',
  relic: 'item-relic',
}

export function itemTypeIcon(type: string): UiIconKey {
  return ITEM_TYPE_ICONS[type] ?? 'item-material'
}

const SLOT_ICONS: Record<string, UiIconKey> = {
  weapon: 'slot-weapon',
  chest: 'slot-chest',
  accessory: 'slot-accessory',
  armor: 'slot-chest',
  mainhand: 'slot-weapon',
  offhand: 'slot-accessory',
}

export function equipmentSlotIcon(slot: string): UiIconKey {
  return SLOT_ICONS[slot.toLowerCase()] ?? 'slot-chest'
}

const POI_ICONS: Record<string, UiIconKey> = {
  town: 'poi-town',
  dungeon: 'poi-dungeon',
  rift: 'poi-rift',
  road: 'poi-road',
  camp: 'poi-camp',
  fort: 'poi-fort',
}

export function poiIcon(type: string): UiIconKey | null {
  return POI_ICONS[type] ?? null
}
