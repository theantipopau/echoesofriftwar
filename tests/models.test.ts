import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

/** What a model file must be before the game may use it. The scripts in `scripts/blender/three/` make them; this looks at what came out. */
const ROOT = path.resolve(__dirname, '../public/assets')
const files = ['characters', 'env'].flatMap((folder) => fs.readdirSync(path.join(ROOT, folder)).filter((name) => name.endsWith('.glb')).map((name) => `${folder}/${name}`))
const SIZES: Record<number, [number, (d: DataView, at: number) => number]> = {
  5120: [1, (d, at) => d.getInt8(at)], 5121: [1, (d, at) => d.getUint8(at)], 5122: [2, (d, at) => d.getInt16(at, true)],
  5123: [2, (d, at) => d.getUint16(at, true)], 5125: [4, (d, at) => d.getUint32(at, true)], 5126: [4, (d, at) => d.getFloat32(at, true)],
}
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

/** Everything wrong with one file. */
function faults(file: string, bytes = fs.readFileSync(path.join(ROOT, file))): string[] {
  const wrong = new Set<string>()
  const jsonSize = bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + jsonSize))
  const start = 28 + jsonSize
  const read = (index: number): number[] => {
    const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index]
    const view = gltf.bufferViews[bufferView]
    const [size, get] = SIZES[componentType]
    const width = WIDTH[type]
    const stride = view.byteStride ?? size * width
    const data = new DataView(bytes.buffer, bytes.byteOffset + start + (view.byteOffset ?? 0) + byteOffset)
    const out: number[] = new Array(count * width)
    for (let i = 0; i < count; i++) for (let k = 0; k < width; k++) out[i * width + k] = get(data, i * stride + k * size)
    return out
  }
  for (const mesh of gltf.meshes ?? []) {
    const painted = mesh.primitives.filter((p: any) => 'COLOR_0' in p.attributes).length
    if (painted && painted < mesh.primitives.length) wrong.add(`${mesh.name}: only some parts carry colours, so the rest would turn black`)
    for (const { attributes, indices, material } of mesh.primitives) {
      if (material === undefined) wrong.add(`${mesh.name}: a part has no material`)
      if (attributes.NORMAL === undefined) wrong.add(`${mesh.name}: no normals`)
      const at = read(attributes.POSITION)
      if (!at.every((n) => Number.isFinite(n) && Math.abs(n) < 200)) wrong.add(`${mesh.name}: a point is missing or far away`)
      const points = at.length / 3
      if (indices !== undefined && read(indices).some((i) => i >= points)) wrong.add(`${mesh.name}: a face uses a point that is not there`)
      if (attributes.NORMAL !== undefined) {
        const n = read(attributes.NORMAL)
        let bad = 0
        for (let i = 0; i < n.length; i += 3) if (!(Math.abs(Math.hypot(n[i], n[i + 1], n[i + 2]) - 1) < 0.05)) bad++
        if (bad > points * 0.002) wrong.add(`${mesh.name}: ${bad} of ${points} normals are not one long`)
      }
      if (attributes.WEIGHTS_0 !== undefined) {
        const w = read(attributes.WEIGHTS_0), top = SIZES[gltf.accessors[attributes.WEIGHTS_0].componentType][0] === 4 ? 1 : SIZES[gltf.accessors[attributes.WEIGHTS_0].componentType][0] === 2 ? 65535 : 255
        let bad = 0
        for (let i = 0; i < w.length; i += 4) if (Math.abs((w[i] + w[i + 1] + w[i + 2] + w[i + 3]) / top - 1) > 0.02) bad++
        if (bad) wrong.add(`${mesh.name}: ${bad} points do not follow the skeleton fully`)
      }
    }
  }
  for (const material of gltf.materials ?? []) if (!material.name || /^Material(\.\d+)?$/.test(material.name)) wrong.add(`a material is called "${material.name ?? ''}", so it gets no surface`)
  return [...wrong]
}

it('notices a broken file', () => {
  const file = 'characters/man.glb'
  const bytes = fs.readFileSync(path.join(ROOT, file))
  // The same length, so that nothing else moves: the first mesh loses its normals and its material.
  const size = bytes.readUInt32LE(12)
  const json = bytes.toString('latin1', 20, 20 + size).replace('"NORMAL"', '"NORMAX"').replace('"material":', '"materiax":')
  bytes.write(json, 20, 'latin1')
  expect(faults(file, bytes).join()).toMatch(/no normals.*|no material.*/)
})

describe('model files', () => {
  it.each(files)('%s is sound', (file) => expect(faults(file)).toEqual([]))
})
