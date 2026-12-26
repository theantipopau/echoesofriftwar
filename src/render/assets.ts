import * as THREE from 'three'
import { lighten } from './lighter'
import { detailModel } from './detail'
import { loadSurfaces, wearSurface } from './surfaces'
import { unpack } from './unpack'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}assets/${path}`

/** Box collider in the asset's own space: centre, half extents, yaw. */
export type ColliderBox = [number, number, number, number, number, number, number]

export interface ClipInfo {
  duration: number
  loop: boolean
  /** Seconds during which the blade can hit. */
  hit: [number, number] | null
}

export interface GameAssets {
  characters: Map<string, THREE.Object3D>
  clips: Map<string, THREE.AnimationClip>
  clipInfo: Record<string, ClipInfo>
  env: Map<string, THREE.Object3D>
  colliders: Record<string, ColliderBox[]>
}

const ENV_GROUPS = ['town', 'castle', 'props', 'nature', 'fauna', 'farm', 'wilds', 'flora', 'beasts', 'realms', 'monsters', 'indoors', 'street', 'east', 'war', 'south', 'ruins', 'steed']

/** Draw none of a wall when the camera is behind it. Its face is hidden anyway, but the edges of its posts would hang in the air. */
function seenFromInside(material: THREE.Material): void {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
      mat4 wall = modelMatrix;
      #ifdef USE_INSTANCING
        wall = wall * instanceMatrix;
      #endif
      if (dot(cameraPosition - wall[3].xyz, wall[2].xyz) < 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`)
  }
  material.customProgramCacheKey = () => `inside:${key}`
}

async function json<T>(path: string): Promise<T> {
  const response = await fetch(assetUrl(path))
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.json() as Promise<T>
}

export async function loadAssets(characterIds: string[], small: boolean, onProgress: (fraction: number) => void): Promise<GameAssets> {
  const loader = new GLTFLoader()
  let done = 0
  const total = characterIds.length + ENV_GROUPS.length + 1
  const load = async (path: string) => {
    const response = await fetch(assetUrl(path))
    if (!response.ok) throw new Error(`${path}: ${response.status}`)
    const gltf = await loader.parseAsync(await unpack(await response.arrayBuffer()), '')
    onProgress(++done / total)
    return gltf
  }

  const [clips, clipInfo, characters, groups, boxes] = await Promise.all([
    load('characters/clips.glb'),
    json<Record<string, ClipInfo>>('characters/clips.json'),
    Promise.all(characterIds.map((id) => load(`characters/${id}.glb`))),
    Promise.all(ENV_GROUPS.map((group) => load(`env/${group}.glb`))),
    Promise.all(ENV_GROUPS.map((group) => json<Record<string, ColliderBox[]>>(`env/${group}.json`))),
    loadSurfaces(small),
  ])

  const env = new Map<string, THREE.Object3D>()
  for (const [i, { scene }] of groups.entries()) {
    const group = ENV_GROUPS[i]
    for (const child of [...scene.children]) {
      child.traverse((node) => {
        node.castShadow = node.receiveShadow = true
        if (!(node instanceof THREE.Mesh)) return
        // Pines and oaks share one bark in the file, and need one each.
        if (child.name.startsWith('pine')) node.material = (node.material as THREE.Material).clone()
        // The walls of a room are seen from inside only.
        if (child.name.startsWith('room_wall')) (node.material = (node.material as THREE.Material).clone()).side = THREE.FrontSide
        wearSurface(node.material as THREE.MeshStandardMaterial, child.name)
      })
      detailModel(child, group === 'beasts' || group === 'fauna' || group === 'steed')
      if (child.name.startsWith('room_wall')) child.traverse((node) => node instanceof THREE.Mesh && seenFromInside(node.material as THREE.Material))
      env.set(child.name, child)
    }
  }
  characters.forEach(({ scene }) => detailModel(scene, true))
  await Promise.all([...characters.map(({ scene }) => scene), ...[...env].filter(([name]) => name === 'steed' || name.startsWith('stall_')).map(([, model]) => model)].map(lighten))
  return {
    characters: new Map(characterIds.map((id, i) => [id, characters[i].scene])),
    // A mixer plays each clip once, so standing about needs its own copy to blend with one-shots.
    clips: new Map([...clips.animations.map((clip): [string, THREE.AnimationClip] => [clip.name, clip]), ['AtEase', clips.animations.find((clip) => clip.name === 'Stand')!.clone()]]),
    clipInfo,
    env,
    colliders: Object.assign({}, ...boxes),
  }
}
