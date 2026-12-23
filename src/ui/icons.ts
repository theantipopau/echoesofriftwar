import { baseOf } from '../core/Fortune'
import type { ItemData } from '../data/types'
import { assetUrl } from '../render/assets'

/** Line drawings on a 24 unit square, one for each sort of thing that can be carried. */
const PATHS: Record<string, string> = {
  weapon: 'M19 4 9 14M19 4l-1 5-7 7M19 4l-5 1-7 7M6 13l5 5M8 16l-4 4',
  axe: 'M6 20 15 6M12 5c4-3 8 0 8 5-3-1-5-1-8 0z',
  staff: 'M7 21 16 6M16 6c-2-3 3-5 4-2s-2 4-4 2',
  armor: 'M8 4 4 7l2 4 2-1v10h8V10l2 1 2-4-4-3c-2 2-6 2-8 0z',
  head: 'M5 16V12a7 7 0 0 1 14 0v4M4 16h16M12 5v8',
  shield: 'M12 3c3 2 5 2 7 2 0 8-2 13-7 16C7 18 5 13 5 5c2 0 4 0 7-2z',
  hands: 'M8 21v-6l-2-5 2-1 1 3V4h2v7V3h2v8V5h2v8l-1 8z',
  cloak: 'M9 4c2 2 4 2 6 0l4 16c-5-2-9-2-14 0z',
  feet: 'M9 4h5v10l5 3v3H8z',
  relic: 'M12 3l6 6-6 12L6 9zM6 9h12',
  consumable: 'M4 13c0-6 16-6 16 0zM4 13c0 8 16 8 16 0M9 10v1M14 9v1',
  roll: 'M19 12a7 7 0 1 1-3-5.7M19 3v5h-5M9 12h6',
  other: 'M6 9h12v11H6zM9 9c0-6 6-6 6 0',
}

/** A picture made by `npm run assets:icons`. */
export function picture(kind: 'items' | 'skills', id: string): HTMLImageElement {
  const image = document.createElement('img')
  image.src = assetUrl(`ui/${kind}/${id}.webp`)
  image.className = 'icon'
  image.alt = ''
  image.draggable = false
  return image
}

export const itemIcon = (item: ItemData): HTMLImageElement => picture('items', baseOf(item.id))

export function icon(kind: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', PATHS[kind])
  svg.append(path)
  return svg
}
