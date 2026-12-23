/**
 * Registry for generated scenery props.
 *
 * Mirrors CharacterModelRegistry's contract -- load once, cache, ground by
 * bounding box, report failures through assetDiagnostics -- but places props as
 * Babylon InstancedMesh rather than an instantiated hierarchy, because scenery
 * is scattered 55-220 times per region and a hierarchy per placement is not
 * affordable.
 *
 * Blender never appears in game code: the generator only has to write glTF into
 * public/models/props, and a prop whose file is missing or corrupt resolves to
 * null so the caller can keep its billboard fallback.
 */

import type { Scene } from '@babylonjs/core/scene'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { InstancedMesh } from '@babylonjs/core/Meshes/instancedMesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader'
import { assetPath } from '../../utils/assetPaths'
import { reportAssetFailure } from '../../utils/assetDiagnostics'

const PROP_MODELS_FOLDER = 'models/props/'

/** Below any terrain, so the template sources are culled before they draw. */
const SOURCE_PARK_Y = -5000

/**
 * Vegetation kinds, keyed to the `type` unions in RegionEnvironments.ts.
 * `grass` is deliberately absent: it has no authored placement in any region, so
 * it keeps its billboard rather than being modelled speculatively.
 */
export type PropKind = 'bush' | 'tree' | 'fallen_log'

const MODELS_BY_KIND: Record<PropKind, string[]> = {
  bush: ['bush_a.gltf', 'bush_b.gltf'],
  tree: ['tree_a.gltf', 'tree_b.gltf'],
  fallen_log: ['fallen_log_a.gltf', 'fallen_log_b.gltf'],
}

export function isPropKind(value: string): value is PropKind {
  return value in MODELS_BY_KIND
}

interface PropTemplate {
  key: string
  meshes: Mesh[]
}

const templateByKey = new Map<string, PropTemplate>()
const loadingByKey = new Map<string, Promise<PropTemplate | null>>()
const failedKeys = new Set<string>()

/**
 * Fold every source mesh's transform into its vertices, drop the prop's base
 * onto y=0 centred on the origin, and park the sources below the world.
 *
 * Two Babylon details drive this. `createInstance` does not copy the source's
 * own transform, so anything the glTF node carried has to live in the geometry
 * or every instance silently loses it. And `Scene._evaluateActiveMeshes` gates
 * its per-instance activation loop on the source's own `isVisible` and
 * `isEnabled`, so hiding or disabling a source stops all of its instances from
 * drawing -- the sources stay enabled and visible and are moved out of the
 * frustum instead, which costs nothing because that loop does not frustum-test
 * the source.
 */
function groundAndParkSources(meshes: Mesh[]): void {
  meshes.forEach((mesh) => {
    // Unparent first so baking folds in the glTF node transform as well.
    mesh.setParent(null)
    mesh.bakeCurrentTransformIntoVertices()
    mesh.computeWorldMatrix(true)
  })

  let minX = Infinity; let maxX = -Infinity
  let minY = Infinity; let minZ = Infinity; let maxZ = -Infinity
  meshes.forEach((mesh) => {
    const box = mesh.getBoundingInfo().boundingBox
    minX = Math.min(minX, box.minimumWorld.x); maxX = Math.max(maxX, box.maximumWorld.x)
    minY = Math.min(minY, box.minimumWorld.y)
    minZ = Math.min(minZ, box.minimumWorld.z); maxZ = Math.max(maxZ, box.maximumWorld.z)
  })

  const offset = new Vector3(-(minX + maxX) / 2, -minY, -(minZ + maxZ) / 2)
  meshes.forEach((mesh) => {
    mesh.position = offset.clone()
    mesh.bakeCurrentTransformIntoVertices()
    mesh.position = new Vector3(0, SOURCE_PARK_Y, 0)
    mesh.isPickable = false
    mesh.receiveShadows = true
    mesh.computeWorldMatrix(true)
  })
}

async function loadTemplate(scene: Scene, file: string): Promise<PropTemplate | null> {
  const key = `${PROP_MODELS_FOLDER}${file}`
  const existing = templateByKey.get(key)
  if (existing && !existing.meshes.every((mesh) => mesh.isDisposed())) {
    return existing
  }

  if (failedKeys.has(key)) {
    return null
  }

  const inFlight = loadingByKey.get(key)
  if (inFlight) {
    return inFlight
  }

  const promise = (async (): Promise<PropTemplate | null> => {
    const fail = (reason: string): null => {
      reportAssetFailure(
        {
          assetType: 'model',
          originalReference: file,
          ownerId: key,
          requirement: 'optional',
          fallback: 'billboard',
        },
        key,
        reason,
      )
      return null
    }

    try {
      const result = await SceneLoader.ImportMeshAsync(
        '',
        assetPath(PROP_MODELS_FOLDER),
        file,
        scene,
      )
      // The glTF loader expands each primitive into its own Mesh under a root
      // node, so a prop authored as one joined mesh arrives as N meshes. Taking
      // only the first would render part of every bush.
      const meshes = result.meshes.filter(
        (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.name !== '__root__',
      )
      if (meshes.length === 0) {
        return fail('no mesh in glTF')
      }

      groundAndParkSources(meshes)
      const template: PropTemplate = { key, meshes }
      templateByKey.set(key, template)
      return template
    } catch (error) {
      failedKeys.add(key)
      return fail(error instanceof Error ? error.message : 'load or decode failure')
    } finally {
      loadingByKey.delete(key)
    }
  })()

  loadingByKey.set(key, promise)
  return promise
}

/**
 * Place one prop. Returns null when no model is available or the load failed, so
 * the caller can keep the billboard it already had.
 *
 * `variantSeed` picks between the two models of a kind; pass a stable value such
 * as a placement index so a given prop keeps the same variant between loads.
 */
export async function placeProp(
  scene: Scene,
  kind: PropKind,
  variantSeed: number,
  name: string,
  position: Vector3,
  rotationY: number,
  scale: number,
): Promise<TransformNode | null> {
  const files = MODELS_BY_KIND[kind]
  if (!files) {
    return null
  }

  const template = await loadTemplate(scene, files[Math.abs(variantSeed) % files.length])
  if (!template || template.meshes.every((mesh) => mesh.isDisposed())) {
    return null
  }

  const node = new TransformNode(name, scene)
  node.position = position
  node.rotation.y = rotationY
  node.scaling = new Vector3(scale, scale, scale)

  template.meshes.forEach((mesh, index) => {
    const instance: InstancedMesh = mesh.createInstance(`${name}_m${index}`)
    // createInstance copies the source's transform, which here carries the park
    // offset -- left in place it drops every instance 5000 units below its
    // placement, where nothing is ever in frustum. The parent node owns the
    // transform, so the instance's local one is reset to identity.
    instance.position.setAll(0)
    instance.rotation.setAll(0)
    instance.rotationQuaternion = null
    instance.scaling.setAll(1)
    instance.parent = node
    instance.isPickable = false
  })
  return node
}

/** Preload so the first placements do not each pay a load. */
export async function preloadPropModels(scene: Scene): Promise<void> {
  await Promise.all(Object.values(MODELS_BY_KIND).flat().map((file) => loadTemplate(scene, file)))
}
