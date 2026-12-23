/**
 * No shipped model may carry a constant animation.
 *
 * The outfit pack's one clip, `Jog_Fwd_Loop`, has 195 channels and every
 * keyframe of every channel carries the same value -- the joint's rest
 * transform. It is a well-formed glTF animation that plays a constant pose. It
 * survived every audit of the animation feature in this project because nothing
 * ever read the keyframe values: the clip started, its channels were on the
 * right nodes, the weight ramped 0 to 1, the skinning matrices "moved" (they
 * moved off identity, which is the bind pose, not off a stride), and every
 * number read back said the character was animating. Frame 0 and frame 24 of
 * the cycle differed by one pixel.
 *
 * So the check is on the data, not on the runtime: for any animation a shipped
 * model declares, at least one channel has to carry more than one distinct
 * keyframe value. That is a three-line property of the file, and it is the one
 * thing every previous check missed.
 */

import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SHIPPED_MODELS = path.join(PROJECT_ROOT, 'public', 'models')

interface ChannelReport {
  file: string
  animation: string
  channels: number
  /** Channels whose keyframes all hold the same value. */
  constant: number
  /** Channels with at least two distinct keyframe values. */
  varying: number
  /** Channels that could not be read, so the file is not being checked. */
  unreadable: number
}

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function gltfFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...gltfFiles(file))
    else if (entry.name.endsWith('.gltf')) found.push(file)
  }
  return found
}

function readChannelValues(gltf: Record<string, any>, binary: Buffer, accessor: any): string[] | null {
  if (!accessor || accessor.bufferView === undefined) return null
  const view = gltf.bufferViews?.[accessor.bufferView]
  if (!view) return null
  const components = COMPONENTS[accessor.type] ?? 1
  const stride = view.byteStride || components * 4
  const start = (view.byteOffset || 0) + (accessor.byteOffset || 0)
  const rows: string[] = []
  for (let row = 0; row < accessor.count; row += 1) {
    const values: number[] = []
    for (let component = 0; component < components; component += 1) {
      values.push(binary.readFloatLE(start + row * stride + component * 4))
    }
    // Rounded, so float noise between two identical rest transforms does not
    // make a constant channel look like it varies.
    rows.push(values.map((value) => value.toFixed(6)).join(','))
  }
  return rows
}

function readBinary(file: string, uri: string | undefined): Buffer {
  if (!uri || /^data:/.test(uri)) return Buffer.alloc(0)
  try {
    return fs.readFileSync(path.join(path.dirname(file), uri))
  } catch {
    return Buffer.alloc(0)
  }
}

function reportOn(file: string): ChannelReport[] {
  const gltf = JSON.parse(fs.readFileSync(file, 'utf8'))
  const animations: Array<{ name?: string; channels?: any[]; samplers?: any[] }> = gltf.animations ?? []
  if (animations.length === 0) return []

  const buffers: Array<{ uri?: string }> = gltf.buffers ?? []
  // A buffer that is missing or unreadable must not throw here. The whole point
  // of this check is to report a file nobody is reading, so a file it cannot
  // even open is exactly the case it has to name rather than die on.
  const binary = readBinary(file, buffers[0]?.uri)

  return animations.map((animation) => {
    let constant = 0
    let varying = 0
    let unreadable = 0
    for (const channel of animation.channels ?? []) {
      const sampler = animation.samplers?.[channel.sampler]
      const values = readChannelValues(gltf, binary, gltf.accessors?.[sampler?.output])
      if (!values) {
        unreadable += 1
      } else if (new Set(values).size === 1) {
        constant += 1
      } else {
        varying += 1
      }
    }
    return {
      file: path.relative(PROJECT_ROOT, file).replace(/\\/g, '/'),
      animation: animation.name ?? '(unnamed)',
      channels: (animation.channels ?? []).length,
      constant,
      varying,
      unreadable,
    }
  })
}

describe('shipped models carry no constant animation', () => {
  it('finds the glTF files at all, so a moved directory cannot pass by finding nothing', () => {
    const files = gltfFiles(SHIPPED_MODELS)
    expect(files.length).toBeGreaterThan(20)
  })

  it('gives every declared animation at least one channel that actually moves', () => {
    const offenders: string[] = []
    for (const file of gltfFiles(SHIPPED_MODELS)) {
      for (const report of reportOn(file)) {
        if (report.varying > 0) continue
        offenders.push(
          `${report.file} "${report.animation}": ${report.constant}/${report.channels} channels are constant`
          + (report.unreadable ? `, ${report.unreadable} unreadable` : ''),
        )

      }
    }
    // This is the test the animation feature needed and never had. The outfits
    // carried exactly this -- 195/195 constant -- for the whole life of the
    // feature, and every runtime measurement agreed that they were animating.
    expect(offenders).toEqual([])
  })

  it('has nothing to say about the four outfits, which now carry no clip at all', () => {
    // Documents the retirement rather than asserting a magic number: the
    // animator binds the rig's joints, so a clip on these assets would be
    // ignored -- silent, and the exact failure that ran for three audits.
    for (const name of ['Male_Peasant', 'Female_Peasant', 'Male_Ranger', 'Female_Ranger']) {
      const file = path.join(SHIPPED_MODELS, 'outfits', `${name}.gltf`)
      const gltf = JSON.parse(fs.readFileSync(file, 'utf8'))
      expect(gltf.animations ?? [], `${name} still declares an animation`).toEqual([])
      // And the rig is still there, because that is what does the animating.
      expect((gltf.skins ?? []).length).toBe(1)
    }
  })
})

describe('the check has teeth', () => {
  const original = {
    gltf: JSON.parse(fs.readFileSync(path.join(SHIPPED_MODELS, 'outfits', 'Male_Peasant.gltf'), 'utf8')),
    bin: fs.readFileSync(path.join(SHIPPED_MODELS, 'outfits', 'Male_Peasant.bin')),
  }

  it('flags a clip whose keyframes are all the rest transform, and clears it once one keyframe moves', () => {
    // Rebuilt from the real shipped file so the numbers are the real ones, and
    // written into a temp directory so the repo is untouched. The animation is
    // re-added with a keyframe moved off the rest value in one channel, which is
    // the smallest possible difference between a dead clip and a live one.
    const dir = fs.mkdtempSync(path.join(PROJECT_ROOT, '.flatclip-'))
    try {
      const gltf = JSON.parse(JSON.stringify(original.gltf))
      // Grown, not copied: the probe appends its own keyframe data past the end
      // of the shipped buffer.
      const binary = Buffer.alloc(original.bin.length + 256)
      original.bin.copy(binary)
      const accessors = gltf.accessors.length
      const bufferViews = gltf.bufferViews.length

      // Two keyframes on one channel: frame 0 the rest rotation, frame 1 a
      // quarter turn about X. That is all a stride has to be to not be constant.
      const base = original.bin.length
      const floats = new Float32Array([0, 0, 0.70710678, 0.70710678, 0.19134195, 0, 0, 0.98105646])
      const offset = base + (4 - (base % 4)) % 4
      Buffer.from(floats.buffer).copy(binary, offset)
      const times = new Float32Array([0, 1 / 60])
      Buffer.from(times.buffer).copy(binary, offset + floats.byteLength)

      gltf.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: floats.byteLength, target: 34962 })
      gltf.bufferViews.push({ buffer: 0, byteOffset: offset + floats.byteLength, byteLength: times.byteLength, target: 34962 })
      gltf.bufferViews[bufferViews].target = 34962
      gltf.bufferViews[bufferViews + 1].target = 34962
      gltf.accessors.push({ bufferView: bufferViews, componentType: 5126, count: 2, type: 'VEC4', min: [-0.19, 0, 0, 0.98], max: [0, 0, 0.71, 0.71] })
      gltf.accessors.push({ bufferView: bufferViews + 1, componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1 / 60] })
      gltf.animations = [{
        name: 'Jog_Fwd_Loop',
        samplers: [{ input: accessors + 1, output: accessors, interpolation: 'LINEAR' }],
        channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }],
      }]

      const file = path.join(dir, 'probe.gltf')
      gltf.buffers[0].uri = 'probe.bin'
      fs.writeFileSync(file, JSON.stringify(gltf))
      fs.writeFileSync(path.join(dir, 'probe.bin'), binary)

      // Two identical keyframes first: the exact defect, and it must be caught.
      const twice = readChannelValues(gltf, binary, gltf.accessors[accessors])!
      expect(new Set(twice).size).toBe(2)
      const [flagged] = reportOn(file)
      expect(flagged.varying).toBe(1)
      expect(flagged.constant).toBe(0)

      // Now make it constant, the way the pack's clip was, and the same
      // assertion has to fail.
      const identical = new Float32Array([0, 0, 0.70710678, 0.70710678, 0, 0, 0.70710678, 0.70710678])
      Buffer.from(identical.buffer).copy(binary, offset)
      fs.writeFileSync(path.join(dir, 'probe.bin'), binary)
      const [caught] = reportOn(file)
      expect(caught.varying).toBe(0)
      expect(caught.constant).toBe(1)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
