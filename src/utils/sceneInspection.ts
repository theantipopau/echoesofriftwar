/**
 * Scene inspection utilities for debugging world state and re-entry behavior
 */

import type { Scene } from '@babylonjs/core/scene'
import type { Node } from '@babylonjs/core/node'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'

export interface SceneInspectionReport {
  timestamp: string
  meshCount: number
  meshesDisposed: number
  transformNodeCount: number
  materialCount: number
  textureCount: number
  lightCount: number
  cameraCount: number
  particleSystemCount: number
  colliderCount: number
  activeMeshes: string[]
  allNodes: Array<{ name: string; type: string; isDisposed: boolean; children: number }>
}

/**
 * Get a detailed inspection report of the current scene state
 */
export function inspectScene(scene: Scene): SceneInspectionReport {
  const meshes = scene.meshes
  const lights = scene.lights
  const cameras = scene.cameras
  const materials = scene.materials
  const textures = Object.values(scene.textures).filter((t) => t !== undefined)
  const particleSystems = scene.particleSystems

  const meshesDisposed = meshes.filter((m) => m.isDisposed()).length
  const transformNodes = scene.transformNodes

  const colliders = meshes.filter((m) => m.getBoundingInfo() !== null)

  const activeMeshes = scene.getActiveMeshes().data.map((m) => m.name)

  const allNodes: Array<{ name: string; type: string; isDisposed: boolean; children: number }> = []
  const visitNode = (node: Node) => {
    const type = node.constructor.name
    const isDisposed = (node as any).isDisposed?.() ?? false
    const children = 'getChildren' in node ? (node.getChildren?.() ?? []).length : 0

    allNodes.push({
      name: node.name,
      type,
      isDisposed,
      children,
    })

    if ('getChildren' in node) {
      ;(node.getChildren?.() ?? []).forEach(visitNode)
    }
  }

  scene.rootNodes.forEach(visitNode)

  return {
    timestamp: new Date().toISOString(),
    meshCount: meshes.length,
    meshesDisposed,
    transformNodeCount: transformNodes.length,
    materialCount: materials.length,
    textureCount: textures.length,
    lightCount: lights.length,
    cameraCount: cameras.length,
    particleSystemCount: particleSystems.length,
    colliderCount: colliders.length,
    activeMeshes,
    allNodes,
  }
}

/**
 * Print a human-readable scene inspection report
 */
export function logSceneInspection(scene: Scene, label: string = 'Scene Inspection'): void {
  const report = inspectScene(scene)

  console.group(`📊 ${label} - ${report.timestamp}`)
  console.log(`Meshes: ${report.meshCount} (${report.meshesDisposed} disposed)`)
  console.log(`Transform Nodes: ${report.transformNodeCount}`)
  console.log(`Materials: ${report.materialCount}`)
  console.log(`Textures: ${report.textureCount}`)
  console.log(`Lights: ${report.lightCount}`)
  console.log(`Cameras: ${report.cameraCount}`)
  console.log(`Particle Systems: ${report.particleSystemCount}`)
  console.log(`Colliders: ${report.colliderCount}`)
  console.log(`Active Meshes: ${report.activeMeshes.length}`, report.activeMeshes)

  if (report.allNodes.length > 0 && report.allNodes.length <= 50) {
    console.table(report.allNodes)
  }

  console.groupEnd()
}

/**
 * Compare two inspection reports to detect changes (useful for re-entry validation)
 */
export function compareInspectionReports(
  before: SceneInspectionReport,
  after: SceneInspectionReport,
): { changes: Record<string, { before: number; after: number; diff: number }> } {
  const changes: Record<string, { before: number; after: number; diff: number }> = {}

  const metrics = ['meshCount', 'transformNodeCount', 'materialCount', 'textureCount', 'lightCount', 'cameraCount', 'particleSystemCount', 'colliderCount'] as const

  for (const metric of metrics) {
    const beforeVal = before[metric]
    const afterVal = after[metric]
    if (beforeVal !== afterVal) {
      changes[metric] = {
        before: beforeVal as number,
        after: afterVal as number,
        diff: (afterVal as number) - (beforeVal as number),
      }
    }
  }

  return { changes }
}

/**
 * Log a comparison between two inspection reports
 */
export function logInspectionComparison(before: SceneInspectionReport, after: SceneInspectionReport, label: string = 'Scene Comparison'): void {
  const { changes } = compareInspectionReports(before, after)

  console.group(`🔍 ${label}`)
  console.log(`Before: ${before.timestamp}`)
  console.log(`After: ${after.timestamp}`)

  if (Object.keys(changes).length === 0) {
    console.log('✓ No changes detected')
  } else {
    console.table(
      Object.entries(changes).map(([metric, values]) => ({
        metric,
        before: values.before,
        after: values.after,
        change: values.diff > 0 ? `+${values.diff}` : String(values.diff),
      })),
    )
  }

  console.groupEnd()
}
