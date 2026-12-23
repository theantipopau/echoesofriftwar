/** A file as it was before the build shrank it. Told by its first two bytes, as some servers unpack it on the way and some do not. */
export async function unpack(data: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(data, 0, Math.min(2, data.byteLength))
  if (first !== 0x1f || second !== 0x8b) return data
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
