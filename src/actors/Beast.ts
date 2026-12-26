import * as THREE from 'three'
import type { GameAssets } from '../render/assets'
import { addDetail } from '../render/detail'
import type { Body } from './Character'

/** Seconds at which each blow lands in the shared clips, so a beast keeps the same time as a swordsman. */
interface Act {
  clip: string
  time: number
  rate: number
  hold: boolean
  hit: number
  length: number
}

/** An animal foe: rigid parts on hinges, posed in code. */
export class Beast implements Body {
  readonly root = new THREE.Group()
  readonly height: number
  private readonly stand: number
  private readonly body: THREE.Object3D
  private readonly legs: THREE.Object3D[] = []
  private head: THREE.Object3D | undefined
  private readonly materials: THREE.MeshStandardMaterial[] = []
  private readonly glow: THREE.Color[] = []
  private act: Act | null = null
  private phase = Math.random() * 6
  private flashTime = 0

  constructor(private readonly assets: GameAssets, readonly model: string, scale: [number, number, number] = [1, 1, 1]) {
    const source = assets.env.get(model)
    if (!source) throw new Error(`Unknown beast "${model}"`)
    this.body = source.clone()
    // A beast turns about its middle, which the model holds at its own height.
    this.stand = source.position.y * scale[1]
    this.body.position.set(0, this.stand, 0)
    this.body.scale.set(...scale)
    this.root.add(this.body)
    this.body.traverse((node) => {
      if (/_leg\d$/.test(node.name)) this.legs.push(node)
      if (/_head$/.test(node.name)) this.head = node
      if (!(node instanceof THREE.Mesh)) return
      node.material = (node.material as THREE.MeshStandardMaterial).clone()
      addDetail(node.material, true)
      this.materials.push(node.material)
      this.glow.push(node.material.emissive.clone())
    })
    this.height = new THREE.Box3().setFromObject(this.body).max.y
  }

  play(clip: string, { rate = 1, hold = false } = {}): void {
    const info = this.assets.clipInfo[clip]
    this.act = { clip, time: 0, rate, hold, hit: info?.hit?.[0] ?? 0.3, length: info?.duration ?? 0.8 }
  }

  setRate(rate: number): void {
    if (this.act) this.act.rate = rate
  }

  stop(): void {
    this.act = null
  }

  flinch(): void { /* Its own `Hit` is enough. */ }

  flash(): void {
    this.flashTime = 0.11
  }

  update(delta: number, speed: number): void {
    const { body, head, legs } = this
    const crawls = legs.length > 4
    this.phase += delta * (crawls ? 4 + speed * 5 : 2 + speed * 2.6)
    const stride = Math.min(0.85, speed * 0.22)
    legs.forEach((leg, i) => {
      const beat = Math.sin(this.phase + (i % 4 === 0 || i % 4 === 3 ? 0 : Math.PI) + (crawls ? Math.floor(i / 2) * 0.6 : 0))
      if (crawls) leg.rotation.set(Math.max(0, beat) * -stride * 0.3, beat * stride * 0.5, 0)
      else leg.rotation.x = beat * stride
    })
    const breath = Math.sin(this.phase * 0.7) * 0.012
    let [pitch, lift, reach, roll, nod] = [0, breath + Math.abs(Math.sin(this.phase)) * stride * 0.07, 0, 0, speed > 2 ? 0.25 : 0.05]

    const { act } = this
    if (act) {
      act.time += delta * act.rate
      if (act.clip === 'Death') {
        const fall = Math.min(1, act.time / 0.55)
        roll = fall * fall * (crawls ? 3.0 : 1.5)
        lift = crawls ? fall * 0.75 : -fall * 0.02
        legs.forEach((leg) => (leg.rotation.x = fall * 0.6))
      } else if (act.clip === 'Hit') {
        const jolt = Math.exp(-act.time * 9)
        pitch = -0.35 * jolt
        reach = -0.25 * jolt
      } else {
        // Crouch, spring at the moment of the blow, and settle.
        const coil = Math.min(1, act.time / act.hit)
        const after = Math.max(0, act.time - act.hit)
        const spring = after > 0 ? Math.exp(-after * 5) : 0
        pitch = after > 0 ? -0.42 * spring : 0.16 * coil
        reach = after > 0 ? 0.95 * spring : -0.32 * coil
        lift += after > 0 ? 0.34 * spring : -0.10 * coil
        nod = after > 0 ? -0.5 * spring : 0.35 * coil
      }
      if (act.time > act.length && !act.hold) this.act = null
    }
    const ease = 1 - Math.exp(-delta * 26)
    body.rotation.x += (pitch - body.rotation.x) * ease
    body.rotation.z += (roll - body.rotation.z) * ease
    body.position.y += (this.stand * (act?.clip === 'Death' ? 1 - Math.min(1, act.time / 0.55) * 0.55 : 1) + lift - body.position.y) * ease
    body.position.z += (reach - body.position.z) * ease
    if (head) head.rotation.x += (nod - head.rotation.x) * ease

    if (this.flashTime > 0) {
      this.flashTime = Math.max(0, this.flashTime - delta)
      const flash = this.flashTime > 0 ? 0.32 : 0
      this.materials.forEach((material, i) => {
        material.emissive.copy(this.glow[i])
        if (flash) material.emissive.addScalar(flash)
      })
    }
  }

  getBlade(): boolean {
    return false
  }

  dispose(): void {
    this.root.removeFromParent()
    // As for a Character: not while their shaders are still being built.
    void Promise.resolve(this.root.userData.cold).then(() => this.materials.forEach((material) => material.dispose()))
  }
}
