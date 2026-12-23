import { currentDevice, setDevice } from './keys'

/** Buttons of a standard controller, by number, and the key each stands for. */
const PLAY: Record<number, string> = {
  0: 'KeyE', 1: 'Space', 2: 'KeyJ', 3: 'KeyI', 4: 'Digit5', 5: 'Digit6', 6: 'ShiftLeft', 7: 'KeyJ', 8: 'KeyM', 9: 'Escape', 11: 'KeyL',
  12: 'Digit1', 13: 'Digit3', 14: 'Digit4', 15: 'Digit2',
}
const [CONFIRM, BACK, LEFT_BUMPER, RIGHT_BUMPER, START, LEFT_STICK] = [0, 1, 4, 5, 9, 10]
const TURN = 2.6
const ZOOM = 5
/** Seconds before a held direction moves again in a menu. */
const REPEAT = 0.24

export type Vector = { x: number; y: number }

/** A resting stick is never quite at nought. Beyond that it grows from nothing to one, whichever way it leans. */
export function lean(x: number, y: number, dead = 0.18): Vector {
  const length = Math.hypot(x, y)
  if (length <= dead) return { x: 0, y: 0 }
  const size = Math.min(1, (length - dead) / (0.95 - dead)) / length
  return { x: x * size, y: y * size }
}

type Box = { left: number; right: number; top: number; bottom: number }
/** Which box to go to from `from` in a direction: the nearest one that way, with those out of line counted further. */
export function nextBox(from: Box, boxes: readonly Box[], dx: number, dy: number): number {
  const middle = (box: Box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2]
  const [x, y] = middle(from)
  let [best, score] = [-1, Infinity]
  boxes.forEach((box, i) => {
    const [bx, by] = middle(box)
    const along = (bx - x) * dx + (by - y) * dy
    if (along < 4) return
    // Boxes that overlap on the other axis are in line, however far apart their middles are.
    const across = dx ? Math.max(0, box.top - from.bottom, from.top - box.bottom) : Math.max(0, box.left - from.right, from.left - box.right)
    const drift = dx ? Math.abs(by - y) : Math.abs(bx - x)
    const cost = along + across * 4 + drift * 0.2
    if (cost < score) [best, score] = [i, cost]
  })
  return best
}

/** The topmost screen that wants an answer, if there is one. */
function screen(): HTMLElement | null {
  for (const name of ['.story', '.creator', '.title', '.panel', '.talk']) {
    const found = document.querySelector<HTMLElement>(name)
    if (found && !found.hidden) return found
  }
  return null
}

/** A controller. In play its buttons are keys; in a menu it moves from one control to the next. */
export class Pad {
  readonly move: Vector = { x: 0, y: 0 }
  private readonly down = new Set<number>()
  private running = false
  private wait = 0

  constructor(private readonly keys: { press: (code: string) => void; release: (code: string) => void; look: (turn: number, zoom: number) => void }) {}

  poll(delta: number): void {
    const pad = navigator.getGamepads?.().find((entry) => entry?.connected && entry.mapping === 'standard')
    if (!pad) return void this.letGo()
    const pressed: number[] = []
    pad.buttons.forEach((button, i) => {
      const on = button.pressed || button.value > 0.5
      if (on && !this.down.has(i)) pressed.push(i)
      if (on) this.down.add(i)
      else if (this.down.delete(i) && PLAY[i]) this.keys.release(PLAY[i])
    })
    const [left, right] = [lean(pad.axes[0], pad.axes[1]), lean(pad.axes[2], pad.axes[3])]
    if (pressed.length || left.x || left.y || right.x || right.y) setDevice('pad')
    if (currentDevice() !== 'pad') return
    const menu = screen()
    this.move.x = menu ? 0 : left.x
    this.move.y = menu ? 0 : -left.y
    if (menu) {
      this.stopRunning()
      return this.browse(menu, pressed, left, right, delta)
    }
    this.keys.look(-right.x * TURN * delta, right.y * ZOOM * delta)
    if (pressed.includes(LEFT_STICK)) this.running = true
    if (this.running) left.x || left.y ? this.keys.press('ShiftLeft') : this.stopRunning()
    for (const i of pressed) if (PLAY[i]) this.keys.press(PLAY[i])
  }

  private stopRunning(): void {
    if (this.running) this.keys.release('ShiftLeft')
    this.running = false
  }

  private letGo(): void {
    this.move.x = this.move.y = 0
    this.stopRunning()
    for (const i of this.down) if (PLAY[i]) this.keys.release(PLAY[i])
    this.down.clear()
  }

  private browse(menu: HTMLElement, pressed: number[], left: Vector, right: Vector, delta: number): void {
    const controls = [...menu.querySelectorAll<HTMLElement>('button, input, select, [tabindex]')].filter((node) => !(node as HTMLButtonElement).disabled && node.getClientRects().length)
    const focused = controls.find((node) => node === document.activeElement)
    if (menu.matches('.story')) {
      const key = pressed.includes(CONFIRM) ? 'Space' : pressed.includes(BACK) || pressed.includes(START) ? 'Escape' : null
      if (key) dispatchEvent(new KeyboardEvent('keydown', { code: key }))
      return
    }
    // The drawing of a screen replaces its controls, so find somewhere to stand again.
    if (!focused) controls.find((node) => node.matches('.primary, [aria-pressed="true"], [aria-current]') || !node.closest('.tabs'))?.focus()
    const scroller = menu.querySelector<HTMLElement>('.map-view') ?? menu.querySelector<HTMLElement>('.page, .groups')
    scroller?.scrollBy(right.x * delta * 900, right.y * delta * 900)
    if (pressed.includes(BACK) || pressed.includes(START)) this.keys.press('Escape')
    const tabs = [...menu.querySelectorAll<HTMLElement>('.tabs [data-page], .steps button')]
    const step = Number(pressed.includes(RIGHT_BUMPER)) - Number(pressed.includes(LEFT_BUMPER))
    if (step && tabs.length) {
      const now = tabs.findIndex((tab) => tab.matches('[aria-selected="true"], [aria-current]'))
      return tabs[(now + step + tabs.length) % tabs.length].click()
    }
    if (pressed.includes(CONFIRM)) return void focused?.click()

    const held = (i: number) => Number(this.down.has(i))
    const [dx, dy] = [held(15) - held(14) || Math.sign(Math.round(left.x)), held(13) - held(12) || Math.sign(Math.round(left.y))]
    if (!dx && !dy) return void (this.wait = 0)
    if ((this.wait -= delta) > 0 || !focused) return
    this.wait = REPEAT
    if (dx && !dy && this.nudge(focused, dx)) return
    const others = controls.filter((node) => node !== focused)
    const next = others[nextBox(focused.getBoundingClientRect(), others.map((node) => node.getBoundingClientRect()), dy ? 0 : dx, dy)]
    next?.focus()
    next?.scrollIntoView({ block: 'nearest' })
  }

  /** Left and right change a slider or a list, where there is one. */
  private nudge(node: HTMLElement, by: number): boolean {
    if (node instanceof HTMLSelectElement) {
      node.selectedIndex = Math.min(node.options.length - 1, Math.max(0, node.selectedIndex + by))
      node.dispatchEvent(new Event('change'))
      return true
    }
    if (!(node instanceof HTMLInputElement) || node.type !== 'range') return false
    node.value = String(Number(node.value) + by * 0.1)
    node.dispatchEvent(new Event('input'))
    return true
  }
}
