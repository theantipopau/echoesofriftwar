import { el } from './dom'

/** What the player is holding. It changes as soon as another is used. */
export type Device = 'keys' | 'pad' | 'touch'

/** What to call each action, where it is not simply the letter on the key. An empty name is not shown. */
const NAMES: Record<Device, Record<string, string>> = {
  keys: { Escape: 'Esc', Mouse0: 'Click' },
  pad: { Mouse0: 'X', Space: 'B', KeyE: 'A', KeyK: 'Y', KeyI: 'Y', KeyM: 'View', Escape: 'B', Digit1: '\u2191', Digit2: '\u2192', Digit3: '\u2193', Digit4: '\u2190', Digit5: 'LB', Digit6: 'RB' },
  touch: { KeyE: 'Tap' },
}
const plain = (code: string) => code.replace(/^(Key|Digit)/, '')

let device: Device = 'keys'
export const currentDevice = (): Device => device

export function nameOf(code: string, on: Device = device): string {
  return NAMES[on][code] ?? (on === 'keys' ? plain(code) : '')
}

/** A key cap that renames itself when the player picks up something else. `choice` keys only mean anything on a keyboard. */
export function cap(code: string, choice = false): HTMLElement {
  const node = el('kbd', '', choice && device !== 'keys' ? '' : nameOf(code))
  node.dataset.code = code
  if (choice) node.dataset.choice = ''
  return node
}

export function setDevice(next: Device): void {
  if (next === device) return
  device = next
  document.documentElement.dataset.device = next
  for (const node of document.querySelectorAll<HTMLElement>('kbd[data-code]')) node.textContent = 'choice' in node.dataset && next !== 'keys' ? '' : nameOf(node.dataset.code!)
}
