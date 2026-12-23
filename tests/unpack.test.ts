import { expect, it } from 'vitest'
import { gzipSync } from 'node:zlib'
import { unpack } from '../src/render/unpack'

it('gives back the same file, packed or not', async () => {
  const plain = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 9, 9, 9, 9])
  expect(new Uint8Array(await unpack(plain.slice().buffer))).toEqual(plain)
  expect(new Uint8Array(await unpack(new Uint8Array(gzipSync(plain)).buffer))).toEqual(plain)
})
