import * as THREE from 'three'
import { addDetail } from '../render/detail'
import { frameUniforms } from '../render/shaders'
import type { Look } from '../world/layout'

const WARDROBE = /^(hair|beard|hat|kit|held|off|ears)_/
/** Tops that hide the shirt. The body under one takes its colour, so a stretched shoulder never shows through. */
const TOPS = ['Tabard', 'Plates', 'Robe', 'Ringcoat', 'Gambeson', 'Jerkin', 'Tunic'] as const
const SLEEVED = ['kit_tunic', 'kit_wayfarer', 'kit_robe', 'kit_gambeson', 'kit_ringcoat', 'kit_mail', 'kit_plates']
const HIDES_HAIR = /hat_(hood|veil|coif|kettle|mail|helm|nasal)/

const SKIRTED = /^kit_(tunic|wayfarer|robe|gambeson|ringcoat|mail|plates|jerkin|tabard|skirt)$/
/** Change a material's vertex shader after `addDetail` has had its turn. */
function alter(material: THREE.MeshStandardMaterial, name: string, patch: (shader: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    patch(shader)
  }
  material.customProgramCacheKey = () => `${name}:${key}`
}

/** From where cloth hangs free to its hem, in metres above the ground, and how much its front is held back by the legs. */
const HANGS: Record<string, [from: number, to: number, front: number]> = {
  Cloak: [1.38, 0.30, 1], Robe: [0.95, 0.10, 0.12], Skirt: [0.95, 0.10, 0.12], Tabard: [0.95, 0.40, 0.2], Tunic: [0.95, 0.50, 0.1], Gambeson: [0.92, 0.50, 0.1], Ringcoat: [0.92, 0.42, 0.1],
}
/** Swing the free end of a garment by `sway`: x, y, z of the hem, and how hard it ripples. */
function hang(material: THREE.MeshStandardMaterial, [from, to, front]: [number, number, number], sway: { value: THREE.Vector4 }): void {
  alter(material, `hang${from}:${to}:${front}`, (shader) => {
    shader.uniforms.uTime = frameUniforms.uTime
    shader.uniforms.uSway = sway
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec4 uSway;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        float loose = clamp((${from.toFixed(2)} - position.y) / ${(from - to).toFixed(2)}, 0.0, 1.0); loose *= loose;
        // Cloth may blow away from the body, but not through it.
        float held = mix(1.0, ${front.toFixed(2)}, smoothstep(-0.02, 0.08, position.z));
        vec3 blown = vec3(uSway.x, uSway.y, min(uSway.z, 0.05)) * held;
        float ripple = sin(uTime * 6.3 + position.y * 9.0 + position.x * 7.0) + 0.5 * sin(uTime * 9.7 - position.y * 14.0 + position.x * 13.0);
        transformed += (blown + vec3(0.25, 0.0, -1.0) * (ripple + 1.0) * uSway.w * held) * loose;`)
  })
}

/** Draw the thighs as if 9 cm further off, so a raised one stays behind the cloth over it. */
function sinkThighs(material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const legs = material.clone()
  addDetail(legs, true) // a clone forgets it
  alter(legs, 'sunk', (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 sunk = projectionMatrix * vec4(mvPosition.xy, mvPosition.z - 0.09 * smoothstep(0.42, 0.55, position.y), 1.0);
      gl_Position.z = sunk.z / sunk.w * gl_Position.w;`)
  })
  return legs
}

/** Draw an apron as if 4 cm nearer, and 16 cm over a full skirt, so the cloth it is tied over never shows through it. */
function overlay(material: THREE.MeshStandardMaterial): void {
  alter(material, 'over', (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 over = projectionMatrix * vec4(mvPosition.xy, mvPosition.z + mix(0.16, 0.04, smoothstep(0.75, 0.95, position.y)), 1.0);
      gl_Position.z = over.z / over.w * gl_Position.w;`)
  })
}

/** Take off everything a look does not wear, and dye the rest. Materials must already be the body's own.
 * Answers with what makes its loose cloth swing. */
export function dress(body: THREE.Object3D, look: Look): { value: THREE.Vector4 } | null {
  const sway = { value: new THREE.Vector4() }
  let loose = false
  const wear = new Set(look.wear)
  const hooded = look.wear.some((part) => HIDES_HAIR.test(part))
  const unworn: THREE.Object3D[] = []
  body.traverse((node) => {
    if (!WARDROBE.test(node.name) || WARDROBE.test(node.parent?.name ?? '')) return
    if (!wear.has(node.name) || (hooded && node.name.startsWith('hair_'))) unworn.push(node)
  })
  // A garment with its own sleeves replaces the shirt, which would otherwise show through at the elbow.
  const covered = SLEEVED.some((part) => wear.has(part))
  body.traverse((node) => {
    if (covered && /^body_(body|sleeves)$/.test(node.name)) unworn.push(node)
  })
  unworn.forEach((node) => node.removeFromParent())

  const skirted = look.wear.some((part) => SKIRTED.test(part))
  const colors: Record<string, string> = { ...look.colors, Skin: look.skin, Hair: look.hair }
  const top = TOPS.find((name) => wear.has(`kit_${name.toLowerCase()}`))
  body.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const material = node.material as THREE.MeshStandardMaterial
    const kind = material.name.split('.')[0]
    if (kind === 'MI_Regular_Male' || (kind === 'Skin' && /body_arms/.test(`${node.name} ${node.parent?.name}`))) {
      // Plain skin, as the face is: the hands' own picture is far too red beside it.
      material.map = null
      material.color.set(wear.has('kit_gloves') ? colors.Glove ?? '#5a4230' : look.skin).multiplyScalar(0.92)
    } else if (colors[kind]) material.color.set(colors[kind])
    if ((kind === 'Tabard' || kind === 'Shield') && look.emblem) {
      material.map = emblemTexture(kind, colors[kind] ?? '#7a6a58', look.colors?.Emblem ?? '#e8dcc0', look.emblem)
      material.color.set(0xffffff)
      material.needsUpdate = true
    }
    if (look.glow && /^held_/.test(`${node.name.startsWith('held_') ? node.name : node.parent?.name}`) && (/Steel|Iron/.test(kind) || (kind === 'Wood' && wear.has('held_staff')))) {
      material.emissive.set(look.glow)
      material.emissiveIntensity = kind === 'Wood' ? 0.12 : 0.4
      material.userData.glow = true
    }
    if (kind === 'Apron') overlay(material)
    if (HANGS[kind]) {
      hang(material, HANGS[kind], sway)
      loose = true
      // Its shadow is cast from where it hangs at rest, which would speckle it as it swings.
      if (kind === 'Cloak') node.receiveShadow = false
    }
    if (skirted && /body_legs/.test(`${node.name} ${node.parent?.name}`)) {
      node.material = sinkThighs(material)
    }
    if (top && /body_body/.test(`${node.name} ${node.parent?.name}`)) {
      material.map = null
      material.color.set(colors[top] ?? '#6b5a44')
    }
  })
  return loose ? sway : null
}

type Draw = (context: CanvasRenderingContext2D) => void
/** Plain painted devices of our own, drawn in a box from -1 to 1. */
const DEVICES: Record<string, Draw> = {
  plain: () => {},
  halves: (c) => c.fillRect(0, -4, 4, 8),
  band: (c) => { c.rotate(-0.7); c.fillRect(-4, -0.32, 8, 0.64) },
  bars: (c) => [-0.75, 0, 0.75].forEach((y) => c.fillRect(-4, y - 0.17, 8, 0.34)),
  chevron: (c) => { polygon(c, [[-1.1, 0.7], [0, -0.5], [1.1, 0.7], [1.1, 0.15], [0, -1.05], [-1.1, 0.15]]) },
  gate: (c) => { [-0.62, 0, 0.62].forEach((x) => c.fillRect(x - 0.11, -0.8, 0.22, 1.6)); [-0.55, 0.45].forEach((y) => c.fillRect(-0.95, y, 1.9, 0.2)) },
  sun: (c) => {
    disc(c, 0, 0, 0.45)
    for (let i = 0; i < 9; i++) { c.save(); c.rotate((i / 9) * Math.PI * 2); polygon(c, [[-0.13, -0.55], [0.13, -0.55], [0, -1]]); c.restore() }
  },
  leaf: (c) => {
    c.beginPath(); c.moveTo(0, -1); c.quadraticCurveTo(1, -0.2, 0, 0.7); c.quadraticCurveTo(-1, -0.2, 0, -1); c.fill()
    c.fillRect(-0.05, 0.6, 0.1, 0.4)
  },
  wave: (c) => {
    c.lineWidth = 0.2; c.strokeStyle = c.fillStyle
    for (const y of [-0.5, 0, 0.5]) { c.beginPath(); for (let x = -1; x <= 1.01; x += 0.05) c.lineTo(x, y + Math.sin(x * 7) * 0.13); c.stroke() }
  },
  hare: (c) => {
    c.beginPath(); c.ellipse(0.1, 0.25, 0.62, 0.36, 0.1, 0, 7); c.fill()
    disc(c, -0.55, -0.12, 0.24); disc(c, 0.75, 0.15, 0.13)
    for (const x of [-0.5, -0.3]) { c.beginPath(); c.ellipse(x, -0.6, 0.08, 0.38, 0.2, 0, 7); c.fill() }
    c.fillRect(-0.4, 0.45, 0.13, 0.42); c.fillRect(0.35, 0.45, 0.13, 0.42)
  },
}
export const EMBLEMS = Object.keys(DEVICES)

function polygon(c: CanvasRenderingContext2D, points: Array<[number, number]>): void {
  c.beginPath()
  points.forEach(([x, y]) => c.lineTo(x, y))
  c.fill()
}
function disc(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
}

const painted = new Map<string, THREE.CanvasTexture>()
function emblemTexture(kind: 'Tabard' | 'Shield', field: string, ink: string, emblem: string): THREE.Texture {
  const key = [kind, field, ink, emblem].join()
  const known = painted.get(key)
  if (known) return known
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = field
  context.fillRect(0, 0, 256, 256)
  context.fillStyle = ink
  // The tabard is painted across the chest, the shield over its whole face.
  const [y, size] = kind === 'Tabard' ? [84, 40] : [128, 74]
  context.translate(128, y)
  context.scale(kind === 'Tabard' ? size * 1.9 : size, size)
  DEVICES[emblem]?.(context)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  painted.set(key, texture)
  return texture
}
