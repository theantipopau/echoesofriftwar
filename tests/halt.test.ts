import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Halt } from '../src/actors/Halt'

/** Two bare legs with the left foot down in front and the right foot up behind. */
function legs() {
  const root = new THREE.Group()
  const bone = (name: string, parent: THREE.Object3D, y: number, x = 0) => {
    const made = new THREE.Bone()
    made.name = name
    made.position.set(x, y, 0)
    parent.add(made)
    return made
  }
  const feet = (['l', 'r'] as const).map((side) => {
    const thigh = bone(`thigh_${side}`, root, 0.85, side === 'l' ? 0.1 : -0.1)
    const calf = bone(`calf_${side}`, thigh, -0.42)
    thigh.rotation.x = side === 'l' ? -0.3 : 0.2
    calf.rotation.x = side === 'l' ? 0.3 : 0.9
    return bone(`foot_${side}`, calf, -0.42)
  })
  const pose = [...feet.map((foot) => foot.parent!), ...feet.map((foot) => foot.parent!.parent!), ...feet].map((part) => ({ part, turn: part.quaternion.clone() }))
  return { root, feet, reset: () => pose.forEach(({ part, turn }) => part.quaternion.copy(turn)) }
}

describe('Halt', () => {
  it('holds the foot with the weight on it while the body comes to rest', () => {
    const { root, feet, reset } = legs()
    const halt = new Halt(root, root)
    const dt = 1 / 60
    halt.update(dt, 5.2, false)
    let held: THREE.Vector3 | null = null
    for (let i = 0; i < 8; i++) {
      reset()
      root.position.z += 0.012
      halt.update(dt, 2 - i * 0.25, false)
      const now = feet[0].getWorldPosition(new THREE.Vector3())
      held ??= now
      expect(Math.hypot(now.x - held.x, now.z - held.z)).toBeLessThan(0.005)
    }
  })

  it('leaves the pose alone for a walk, and when a blow cuts in', () => {
    for (const [speed, busy] of [[1.3, false], [5.2, true]] as const) {
      const { root, feet, reset } = legs()
      const halt = new Halt(root, root)
      halt.update(1 / 60, speed, busy)
      const before = feet[0].getWorldPosition(new THREE.Vector3())
      reset()
      root.position.z += 0.1
      halt.update(1 / 60, 0, busy)
      expect(feet[0].getWorldPosition(new THREE.Vector3()).z - before.z).toBeCloseTo(0.1)
    }
  })
})
