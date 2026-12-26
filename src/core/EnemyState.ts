import { ENEMY_SETTINGS } from '../config/gameBalance'
import type { EnemyData, ItemData } from '../data/types'
import { EventBus } from './events'

export interface EnemyBehaviorProfile {
  speedMultiplier: number
  attackRange: number
  preferredDistance: number
  attackWindupSeconds: number
  attackCooldownSeconds: number
  attackDamageMultiplier: number
  strafeStrength: number
  knockbackStrength: number
}

/** After it rallies, a leader's first blow and every third one after comes down on the ground all round it. */
const SLAM_EVERY = 3
export const SLAM_WINDUP_SECONDS = 1.25
export const SLAM_DAMAGE = 1.5

/** Seconds a hit interrupts an enemy for. */
const HIT_STAGGER_SECONDS = 0.12

/**
 * One enemy's rules: health, and the windup -> strike -> cooldown cycle. The
 * renderer's enemy owns the body and moves it using `profile`.
 */
export class EnemyState {
  readonly profile: EnemyBehaviorProfile
  readonly attackDamage: number
  readonly speed: number
  private health: number
  private cooldown = 0
  private windup = 0
  private primed = false
  private stagger = 0
  private rallied = false
  private blows = 0
  private slam = false

  constructor(readonly data: EnemyData, private readonly events: EventBus = new EventBus()) {
    this.profile = createBehaviorProfile(data)
    this.health = data.stats.maxHealth
    this.attackDamage = Math.round(data.stats.attack * this.profile.attackDamageMultiplier)
    this.speed = data.stats.speed * this.profile.speedMultiplier
  }

  tick(deltaTime: number): void {
    this.stagger = Math.max(0, this.stagger - deltaTime)
    this.cooldown = Math.max(0, this.cooldown - deltaTime)
    if (this.windup > 0) {
      this.windup = Math.max(0, this.windup - deltaTime)
      this.primed = this.windup === 0
    }
  }

  /**
   * Try to attack a target `distance` away: starts a windup, then reports the
   * strike on the first call after it ends. Leaving range cancels the attack.
   */
  tryAttack(distance: number, canSlam = false): 'none' | 'windup' | 'strike' {
    if (distance > this.profile.attackRange) {
      this.cancelAttack()
      return 'none'
    }

    if (this.cooldown > 0 || this.stagger > 0 || this.windup > 0) {
      return 'none'
    }

    if (this.primed) {
      this.primed = false
      this.cooldown = this.profile.attackCooldownSeconds * (this.rallied ? 0.55 : 1)
      return 'strike'
    }

    this.slam = canSlam && this.rallied && this.blows++ % SLAM_EVERY === 0
    this.windup = this.getWindupSeconds()
    return 'windup'
  }

  /** Apply a hit, which interrupts any windup unless told not to. Returns the damage dealt. */
  takeDamage(amount: number, interrupts = true): number {
    const wasAlive = !this.isDead()
    this.health = Math.max(0, this.health - amount)
    if (interrupts) {
      this.stagger = HIT_STAGGER_SECONDS
      this.cancelAttack()
    }
    this.events.emit('EntityDamaged', { kind: 'enemy', id: this.data.id, amount, health: this.health })
    if (wasAlive && this.isDead()) {
      this.events.emit('EntityDefeated', { kind: 'enemy', id: this.data.id })
    }
    return amount
  }

  /** True once, when a leader is first brought to half its health: it gives you less rest from then on. */
  rally(): boolean {
    if (this.rallied || !this.data.isElite || this.isDead() || this.health > this.data.stats.maxHealth / 2) return false
    return (this.rallied = true)
  }

  getHealth(): number {
    return this.health
  }

  isDead(): boolean {
    return this.health <= 0
  }

  isStaggered(): boolean {
    return this.stagger > 0
  }

  isWindingUp(): boolean {
    return this.windup > 0
  }

  /** Whether the blow now being struck is one that lands all round. */
  isSlam(): boolean {
    return this.slam
  }

  getWindupSeconds(): number {
    return this.slam ? SLAM_WINDUP_SECONDS : this.profile.attackWindupSeconds
  }

  /** 0 at the start of the windup, 1 as the strike lands, 0 when idle. */
  getWindupProgress(): number {
    return this.windup > 0 ? 1 - this.windup / this.getWindupSeconds() : 0
  }

  /** Break off whatever blow is on its way. */
  interrupt(): void {
    this.cancelAttack()
  }

  private cancelAttack(): void {
    this.windup = 0
    this.primed = false
  }
}

/** Roll an enemy's loot table. */
export function rollLoot(
  enemy: EnemyData,
  getItem: (itemId: string) => ItemData | undefined,
  random: () => number = Math.random,
): ItemData[] {
  return enemy.lootTable.flatMap((drop) => {
    const item = random() <= drop.chance ? getItem(drop.itemId) : undefined
    return item ? [item] : []
  })
}

function createBehaviorProfile(data: EnemyData): EnemyBehaviorProfile {
  switch (data.type) {
    case 'goblin':
      return {
        speedMultiplier: 1.18,
        attackRange: 2.6,
        preferredDistance: 2.2,
        attackWindupSeconds: 0.26,
        attackCooldownSeconds: 1.05,
        attackDamageMultiplier: 0.9,
        strafeStrength: 0.55,
        knockbackStrength: 1.15,
      }
    case 'bandit':
      return {
        speedMultiplier: 0.96,
        attackRange: 3.2,
        preferredDistance: 2.8,
        attackWindupSeconds: 0.54,
        attackCooldownSeconds: 1.8,
        attackDamageMultiplier: 1.2,
        strafeStrength: 0.1,
        knockbackStrength: 0.7,
      }
    case 'rift_hound':
      return {
        speedMultiplier: 1.32,
        attackRange: 2.8,
        preferredDistance: 2.1,
        attackWindupSeconds: 0.22,
        attackCooldownSeconds: 1.0,
        attackDamageMultiplier: 0.95,
        strafeStrength: 0.3,
        knockbackStrength: 1.3,
      }
    case 'raider':
      return {
        speedMultiplier: 1.05,
        attackRange: 3.8,
        preferredDistance: 3.1,
        attackWindupSeconds: 0.38,
        attackCooldownSeconds: 1.35,
        attackDamageMultiplier: 1,
        strafeStrength: 0.38,
        knockbackStrength: 0.9,
      }
    case 'wretch':
      return {
        speedMultiplier: 0.88,
        attackRange: 4.4,
        preferredDistance: 3.9,
        attackWindupSeconds: 0.62,
        attackCooldownSeconds: 2.05,
        attackDamageMultiplier: 1.05,
        strafeStrength: 0.2,
        knockbackStrength: 0.8,
      }
    default:
      return {
        speedMultiplier: 1,
        attackRange: ENEMY_SETTINGS.attackRange,
        preferredDistance: ENEMY_SETTINGS.attackRange - 0.3,
        attackWindupSeconds: ENEMY_SETTINGS.attackWindupSeconds,
        attackCooldownSeconds: ENEMY_SETTINGS.attackCooldownSeconds,
        attackDamageMultiplier: 1,
        strafeStrength: 0.15,
        knockbackStrength: 1,
      }
  }
}
