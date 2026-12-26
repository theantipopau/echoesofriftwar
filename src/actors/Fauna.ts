import * as THREE from 'three'
import type { GameAssets } from '../render/assets'
import type { HerdData } from '../world/layout'
import type { Point, Terrain } from '../world/terrain'
import { turnTowards } from './Character'

/** How far each kind roams, how close you may come, and how fast it bolts. */
const HABITS: Record<string, { range: number; shy: number; bolt: number }> = {
  sheep: { range: 7, shy: 4, bolt: 3 },
  deer: { range: 12, shy: 15, bolt: 8.5 },
  cow: { range: 9, shy: 2, bolt: 1.6 },
  horse: { range: 9, shy: 2.5, bolt: 5 },
  horse_grey: { range: 9, shy: 2.5, bolt: 5 },
  hen: { range: 4, shy: 2.2, bolt: 2.6 },
  rabbit: { range: 8, shy: 9, bolt: 6.5 },
  goat: { range: 11, shy: 4, bolt: 5.5 },
  fox: { range: 16, shy: 13, bolt: 8 },
  heron: { range: 3, shy: 9, bolt: 3 },
  seal: { range: 2, shy: 5, bolt: 1.4 },
}

interface Grazer {
  /** Metres from the ground to the origin of the model. */
  stand: number
  kind: string
  root: THREE.Object3D
  head?: THREE.Object3D
  legs: THREE.Object3D[]
  home: THREE.Vector3
  range: number
  goal: THREE.Vector3
  yaw: number
  rest: number
  speed: number
  phase: number
  /** Distance at which it bolts, and how fast. */
  shy: number
  bolt: number
}

/** Livestock, game and gulls: rigid parts, moved in code. */
export class Fauna {
  private readonly grazers: Grazer[] = []
  private readonly gulls: Array<{ root: THREE.Object3D; wings: THREE.Object3D[]; centre: Point; radius: number; height: number; phase: number }> = []

  constructor(private readonly scene: THREE.Scene, assets: GameAssets, private readonly terrain: Terrain, herds: HerdData[]) {
    const spread = (at: Point, radius: number): Point => {
      const [angle, distance] = [Math.random() * 6.28, Math.sqrt(Math.random()) * radius]
      return [at[0] + Math.cos(angle) * distance, at[1] + Math.sin(angle) * distance]
    }
    for (const { kind, at: centre, radius, count } of herds) {
      for (let i = 0; i < count; i++) {
        if (kind !== 'gull') {
          const { range, shy, bolt } = HABITS[kind]
          this.addGrazer(kind, assets.env.get(kind)!, spread(centre, radius), range, shy, bolt)
          continue
        }
        const root = assets.env.get('gull')!.clone()
        scene.add(root)
        this.gulls.push({ root, wings: ['gull_wing_l', 'gull_wing_r'].map((name) => root.getObjectByName(name)!), centre, radius: 9 + Math.random() * 20, height: 9 + Math.random() * 12, phase: Math.random() * 6.28 })
      }
    }
  }

  /** The models hang from the middle of the back, so each must be lifted by the height of its own. */
  private addGrazer(kind: string, source: THREE.Object3D, [x, z]: Point, range: number, shy: number, bolt: number): void {
    const root = source.clone()
    const home = new THREE.Vector3(x, 0, z)
    root.scale.multiplyScalar(0.88 + Math.random() * 0.24)
    const stand = source.position.y * (root.scale.y / source.scale.y)
    root.position.set(x, this.terrain.height(x, z) + stand, z)
    this.scene.add(root)
    const legs: THREE.Object3D[] = []
    let head: THREE.Object3D | undefined
    root.traverse((node) => {
      if (/_leg\d$/.test(node.name)) legs.push(node)
      if (/_head$/.test(node.name)) head = node
    })
    this.grazers.push({ kind, stand, root, head, legs, home, range, goal: home.clone(), yaw: Math.random() * 6.28, rest: Math.random() * 8, speed: 0, phase: Math.random() * 6, shy, bolt })
  }

  /** One of the beasts within earshot, if there are any. */
  within(at: THREE.Vector3, reach: number): { kind: string; at: THREE.Vector3 } | null {
    const near = this.grazers.filter(({ root }) => root.position.distanceTo(at) < reach)
    const one = near[Math.floor(Math.random() * near.length)]
    return one ? { kind: one.kind, at: one.root.position } : null
  }

  update(delta: number, time: number, player: THREE.Vector3): void {
    for (const animal of this.grazers) this.graze(animal, delta, time, player)
    for (const gull of this.gulls) {
      const angle = time * (5 / gull.radius) + gull.phase
      gull.root.visible = Math.hypot(gull.centre[0] - player.x, gull.centre[1] - player.z) < 220
      if (!gull.root.visible) continue
      const [x, z] = [gull.centre[0] + Math.cos(angle) * gull.radius, gull.centre[1] + Math.sin(angle) * gull.radius]
      gull.root.position.set(x, gull.height + Math.sin(time * 0.6 + gull.phase) * 1.8, z)
      gull.root.rotation.set(0, -angle, 0.32, 'YXZ')
      // Beat for a while, then glide.
      const beat = Math.sin(time * 9 + gull.phase * 5) * 0.5 * THREE.MathUtils.smoothstep(Math.sin(time * 0.5 + gull.phase * 3), -0.2, 0.3)
      gull.wings[0].rotation.z = beat + 0.12
      gull.wings[1].rotation.z = -beat - 0.12
    }
  }

  private graze(animal: Grazer, delta: number, time: number, player: THREE.Vector3): void {
    const { root, goal, home } = animal
    const away = Math.hypot(root.position.x - player.x, root.position.z - player.z)
    root.visible = away < 130
    if (!root.visible) return
    let want = 0
    if (away < animal.shy) {
      const angle = Math.atan2(root.position.x - player.x, root.position.z - player.z) + Math.sin(animal.phase) * 0.6
      goal.set(root.position.x + Math.sin(angle) * animal.shy, 0, root.position.z + Math.cos(angle) * animal.shy)
      animal.rest = 1 + Math.random() * 3
    }
    const gap = Math.hypot(goal.x - root.position.x, goal.z - root.position.z)
    if (gap > 0.6) {
      want = away < animal.shy * 1.8 && animal.speed > 1 || away < animal.shy ? animal.bolt : 0.7
      animal.yaw = turnTowards(animal.yaw, Math.atan2(goal.x - root.position.x, goal.z - root.position.z), delta * (want > 1 ? 7 : 2))
    } else if ((animal.rest -= delta) < 0) {
      const angle = Math.random() * 6.28
      goal.set(home.x + Math.cos(angle) * animal.range * Math.random(), 0, home.z + Math.sin(angle) * animal.range * Math.random())
      animal.rest = 4 + Math.random() * 9
    }
    animal.speed = THREE.MathUtils.damp(animal.speed, want, 5, delta)
    const [x, z] = [root.position.x + Math.sin(animal.yaw) * animal.speed * delta, root.position.z + Math.cos(animal.yaw) * animal.speed * delta]
    const dry = (x: number, z: number) => this.terrain.waterLevel(x, z) < this.terrain.height(x, z)
    // The river can come up round one that is standing in its bed: then it wades home.
    const caught = !dry(root.position.x, root.position.z)
    if (caught) goal.copy(home)
    if ((caught || dry(x, z)) && this.terrain.slope(x, z) < 1) root.position.set(x, this.terrain.height(x, z) + animal.stand, z)
    else goal.copy(root.position)

    animal.phase += delta * (2.5 + animal.speed * 2)
    const stride = Math.min(0.6, animal.speed * 0.35)
    animal.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(animal.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * stride))
    root.rotation.y = animal.yaw
    if (animal.head) {
      const down = animal.speed < 0.2 && Math.sin(time * 0.25 + animal.home.x) > -0.4 ? 0.85 + Math.sin(time * 4 + animal.home.z) * 0.05 : 0
      animal.head.rotation.x = THREE.MathUtils.damp(animal.head.rotation.x, down, 3, delta)
    }
  }
}
