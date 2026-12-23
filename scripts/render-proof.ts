/**
 * Offscreen pixel proof that a goblin's silhouette changes while it walks.
 *
 * Every other measurement of the animation feature reads back transforms,
 * quaternions or skinning matrices. This one reads back *pixels*, because a
 * deforming character and a frozen one differ in no number those APIs expose
 * that a reader cannot compute for themselves. It is what caught the previous
 * version of this feature being inert: the outfits carried a clip whose 195
 * channels all held the same value, and every transform-space measurement agreed
 * the character was animating while frame 0 and frame 24 differed by one pixel.
 *
 * Method. The character is drawn into a `RenderTargetTexture` with a magenta
 * clear colour and an unlit white material, so every pixel that is not magenta
 * is the character and nothing else. The readback is a binary mask, so "did it
 * move" is a pixel count and "what moved" is a bounding box.
 *
 * The controls are what make the claim falsifiable rather than decorative:
 *
 *  1. **Idle is stable.** Two idle samples separated by real render passes must
 *     be identical. If the render path jitters, this fails and every other panel
 *     means nothing.
 *  2. **The empty render list comes back as the clear colour.** The scene holds
 *     some two and a half thousand meshes -- the region's other creatures, the
 *     buildings, the ground -- and none of them may appear. Checking *uniformity*
 *     rather than the specific colour is what once let a black, never-rendered
 *     target satisfy this control while every panel measured an all-black frame.
 *  3. **Shifting the camera shifts the silhouette.** The pixels are live geometry
 *     in this pass, not a stale buffer.
 *  4. **Two writes, one at each end of the causal chain.** Moving the whole
 *     instance must move the pixels, and writing a single rig joint -- the
 *     `rotationQuaternion` CharacterAnimator writes, carried to the vertices by
 *     the loader's own `Bone.linkTransformNode` -- must move them too. If both
 *     move, a walk panel that does not change is the animation and not this
 *     harness.
 *
 * Two things in the harness matter if you touch it. `scene.render()` runs before
 * every target read, because a skinned mesh is deformed from a bone matrix
 * texture that `Scene._activeMesh` refreshes and `RenderTargetTexture.render()`
 * does not -- and hand-calling `skeleton.prepare()` instead is worse than
 * useless, because the number it reports is the number the harness chose to
 * write. And the joint-write control does not call `animator.update` before
 * reading, because the animator rewrites every joint on every update and would
 * swallow the write before the target is drawn.
 *
 * It runs against the production registry, glTF loader, animator and WebGL
 * engine, on a caller-supplied scene, because the registry's template cache
 * belongs to one scene and a second scene would silently instantiate the wrong
 * one.
 *
 * Dev-only and lazily imported: nothing under `src/` references this file, so
 * `vite build` does not bundle it. Run it in a browser tab on the dev server:
 *
 *   const { runGoblinRenderProof } = await import('/scripts/render-proof.ts')
 *   const proof = await runGoblinRenderProof(scene)
 *   proof.image.dataUrl   // contact sheet -- save it and look at it
 *   proof.metrics         // the numbers behind the panels
 *
 * One goblin import costs seconds in a scene this size, which is why the setup
 * is exposed separately. A tool with a short execution budget can split it:
 *
 *   const mod = await import('/scripts/render-proof.ts')
 *   const character = await mod.prepareProofCharacter(scene)   // the slow part
 *   const proof = await mod.runGoblinRenderProof(scene, { character })
 *
 * To measure the goblin the *game* spawned rather than a second one built here,
 * wrap the live entity instead. Same run, same offscreen route, same controls --
 * the only differences are that the subject keeps its own materials and that
 * nothing is disposed afterwards, because it is not ours:
 *
 *   const entity = window.rift.entity('goblin_0')
 *   const character = mod.liveGoblinProofCharacter(entity, 'goblin_0')
 *   const proof = await mod.runGoblinRenderProof(scene, { character })
 *
 * Everything the run creates is disposed before it returns, including a
 * character the caller supplied.
 */

import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Scene } from '@babylonjs/core/scene'
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { Material } from '@babylonjs/core/Materials/material'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
// Side-effect import the app also relies on: without the glTF registration this
// import is a no-op.
import '@babylonjs/loaders/glTF'
import { CharacterAnimator } from '../src/systems/visual/characterAnimator'
import { createCharacterModelInstance, type CharacterModelSpec } from '../src/systems/visual/characterModelRegistry'
import { ENEMY_MODEL_BY_TYPE } from '../src/systems/visual/characterModelMappings'

/** Magenta: no part of any outfit is this colour, so it is unambiguous. */
const BACKGROUND = new Color4(1, 0, 1, 1)

const PANEL = 160
/** `update()` calls needed to settle the pose into a steady stride. */
const SETTLE_STEPS = 30
/**
 * `update()` calls between walk samples.
 *
 * The stride is advanced by distance travelled, not by a clock, so a sample is
 * a fixed *phase* step: at 3.2 units/s and 1/60s a frame, 24 calls move the
 * phase 1.6 rad, which is a quarter of the 2pi leg cycle. Five samples therefore
 * cover a bit more than one whole stride.
 */
const POSE_STEPS = 24
/** Render passes separating the two idle samples. */
const IDLE_PASSES = 12
const WALK_SPEED = 3.2
const ATTACK_SECONDS = 0.8
const SHEET_BACKGROUND = '#101014'
const SILHOUETTE = '#f2f2f2'
const CHANGED = '#ff3d7f'
const LABEL = '#9aa0a6'
const LABEL_STRONG = '#ffffff'

/** A loaded goblin, bound and posed, ready to be captured. */
export interface ProofCharacter {
  root: TransformNode
  meshes: AbstractMesh[]
  animator: CharacterAnimator
  /** Every rig joint of this instance, by name. */
  joints: Map<string, TransformNode>
  /**
   * The flat white silhouette material, when this subject may be restyled.
   *
   * Null for a live entity, whose real materials are left exactly as loaded: the
   * mask only asks which pixels are not the clear colour, so a proof does not
   * need to restyle its subject, and restyling the goblin the game is animating
   * would be a change to the running game made by a measuring tool.
   */
  material: Material | null
  /** What was actually measured, carried into the metrics so it cannot be misread. */
  subject: string
  dispose: () => void
}

export interface MaskStats {
  /** Pixels that are not the background. */
  pixels: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  centroidX: number
  centroidY: number
}

export interface RenderProofResult {
  image: { width: number; height: number; dataUrl: string }
  metrics: {
    panelSize: number
    background: string
    mechanism: string
    /** The exact object these pixels came from. */
    subject: string
    /** Whether the run restyled its subject, which changes what a panel means. */
    rendering: string
    walk: {
      updateStepsBetweenSamples: number
      samples: Array<{ pixels: number; centroidX: number; centroidY: number; hipSwing: number; boneSpread: number }>
      adjacentDifferingPixels: number[]
      firstToLastDifferingPixels: number
      changedBounds: MaskStats | null
    }
    attack: {
      seconds: number
      armSwing: number[]
      legSwing: number[]
      differingPixels: number
    }
    idleControl: { renderPassesBetween: number; differingPixels: number; identical: boolean; pixelsPerSample: number[] }
    emptyRenderList: { distinctColours: number; observed: string; isTheClearColour: boolean; sceneMeshesExcluded: number }
    controls: {
      moveInstanceDifferingPixels: number
      writeJointDifferingPixels: number
      writeJointChangedBounds: MaskStats | null
      jointWritten: string | null
      note: string
    }
    timingsMs: Record<string, number>
  }
}

interface Mask {
  width: number
  height: number
  /** One byte per pixel: 1 where the character is. */
  bits: Uint8Array
  stats: MaskStats
}

interface Panel {
  canvas: HTMLCanvasElement
  label: string
  detail?: string
  strong?: boolean
}

const WALK_FRAME_SECONDS = 1 / 60

function readMask(buffer: Uint8Array, width: number, height: number): Mask {
  const bits = new Uint8Array(width * height)
  let pixels = 0
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let sumX = 0
  let sumY = 0
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      // Anything that is not the clear colour is the character.
      const isCharacter = buffer[offset] !== 255 || buffer[offset + 1] !== 0 || buffer[offset + 2] !== 255
      if (!isCharacter) continue
      bits[y * width + x] = 1
      pixels += 1
      sumX += x
      sumY += y
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
  return {
    width,
    height,
    bits,
    stats: {
      pixels,
      minX: pixels ? minX : 0,
      minY: pixels ? minY : 0,
      maxX: pixels ? maxX : 0,
      maxY: pixels ? maxY : 0,
      centroidX: pixels ? sumX / pixels : 0,
      centroidY: pixels ? sumY / pixels : 0,
    },
  }
}

function diffOf(a: Mask, b: Mask): Mask {
  const bits = new Uint8Array(a.width * a.height)
  let pixels = 0
  let minX = a.width
  let minY = a.height
  let maxX = -1
  let maxY = -1
  let sumX = 0
  let sumY = 0
  for (let index = 0; index < bits.length; index += 1) {
    if (a.bits[index] === b.bits[index]) continue
    bits[index] = 1
    pixels += 1
    const x = index % a.width
    const y = (index - x) / a.width
    sumX += x
    sumY += y
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return {
    width: a.width,
    height: a.height,
    bits,
    stats: {
      pixels,
      minX: pixels ? minX : 0,
      minY: pixels ? minY : 0,
      maxX: pixels ? maxX : 0,
      maxY: pixels ? maxY : 0,
      centroidX: pixels ? sumX / pixels : 0,
      centroidY: pixels ? sumY / pixels : 0,
    },
  }
}

function flattenToSilhouette(scene: Scene, meshes: AbstractMesh[]): Material {
  const mask = new StandardMaterial('proof_silhouette', scene)
  mask.disableLighting = true
  mask.diffuseColor = Color3.Black()
  mask.ambientColor = Color3.Black()
  mask.specularColor = Color3.Black()
  mask.emissiveColor = new Color3(1, 1, 1)
  mask.alpha = 1
  meshes.forEach((mesh) => {
    mesh.material = mask
  })
  return mask
}

function panelCanvas(mask: Mask, highlight?: Mask): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = mask.width
  canvas.height = mask.height
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('2d canvas context unavailable')
  }
  const image = context.createImageData(mask.width, mask.height)
  const rgb = (hex: string): [number, number, number] => [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ]
  const silhouette = rgb(SILHOUETTE)
  const changed = rgb(CHANGED)
  for (let index = 0; index < mask.bits.length; index += 1) {
    const lit = highlight?.bits[index] === 1
    const on = mask.bits[index] === 1
    const colour = lit ? changed : on ? silhouette : [0, 0, 0] as [number, number, number]
    const target = index * 4
    image.data[target] = colour[0]
    image.data[target + 1] = colour[1]
    image.data[target + 2] = colour[2]
    image.data[target + 3] = 255
  }
  context.putImageData(image, 0, 0)
  return canvas
}

function flatCanvas(colour: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = PANEL
  canvas.height = PANEL
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('2d canvas context unavailable')
  }
  context.fillStyle = colour
  context.fillRect(0, 0, PANEL, PANEL)
  return canvas
}

function composeSheet(panels: Panel[], columns: number): { width: number; height: number; dataUrl: string } {
  const gutter = 8
  const header = 20
  const cellWidth = PANEL + gutter
  const cellHeight = PANEL + header + gutter
  const rows = Math.ceil(panels.length / columns)
  const width = columns * cellWidth + gutter
  const height = rows * cellHeight + gutter + 22
  const sheet = document.createElement('canvas')
  sheet.width = width
  sheet.height = height
  const context = sheet.getContext('2d')
  if (!context) {
    throw new Error('2d canvas context unavailable')
  }
  context.fillStyle = SHEET_BACKGROUND
  context.fillRect(0, 0, width, height)
  context.fillStyle = LABEL_STRONG
  context.font = '13px monospace'
  context.fillText('goblin / synthesised chains - offscreen mask readback (white = character, pink = changed, black = background)', gutter, 16)
  panels.forEach((panel, index) => {
    const x = gutter + (index % columns) * cellWidth
    const y = 22 + gutter + Math.floor(index / columns) * cellHeight
    context.imageSmoothingEnabled = false
    context.drawImage(panel.canvas, x, y, PANEL, PANEL)
    context.fillStyle = panel.strong ? LABEL_STRONG : LABEL
    context.font = '10px monospace'
    context.fillText(panel.label, x, y + PANEL + 12)
    if (panel.detail) {
      context.fillText(panel.detail, x, y + PANEL + 22)
    }
  })
  return { width, height, dataUrl: sheet.toDataURL('image/png') }
}

function drawPasses(
  scene: Scene,
  frames: number,
  camera: FreeCamera,
  targets: RenderTargetTexture[] = [],
): void {
  // `scene.render()` first, and always, even when only a target is being read.
  // See the note at the top of this file: the bone matrix texture a skinned mesh
  // is deformed from is refreshed in the main pass and nowhere else.
  const previous = scene.activeCamera
  scene.activeCamera = camera
  try {
    for (let frame = 0; frame < frames; frame += 1) {
      scene.render()
      targets.forEach((target) => target.render())
    }
  } finally {
    scene.activeCamera = previous
  }
}

async function readTargets(targets: RenderTargetTexture[]): Promise<Uint8Array[]> {
  const buffers: Uint8Array[] = []
  for (const target of targets) {
    target.render()
    buffers.push(new Uint8Array(await target.readPixels()))
  }
  return buffers
}

function makeTarget(
  scene: Scene,
  name: string,
  meshes: AbstractMesh[],
  camera: FreeCamera,
  width: number,
  height: number,
): RenderTargetTexture {
  // Only the four arguments this needs. Naming the format, sampling mode and
  // depth buffer explicitly produces a target that reads back pure black --
  // every mask saturates, every diff is zero, and the whole proof passes while
  // measuring nothing. Babylon's own defaults are the ones wanted here.
  const target = new RenderTargetTexture(name, { width, height }, scene, false)
  target.renderList = meshes
  target.activeCamera = camera
  target.clearColor = BACKGROUND
  return target
}

/** Every rig joint of an instance, by name: descendants that are not geometry. */
function rigJoints(root: TransformNode): Map<string, TransformNode> {
  const geometry = new Set(root.getChildMeshes(false))
  const joints = new Map<string, TransformNode>()
  for (const node of root.getDescendants(false)) {
    if (node instanceof TransformNode && !geometry.has(node) && node.name && !joints.has(node.name)) {
      joints.set(node.name, node)
    }
  }
  return joints
}

type Quat = { x: number; y: number; z: number; w: number }

function quat(node: TransformNode): Quat | null {
  const q = node.rotationQuaternion
  return q ? { x: q.x, y: q.y, z: q.z, w: q.w } : null
}

/** Load a goblin through the production registry and bind the animator to it. */
export async function prepareProofCharacter(scene: Scene, spec?: CharacterModelSpec): Promise<ProofCharacter> {
  const modelSpec = spec ?? ENEMY_MODEL_BY_TYPE.goblin
  if (!modelSpec) {
    throw new Error('no goblin spec in ENEMY_MODEL_BY_TYPE')
  }
  const root = await createCharacterModelInstance(scene, modelSpec, 'proof_goblin')
  if (!root) {
    throw new Error('goblin instance failed to load')
  }
  // `__root__` is the glTF scene node: no geometry, and the registry filters it
  // everywhere it builds a template. Including it in a render list is harmless
  // but misleading about what was drawn.
  const meshes = root.getChildMeshes(false).filter((mesh) => mesh.name !== '__root__') as AbstractMesh[]
  const material = flattenToSilhouette(scene, meshes)
  const animator = CharacterAnimator.attach(root)
  if (!animator) {
    root.dispose()
    material.dispose()
    throw new Error('goblin has no joint the animator could name')
  }
  const joints = rigJoints(root)
  if (joints.size === 0) {
    root.dispose()
    material.dispose()
    throw new Error('goblin has no rig joints')
  }
  return {
    root,
    meshes,
    animator,
    joints,
    material,
    subject: `a goblin instance this script created through the registry (${modelSpec.folder}${modelSpec.file})`,
    dispose: () => {
      animator.dispose()
      material.dispose()
      root.dispose()
    },
  }
}

/**
 * The goblin the game itself spawned, wrapped so the existing run can measure
 * it.
 *
 * This is the difference between a proof of the animation and a proof of the
 * game's goblin. `prepareProofCharacter` builds a second character through the
 * registry, and that character is posed by the same code but is not the object
 * walking around the region -- it shares no skeleton, no joints and no animator
 * with the live one, so it cannot show that the *spawned* goblin deforms.
 *
 * Nothing here mutates the entity. Its materials, its parent, its position and
 * its animator are the ones the game loop is already using, and `dispose` is a
 * no-op on purpose: `CharacterAnimator.dispose` empties the chain list, and
 * calling that on the live goblin would leave the game with a goblin that
 * reports itself as animated and stands still. The only things added to the
 * scene are a camera and three render targets, all disposed by the run.
 *
 * The gait is driven by calling the live animator directly, exactly as the
 * synthetic run drives its own -- the stride is advanced through the same
 * `update` the game calls, on the entity's own instance. The goblin walks on the
 * spot, as the synthetic one does; it is not moved through the world, because
 * moving it would be the proof rearranging the scene it claims to observe.
 */
export function liveGoblinProofCharacter(
  entity: { root: TransformNode | null; animator: unknown },
  label: string,
): ProofCharacter {
  const root = entity.root
  if (!root) {
    throw new Error(`${label} has no model root, so there is nothing to measure`)
  }
  const animator = entity.animator as CharacterAnimator | null
  if (!animator || typeof animator.update !== 'function') {
    throw new Error(`${label} has no CharacterAnimator, so its joints are not being posed`)
  }
  const meshes = root.getChildMeshes(false).filter((mesh) => mesh.name !== '__root__') as AbstractMesh[]
  if (meshes.length === 0) {
    throw new Error(`${label} has no geometry`)
  }
  const joints = rigJoints(root)
  if (joints.size === 0) {
    throw new Error(`${label} has no rig joints`)
  }
  return {
    root,
    meshes,
    animator,
    joints,
    material: null,
    subject: `the live goblin the game spawned (${label}), its own meshes and its own animator`,
    dispose: () => {
      // Nothing. The entity belongs to the running game.
    },
  }
}

export async function runGoblinRenderProof(
  scene: Scene,
  options: {
    character?: ProofCharacter
    spec?: CharacterModelSpec
    width?: number
    height?: number
    /** Render passes before measuring; 2 is the known-good value. */
    warmupPasses?: number
  } = {},
): Promise<RenderProofResult> {
  const width = options.width ?? PANEL
  const height = options.height ?? PANEL
  const warmupPasses = options.warmupPasses ?? 2
  // Phase timings, because the cost here is dominated by the host scene's main
  // pass rather than by anything this script does, and guessing at that is how a
  // proof ends up timing out instead of reporting.
  const timings: Record<string, number> = {}
  let lastMark = performance.now()
  const mark = (label: string): void => {
    const now = performance.now()
    timings[label] = Math.round(now - lastMark)
    lastMark = now
  }

  const character = options.character ?? (await prepareProofCharacter(scene, options.spec))
  mark('load')
  const { root, meshes, animator, joints } = character

  try {
    // Frame the whole instance, so a limb cannot leave the picture unnoticed. The
    // extent is fitted to the bounding box rather than the bounding sphere: the
    // character is taller than it is deep, and a sphere fit leaves it small in
    // the middle of an empty frame.
    const bounds = root.getHierarchyBoundingVectors(true)
    const centre = bounds.min.add(bounds.max).scale(0.5)
    const extent = Math.max(bounds.max.x - bounds.min.x, bounds.max.y - bounds.min.y)
    const distance = extent / (2 * Math.tan(0.4))
    const camera = new FreeCamera('proof_camera', new Vector3(centre.x, centre.y, centre.z - distance), scene)
    camera.setTarget(centre)
    camera.minZ = 0.05
    // A second camera on the same character, moved sideways. If the silhouette
    // does not follow it, the pixels are a stale buffer rather than geometry.
    const shiftCamera = new FreeCamera('proof_camera_shifted', new Vector3(centre.x + 0.6, centre.y, centre.z - distance), scene)
    shiftCamera.setTarget(centre)
    shiftCamera.minZ = 0.05

    const target = makeTarget(scene, 'proof_target', meshes, camera, width, height)
    const shiftTarget = makeTarget(scene, 'proof_target_shifted', meshes, shiftCamera, width, height)
    const emptyTarget = makeTarget(scene, 'proof_target_empty', [], camera, width, height)

    const panels: Panel[] = []
    const maskOf = (buffer: Uint8Array) => readMask(buffer, width, height)
    const hip = joints.get('thigh_l') ?? joints.get('upperleg_fl') ?? [...joints.values()][0]
    const arm = joints.get('upperarm_l') ?? hip
    const skinned = meshes.find((mesh) => (mesh as { skeleton?: unknown }).skeleton) as
      | (AbstractMesh & { skeleton: { getTransformMatrices: (mesh: unknown) => Float32Array } })
      | undefined
    const hipBind = hip ? quat(hip) : null
    const armBind = arm ? quat(arm) : null
    const deviation = (node: TransformNode | undefined, bind: Quat | null): number => {
      if (!node || !bind) return 0
      const current = quat(node)
      return current ? Math.hypot(current.x - bind.x, current.y - bind.y, current.z - bind.z, current.w - bind.w) : 0
    }
    /** What the vertex shader is handed, flattened to one comparable number. */
    const boneSpread = (): number => {
      if (!skinned) return Number.NaN
      const matrices = skinned.skeleton.getTransformMatrices(skinned)
      let sum = 0
      for (let index = 0; index < matrices.length; index += 1) {
        sum += Math.abs(matrices[index]) * ((index % 16) + 1)
      }
      return +sum.toFixed(4)
    }

    drawPasses(scene, warmupPasses, camera, [target, shiftTarget, emptyTarget])
    mark('warmup')

    // Control 1: nothing is being posed, so the render path must be stable. If
    // this is not exactly zero, every other panel is measuring jitter.
    const [idleA] = await readTargets([target])
    const idleMaskA = maskOf(idleA)
    drawPasses(scene, IDLE_PASSES, camera, [target])
    const [idleB] = await readTargets([target])
    const idleMaskB = maskOf(idleB)
    const idleDiff = diffOf(idleMaskA, idleMaskB)
    panels.push({ canvas: panelCanvas(idleMaskA), label: 'IDLE sample A', detail: `${idleMaskA.stats.pixels} px`, strong: true })
    panels.push({
      canvas: panelCanvas(idleMaskB, idleDiff),
      label: `IDLE sample B (+${IDLE_PASSES} passes)`,
      detail: `${idleMaskB.stats.pixels} px, diff ${idleDiff.stats.pixels}`,
    })
    mark('idle')

    // The empty render list must come back as the clear colour, not merely as
    // some uniform colour. This scene holds a couple of thousand meshes; none of
    // them may appear.
    const [emptyBuffer] = await readTargets([emptyTarget])
    const distinctColours = new Set<number>()
    for (let offset = 0; offset < emptyBuffer.length; offset += 4) {
      distinctColours.add((emptyBuffer[offset] << 16) | (emptyBuffer[offset + 1] << 8) | emptyBuffer[offset + 2])
    }
    const observedBackground = [...distinctColours]
    const backgroundIsTheClearColour = observedBackground.length === 1
      && observedBackground[0] === ((BACKGROUND.r * 255) << 16 | (BACKGROUND.g * 255) << 8 | (BACKGROUND.b * 255))
    panels.push({
      canvas: flatCanvas(backgroundIsTheClearColour ? '#ff00ff' : '#000000'),
      label: 'EMPTY render list',
      detail: backgroundIsTheClearColour ? 'clear colour, as required' : `UNEXPECTED ${observedBackground.map((c) => c.toString(16))}`,
    })

    // Treatment: walking. Each sample is a fixed phase step along the stride, so
    // the five panels are a quarter cycle apart and cover more than one whole
    // leg cycle.
    const walkMasks: Mask[] = []
    const walkSamples: RenderProofResult['metrics']['walk']['samples'] = []
    for (let step = 0; step < 5; step += 1) {
      for (let frame = 0; frame < (step === 0 ? SETTLE_STEPS : POSE_STEPS); frame += 1) {
        animator.update(true, WALK_SPEED, WALK_FRAME_SECONDS)
      }
      // Two passes: the first settles the skeleton's world matrices for this
      // pose, the second draws the pose those matrices produce.
      drawPasses(scene, 2, camera, [target])
      const [buffer] = await readTargets([target])
      const mask = maskOf(buffer)
      walkSamples.push({
        pixels: mask.stats.pixels,
        centroidX: +mask.stats.centroidX.toFixed(2),
        centroidY: +mask.stats.centroidY.toFixed(2),
        hipSwing: +deviation(hip, hipBind).toFixed(5),
        boneSpread: boneSpread(),
      })
      walkMasks.push(mask)
      panels.push({
        canvas: panelCanvas(mask),
        label: `WALK step ${step}`,
        detail: `${mask.stats.pixels} px, hip ${deviation(hip, hipBind).toFixed(3)} rad`,
        strong: step === 0,
      })
    }
    mark('walk')

    const adjacent: number[] = []
    for (let index = 1; index < walkMasks.length; index += 1) {
      adjacent.push(diffOf(walkMasks[index - 1], walkMasks[index]).stats.pixels)
    }
    const firstToLast = diffOf(walkMasks[0], walkMasks[walkMasks.length - 1])
    panels.push({
      canvas: panelCanvas(walkMasks[walkMasks.length - 1], firstToLast),
      label: 'DIFF walk step 0 vs 4',
      detail: `${firstToLast.stats.pixels} px changed`,
      strong: true,
    })

    // The attack. The arm arc is the synthesised swing; the legs keep a quarter
    // of their stride underneath rather than locking, which is the half that is
    // easy to lose and reads as the character freezing mid-swing.
    const armSwing: number[] = []
    const legSwing: number[] = []
    animator.playAttack(ATTACK_SECONDS, 1)
    let attackMasks: Mask[] = []
    for (let step = 0; step < 4; step += 1) {
      animator.update(false, 0, ATTACK_SECONDS / 4)
      armSwing.push(+deviation(arm, armBind).toFixed(5))
      legSwing.push(+deviation(hip, hipBind).toFixed(5))
      drawPasses(scene, 2, camera, [target])
      const [buffer] = await readTargets([target])
      const mask = maskOf(buffer)
      attackMasks.push(mask)
      panels.push({
        canvas: panelCanvas(mask),
        label: `ATTACK quarter ${step + 1}`,
        detail: `arm ${armSwing[step].toFixed(3)}, hip ${legSwing[step].toFixed(3)} rad`,
        strong: step === 0,
      })
    }
    const attackDiff = diffOf(attackMasks[0], attackMasks[attackMasks.length - 1])
    panels.push({
      canvas: panelCanvas(attackMasks[attackMasks.length - 1], attackDiff),
      label: 'DIFF attack q1 vs q4',
      detail: `${attackDiff.stats.pixels} px changed`,
    })
    mark('attack')

    // Ownership: the same character, the same frame, camera moved sideways.
    const [walkBuffer] = await readTargets([target])
    const [shiftedBuffer] = await readTargets([shiftTarget])
    const walkMask = maskOf(walkBuffer)
    const shiftedMask = maskOf(shiftedBuffer)
    const centroidDelta = shiftedMask.stats.centroidX - walkMask.stats.centroidX
    panels.push({
      canvas: panelCanvas(walkMask),
      label: 'WALK, camera centred',
      detail: `centroid x ${walkMask.stats.centroidX.toFixed(1)}`,
    })
    panels.push({
      canvas: panelCanvas(shiftedMask),
      label: 'WALK, camera +0.6 x',
      detail: `centroid x ${shiftedMask.stats.centroidX.toFixed(1)}`,
      strong: true,
    })
    mark('ownership')

    // The two writes, one at each end of the chain. Neither calls
    // animator.update, because the animator rewrites every joint on every update
    // and would swallow the write before the target is drawn.
    const restOffsetX = root.position.x
    const baseline = maskOf((await readTargets([target]))[0])
    root.position.x = restOffsetX + 0.12
    drawPasses(scene, 2, camera, [target])
    const afterShift = maskOf((await readTargets([target]))[0])
    const shiftDiff = diffOf(baseline, afterShift)
    root.position.x = restOffsetX
    drawPasses(scene, 2, camera, [target])
    const backAtRest = maskOf((await readTargets([target]))[0])
    // A 0.9 rad swing on the hip. Assigned, not accumulated, so the value is the
    // same however many times the run is repeated.
    if (hip) hip.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0, 0.9)
    drawPasses(scene, 2, camera, [target])
    const afterJointWrite = maskOf((await readTargets([target]))[0])
    const jointDiff = diffOf(backAtRest, afterJointWrite)
    if (hip && hipBind) hip.rotationQuaternion = new Quaternion(hipBind.x, hipBind.y, hipBind.z, hipBind.w)
    panels.push({
      canvas: panelCanvas(afterShift, shiftDiff),
      label: 'CONTROL move instance',
      detail: `${shiftDiff.stats.pixels} px -- the readback sees it move`,
      strong: shiftDiff.stats.pixels === 0,
    })
    panels.push({
      canvas: panelCanvas(afterJointWrite, jointDiff),
      label: `CONTROL write ${hip?.name ?? 'joint'} 0.9 rad`,
      detail: `${jointDiff.stats.pixels} px -- the animator's own write path`,
      strong: jointDiff.stats.pixels === 0,
    })
    mark('controls')

    const sheet = composeSheet(panels, 4)
    mark('composeImage')

    const result: RenderProofResult = {
      image: sheet,
      metrics: {
        panelSize: PANEL,
        background: 'rgb(255,0,255)',
        mechanism: 'synthesised chains writing rig joints; no clip is played',
        subject: character.subject,
        rendering: character.material
          ? 'restyled to a flat white silhouette for this run'
          : 'the subject\'s own materials, unmodified',
        walk: {
          updateStepsBetweenSamples: POSE_STEPS,
          samples: walkSamples,
          adjacentDifferingPixels: adjacent,
          firstToLastDifferingPixels: firstToLast.stats.pixels,
          changedBounds: firstToLast.stats.pixels ? firstToLast.stats : null,
        },
        attack: {
          seconds: ATTACK_SECONDS,
          armSwing,
          legSwing,
          differingPixels: attackDiff.stats.pixels,
        },
        idleControl: {
          renderPassesBetween: IDLE_PASSES,
          differingPixels: idleDiff.stats.pixels,
          identical: idleDiff.stats.pixels === 0,
          pixelsPerSample: [idleMaskA.stats.pixels, idleMaskB.stats.pixels],
        },
        emptyRenderList: {
          distinctColours: distinctColours.size,
          observed: observedBackground.map((colour) => `#${colour.toString(16).padStart(6, '0')}`).join(' '),
          isTheClearColour: backgroundIsTheClearColour,
          sceneMeshesExcluded: scene.meshes.length - meshes.length,
        },
        controls: {
          moveInstanceDifferingPixels: shiftDiff.stats.pixels,
          writeJointDifferingPixels: jointDiff.stats.pixels,
          writeJointChangedBounds: jointDiff.stats.pixels ? jointDiff.stats : null,
          jointWritten: hip?.name ?? null,
          note: shiftDiff.stats.pixels === 0 || jointDiff.stats.pixels === 0
            ? 'a control failed, so the walk panels prove nothing either way'
            : 'both controls moved the pixels, so the walk panels are the character and not this harness',
        },
        timingsMs: timings,
      },
    }

    target.dispose()
    shiftTarget.dispose()
    emptyTarget.dispose()
    camera.dispose()
    shiftCamera.dispose()
    return result
  } finally {
    character.dispose()
  }
}
