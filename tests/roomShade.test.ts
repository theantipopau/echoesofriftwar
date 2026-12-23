import { expect, it } from 'vitest'
import * as THREE from 'three'
import { roomShade } from '../src/render/roomShade'
import { planRoom, type RoomData } from '../src/world/Dungeon'

it('shades every wall and floor from the side you see, and stays in the room', () => {
  const data: RoomData = { name: 'A room', tiles: [2, 1], wall: 'room_wall', goods: [{ asset: 'box', at: [1, 0], yaw: 90 }], stand: [0, 0] }
  const plan = planRoom(data)
  const mesh = roomShade(data, plan, { box: [[0, 0.5, 0, 0.8, 0.5, 0.2, 0]] } as never)
  const { position, color } = mesh.geometry.attributes, index = mesh.geometry.index!
  const middle = new THREE.Vector3(plan.toWorld([0, 0])[0], 1.5, 0)
  const point = (i: number) => new THREE.Vector3().fromBufferAttribute(position as THREE.BufferAttribute, index.getX(i))
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [point(i), point(i + 1), point(i + 2)]
    const facing = b.clone().sub(a).cross(c.clone().sub(a))
    expect(facing.dot(middle.clone().sub(a)), `triangle ${i / 3}`).toBeGreaterThan(0)
  }
  for (let i = 0; i < position.count; i++) {
    expect(Math.abs(position.getX(i) - middle.x)).toBeLessThanOrEqual(4)
    expect(Math.abs(position.getZ(i))).toBeLessThanOrEqual(2)
    expect(color.getW(i)).toBeLessThan(1)
  }
})
