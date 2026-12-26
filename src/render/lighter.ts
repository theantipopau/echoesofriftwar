import * as THREE from 'three'
// @ts-expect-error Three.js ships this without types.
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'

/** The share of the triangles kept in each lighter version, and how far a point may stray, as a part of the mesh's size. */
const STEPS: ReadonlyArray<readonly [number, number]> = [[0.4, 0.02], [0.12, 0.08]]
/** Too small to be worth it, in triangles. */
const LITTLE = 160

/** For each list of triangles: where its versions start and how long they are. The first is the whole mesh. */
const versions = new WeakMap<THREE.BufferAttribute, Array<readonly [number, number]>>()

/** Where to cut a list that holds several versions, one after another. */
export function spans(lengths: readonly number[]): Array<readonly [number, number]> {
  let at = 0
  return lengths.map((length) => [(at += length) - length, length] as const)
}

/** Add lighter versions of every mesh in a model. They share its points, so bones, faces and dyes work on all of them. */
export async function lighten(model: THREE.Object3D): Promise<void> {
  await MeshoptSimplifier.ready
  model.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = node.geometry as THREE.BufferGeometry
    const { index } = geometry
    if (!index || index.count < LITTLE * 3 || versions.has(index)) return
    const position = geometry.getAttribute('position')
    const points = new Float32Array(position.count * 3)
    for (let i = 0; i < position.count; i++) points.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3)
    const whole = new Uint32Array(index.array)
    const lists: Uint32Array[] = [whole]
    for (const [share, stray] of STEPS) {
      const want = Math.floor((whole.length * share) / 3) * 3
      let [less] = MeshoptSimplifier.simplify(whole, points, 3, want, stray, ['Prune']) as [Uint32Array, number]
      // Locks of hair are loose strips, which cannot be thinned one by one without this.
      if (less.length > want * 1.6) [less] = MeshoptSimplifier.simplifySloppy(whole, points, 3, null, want, stray) as [Uint32Array, number]
      lists.push(less.length ? less : lists[lists.length - 1])
    }
    const cuts = spans(lists.map((list) => list.length))
    const size = cuts[cuts.length - 1][0] + lists[lists.length - 1].length
    const all = position.count > 65535 ? new Uint32Array(size) : new Uint16Array(size)
    lists.forEach((list, i) => all.set(list, cuts[i][0]))
    const joined = new THREE.BufferAttribute(all, 1)
    versions.set(joined, cuts)
    geometry.setIndex(joined)
    geometry.setDrawRange(0, whole.length)
  })
}

/** Which version does for something this far from the camera, in metres. */
export const stepAt = (metres: number): number => (metres < 10 ? 0 : metres < 24 ? 1 : 2)

/** Draw a mesh lighter the further `body` is from the camera, and its shadow lighter again. */
export function drawLighter(mesh: THREE.Mesh, body: THREE.Object3D): void {
  const cuts = mesh.geometry.index && versions.get(mesh.geometry.index)
  if (!cuts) return
  const use = (which: number) => mesh.geometry.setDrawRange(...(cuts[Math.min(which, cuts.length - 1)] as [number, number]))
  const step = ({ matrixWorld: { elements: eye } }: THREE.Camera) => {
    const at = body.matrixWorld.elements
    return stepAt(Math.hypot(at[12] - eye[12], at[13] - eye[13], at[14] - eye[14]))
  }
  // The geometry is shared by everybody who wears it, so each asks for its own just before it is drawn.
  mesh.onBeforeRender = (_renderer, _scene, camera) => use(step(camera))
  mesh.onBeforeShadow = (_renderer, _object, camera) => use(step(camera) + 1)
  mesh.onAfterRender = mesh.onAfterShadow = () => use(0)
}

/** Triangles in the whole mesh, without its lighter versions. */
export const wholeCount = (geometry: THREE.BufferGeometry): number => (geometry.index ? versions.get(geometry.index)?.[0][1] ?? geometry.index.count : Infinity) / 3
