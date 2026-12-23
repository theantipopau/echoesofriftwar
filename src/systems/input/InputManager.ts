export class InputManager {
  private keys: Record<string, boolean> = {}
  private justPressed: Record<string, boolean> = {}
  private mousePosition: { x: number; y: number } = { x: 0, y: 0 }
  private mouseButtons: Record<number, boolean> = {}
  private suspended = false

  constructor() {
    this.setupEventListeners()
  }

  private setupEventListeners(): void {
    // Keyboard
    window.addEventListener('keydown', (e) => {
      // Recorded even while suspended. Suspension gates isKeyDown, not the
      // edge, because the same key that opened a panel has to be able to close
      // it -- dropping keydown here would lock the player in the inventory.
      // Recording normally also keeps the !keys guard doing its job, so OS
      // key auto-repeat cannot re-latch justPressed and strobe a toggle.
      if (!this.keys[e.key.toLowerCase()]) {
        this.justPressed[e.key.toLowerCase()] = true
      }
      this.keys[e.key.toLowerCase()] = true
    })

    window.addEventListener('keyup', (e) => {
      this.keys[e.key.toLowerCase()] = false
    })

    // Mouse
    document.addEventListener('mousemove', (e) => {
      this.mousePosition = { x: e.clientX, y: e.clientY }
    })

    document.addEventListener('mousedown', (e) => {
      this.mouseButtons[e.button] = true
    })

    document.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false
    })
  }

  public wasKeyPressed(key: string): boolean {
    const normalized = key.toLowerCase()
    const value = this.justPressed[normalized] || false
    this.justPressed[normalized] = false
    return value
  }

  public isKeyDown(key: string): boolean {
    if (this.suspended) return false
    return this.keys[key.toLowerCase()] || false
  }

  public isMouseButtonPressed(button: number): boolean {
    return this.mouseButtons[button] || false
  }

  public getMousePosition(): { x: number; y: number } {
    return this.mousePosition
  }

  /**
   * Hand the keyboard to the UI. While suspended, isKeyDown reports nothing
   * held, so the world does not act on keys behind an open panel; the edge
   * still latches, so a panel can always be dismissed by the key that opened
   * it.
   *
   * Deliberately does not clear `keys`, and there is no reset() to race a held
   * key back on. It does not have to -- the suspend flag is what stops the world
   * reading them -- and clearing them would break the !keys guard in the
   * keydown listener: the first auto-repeat after a held toggle would see the
   * key as newly-down, latch a second edge, and strobe the panel
   * open/closed/open for as long as the key was held. The flag flips
   * atomically with the panel's own state and the single game loop reads it on
   * the next frame, so a key is either fully live or fully dead for any given
   * frame.
   *
   * This is the only keyboard store in the game; Player3D reads through it
   * rather than keeping its own.
   */
  public setSuspended(suspended: boolean): void {
    this.suspended = suspended
  }
}
