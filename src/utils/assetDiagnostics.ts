import type { Scene } from '@babylonjs/core/scene'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { assetPath } from './assetPaths'

export type AssetRequirement = 'required' | 'optional'

export interface AssetLoadContext {
  assetType: 'model' | 'texture'
  originalReference: string
  ownerRegion?: string
  ownerId?: string
  requirement: AssetRequirement
  fallback: string
}

const reportedFailures = new Set<string>()

function reportFailure(context: AssetLoadContext, resolvedPath: string, reason: string): void {
  const key = `${context.assetType}:${resolvedPath}:${context.ownerRegion ?? ''}:${context.ownerId ?? ''}:${reason}`
  if (reportedFailures.has(key)) {
    return
  }

  reportedFailures.add(key)
  const owner = [context.ownerRegion, context.ownerId].filter(Boolean).join('/') || 'unscoped'
  console.warn(
    `[asset] ${context.requirement} ${context.assetType} failure: ${resolvedPath}`
    + ` (ref: ${context.originalReference}; owner: ${owner}; fallback: ${context.fallback}; reason: ${reason})`,
  )
}

export function createTrackedTexture(
  scene: Scene,
  reference: string,
  context: Omit<AssetLoadContext, 'assetType' | 'originalReference'> & { fallback?: string },
  options?: { hasAlpha?: boolean },
): Texture {
  const resolvedPath = assetPath(reference)
  const loadContext: AssetLoadContext = {
    assetType: 'texture',
    originalReference: reference,
    requirement: context.requirement,
    fallback: context.fallback ?? 'material default',
    ownerRegion: context.ownerRegion,
    ownerId: context.ownerId,
  }

  if (reference.toLowerCase().endsWith('.svg')) {
    const texture = new DynamicTexture(`svg_texture_${reportedFailures.size}_${reference.replace(/[^a-zA-Z0-9_]/g, '_')}`, { width: 512, height: 512 }, scene, false)
    texture.hasAlpha = options?.hasAlpha ?? false

    const image = new Image()
    image.onload = () => {
      if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
        reportFailure(loadContext, resolvedPath, `invalid SVG dimensions ${image.naturalWidth}x${image.naturalHeight}`)
        return
      }

      const context2d = texture.getContext()
      context2d.clearRect(0, 0, 512, 512)
      context2d.drawImage(image, 0, 0, 512, 512)
      texture.update()
    }
    image.onerror = () => {
      reportFailure(loadContext, resolvedPath, 'SVG load or decode failure')
    }
    image.src = resolvedPath
    return texture
  }

  const texture = new Texture(
    resolvedPath,
    scene,
    false,
    true,
    undefined,
    () => {
      const size = texture.getSize()
      if (size.width <= 0 || size.height <= 0) {
        reportFailure(loadContext, resolvedPath, `invalid texture dimensions ${size.width}x${size.height}`)
      }
    },
    (_message, exception) => {
      reportFailure(loadContext, resolvedPath, exception?.message ?? 'load or decode failure')
    },
  )

  if (options?.hasAlpha) {
    texture.hasAlpha = true
  }

  return texture
}

export function reportAssetFailure(context: AssetLoadContext, resolvedPath: string, reason: string): void {
  reportFailure(context, resolvedPath, reason)
}

export function clearAssetDiagnostics(): void {
  reportedFailures.clear()
}