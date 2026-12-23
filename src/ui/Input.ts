import { currentDevice, setDevice } from './keys'
import { Pad } from './Pad'
import { Touch } from './Touch'

/** Keyboard, mouse, controller and touch, sampled once a frame. All of them speak in the codes of keys. */
export class Input {
  private readonly held = new Set<string>()
  private readonly pressed = new Set<string>()
  readonly mouse = { x: 0, y: 0 }
  private turn = 0
  private zoom = 0
  private readonly pad: Pad
  private readonly touch: Touch

  constructor(canvas: HTMLCanvasElement, hud: HTMLElement) {
    const keys = {
      press: (code: string) => {
        this.pressed.add(code)
        this.held.add(code)
      },
      release: (code: string) => void this.held.delete(code),
      look: (turn: number, zoom: number) => {
        this.turn += turn
        this.zoom += zoom
      },
    }
    this.pad = new Pad(keys)
    this.touch = new Touch(hud, keys)
    if (matchMedia('(pointer: coarse)').matches) setDevice('touch')
    addEventListener('pointerdown', (event) => setDevice(event.pointerType === 'touch' ? 'touch' : 'keys'), true)
    addEventListener('pointermove', (event) => event.pointerType === 'mouse' && (event.movementX || event.movementY) && setDevice('keys'))
    window.addEventListener('keydown', (event) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault()
      if (event.isTrusted) setDevice('keys')
      if (!event.repeat) this.pressed.add(event.code)
      this.held.add(event.code)
    })
    window.addEventListener('keyup', (event) => this.held.delete(event.code))
    window.addEventListener('blur', () => this.held.clear())
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId)
      if (event.pointerType === 'touch') return this.touch.start(event)
      this.pressed.add(`Mouse${event.button}`)
      this.held.add(`Mouse${event.button}`)
    })
    canvas.addEventListener('pointerup', (event) => (event.pointerType === 'touch' ? this.touch.end(event.pointerId) : this.held.delete(`Mouse${event.button}`)))
    canvas.addEventListener('pointercancel', (event) => this.touch.end(event.pointerId))
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'touch') return this.touch.drag(event)
      this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1
      this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1
      if (this.held.has('Mouse2') || this.held.has('Mouse1')) this.turn -= event.movementX * 0.005
    })
    canvas.addEventListener('wheel', (event) => (this.zoom += Math.sign(event.deltaY)), { passive: true })
    canvas.addEventListener('contextmenu', (event) => event.preventDefault())
  }

  /** Call before anything reads the frame. */
  poll(delta: number): void {
    this.pad.poll(delta)
  }

  /** Only a mouse points at a place. With the rest, blows and spells go the way you face. */
  points(): boolean {
    return currentDevice() === 'keys'
  }

  isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code))
  }

  wasPressed(...codes: string[]): boolean {
    return codes.some((code) => this.pressed.has(code))
  }

  /** Up to 1 long: x is right, y is forward. A stick held half way walks. */
  getMove(): { x: number; y: number } {
    const x = Number(this.isHeld('KeyD', 'ArrowRight')) - Number(this.isHeld('KeyA', 'ArrowLeft'))
    const y = Number(this.isHeld('KeyW', 'ArrowUp')) - Number(this.isHeld('KeyS', 'ArrowDown'))
    if (!x && !y) return currentDevice() === 'touch' ? this.touch.move : this.pad.move
    const length = Math.hypot(x, y)
    return { x: x / length, y: y / length }
  }

  takeCamera(delta: number): { turn: number; zoom: number } {
    const keys = Number(this.isHeld('KeyQ')) - Number(this.isHeld('KeyR'))
    const out = { turn: this.turn + keys * delta * 2.2, zoom: this.zoom }
    this.turn = this.zoom = 0
    return out
  }

  endFrame(): void {
    this.pressed.clear()
  }
}
