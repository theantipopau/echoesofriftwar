import RAPIER from '@dimforge/rapier3d-compat'
import type { ColliderBox } from '../render/assets'
import { UNDERGROUND_X, type Terrain } from './terrain'

const RADIUS = 0.36
const HALF_HEIGHT = 0.55
const STANDING = RADIUS + HALF_HEIGHT
const MAX_WADE = 0.95
/** Rise over run a person can walk up. */
const MAX_CLIMB = 1.05

export type Solid = RAPIER.Collider

export interface Mover {
  collider: RAPIER.Collider
  radius: number
}

interface Position {
  x: number
  y: number
  z: number
}

/**
 * Buildings and trees are Rapier colliders. The land is not: it is a height
 * lookup, which is exact, cheaper than a 180,000-triangle mesh, and has no
 * internal edges to snag on.
 */
export class Physics {
  private readonly world: RAPIER.World
  private readonly controller: RAPIER.KinematicCharacterController

  static async create(terrain: Terrain): Promise<Physics> {
    await RAPIER.init()
    return new Physics(terrain)
  }

  private constructor(private readonly terrain: Terrain) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 })
    this.controller = this.world.createCharacterController(0.03)
    this.controller.enableAutostep(0.45, 0.2, false)
    this.controller.enableSnapToGround(0.4)
    this.controller.setSlideEnabled(true)
  }

  /** Bring new or moved colliders into the query structure. */
  refresh(): void {
    this.world.step()
  }

  addBoxes(boxes: readonly ColliderBox[], x: number, y: number, z: number, yaw: number): Solid[] {
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    return boxes.map(([cx, cy, cz, hx, hy, hz, turn]) => {
      const half = (yaw + turn) / 2
      return this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(x + cx * cos + cz * sin, y + cy, z - cx * sin + cz * cos)
          .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      )
    })
  }

  addPost(x: number, y: number, z: number, radius: number): Solid {
    return this.world.createCollider(RAPIER.ColliderDesc.cylinder(2, radius).setTranslation(x, y + 1.5, z))
  }

  remove(solids: readonly Solid[]): void {
    for (const solid of solids) this.world.removeCollider(solid, false)
  }

  addMover(at: Position, radius = RADIUS): Mover {
    const collider = this.world.createCollider(RAPIER.ColliderDesc.capsule(HALF_HEIGHT, radius).setTranslation(at.x, at.y + STANDING, at.z).setSensor(true))
    return { collider, radius }
  }

  removeMover(mover: Mover): void {
    this.world.removeCollider(mover.collider, false)
  }

  place(mover: Mover, at: Position): void {
    mover.collider.setTranslation({ x: at.x, y: at.y + STANDING, z: at.z })
  }

  /** Slide a character along the world. Updates `at`; returns true on the ground. */
  move(mover: Mover, at: Position, dx: number, dy: number, dz: number): boolean {
    this.place(mover, at)
    this.controller.computeColliderMovement(mover.collider, { x: dx, y: dy, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
    const moved = this.controller.computedMovement()
    let grounded = this.controller.computedGrounded()
    // Cliffs and deep water stop you, one axis at a time so you slide along them.
    if (this.canStand(at, at.x + moved.x, at.z)) at.x += moved.x
    if (this.canStand(at, at.x, at.z + moved.z)) at.z += moved.z
    at.y += moved.y
    const floor = this.terrain.height(at.x, at.z)
    if (at.y <= floor || (dy <= 0 && !grounded && at.y - floor < 0.35)) {
      at.y = floor
      grounded = true
    }
    this.place(mover, at)
    return grounded
  }

  canStand(from: Position, x: number, z: number): boolean {
    const { bounds } = this.terrain.layout
    if (x > UNDERGROUND_X) return true
    if (x < bounds.minX + 3 || x > bounds.maxX - 3 || z < bounds.minZ + 3 || z > bounds.maxZ - 3) return false
    const floor = this.terrain.height(x, z)
    if (from.y > floor + 0.6) return true // on a bridge, quay or stair
    const here = this.terrain.height(from.x, from.z)
    if (floor <= here) return this.terrain.waterLevel(x, z) - floor < MAX_WADE
    const step = Math.hypot(x - from.x, z - from.z)
    return step < 1e-5 || (floor - here) / step < MAX_CLIMB
  }

  /** Is a wall, post or piece of furniture within `radius` of a point on the ground? */
  occupied(x: number, y: number, z: number, radius: number): boolean {
    return this.world.intersectionWithShape({ x, y: y + 1.1, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Ball(radius), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS) !== null
  }

  /** Distance along a ray to the first wall, up to `max`. */
  probe(from: Position, direction: Position, max: number): number {
    const hit = this.world.castRay(new RAPIER.Ray(from, direction), max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
    return hit ? hit.timeOfImpact : max
  }
}
