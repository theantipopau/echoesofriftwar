export interface SwingData {
  clip: string
  duration: number
  /** Seconds into the swing during which the blade can hit. */
  hit: readonly [number, number]
  damage: number
}

/** Seconds after a swing in which the next press still continues the chain. */
const GRACE_SECONDS = 0.35
/** Seconds after the blade passes before the next swing may cut in. */
const FOLLOW_THROUGH_SECONDS = 0.07

/**
 * A chain of melee swings. A press during a swing is remembered, and the next
 * swing starts as soon as the blade has passed, so mashing and careful timing
 * both work.
 */
export class Combo {
  private index = -1
  private time = 0
  private queued = false
  private grace = 0

  constructor(private readonly swings: readonly SwingData[]) {}

  press(): void {
    this.queued = true
  }

  /** Drop the current swing, for a dodge or a hit taken. */
  cancel(): void {
    this.index = -1
    this.queued = false
    this.grace = 0
  }

  /** Advance. Returns the swing that began this frame, if one did. */
  tick(deltaTime: number): SwingData | null {
    this.time += deltaTime
    this.grace = Math.max(0, this.grace - deltaTime)
    const current = this.current()
    const free = !current || this.time >= current.hit[1] + FOLLOW_THROUGH_SECONDS
    const last = this.index === this.swings.length - 1

    if (this.queued && free && (!last || !current || this.time >= current.duration * 0.8)) {
      const next = current || this.grace > 0 ? (current ? this.index : this.resumeFrom) + 1 : 0
      this.index = next % this.swings.length
      this.time = 0
      this.queued = false
      return this.swings[this.index]
    }
    if (current && this.time >= current.duration) {
      this.resumeFrom = this.index
      this.index = -1
      this.grace = last ? 0 : GRACE_SECONDS
    }
    return null
  }

  private resumeFrom = -1

  current(): SwingData | null {
    return this.index < 0 ? null : this.swings[this.index]
  }

  /** True while the blade is live. */
  isHitting(): boolean {
    const swing = this.current()
    return swing !== null && this.time >= swing.hit[0] && this.time <= swing.hit[1]
  }

  /** True while the blade is coming round, a little longer than it can hurt: time enough to meet another. */
  isSweeping(): boolean {
    const swing = this.current()
    return swing !== null && this.time >= swing.hit[0] - 0.09 && this.time <= swing.hit[1] + 0.06
  }

  /** True until the blade has passed: the player is committed. */
  isCommitted(): boolean {
    const swing = this.current()
    return swing !== null && this.time < swing.hit[1] + FOLLOW_THROUGH_SECONDS
  }
}
