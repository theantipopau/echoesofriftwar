import { button, el } from './dom'

/** One slow move of the camera, with a line to read. Heights are above the ground. */
export interface Shot {
  eye: [from: [number, number, number], to: [number, number, number]]
  aim: [number, number, number]
  hour: number
  sky: string
  seconds: number
  text: string
}
export interface Tale {
  id: string
  name: string
  shots: Shot[]
}

/** The words over a tale, and the way out of it. The game itself moves the camera. */
export class Story {
  private readonly root = el('div', 'story')
  private readonly caption = el('p')
  private index = 0
  private spent = 0
  private tale: Tale | null = null
  private done = () => {}

  constructor(parent: HTMLElement) {
    this.root.hidden = true
    this.caption.setAttribute('aria-live', 'polite')
    this.root.append(this.caption, button('Skip', () => this.finish()))
    parent.append(this.root)
    addEventListener('keydown', (event) => {
      if (!this.tale || !['Escape', 'Space', 'Enter'].includes(event.code)) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.code === 'Escape') this.finish()
      else this.next()
    }, true)
  }

  play(tale: Tale, done: () => void): void {
    ;[this.tale, this.done, this.index, this.spent] = [tale, done, 0, 0]
    this.root.hidden = false
    this.show()
  }

  /** Where the camera is in the present shot, 0 to 1, moving time on by `delta`. */
  advance(delta: number): { shot: Shot; t: number } | null {
    if (!this.tale) return null
    this.spent += delta
    if (this.spent > this.tale.shots[this.index].seconds) this.next()
    const shot = this.tale?.shots[this.index]
    return shot ? { shot, t: this.spent / shot.seconds } : null
  }

  private next(): void {
    this.spent = 0
    if (++this.index >= this.tale!.shots.length) this.finish()
    else this.show()
  }

  private show(): void {
    this.caption.textContent = this.tale!.shots[this.index].text
    this.caption.getAnimations().forEach((old) => old.cancel())
    this.caption.animate([{ opacity: 0 }, { opacity: 1, offset: 0.16 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }], { duration: this.tale!.shots[this.index].seconds * 1000, fill: 'both' })
  }

  private finish(): void {
    if (!this.tale) return
    this.tale = null
    this.root.hidden = true
    this.done()
  }
}
