/**
 * Browser-console diagnostics for scripted validation runs.
 *
 * Installed only in development builds (see main.ts). Exposes `window.rift`
 * so a validation session can follow docs/RE_ENTRY_VALIDATION_GUIDE.md:
 * capture scene snapshots, compare re-entry stats, drive player input with
 * synthetic key events, and teleport to points of interest.
 *
 * This module is diagnostics-only: it never mutates game state other than
 * by driving the same input path a human uses (synthetic key events) and
 * repositioning the player mesh for navigation shortcuts.
 */

import GameManager from '../systems/game/GameManager'
import { inspectScene, compareInspectionReports, type SceneInspectionReport } from './sceneInspection'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'

export type LiveEntity = {
  key: string
  id: string
  /** The model root the entity parents its loaded character to. */
  root: TransformNode | null
  meshes: TransformNode[]
  /** The same `CharacterAnimator` instance the game loop is updating. */
  animator: unknown
  position: { x: number; y: number; z: number }
}

type RiftDiagnostics = {
  snapshot: (label?: string) => SceneInspectionReport | null
  compare: (label?: string) => string | null
  history: () => Array<{ label: string; timestamp: string; meshCount: number; colliderCount: number }>
  player: () => { x: number; z: number; region: string | undefined } | null
  teleport: (x: number, z: number) => boolean
  press: (key: string, holdMs?: number) => Promise<void>
  region: () => string | null
  materials: () => Array<{ prefix: string; count: number; sample: string }> | null
  textures: () => Array<{ prefix: string; count: number; sample: string }> | null
  enemies: () => Array<{ key: string; id: string; name: string; x: number; z: number; distance: number | null; dead: boolean }> | null
  /**
   * The live entity the game itself spawned, by its `enemies()` key.
   *
   * `enemies()` and `pose()` both reach the running world, but neither hands
   * back the entity: `pose()` returns a node and `enemies()` a summary, so a run
   * that wants to drive a character the *game* is animating has nothing to call.
   * The alternative was to create a second instance through the registry, which
   * measures a different object than the one walking around the region -- the
   * exact substitution that makes a validation run agree with itself and mean
   * nothing.
   *
   * Select on `key`, for the reason `enemies()` documents. Returns the entity's
   * own model root, its meshes and its `CharacterAnimator`, so a caller can pose
   * exactly what the game is already posing. Read-only plumbing: it hands back
   * the real objects and the caller decides what to do with them.
   */
  entity: (key: string) => LiveEntity | null
  /**
   * Live transform of the first mesh whose name contains `needle`, e.g.
   * `Riftwarden_thigh_l`. Lets a validation run sample a limb across frames to
   * confirm locomotion is actually posing it, which is otherwise only visible
   * on screen. Meshes are searched including disabled ones so a hidden rig can
   * be compared against the bound model.
   *
   * `owner` narrows the search to nodes beneath a named ancestor, e.g.
   * `enemy_model_goblin`. Bone names are not unique across the scene -- four
   * peasant outfits each carry a `thigh_l` -- so without this a sample can
   * silently come from a different character than the one being measured.
   * When `owner` is given and nothing matches, this returns null rather than
   * falling back to a stranger.
   */
  pose: (needle: string, kind?: 'auto' | 'mesh' | 'node', owner?: string) => {    name: string; kind: 'mesh' | 'node'; isBone: boolean; node: TransformNode; enabled: boolean; parent: string | null; ancestors: string[]; animationGroups: string[]; skeletonBones: number; position: { x: number; y: number; z: number };    rotation: { x: number; y: number; z: number }; quaternion: number[] | null; world: number[]; local: number[] } | null
  pump: (frames?: number) => number
}

interface DebugWindow {
  rift?: RiftDiagnostics
  __lastSceneInspection?: SceneInspectionReport
}

function keyEvent(type: 'keydown' | 'keyup', key: string): KeyboardEvent {
  return new KeyboardEvent(type, { key, bubbles: true, cancelable: true })
}

export function installDebugBridge(game: GameManager): void {
  const debugWindow = window as unknown as DebugWindow
  const history: Array<{ label: string; timestamp: string; meshCount: number; colliderCount: number }> = []
  let lastReport: SceneInspectionReport | null = null

  const bridge: RiftDiagnostics = {
    snapshot(label = 'snapshot') {
      const scene = game.getScene()
      if (!scene) {
        console.warn('[rift] no scene available yet')
        return null
      }
      const report = inspectScene(scene)
      lastReport = report
      debugWindow.__lastSceneInspection = report
      history.push({
        label,
        timestamp: report.timestamp,
        meshCount: report.meshCount,
        colliderCount: report.colliderCount,
      })
      console.log(`[rift] snapshot "${label}": meshes=${report.meshCount} colliders=${report.colliderCount} transformNodes=${report.transformNodeCount}`)
      return report
    },

    compare(label = 'compare') {
      const scene = game.getScene()
      if (!scene) {
        console.warn('[rift] no scene available yet')
        return null
      }
      if (!lastReport) {
        console.warn('[rift] no baseline snapshot yet — call rift.snapshot() first')
        return null
      }
      const current = inspectScene(scene)
      const { changes } = compareInspectionReports(lastReport, current)
      const lines = Object.entries(changes).map(([metric, delta]) => {
        const percent = delta.before === 0 ? 'n/a' : `${((delta.diff / delta.before) * 100).toFixed(1)}%`
        return `  ${metric}: ${delta.before} → ${delta.after} (${delta.diff > 0 ? '+' : ''}${delta.diff}, ${percent})`
      })
      const summary = lines.length === 0
        ? `[rift] ${label}: no metric changes since baseline`
        : `[rift] ${label}:\n${lines.join('\n')}`
      console.log(summary)
      lastReport = current
      debugWindow.__lastSceneInspection = current
      history.push({
        label,
        timestamp: current.timestamp,
        meshCount: current.meshCount,
        colliderCount: current.colliderCount,
      })
      return summary
    },

    history() {
      console.table(history)
      return history
    },

    player() {
      const world = game.getWorldManager()
      const player = world?.getPlayer()
      if (!player) {
        return null
      }
      const position = player.getPosition()
      const region = world.getNavigationState()?.regionName
      const result = { x: Math.round(position.x), z: Math.round(position.z), region }
      console.log(`[rift] player at (${result.x}, ${result.z}) region=${region ?? 'unknown'}`)
      return result
    },

    teleport(x, z) {
      const player = game.getWorldManager()?.getPlayer()
      if (!player) {
        console.warn('[rift] player not spawned yet')
        return false
      }
      const position = player.getPosition().clone()
      position.x = x
      position.z = z
      player.setPosition(position)
      console.log(`[rift] player teleported to (${x}, ${z})`)
      return true
    },

    async press(key, holdMs = 120) {
      window.dispatchEvent(keyEvent('keydown', key))
      await new Promise((resolve) => setTimeout(resolve, holdMs))
      window.dispatchEvent(keyEvent('keyup', key))
      await new Promise((resolve) => setTimeout(resolve, 60))
    },

    region() {
      const name = game.getWorldManager()?.getNavigationState()?.regionName
      console.log(`[rift] current region: ${name ?? 'unknown'}`)
      return name ?? null
    },

    /** Group live scene materials by leading name token — exposes leak namespaces. */
    materials() {
      const scene = game.getScene()
      if (!scene) return null
      const groups = new Map<string, { count: number; sample: string }>()
      scene.materials.forEach((material) => {
        const prefix = material.name.split(/[_.]/).slice(0, 2).join('_') || material.name
        const entry = groups.get(prefix) ?? { count: 0, sample: material.name }
        entry.count += 1
        groups.set(prefix, entry)
      })
      const report = Array.from(groups.entries())
        .map(([prefix, entry]) => ({ prefix, count: entry.count, sample: entry.sample }))
        .sort((a, b) => b.count - a.count)
      console.table(report.slice(0, 20))
      return report
    },

    /** Group live scene textures by leading name token — exposes leak namespaces. */
    textures() {
      const scene = game.getScene()
      if (!scene) return null
      const groups = new Map<string, { count: number; sample: string }>()
      scene.textures.forEach((texture) => {
        const name = texture.name || texture.getClassName()
        const prefix = name.split(/[_.\\/]/).slice(0, 2).join('_') || name
        const entry = groups.get(prefix) ?? { count: 0, sample: name }
        entry.count += 1
        groups.set(prefix, entry)
      })
      const report = Array.from(groups.entries())
        .map(([prefix, entry]) => ({ prefix, count: entry.count, sample: entry.sample }))
        .sort((a, b) => b.count - a.count)
      console.table(report.slice(0, 20))
      return report
    },

    /**
     * Live enemy positions for combat validation.
     *
     * Select on `key`, never on `id`: the enemy map holds one entry per
     * spawned instance, so `goblin_0` and `goblin_1` both report
     * `id: "goblin"` at unrelated positions, and picking by `id` silently
     * returns whichever one the map happens to list first.
     */
    enemies() {
      const world = game.getWorldManager()
      const entries = world?.getEnemyEntries()
      if (!entries) return null
      const playerPosition = world.getPlayer()?.getPosition()
      const report = entries.map(([key, enemy]) => {
        const position = enemy.getPosition()
        return {
          key,
          id: enemy.getData().id,
          name: enemy.getData().name,
          x: Math.round(position.x),
          z: Math.round(position.z),
          distance: playerPosition
            ? Math.round(Math.hypot(position.x - playerPosition.x, position.z - playerPosition.z))
            : null,
          dead: enemy.isDead(),
        }
      })
      console.table(report)
      return report
    },

    /**
     * The live spawned entity, by key. See the type for why this exists.
     */
    entity(key: string) {
      const world = game.getWorldManager()
      const entries = world?.getEnemyEntries()
      if (!entries) return null
      const found = entries.find(([entryKey]) => entryKey === key)
      if (!found) return null
      const [entryKey, entity] = found
      // `modelRoot` and `animator` are private/protected on the entity classes.
      // This is diagnostics-only code reaching the real running object on
      // purpose: the point is to measure the entity the game spawned, and a
      // public getter for every field a validation run might want is a much
      // larger change to production classes than this one diagnostic needs.
      const internals = entity as unknown as {
        modelRoot?: TransformNode | null
        animator?: unknown
      }
      const root = internals.modelRoot ?? null
      const position = entity.getPosition()
      return {
        key: entryKey,
        id: entity.getData().id,
        root,
        meshes: root ? root.getChildMeshes(false) : [],
        animator: internals.animator ?? null,
        position: { x: position.x, y: position.y, z: position.z },
      } satisfies LiveEntity
    },

    /**
     * Live transform of a named mesh. See the type for why this exists.
     */
    pose(needle, kind = 'auto', owner?: string) {
      const scene = game.getScene()
      if (!scene) return null
      const ancestorsOf = (node: TransformNode): string[] => {
        const ancestors: string[] = []
        for (let walk = node.parent; walk && ancestors.length < 8; walk = walk.parent) {
          ancestors.push(walk.name)
        }
        return ancestors
      }
      const describe = (node: TransformNode, nodeKind: 'mesh' | 'node') => {
        const rotation = node.rotationQuaternion
          ? node.rotationQuaternion.toEulerAngles()
          : node.rotation
        const skinned = nodeKind === 'mesh' ? (node as unknown as { skeleton?: { bones?: unknown[]; animationTransformNode?: TransformNode } }).skeleton : undefined
        // The world matrix is the thing a bone actually contributes to the
        // skinned mesh, and it is what moves when a clip plays. It has to be
        // recomputed rather than read, because nothing renders in a headless or
        // throttled frame to do it for us.
        node.computeWorldMatrix(true)
        return {
          name: node.name,
          kind: nodeKind,
          isBone: typeof (node as unknown as { getLocalMatrix?: unknown }).getLocalMatrix === 'function',
          node,
          enabled: node.isEnabled(),
          parent: node.parent?.name ?? null,
          ancestors: ancestorsOf(node),
          // AnimationGroups live on the mesh in Babylon; empty means the loader
          // found no clip even though the glTF file carries one.
          animationGroups: nodeKind === 'mesh' && (node as unknown as { animations?: unknown[] }).animations
            ? (node as unknown as { animations: Array<{ name: string }> }).animations.map((group) => group.name)
            : [],
          skeletonBones: skinned?.bones?.length ?? 0,
          position: { x: node.position.x, y: node.position.y, z: node.position.z },
          rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
          // The local quaternion, because euler angles wrap and would hide a
          // bone that swings through 180 degrees and back.
          quaternion: node.rotationQuaternion
            ? [node.rotationQuaternion.x, node.rotationQuaternion.y, node.rotationQuaternion.z, node.rotationQuaternion.w]
            : null,
          world: Array.from(node.getWorldMatrix().m as ArrayLike<number>),
          // The bone's own matrix. Nothing else in the game writes this: the
          // entity's walk code moves and rolls the model root, and a clip is the
          // only thing that re-poses an individual bone. A spread here is
          // therefore attributable to animation and nothing else.
          // Bone-only: a plain TransformNode or Mesh has no local bone matrix,
          // and an empty array simply makes the spread a no-op for those.
          local: (() => {
            const bone = node as unknown as { getLocalMatrix?: () => { m: ArrayLike<number> } }
            return bone.getLocalMatrix ? Array.from(bone.getLocalMatrix().m) : []
          })(),
        }
      }
      const ownedBy = (node: TransformNode) => !owner || ancestorsOf(node).includes(owner)
      // Pick from the candidates that belong to `owner`, preferring a live one.
      // With no `owner` the enabled-first preference still matters: a model is
      // loaded once as a hidden template, and a template never animates.
      const pick = <T extends TransformNode>(candidates: T[]): T | undefined =>
        candidates.find((candidate) => candidate.isEnabled() && ownedBy(candidate))
        ?? (owner ? candidates.find(ownedBy) : candidates[0])

      if (kind !== 'node') {
        const mesh = pick(scene.meshes.filter((candidate) => candidate.name.includes(needle)))
        if (mesh) return describe(mesh, 'mesh')
      }

      // Bones live in transformNodes, not meshes, so a skinned rig needs the
      // second lookup.
      if (kind !== 'mesh') {
        const node = pick(scene.transformNodes.filter((candidate) => candidate.name.includes(needle)))
        if (node) return describe(node, 'node')
      }
      return null
    },

    /**
     * Step the game loop explicitly (update + render). Deterministic driver
     * for validation when requestAnimationFrame is throttled or paused
     * (hidden webviews, CI). Bypasses the engine's rAF loop.
     */
    pump(frames = 1) {
      let stepped = 0
      for (let index = 0; index < frames; index += 1) {
        game.update()
        game.getScene().render()
        stepped += 1
      }
      return stepped
    },
  }

  // Bridge Vector3 for callers that need to compute teleport targets
  ;(bridge as RiftDiagnostics & { Vector3?: typeof Vector3 }).Vector3 = Vector3

  debugWindow.rift = bridge
  console.log('[rift] diagnostics ready: rift.snapshot(), rift.compare(), rift.player(), rift.teleport(x, z), rift.press(key), rift.region(), rift.history(), rift.enemies(), rift.entity(key), rift.pose(needle, kind, owner), rift.pump(n)')
}
