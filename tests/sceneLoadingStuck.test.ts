/**
 * An asset that never becomes ready silently stops time.
 *
 * `Scene.prototype._animate` returns immediately while `scene._pendingData` is
 * non-empty, and a pending-data entry is only removed once the thing it waits
 * on reports ready. A texture built from an undecodable URL never reports ready,
 * so the entry stays forever and the animation clock never advances a frame --
 * no error, no warning, and the only symptom is characters that do not move.
 *
 * That is not hypothetical. The rift corruption effect built its particle sprite
 * from `data:text/plain,`, an empty payload no browser can decode. Nothing in
 * the project noticed for the whole life of the game, because nothing used an
 * authored clip until the peasant outfits were baked.
 *
 * Why this pins the URL rather than `scene.isLoading`: NullEngine never uploads
 * a texture, so it never registers or clears pending data, and an assertion on
 * `_pendingData` passes whether or not the bug is present. That version of the
 * test was written, failed to catch a deliberate reintroduction of the bug, and
 * was replaced with the one below. The cause is what can actually be checked
 * headlessly.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine'
import { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { createRiftCorruptionEffect, type RiftParticleHandle } from '../src/systems/visual/RiftParticleEffects'

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')

let engine: NullEngine
let scene: Scene

beforeEach(() => {
  engine = new NullEngine()
  scene = new Scene(engine)
})

afterEach(() => {
  scene?.dispose()
  engine?.dispose()
})

describe('rift effect assets', () => {
  it('builds its particle sprite from a decodable file that exists', () => {
    const handle: RiftParticleHandle = createRiftCorruptionEffect(scene, new Vector3(4, 0, -6), 3)

    const urls = handle.particles
      .map((system) => system.particleTexture?.url)
      .filter((url): url is string => Boolean(url))

    expect(urls.length).toBeGreaterThan(0)
    for (const url of urls) {
      // The defect, stated directly: a data URL with nothing decodable in it is
      // what left the scene loading forever.
      expect(url.startsWith('data:')).toBe(false)
      // And a real path has to resolve, so a typo cannot reintroduce this.
      const relative = url.replace(/^\//, '')
      expect(fs.existsSync(path.join(PUBLIC_DIR, relative)), `${url} does not exist in public/`).toBe(true)
    }

    handle.dispose()
  })
})
