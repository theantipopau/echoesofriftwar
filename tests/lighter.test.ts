import * as THREE from 'three'
import { expect, it } from 'vitest'
import { drawLighter, lighten, stepAt, wholeCount } from '../src/render/lighter'

it('a mesh is drawn whole near by and lighter far off, and is left whole for the next', async () => {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32))
  const before = mesh.geometry.index!.count
  await lighten(mesh)
  expect(wholeCount(mesh.geometry)).toBe(before / 3)
  drawLighter(mesh, mesh)
  const camera = new THREE.PerspectiveCamera()
  const drawn = (z: number) => {
    camera.position.z = z
    camera.updateMatrixWorld()
    mesh.onBeforeRender(null!, null!, camera, null!, null!, null!)
    const { count } = mesh.geometry.drawRange
    mesh.onAfterRender(null!, null!, camera, null!, null!, null!)
    return count
  }
  expect(drawn(3)).toBe(before)
  expect(drawn(15)).toBeLessThan(before * 0.5)
  expect(drawn(60)).toBeLessThan(before * 0.2)
  expect(mesh.geometry.drawRange).toEqual({ start: 0, count: before })
  expect([stepAt(5), stepAt(15), stepAt(50)]).toEqual([0, 1, 2])
})
