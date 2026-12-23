import { el } from './dom'
import type { Vector } from './Pad'

/** Pixels from the middle of the stick to its rim. Past the rim you run. */
const RIM = 52
const RUN = 1.3

/** A thumb stick wherever the left thumb lands, the camera under the right, and buttons for the rest. */
export class Touch {
  readonly move: Vector = { x: 0, y: 0 }
  private readonly root = el('div', 'touch')
  private readonly stick = el('div', 'stick')
  private readonly knob = el('i')
  private thumb: { id: number; x: number; y: number } | null = null
  private eye: { id: number; x: number; y: number } | null = null

  constructor(private readonly hud: HTMLElement, private readonly keys: { press: (code: string) => void; release: (code: string) => void; look: (turn: number, zoom: number) => void }) {
    this.stick.append(this.knob)
    this.stick.hidden = true
    this.root.append(this.stick)
    for (const [name, code] of [['Strike', 'KeyJ'], ['Roll', 'Space'], ['Menu', 'Escape']]) this.root.append(this.button(el('button', name.toLowerCase(), name), code))
    hud.append(this.root)
    // What is a picture to a mouse is a button to a finger.
    for (const [part, code] of [['.prompt', 'KeyE'], ['.points', 'KeyK'], ['.minimap', 'KeyM'], ['.tracker', 'KeyL'], ['.level', 'KeyI']]) this.button(hud.querySelector<HTMLElement>(part)!, code)
    hud.querySelectorAll<HTMLElement>('.spell').forEach((spell, i) => this.button(spell, `Digit${i + 1}`))
  }

  private button(node: HTMLElement, code: string): HTMLElement {
    node.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return
      event.preventDefault()
      this.keys.press(code)
    })
    for (const end of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(end, () => this.keys.release(code))
    return node
  }

  start(event: PointerEvent): void {
    const { pointerId: id, clientX: x, clientY: y } = event
    // Before play there is nobody to walk, so the whole screen turns the view.
    if (!this.thumb && x < innerWidth * 0.45 && !this.hud.classList.contains('away')) {
      this.thumb = { id, x, y }
      this.stick.hidden = false
      this.stick.style.transform = `translate(${x}px, ${y}px)`
      this.knob.style.transform = ''
    } else this.eye ??= { id, x, y }
  }

  drag({ pointerId: id, clientX: x, clientY: y }: PointerEvent): void {
    if (this.eye?.id === id) {
      this.keys.look(-(x - this.eye.x) * 0.006, (y - this.eye.y) * 0.012)
      this.eye = { id, x, y }
    }
    if (this.thumb?.id !== id) return
    const [dx, dy] = [(x - this.thumb.x) / RIM, (y - this.thumb.y) / RIM]
    const size = Math.hypot(dx, dy)
    const held = size > 1 ? 1 / size : 1
    this.knob.style.transform = `translate(${dx * held * RIM}px, ${dy * held * RIM}px)`
    // The first few pixels are only the thumb settling.
    this.move.x = size < 0.15 ? 0 : dx * held
    this.move.y = size < 0.15 ? 0 : -dy * held
    if (size > RUN) this.keys.press('ShiftLeft')
    else this.keys.release('ShiftLeft')
  }

  end(id: number): void {
    if (this.eye?.id === id) this.eye = null
    if (this.thumb?.id !== id) return
    this.thumb = null
    this.stick.hidden = true
    this.move.x = this.move.y = 0
    this.keys.release('ShiftLeft')
  }
}
