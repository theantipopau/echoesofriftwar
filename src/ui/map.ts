import type { Point, Terrain } from '../world/terrain'

export function arrow(context: CanvasRenderingContext2D, x: number, y: number, yaw: number): void {
  context.save()
  context.translate(x, y)
  context.rotate(Math.PI - yaw)
  context.beginPath()
  context.moveTo(0, -8)
  context.lineTo(5.5, 6)
  context.lineTo(0, 3)
  context.lineTo(-5.5, 6)
  context.closePath()
  context.fillStyle = '#fff6df'
  context.strokeStyle = '#2a1a0c'
  context.lineWidth = 1.5
  context.fill()
  context.stroke()
  context.restore()
}

/** One pixel per metre, shaded from the same data the ground is built from. */
export function drawMap(terrain: Terrain, buildings: Point[]): HTMLCanvasElement {
  const { bounds } = terrain.layout
  const canvas = document.createElement('canvas')
  canvas.width = bounds.maxX - bounds.minX
  canvas.height = bounds.maxZ - bounds.minZ
  const context = canvas.getContext('2d')!
  const image = context.createImageData(canvas.width, canvas.height)
  const pixels = new Uint32Array(image.data.buffer)
  const step = 2
  const color = [0, 0, 0]
  const blend = (r: number, g: number, b: number, share: number) => {
    if (share <= 0) return
    const t = Math.min(1, share)
    color[0] += (r - color[0]) * t
    color[1] += (g - color[1]) * t
    color[2] += (b - color[2]) * t
  }
  for (let pz = 0; pz < canvas.height; pz += step) {
    for (let px = 0; px < canvas.width; px += step) {
      const [x, z] = [bounds.minX + px, bounds.minZ + pz]
      const height = terrain.height(x, z)
      const water = terrain.waterLevel(x, z)
      ;[color[0], color[1], color[2]] = [124, 132, 74]
      if (water > height) {
        const deep = Math.min(1, (water - height) / 6)
        ;[color[0], color[1], color[2]] = [84 - deep * 40, 122 - deep * 44, 128 - deep * 30]
      } else {
        const mix = terrain.coverAt(x, z)
        blend(128, 100, 92, mix.heath * 0.8)
        blend(96, 106, 62, mix.marsh * 0.8)
        blend(70, 64, 66, mix.ash * 0.9)
        blend(186, 158, 82, mix.field)
        blend(200, 164, 84, mix.steppe * 0.9)
        blend(62, 82, 46, mix.forest * 0.9)
        blend(196, 178, 128, mix.sand)
        blend(126, 118, 104, mix.rock)
        blend(176, 146, 102, mix.dirt)
        blend(224, 226, 224, mix.snow)
        const light = 1 + (terrain.height(x - 2, z - 2) - terrain.height(x + 2, z + 2)) * -0.07
        for (let i = 0; i < 3; i++) color[i] = Math.min(255, color[i] * Math.min(1.35, Math.max(0.6, light)))
      }
      const packed = (255 << 24) | (Math.round(color[2]) << 16) | (Math.round(color[1]) << 8) | Math.round(color[0])
      for (let dz = 0; dz < step; dz++) pixels.fill(packed, (pz + dz) * canvas.width + px, (pz + dz) * canvas.width + px + step)
    }
  }
  context.putImageData(image, 0, 0)
  context.fillStyle = '#4a2f1e'
  for (const [x, z] of buildings) context.fillRect(x - bounds.minX - 3, z - bounds.minZ - 3, 6, 6)
  return canvas
}
