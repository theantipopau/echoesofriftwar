import type { Scene } from '@babylonjs/core/scene'
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader'
import type { ISceneLoaderAsyncResult } from '@babylonjs/core/Loading/sceneLoader'
import type { Node } from '@babylonjs/core/node'
// Side-effect import, and load-bearing. The glTF loader plays a model's
// animations through `scene.beginDirectAnimation`, which is a prototype method
// this module installs. Because the project imports Babylon submodules
// individually, nothing pulled it in, and the loader only needed it once the
// peasant/ranger outfits gained an `animations` block -- at which point every
// outfit load started failing with "beginDirectAnimation is not a function" and
// silently fell back to primitive geometry.
import '@babylonjs/core/Animations/animatable'
// Value import: the loader auto-starts a model's first clip unless told not to,
// and CharacterAnimator is what decides when a character plays.
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { Skeleton } from '@babylonjs/core/Bones/skeleton'
import type { AnimationGroup } from '@babylonjs/core/Animations/animationGroup'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { assetPath } from '../../utils/assetPaths'
import { reportAssetFailure } from '../../utils/assetDiagnostics'

export interface CharacterTintSpec {
  color: Color3
  emissive?: Color3
}

export interface CharacterModelSpec {
  folder: string
  file: string
  scale: number
  yOffset: number
  tint?: CharacterTintSpec
}

const templateByKey = new Map<string, TransformNode>()
const loadingByKey = new Map<string, Promise<TransformNode | null>>()
const failedModelKeys = new Set<string>()
/** Model keys whose asset is skinned, so each entity needs its own parse. */
const skinnedKeys = new Set<string>()

/**
 * Skinned models cannot be served from a template, and the reason is structural.
 *
 * A glTF character arrives as `__root__` -> `Armature` -> bones, with the skinned
 * meshes under those nodes. The template path re-parents the loaded *meshes* onto
 * a template root, which leaves the bones behind at scene level: every instance
 * of the asset would then share one rig, and CharacterAnimator poses rig joints
 * directly -- so a shared rig would swing every goblin and bandit in lockstep.
 *
 * Re-parenting the bones instead is not available. `Bone.setParent` does
 * `parent.children.push(this)` while `Node` exposes only `getChildren()`, never a
 * `children` property, so any non-Bone parent throws; and `Skeleton.clone` leaves
 * the top-level bones parentless, where `Skeleton.prepare` then dereferences a
 * stale `_parentBone`. Both routes mean reaching into private state.
 *
 * So a skinned model is imported outright, once per entity, and the loader's own
 * scene root is parented under the entity -- which brings the armature and its
 * bones along, using public API only. Flat models keep the template path and its
 * single shared parse: their limbs are sibling meshes, so an instance is a plain
 * hierarchy clone with nothing shared.
 */
function buildModelKey(spec: CharacterModelSpec): string {
  return `${spec.folder}/${spec.file}`
}

/**
 * Release the AnimationGroups of a parse the registry is throwing away, or of one
 * it keeps for its geometry alone.
 *
 * The AnimationGroup constructor registers every group it makes with the scene,
 * and neither stop() nor node disposal unregisters it, so a group left behind
 * holds a channel per joint aimed at nodes that are already gone. Nothing reads
 * them -- no clip is played -- so they are disposed on sight.
 */
function disposeLoaderGroups(groups: AnimationGroup[] | undefined): void {
  groups?.forEach((group) => group.dispose())
}

async function loadTemplate(scene: Scene, spec: CharacterModelSpec): Promise<TransformNode | null> {
  const key = buildModelKey(spec)
  const existing = templateByKey.get(key)
  if (existing) {
    return existing
  }

  if (failedModelKeys.has(key)) {
    return null
  }

  const inFlight = loadingByKey.get(key)
  if (inFlight) {
    return inFlight
  }

  const promise = (async (): Promise<TransformNode | null> => {
    try {
      const result = await SceneLoader.ImportMeshAsync('', assetPath(spec.folder), spec.file, scene)
      const root = new TransformNode(`template_${spec.file.replace(/[^a-zA-Z0-9_]/g, '_')}`, scene)
      root.setEnabled(false)

      const meshes = result.meshes.filter((mesh) => mesh.name !== '__root__')
      if (meshes.length === 0) {
        root.dispose()
        return null
      }

      meshes.forEach((mesh) => {
        mesh.parent = root
        mesh.isPickable = false
      })

      // A skinned asset needs its own parse per entity, so this one was only a
      // probe. Tearing the tree down matters: the bones are not under the
      // template root (that is the whole problem), so dropping the root alone
      // would leave an enabled rig parented to the scene, competing with the
      // real instances for joint-name lookups.
      if (meshes.some((mesh) => Boolean(mesh.skeleton))) {
        skinnedKeys.add(key)
        disposeLoaderGroups(result.animationGroups)
        disposeLoadedTree(result)
        return null
      }
      // Flat models keep this parse as their template. Any clip on it is not
      // played, so it is released rather than left holding the scene's
      // registration list.
      disposeLoaderGroups(result.animationGroups)

      templateByKey.set(key, root)
      return root
    } catch (error) {
      failedModelKeys.add(key)
      // The shared diagnostics path reports the message only, which is not
      // enough to debug a loader failure -- keep the stack.
      console.error(`[rift] model load failed for ${spec.file}`, error)
      reportAssetFailure({
        assetType: 'model',
        originalReference: spec.file,
        ownerId: key,
        requirement: 'optional',
        fallback: 'primitive character geometry',
      }, `${assetPath(spec.folder)}${spec.file}`, error instanceof Error ? error.message : 'load or decode failure')
      return null
    } finally {
      loadingByKey.delete(key)
    }
  })()

  loadingByKey.set(key, promise)
  return promise
}

function configureInstanceMeshes(meshes: AbstractMesh[]): void {
  meshes.forEach((mesh) => {
    mesh.isPickable = false
    if (!('sourceMesh' in mesh) || !(mesh as AbstractMesh & { sourceMesh?: unknown }).sourceMesh) {
      mesh.receiveShadows = true
    }
  })
}

function applyMaterialTint(meshes: AbstractMesh[], tint: CharacterTintSpec, instanceName: string): void {
  const materialCache = new Map<string, StandardMaterial | PBRMaterial>()

  meshes.forEach((mesh) => {
    const material = mesh.material
    if (!material) {
      return
    }

    const cacheKey = material.uniqueId.toString()
    let tinted = materialCache.get(cacheKey)
    if (!tinted) {
      const cloned = material.clone(`${material.name}_${instanceName}`)
      if (!cloned) {
        return
      }

      if (cloned instanceof PBRMaterial) {
        cloned.albedoColor = tint.color.clone()
        if (tint.emissive) {
          cloned.emissiveColor = tint.emissive.clone()
        }
        tinted = cloned
      } else if (cloned instanceof StandardMaterial) {
        cloned.diffuseColor = tint.color.clone()
        if (tint.emissive) {
          cloned.emissiveColor = tint.emissive.clone()
        }
        tinted = cloned
      } else {
        return
      }

      materialCache.set(cacheKey, tinted)
    }

    mesh.material = tinted
  })
}

function groundAndCenterInstance(instanceRoot: TransformNode, spec: CharacterModelSpec): void {
  const childMeshes = instanceRoot.getChildMeshes()
  if (childMeshes.length === 0) {
    instanceRoot.position = new Vector3(0, spec.yOffset, 0)
    return
  }

  const bounds = instanceRoot.getHierarchyBoundingVectors(true)
  const center = bounds.min.add(bounds.max).scale(0.5)
  instanceRoot.position = new Vector3(-center.x, spec.yOffset - bounds.min.y, -center.z)
}

export async function createCharacterModelInstance(
  scene: Scene,
  spec: CharacterModelSpec,
  name: string,
): Promise<TransformNode | null> {
  const key = buildModelKey(spec)
  // Once the key is known to be skinned there is nothing left for
  // `loadTemplate` to discover, so every entity after the first skips the probe
  // parse entirely and goes straight to its own import.
  const template = skinnedKeys.has(key) ? null : await loadTemplate(scene, spec)
  // A null template means one of two things. Either the model failed to load, or
  // it is skinned, in which case `loadTemplate` has just flagged the key and
  // thrown its probe parse away. Only the second case gets a per-entity import,
  // so ask the key rather than treating null as failure.
  if (!template && !skinnedKeys.has(key)) {
    return null
  }

  const instanceRoot = template
    ? (template.instantiateHierarchy(undefined, { doNotInstantiate: true }) as TransformNode | null)
    : await importPerEntity(scene, spec)
  if (!instanceRoot) {
    return null
  }

  instanceRoot.name = name
  instanceRoot.setEnabled(true)
  instanceRoot.scaling = new Vector3(spec.scale, spec.scale, spec.scale)
  const childMeshes = instanceRoot.getChildMeshes()
  groundAndCenterInstance(instanceRoot, spec)
  configureInstanceMeshes(childMeshes)
  if (spec.tint) {
    applyMaterialTint(childMeshes, spec.tint, name)
  }
  return instanceRoot
}

/**
 * Tear down a parse the registry is not going to use.
 *
 * Disposing the topmost node of the import recurses into the armature, the
 * bones and the skinned meshes below it, which is the point: the bones are not
 * under the template root, so dropping that root alone would leave a live
 * skeleton parented straight to the scene. Materials and textures are left
 * alone, since the loader hands out shared instances and the per-entity import
 * is about to ask for the same ones.
 */
function disposeLoadedTree(result: ISceneLoaderAsyncResult): void {
  const topmost = new Set<Node>()
  for (const node of [...result.meshes, ...result.transformNodes]) {
    let walk: Node = node
    while (walk.parent) {
      walk = walk.parent
    }
    topmost.add(walk)
  }
  topmost.forEach((node) => node.dispose(false, false))
}

/**
 * Import one entity's copy of a skinned model outright.
 *
 * The template path cannot work for these: it re-parents the loaded *meshes*,
 * and a skinned model keeps its rig in a separate node tree, so every instance
 * would end up sharing one set of joints. Posing shared joints would drive every
 * goblin and bandit in lockstep.
 *
 * Re-importing is the version-stable way out. It costs a parse per entity, so it
 * is reserved for the four skinned outfits; the flat models (player, every
 * bespoke NPC, the creatures) keep the original template path untouched.
 *
 * Parenting the node the loader rooted the file at brings the whole tree --
 * meshes and rig alike -- under this entity. That node is found by walking up
 * from a skinned mesh rather than taken from `result.transformNodes`: the glTF
 * scene root arrives as a Mesh, so the armature sits under that rather than
 * directly under a TransformNode. No private field is touched in here.
 */
async function importPerEntity(scene: Scene, spec: CharacterModelSpec): Promise<TransformNode | null> {
  let result: ISceneLoaderAsyncResult
  try {
    result = await SceneLoader.ImportMeshAsync('', assetPath(spec.folder), spec.file, scene)
  } catch (error) {
    // The template path fails into a fallback rig and a diagnostic; this path
    // has to do the same, because it is the one every goblin, bandit and outfit
    // NPC goes through and all three entity classes fire this load without
    // awaiting it. A rejection here would be unhandled, and worse the entity
    // would be left with neither a model nor the primitive rig -- the
    // `!modelRoot` branch that builds that fallback sits after the await and
    // would never run.
    console.error(`[rift] model load failed for ${spec.file}`, error)
    reportAssetFailure({
      assetType: 'model',
      originalReference: spec.file,
      ownerId: buildModelKey(spec),
      requirement: 'optional',
      fallback: 'primitive character geometry',
    }, `${assetPath(spec.folder)}${spec.file}`, error instanceof Error ? error.message : 'load or decode failure')
    return null
  }
  const skinned = result.meshes.find((mesh) => Boolean(mesh.skeleton))
  if (!skinned) {
    disposeLoadedTree(result)
    disposeLoaderGroups(result.animationGroups)
    return null
  }

  const instanceRoot = new TransformNode('skinned_instance', scene)
  let loadedRoot: Node | null = skinned
  while (loadedRoot?.parent) {
    loadedRoot = loadedRoot.parent
  }
  loadedRoot.parent = instanceRoot
  result.meshes.forEach((mesh) => {
    if (mesh.name !== '__root__') {
      mesh.isPickable = false
    }
  })
  // This instance is kept, so its nodes are not disposed -- but the loader's
  // group for it is dead weight: nothing plays a clip, so nothing reads it.
  disposeLoaderGroups(result.animationGroups)
  return instanceRoot
}
