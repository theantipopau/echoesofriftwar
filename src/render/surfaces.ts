import * as THREE from 'three'

/** Layers of the ground pictures, in the order the ground shader counts them. */
const GROUND = ['grass', 'meadow', 'litter', 'mud', 'dirt', 'sand', 'rock', 'snow']
const WALLS = ['bark', 'pinebark', 'thatch', 'slates', 'stone', 'plaster', 'planks', 'tiles', 'linen', 'leather']

/** Which photograph a material wears over its own texture coordinates. */
const WORN: Record<string, string> = {
  MI_UnevenBrick: 'stone', MI_Brick: 'slates', MI_Plaster: 'plaster', MI_RoundTiles: 'tiles',
  Planks: 'planks', Thatch: 'thatch', Rock: 'rock', Bark: 'bark', DeadBark: 'bark',
}

/** Light and hue where the photograph needs it, and how much of it covers one unit of our coordinates. */
const TOUCH: Record<string, { tint: [number, number, number]; repeat?: number }> = {
  stone: { tint: [1.75, 1.68, 1.55], repeat: 0.62 },
  slates: { tint: [1.35, 1.3, 1.2], repeat: 0.8 },
  thatch: { tint: [3.4, 2.6, 1.6], repeat: 0.8 },
  planks: { tint: [1.5, 1.4, 1.3] },
  rock: { tint: [1.7, 1.66, 1.58] },
  bark: { tint: [1.5, 1.4, 1.3] },
  pinebark: { tint: [1.6, 1.5, 1.4] },
}

interface Surface { color: THREE.Texture; normal: THREE.Texture }
const surfaces = new Map<string, Surface>()

/** Filled by `loadSurfaces`, and shared by every shader that reads them. */
export const surfaceUniforms = {
  uShot: { value: null as THREE.DataArrayTexture | null },
  uTilt: { value: null as THREE.DataArrayTexture | null },
  uLinen: { value: null as THREE.Texture | null },
  uLeather: { value: null as THREE.Texture | null },
  uPlanks: { value: null as THREE.Texture | null },
}

async function picture(name: string, size?: number): Promise<ImageBitmap> {
  const path = `surfaces/${name}.webp`
  const response = await fetch(`${import.meta.env.BASE_URL}assets/${path}`)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(size && { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }) })
}

function finish<T extends THREE.Texture>(texture: T, color: boolean): T {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  texture.anisotropy = 8
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}

function layers(pictures: ImageBitmap[], color: boolean): THREE.DataArrayTexture {
  const size = pictures[0].width
  const data = new Uint8Array(size * size * 4 * pictures.length)
  const canvas = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!
  pictures.forEach((image, i) => {
    canvas.drawImage(image, 0, 0)
    data.set(canvas.getImageData(0, 0, size, size).data, size * size * 4 * i)
    image.close()
  })
  const texture = finish(new THREE.DataArrayTexture(data, size, size, pictures.length), color)
  // The graphics card has its own copy now; ours is up to 134 MB.
  texture.onUpdate = () => { (texture.image as { data: Uint8Array | null }).data = null }
  return texture
}

/** Load every photographed surface. `small` halves them, for machines with little graphics memory. */
export async function loadSurfaces(small: boolean): Promise<void> {
  const [shots, tilts, , rock] = await Promise.all([
    Promise.all(GROUND.map((name) => picture(name, small ? 1024 : 2048))),
    Promise.all(GROUND.map((name) => picture(`${name}_n`, small ? 512 : 1024))),
    Promise.all(WALLS.map(async (name) => {
      const [color, normal] = await Promise.all([picture(name, small ? 512 : undefined), picture(`${name}_n`, small ? 512 : undefined)])
      surfaces.set(name, { color: finish(new THREE.Texture(color), true), normal: finish(new THREE.Texture(normal), false) })
    })),
    Promise.all([picture('rock', 1024), picture('rock_n', small ? 512 : 1024)]),
  ])
  surfaces.set('rock', { color: finish(new THREE.Texture(rock[0]), true), normal: finish(new THREE.Texture(rock[1]), false) })
  for (const [name, { repeat }] of Object.entries(TOUCH)) if (repeat) for (const texture of Object.values(surfaces.get(name)!)) texture.repeat.set(repeat, repeat)
  // Boards run up the picture in our models and across it in the photograph.
  const planks = surfaces.get('planks')!
  planks.color.rotation = planks.normal.rotation = Math.PI / 2
  surfaceUniforms.uShot.value = layers(shots, true)
  surfaceUniforms.uTilt.value = layers(tilts, false)
  surfaceUniforms.uLinen.value = surfaces.get('linen')!.color
  surfaceUniforms.uLeather.value = surfaces.get('leather')!.color
  surfaceUniforms.uPlanks.value = planks.color
}

/** Put the photograph of what it is made of on a building, rock or tree. */
export function wearSurface(material: THREE.MeshStandardMaterial, owner: string): void {
  const kind = material.name.split('.')[0]
  const name = kind === 'Bark' && owner.startsWith('pine') ? 'pinebark' : WORN[kind]
  const surface = surfaces.get(name)
  if (!surface) return
  material.map = surface.color
  material.normalMap = surface.normal
  material.normalScale.set(1, -1) // our models count texture rows downward
  material.roughnessMap = material.metalnessMap = material.aoMap = null
  material.color.setRGB(...(TOUCH[name]?.tint ?? [1, 1, 1]))
  material.metalness = 0
  material.roughness = 0.95
}
