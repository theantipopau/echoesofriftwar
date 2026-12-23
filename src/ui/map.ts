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
  const step = 2
  for (let pz = 0; pz < canvas.height; pz += step) {
    for (let px = 0; px < canvas.width; px += step) {
      const [x, z] = [bounds.minX + px, bounds.minZ + pz]
      const height = terrain.height(x, z)
      const water = terrain.waterLevel(x, z)
      let color = [124, 132, 74]
      if (water > height) {
        const deep = Math.min(1, (water - height) / 6)
        color = [84 - deep * 40, 122 - deep * 44, 128 - deep * 30]
      } else {
        const mix = terrain.coverAt(x, z)
        const blend = (to: number[], t: number) => (color = color.map((value, i) => value + (to[i] - value) * Math.min(1, t)))
        blend([128, 100, 92], mix.heath * 0.8)
        blend([96, 106, 62], mix.marsh * 0.8)
        blend([70, 64, 66], mix.ash * 0.9)
        blend([186, 158, 82], mix.field)
        blend([200, 164, 84], mix.steppe * 0.9)
        blend([62, 82, 46], mix.forest * 0.9)
        blend([196, 178, 128], mix.sand)
        blend([126, 118, 104], mix.rock)
        blend([176, 146, 102], mix.dirt)
        blend([224, 226, 224], mix.snow)
        const light = 1 + (terrain.height(x - 2, z - 2) - terrain.height(x + 2, z + 2)) * -0.07
        color = color.map((value) => value * Math.min(1.35, Math.max(0.6, light)))
      }
      for (let dz = 0; dz < step; dz++) for (let dx = 0; dx < step; dx++) image.data.set([...color, 255], ((pz + dz) * canvas.width + px + dx) * 4)
    }
  }
  context.putImageData(image, 0, 0)
  context.fillStyle = '#4a2f1e'
  for (const [x, z] of buildings) context.fillRect(x - bounds.minX - 3, z - bounds.minZ - 3, 6, 6)
  return canvas
}
