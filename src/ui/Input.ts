/** Keyboard and mouse, sampled once a frame. */
export class Input {
  private readonly held = new Set<string>()
  private readonly pressed = new Set<string>()
  readonly mouse = { x: 0, y: 0 }
  private turn = 0
  private zoom = 0

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (event) => {
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(event.code)) event.preventDefault()
      if (!event.repeat) this.pressed.add(event.code)
      this.held.add(event.code)
    })
    window.addEventListener('keyup', (event) => this.held.delete(event.code))
    window.addEventListener('blur', () => this.held.clear())
    canvas.addEventListener('pointerdown', (event) => {
      this.pressed.add(`Mouse${event.button}`)
      this.held.add(`Mouse${event.button}`)
      canvas.setPointerCapture(event.pointerId)
    })
    canvas.addEventListener('pointerup', (event) => this.held.delete(`Mouse${event.button}`))
    canvas.addEventListener('pointermove', (event) => {
      this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1
      this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1
      if (this.held.has('Mouse2') || this.held.has('Mouse1')) this.turn -= event.movementX * 0.005
    })
    canvas.addEventListener('wheel', (event) => (this.zoom += Math.sign(event.deltaY)), { passive: true })
    canvas.addEventListener('contextmenu', (event) => event.preventDefault())
  }

  isHeld(...codes: string[]): boolean {
    return codes.some((code) => this.held.has(code))
  }

  wasPressed(...codes: string[]): boolean {
    return codes.some((code) => this.pressed.has(code))
  }

  /** -1..1 on each axis: x is right, y is forward. */
  getMove(): { x: number; y: number } {
    const x = Number(this.isHeld('KeyD', 'ArrowRight')) - Number(this.isHeld('KeyA', 'ArrowLeft'))
    const y = Number(this.isHeld('KeyW', 'ArrowUp')) - Number(this.isHeld('KeyS', 'ArrowDown'))
    const length = Math.hypot(x, y) || 1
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
