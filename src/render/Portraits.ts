import * as THREE from 'three'
import { Character } from '../actors/Character'
import type { Look } from '../world/layout'
import type { GameAssets } from './assets'

const SIZE = 224

/** Head-and-shoulders pictures of people, taken from the same models that walk about. */
export class Portraits {
  private readonly taken = new Map<string, string>()
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(24, 1, 0.1, 10)
  private readonly target = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4, colorSpace: THREE.SRGBColorSpace })

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly assets: GameAssets) {
    this.scene.background = new THREE.Color(0x2b2620)
    const [key, rim] = [new THREE.DirectionalLight(0xffe2b8, 2.6), new THREE.DirectionalLight(0x86a6d8, 2.2)]
    key.position.set(1.4, 2.2, 2.4)
    rim.position.set(-2, 1.6, -1.8)
    this.scene.add(key, rim, new THREE.HemisphereLight(0xd8dce4, 0x6a5a48, 2.6))
  }

  of(id: string, look: Look | string): string {
    const known = this.taken.get(id)
    if (known) return known
    // Nobody sits for a portrait holding a rake.
    const sitter = new Character(this.assets, typeof look === 'string' ? look : { ...look, wear: look.wear.filter((part) => !part.startsWith('held_')) })
    sitter.root.rotation.y = 0.32
    sitter.update(0.2, 0)
    this.scene.add(sitter.root)
    let head = sitter.root.getObjectByName('Head') ?? sitter.root.getObjectByName('head')
    sitter.root.traverse((node) => {
      if (!head && node instanceof THREE.Bone && /head/i.test(node.name)) head = node
    })
    sitter.root.updateMatrixWorld(true)
    const at = head ? new THREE.Vector3().setFromMatrixPosition(head.matrixWorld) : new THREE.Vector3(0, 1.6, 0)
    this.camera.position.set(at.x, at.y + 0.08, at.z + 1.32)
    this.camera.lookAt(at.x, at.y + 0.02, at.z)

    const { renderer, target } = this
    const before = { target: renderer.getRenderTarget(), tone: renderer.toneMapping }
    renderer.setRenderTarget(target)
    renderer.toneMapping = THREE.NoToneMapping
    renderer.render(this.scene, this.camera)
    const pixels = new Uint8Array(SIZE * SIZE * 4)
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels)
    renderer.setRenderTarget(before.target)
    renderer.toneMapping = before.tone
    sitter.dispose()

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SIZE
    const context = canvas.getContext('2d')!
    const image = context.createImageData(SIZE, SIZE)
    for (let y = 0; y < SIZE; y++) image.data.set(pixels.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4)
    context.putImageData(image, 0, 0)
    const url = canvas.toDataURL('image/jpeg', 0.88)
    this.taken.set(id, url)
    return url
  }
}
