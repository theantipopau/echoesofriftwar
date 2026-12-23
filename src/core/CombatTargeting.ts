import { ENEMY_SETTINGS, WORLD_SETTINGS } from '../config/gameBalance'
import type { GameUi } from './DialogueController'
import type { Vec3 } from './PlayerState'

export interface CombatEnemy {
  getPosition(): Vec3
  getData(): { name: string }
}

export interface CombatPlayer {
  getPosition(): Vec3
  /** Ground-plane facing. Need not be unit length. */
  getFacingDirection(): Vec3
}

function distanceBetween(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/**
 * Minimal read-only view of the world that combat targeting needs.
 * Keeping this as an interface decouples the controller from WorldManager
 * and makes the targeting rules unit-testable without a scene.
 */
export interface CombatWorldAccess<E extends CombatEnemy = CombatEnemy> {
  readonly enemies: ReadonlyMap<string, E>
  readonly uiManager: Pick<GameUi, 'showNotification'>
}

/**
 * Owns the player's enemy lock-on ("soft target") state and the targeting
 * rules that consume it: attack-range target selection, front-arc lock
 * candidates, lock cycling/validation, and the HUD combat status string.
 *
 * Extracted from WorldManager so combat targeting can evolve (multi-target,
 * ability targeting, threat tables) without touching world generation code.
 */
export class CombatTargeting<E extends CombatEnemy = CombatEnemy> {
  private lockedEnemyId: string | null = null
  private player: CombatPlayer | null = null

  constructor(private readonly world: CombatWorldAccess<E>) {}

  /** Track the live player; WorldManager calls this on spawn and on clear. */
  setPlayer(player: CombatPlayer | null): void {
    this.player = player
  }

  /** Drop the current lock (dead enemy, player defeat, region change). */
  clearLock(): void {
    this.lockedEnemyId = null
  }

  /** Release the lock only if it points at the removed enemy. */
  onEnemyRemoved(enemyId: string): void {
    if (this.lockedEnemyId === enemyId) {
      this.lockedEnemyId = null
    }
  }

  getLockedEnemy(): E | null {
    if (!this.lockedEnemyId) {
      return null
    }

    return this.world.enemies.get(this.lockedEnemyId) ?? null
  }

  /**
   * Enemies the player's attack can hit: the locked target if it stays in
   * attack range, otherwise every enemy within attack range.
   */
  getPlayerAttackTargets(): E[] {
    if (!this.player) {
      return []
    }

    const lockedEnemy = this.getLockedEnemy()
    if (lockedEnemy) {
      const distance = distanceBetween(lockedEnemy.getPosition(), this.player.getPosition())
      if (distance < WORLD_SETTINGS.playerAttackRange) {
        return [lockedEnemy]
      }
    }

    return Array.from(this.world.enemies.values()).filter((enemy) => {
      const distance = distanceBetween(enemy.getPosition(), this.player!.getPosition())
      return distance < WORLD_SETTINGS.playerAttackRange
    })
  }

  /** Enemies in the player's front arc within aggro radius, nearest first. */
  getLockCandidates(): Array<{ id: string; enemy: E; distance: number }> {
    if (!this.player) {
      return []
    }

    const position = this.player.getPosition()
    const facing = this.player.getFacingDirection()
    const facingLength = Math.hypot(facing.x, facing.z) || 1
    return Array.from(this.world.enemies.entries())
      .map(([id, enemy]) => {
        const target = enemy.getPosition()
        const distance = distanceBetween(target, position)
        // "In front" is a ground-plane question. Facing is horizontal, so an
        // enemy at your feet -- the whole of melee -- sits at a pure height
        // offset, whose dot product is ~0, and gets filtered out with "No target
        // in front arc" while the player is standing on it. Flatten to the xz
        // plane first, and treat exact overlap as dead ahead since there is no
        // direction left to judge.
        const dx = target.x - position.x
        const dz = target.z - position.z
        const flatDistance = Math.hypot(dx, dz)
        const alignment = flatDistance > 0 ? (dx * facing.x + dz * facing.z) / (flatDistance * facingLength) : 1
        return { id, enemy, distance, alignment }
      })
      .filter((entry) => entry.distance <= ENEMY_SETTINGS.aggroRadius && entry.alignment >= 0.15)
      .sort((left, right) => left.distance - right.distance)
      .map(({ id, enemy, distance }) => ({ id, enemy, distance }))
  }

  /** Cycle to the next lock candidate in front of the player (Q key). */
  cycleLockTarget(): void {
    const candidates = this.getLockCandidates()
    if (candidates.length === 0) {
      this.lockedEnemyId = null
      this.world.uiManager.showNotification('No target in front arc.', 'warning')
      return
    }

    const currentIndex = candidates.findIndex((candidate) => candidate.id === this.lockedEnemyId)
    const nextCandidate = candidates[(currentIndex + 1) % candidates.length]
    this.lockedEnemyId = nextCandidate.id
    this.world.uiManager.showNotification(`Locked: ${nextCandidate.enemy.getData().name}`, 'info')
  }

  /** Release the lock when its enemy is gone or drifts too far away. */
  validateLockTarget(): void {
    if (!this.lockedEnemyId || !this.player) {
      return
    }

    const enemy = this.world.enemies.get(this.lockedEnemyId)
    if (!enemy) {
      this.lockedEnemyId = null
      return
    }

    const distance = distanceBetween(enemy.getPosition(), this.player.getPosition())
    if (distance > ENEMY_SETTINGS.aggroRadius * 1.5) {
      this.lockedEnemyId = null
    }
  }

  /** HUD status string: "Free target" or the locked enemy's name. */
  getCombatStatusText(): string {
    const lockedEnemy = this.getLockedEnemy()
    if (!lockedEnemy) {
      return 'Free target'
    }

    return `Locked on ${lockedEnemy.getData().name}`
  }
}
