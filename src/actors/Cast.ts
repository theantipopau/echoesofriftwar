import * as THREE from 'three'
import type { GameAssets } from '../render/assets'
import type { FoeLook, Look } from '../world/layout'
import type { Point, Terrain } from '../world/terrain'
import { Character } from './Character'

/** Some people in a shot of a tale: one, or ranks of them, standing or on their way somewhere. */
export interface Extras {
  /** Whose looks to wear, dealt out in turn. `hero` is the player. */
  who: string[]
  at: Point
  /** Where they walk to. Without it they stay, facing `yaw`. */
  to?: Point
  yaw?: number
  do?: string
  /** Files across, and rows deep. */
  ranks?: [number, number]
  gap?: number
  pace?: number
}

interface Player { character: Character; from: THREE.Vector2; way: THREE.Vector2; yaw: number; pace: number }

/** The people in a tale. The next shot's are dressed while the present one plays, one a frame, so that no cut stumbles. */
export class Cast {
  private readonly shots = new Map<readonly Extras[], Player[]>()

  constructor(
    private readonly scene: THREE.Scene, private readonly assets: GameAssets, private readonly terrain: Terrain,
    private readonly looks: (who: string, turn: number) => { look: Look; scale?: [number, number, number] },
  ) {}

  /** Dress one more for a shot. False once everybody is ready. */
  private dress(extras: readonly Extras[]): boolean {
    let ready = this.shots.get(extras)
    if (!ready) this.shots.set(extras, (ready = []))
    let index = ready.length
    for (const { who, at, to, yaw = 0, do: clip, ranks: [files, rows] = [1, 1], gap = 1.5, pace = 1.35 } of extras) {
      if (index >= files * rows) {
        index -= files * rows
        continue
      }
      const facing = to ? Math.atan2(to[0] - at[0], to[1] - at[1]) : THREE.MathUtils.degToRad(yaw)
      const loose = (n: number) => (files * rows > 1 ? Math.sin(index * 12.9 + n * 78.2) * gap * 0.13 : 0)
      const [side, back] = [((index % files) - (files - 1) / 2) * gap + loose(1), Math.floor(index / files) * gap * 1.15 + loose(2)]
      const [sin, cos] = [Math.sin(facing), Math.cos(facing)]
      const { look, scale } = this.looks(who[index % who.length], index)
      const character = new Character(this.assets, look, scale)
      character.root.visible = false
      character.root.rotation.y = facing
      character.guarded = false
      if (clip) character.play(clip, { fadeIn: 0.01 })
      // Out of step, as people are.
      character.update(0.02 + 0.31 * (index % 7), to ? pace : 0)
      this.scene.add(character.root)
      ready.push({ character, from: new THREE.Vector2(at[0] + cos * side - sin * back, at[1] - sin * side - cos * back), way: new THREE.Vector2(sin, cos), yaw: facing, pace: to ? pace * (1 + loose(3) * 0.1) : 0 })
      return true
    }
    return false
  }

  update(delta: number, extras: readonly Extras[], next: readonly Extras[], spent: number): void {
    for (const [shot, players] of this.shots) if (shot !== extras && shot !== next) this.clear(shot, players)
    while (this.dress(extras)) { /* all of them, if the shot was skipped to */ }
    this.dress(next)
    for (const { character, from, way, pace } of this.shots.get(extras)!) {
      const [x, z] = [from.x + way.x * pace * spent, from.y + way.y * pace * spent]
      character.root.visible = true
      character.root.position.set(x, this.terrain.height(x, z), z)
      character.update(delta, pace)
    }
  }

  dismiss(): void {
    for (const [shot, players] of this.shots) this.clear(shot, players)
  }

  private clear(shot: readonly Extras[], players: Player[]): void {
    for (const { character } of players) {
      character.root.removeFromParent()
      character.dispose()
    }
    this.shots.delete(shot)
  }
}
