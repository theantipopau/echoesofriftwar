/** Blows close together that bring a guard up, and the seconds within which they count as close. */
const PATIENCE = 2
const CLOSE = 2.4
const GUARD_SECONDS = 1.9
/** After a guard comes down, or is beaten down, there is this long before another. */
const GUARD_REST = 5.5

export type Met = 'open' | 'blocked' | 'broken'

/** Somebody who has been hit twice covers up. Light blows glance off; a heavy one, or one from behind, does not care. */
export class Guard {
  private blows = 0
  private since = 0
  private left = 0
  private rest = 0

  get up(): boolean {
    return this.left > 0
  }

  /** `busy` is halfway through a blow of its own: it covers up as soon as that is done. */
  tick(delta: number, busy = false): void {
    this.rest = Math.max(0, this.rest - delta)
    this.left = Math.max(0, this.left - delta)
    if ((this.since += delta) > CLOSE) this.blows = 0
    if (!busy) this.raise()
  }

  lower(): void {
    this.left = 0
  }

  /** A blow arrives. Says how it was met, and may bring the guard up for the next one. */
  meet(heavy: boolean, fromTheFront: boolean, busy = false): Met {
    if (this.left > 0 && fromTheFront) {
      if (!heavy) return 'blocked'
      this.left = 0
      return 'broken'
    }
    this.since = 0
    this.blows++
    if (!busy && !heavy) this.raise()
    return 'open'
  }

  private raise(): void {
    if (this.blows < PATIENCE || this.rest > 0) return
    this.blows = 0
    this.left = GUARD_SECONDS
    this.rest = GUARD_SECONDS + GUARD_REST
  }
}

/** Metres at which somebody can be seen by one who is looking that way, and heard by one who is not. */
const SEEN = 13
const HEARD = 6

/** How fast suspicion grows, a second, towards 1. `off` is the angle from where they are looking; a beast goes by its nose. */
export function suspicion(metres: number, off: number, beast: boolean): number {
  if (metres > (beast || Math.abs(off) < 1.3 ? SEEN : HEARD)) return 0
  return metres < 4.5 ? 10 : 1.1 + (SEEN - metres) * 0.28
}

/**
 * Which way to edge round somebody so that the rest are not all on one side: 1, -1, or 0 to stay.
 * Angles are of each one as seen from the middle.
 */
export function spread(mine: number, others: readonly number[]): number {
  let [left, right] = [Math.PI, Math.PI]
  for (const other of others) {
    const gap = Math.atan2(Math.sin(other - mine), Math.cos(other - mine))
    if (gap >= 0) left = Math.min(left, gap)
    else right = Math.min(right, -gap)
  }
  const room = Math.min(1.5, Math.PI * 2 / (others.length + 1)) * 0.8
  if (Math.min(left, right) > room || Math.abs(left - right) < 0.15) return 0
  return left < right ? -1 : 1
}

/** Whether a band has had enough: its leader is down, or two in three of it are. */
export function losesHeart(began: number, standing: number, leaderFell: boolean): boolean {
  return standing > 0 && (leaderFell || (began >= 3 && standing <= began / 3))
}
