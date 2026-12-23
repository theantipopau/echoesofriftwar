import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { CombatTargeting } from '../src/core/CombatTargeting'
import type { CombatWorldAccess } from '../src/core/CombatTargeting'
import type { Enemy3D } from '../src/entities/Enemy3D'
import type { Player3D } from '../src/entities/Player3D'
import type { UIManager } from '../src/systems/ui/UIManager'

/**
 * Entity stand-ins: CombatTargeting only reads positions, facing, names, and
 * mesh positions, so the fakes are plain records over real Vector3 math.
 */
function makeEnemy(name: string, position: Vector3): Enemy3D {
  return {
    getPosition: () => position,
    getMesh: () => ({ position }) as never,
    getData: () => ({ name }) as never,
  } as unknown as Enemy3D
}

function makePlayer(position: Vector3, facing: Vector3): Player3D {
  return {
    getPosition: () => position,
    getFacingDirection: () => facing,
    getMesh: () => ({ position }) as never,
  } as unknown as Player3D
}

function makeWorld(enemies: Map<string, Enemy3D>) {
  const uiManager = { showNotification: vi.fn() } as unknown as UIManager
  const world: CombatWorldAccess = { enemies, uiManager }
  return { world, uiManager }
}

/** Player at the origin facing +X. */
const origin = Vector3.Zero()
const facingEast = new Vector3(1, 0, 0)

let enemies: Map<string, Enemy3D>
let player: Player3D
let ctx: ReturnType<typeof makeWorld>
let targeting: CombatTargeting

beforeEach(() => {
  enemies = new Map()
  player = makePlayer(origin, facingEast)
  ctx = makeWorld(enemies)
  targeting = new CombatTargeting(ctx.world)
  targeting.setPlayer(player)
})

describe('CombatTargeting lock candidates (front arc, aggro radius)', () => {
  it('keeps only enemies ahead of the player and inside aggro radius', () => {
    enemies.set('ahead', makeEnemy('Goblin', new Vector3(10, 0, 0))) // aligned, in radius
    enemies.set('behind', makeEnemy('Bandit', new Vector3(-10, 0, 0))) // behind: alignment -1
    enemies.set('too_far', makeEnemy('Raider', new Vector3(20, 0, 0))) // ahead but out of radius

    const candidates = targeting.getLockCandidates().map((entry) => entry.id)
    expect(candidates).toEqual(['ahead'])
  })

  it('excludes enemies at the arc boundary (90 degrees to the side)', () => {
    enemies.set('side', makeEnemy('Wretch', new Vector3(0, 0, 10))) // dot with facing = 0 < 0.15
    expect(targeting.getLockCandidates()).toHaveLength(0)
  })

  it('sorts candidates nearest first', () => {
    enemies.set('far', makeEnemy('Goblin', new Vector3(12, 0, 0)))
    enemies.set('near', makeEnemy('Bandit', new Vector3(4, 0, 0)))

    const candidates = targeting.getLockCandidates()
    expect(candidates.map((entry) => entry.id)).toEqual(['near', 'far'])
    expect(candidates[0].distance).toBe(4)
  })

  it('treats an enemy at your feet as being in front, whatever the height offset', () => {
    // The real melee case: same ground position, different mesh height. The
    // offset is purely vertical, so a 3D dot against a horizontal facing is ~0
    // and the enemy becomes un-lockable while the player stands on it.
    enemies.set('at_feet', makeEnemy('Goblin', new Vector3(0, 1.4, 0)))

    const candidates = targeting.getLockCandidates()
    expect(candidates.map((entry) => entry.id)).toEqual(['at_feet'])
  })

  it('still excludes an enemy behind you at the same height', () => {
    // Flattening must not turn "directly behind" into a target. Facing is +X.
    enemies.set('behind', makeEnemy('Bandit', new Vector3(-3, 1.4, 0)))
    expect(targeting.getLockCandidates()).toHaveLength(0)
  })

  it('treats an enemy at exact overlap as a valid target', () => {
    // Babylon's normalize() returns the vector unchanged at zero length, so
    // this used to dot to 0, fail the alignment filter, and report "No target
    // in front arc" while the player was standing on the enemy.
    enemies.set('overlapping', makeEnemy('Goblin', Vector3.Zero()))

    const candidates = targeting.getLockCandidates()
    expect(candidates.map((entry) => entry.id)).toEqual(['overlapping'])
    expect(candidates[0].distance).toBe(0)
  })

  it('locks an enemy the player is standing on', () => {
    enemies.set('overlapping', makeEnemy('Goblin', Vector3.Zero()))

    targeting.cycleLockTarget()

    expect(targeting.getLockedEnemy()?.getData().name).toBe('Goblin')
  })

  it('returns nothing without a live player', () => {
    targeting.setPlayer(null)
    enemies.set('ahead', makeEnemy('Goblin', new Vector3(10, 0, 0)))
    expect(targeting.getLockCandidates()).toEqual([])
  })
})

describe('CombatTargeting lock cycling and validation', () => {
  it('cycles through candidates nearest-first and wraps around', () => {
    enemies.set('far', makeEnemy('Goblin', new Vector3(12, 0, 0)))
    enemies.set('near', makeEnemy('Bandit', new Vector3(4, 0, 0)))

    targeting.cycleLockTarget()
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Bandit')
    expect(ctx.uiManager.showNotification).toHaveBeenCalledWith('Locked: Bandit', 'info')

    targeting.cycleLockTarget()
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Goblin')

    targeting.cycleLockTarget() // wraps back to the first candidate
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Bandit')
  })

  it('clears the lock and warns when no candidate is in the front arc', () => {
    enemies.set('behind', makeEnemy('Goblin', new Vector3(-10, 0, 0)))
    targeting.cycleLockTarget()

    expect(targeting.getLockedEnemy()).toBeNull()
    expect(ctx.uiManager.showNotification).toHaveBeenCalledWith('No target in front arc.', 'warning')
  })

  it('drops the lock when the enemy leaves the map', () => {
    enemies.set('ahead', makeEnemy('Goblin', new Vector3(10, 0, 0)))
    targeting.cycleLockTarget()
    expect(targeting.getLockedEnemy()).not.toBeNull()

    enemies.delete('ahead')
    expect(targeting.getLockedEnemy()).toBeNull()
  })

  it('releases the lock only for the removed enemy', () => {
    enemies.set('ahead', makeEnemy('Goblin', new Vector3(10, 0, 0)))
    enemies.set('other', makeEnemy('Bandit', new Vector3(6, 0, 0)))
    targeting.cycleLockTarget() // nearest: 'other'
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Bandit')

    targeting.onEnemyRemoved('ahead') // different enemy: lock survives
    expect(targeting.getCombatStatusText()).toBe('Locked on Bandit')

    targeting.onEnemyRemoved('other') // locked enemy: lock drops
    expect(targeting.getCombatStatusText()).toBe('Free target')
  })

  it('releases the lock when the enemy drifts beyond 1.5x aggro radius', () => {
    enemies.set('ahead', makeEnemy('Goblin', new Vector3(10, 0, 0)))
    targeting.cycleLockTarget()

    // Within the release threshold (22.5): kept
    const goblin = enemies.get('ahead')!
    ;(goblin as unknown as { getPosition: () => Vector3 }).getPosition = () => new Vector3(20, 0, 0)
    targeting.validateLockTarget()
    expect(targeting.getLockedEnemy()).not.toBeNull()

    // Beyond the threshold: released
    ;(goblin as unknown as { getPosition: () => Vector3 }).getPosition = () => new Vector3(25, 0, 0)
    targeting.validateLockTarget()
    expect(targeting.getLockedEnemy()).toBeNull()
  })
})

describe('CombatTargeting attack targets', () => {
  it('returns only the locked target while it stays in attack range', () => {
    enemies.set('locked', makeEnemy('Goblin', new Vector3(4, 0, 0)))
    targeting.cycleLockTarget() // only candidate: locks the Goblin
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Goblin')

    // A second, even closer enemy appears — the lock still wins
    enemies.set('close', makeEnemy('Bandit', new Vector3(3, 0, 0)))

    const targets = targeting.getPlayerAttackTargets()
    expect(targets).toHaveLength(1)
    expect(targets[0].getData().name).toBe('Goblin')
  })

  it('falls back to every in-range enemy once the lock drifts out of range', () => {
    enemies.set('locked_far', makeEnemy('Goblin', new Vector3(6, 0, 0))) // in arc+aggro, out of attack range
    targeting.cycleLockTarget()
    expect(targeting.getLockedEnemy()?.getData().name).toBe('Goblin')

    enemies.set('near', makeEnemy('Bandit', new Vector3(3, 0, 0)))

    const targets = targeting.getPlayerAttackTargets().map((enemy) => enemy.getData().name)
    expect(targets).toEqual(['Bandit'])
  })

  it('uses every enemy within attack range when nothing is locked', () => {
    enemies.set('in_range', makeEnemy('Goblin', new Vector3(4.9, 0, 0)))
    enemies.set('out_of_range', makeEnemy('Bandit', new Vector3(5.1, 0, 0)))

    const targets = targeting.getPlayerAttackTargets().map((enemy) => enemy.getData().name)
    expect(targets).toEqual(['Goblin'])
  })

  it('returns nothing without a live player', () => {
    targeting.setPlayer(null)
    enemies.set('in_range', makeEnemy('Goblin', new Vector3(4, 0, 0)))
    expect(targeting.getPlayerAttackTargets()).toEqual([])
  })
})
