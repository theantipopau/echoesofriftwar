/**
 * Decode a PNG from disk and check it is the image it claims to be.
 *
 * A browser reports success when it POSTs a contact sheet, and a receiver
 * reports success when it writes bytes. Neither is evidence that the file on
 * disk is a valid PNG of the right dimensions, so this reads the bytes back
 * independently: every chunk's CRC, the inflated image data, and the exact raw
 * size a WxH RGBA image must have. A truncated or half-written artifact fails
 * here rather than in a reader.
 *
 *   node scripts/verify-png.mjs proof/goblin-walk-render-proof.png
 */

import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** CRC-32 over a chunk's type and data, which is what the PNG spec checks. */
const CRC_TABLE = (() => {
  const table = new Int32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (let index = 0; index < buffer.length; index += 1) {
    c = CRC_TABLE[(c ^ buffer[index]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/verify-png.mjs <file.png>')
  process.exit(2)
}

const bytes = readFileSync(file)
const problems = []

if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
  problems.push('does not start with the PNG signature')
}

let offset = 8
let header = null
let idat = Buffer.alloc(0)
let chunks = 0
let badCrcs = 0

while (offset + 8 <= bytes.length) {
  const length = bytes.readUInt32BE(offset)
  const type = bytes.toString('ascii', offset + 4, offset + 8)
  const dataStart = offset + 8
  const dataEnd = dataStart + length
  if (dataEnd + 4 > bytes.length) {
    problems.push(`chunk ${type} claims ${length} bytes but the file ends first`)
    break
  }
  const data = bytes.subarray(dataStart, dataEnd)
  const declared = bytes.readUInt32BE(dataEnd)
  const actual = crc32(bytes.subarray(offset + 4, dataEnd))
  if (declared !== actual) {
    badCrcs += 1
    problems.push(`chunk ${type} CRC ${declared.toString(16)} != ${actual.toString(16)}`)
  }
  chunks += 1
  if (type === 'IHDR') {
    header = {
      width: data.readUInt32BE(0),
      height: data.readUInt32BE(4),
      bitDepth: data[8],
      colourType: data[9],
      compression: data[10],
      filter: data[11],
      interlace: data[12],
    }
  } else if (type === 'IDAT') {
    idat = Buffer.concat([idat, data])
  } else if (type === 'IEND') {
    break
  }
  offset = dataEnd + 4
}

let raw = null
if (idat.length > 0) {
  try {
    raw = inflateSync(idat)
  } catch (error) {
    problems.push(`IDAT did not inflate: ${error.message}`)
  }
}

if (header) {
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colourType]
  if (!channels) {
    problems.push(`unknown colour type ${header.colourType}`)
  } else if (raw) {
    // Every scanline is prefixed with its filter byte.
    const expected = header.height * (1 + header.width * channels * (header.bitDepth / 8))
    if (raw.length !== expected) {
      problems.push(`inflated to ${raw.length} bytes, expected ${expected} for ${header.width}x${header.height}`)
    }
  }
}

const report = {
  file,
  bytes: bytes.length,
  chunks,
  badCrcs,
  header,
  idatBytes: idat.length,
  inflatedBytes: raw ? raw.length : null,
  problems,
  ok: problems.length === 0 && bytes.length > 0,
}

console.log(JSON.stringify(report, null, 2))
process.exit(report.ok ? 0 : 1)
