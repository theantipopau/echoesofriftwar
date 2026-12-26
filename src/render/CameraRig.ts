import * as THREE from 'three'
import type { Physics } from '../world/Physics'
import { UNDERGROUND_X, type Terrain } from '../world/terrain'

const PITCH = 0.5
/** Metres ahead of the player to look, which leaves room for the horizon. */
const AHEAD = 2.4
const damp = THREE.MathUtils.damp

/** Three-quarter camera: follows, leads the way you run, and stays out of walls. */
export class CameraRig {
  yaw: number
  /** In a house: the walls open for the camera, so nothing need push it in. */
  indoors = false
  private distance = 13.5
  private wanted = 13.5
  private clear = 13.5
  private trauma = 0
  private near = 0
  private readonly partner = new THREE.Vector3()
  private readonly pose = { from: new THREE.Vector3(), to: new THREE.Vector3(), eye: new THREE.Vector3(), aim: new THREE.Vector3() }
  /** Turning speed, from the settings. */
  speed = 1
  steady = false
  private readonly focus = new THREE.Vector3()
  private readonly lead = new THREE.Vector3()
  private readonly back = new THREE.Vector3()

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly physics: Physics, private readonly terrain: Terrain, yaw: number) {
    this.yaw = yaw
  }

  snap(target: THREE.Vector3): void {
    this.focus.copy(target)
    this.lead.set(0, 0, 0)
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount)
  }

  /** Go to a distance at once. */
  zoom(distance: number): void {
    this.wanted = this.distance = this.clear = distance
  }

  /** Stand still and look at someone's face, or round a view. */
  hold(eye: THREE.Vector3, aim: THREE.Vector3): void {
    this.camera.position.copy(eye)
    this.camera.position.y = Math.max(eye.y, this.terrain.height(eye.x, eye.z) + 0.5)
    this.camera.lookAt(aim)
  }

  update(delta: number, target: THREE.Vector3, velocity: THREE.Vector3, control: { turn: number; zoom: number }, time: number, partner: THREE.Vector3 | null = null): void {
    this.yaw += control.turn * this.speed
    this.wanted = THREE.MathUtils.clamp(this.wanted + control.zoom * 1.4, 6, 22)
    this.distance = damp(this.distance, this.wanted, 8, delta)
    // On a horse, look no further ahead than for a run, or the rider slides off the bottom of the screen.
    const lead = 0.34 * Math.min(1, 6 / Math.max(6, Math.hypot(velocity.x, velocity.z)))
    this.lead.x = damp(this.lead.x, velocity.x * lead, 2.6, delta)
    this.lead.z = damp(this.lead.z, velocity.z * lead, 2.6, delta)
    this.focus.x = damp(this.focus.x, target.x, 14, delta)
    this.focus.y = damp(this.focus.y, target.y, 7, delta)
    this.focus.z = damp(this.focus.z, target.z, 14, delta)

    // Lower and flatter when close in, so the horizon shows.
    // Below ground, look down over the tops of the walls.
    const under = target.x > UNDERGROUND_X && !this.indoors
    const pitch = under ? 1.02 : PITCH * THREE.MathUtils.mapLinear(this.distance, 6, 22, 0.5, 1.45)
    const flat = Math.cos(pitch)
    this.back.set(-Math.sin(this.yaw) * flat, Math.sin(pitch), -Math.cos(this.yaw) * flat)
    const eye = { x: this.focus.x, y: this.focus.y + 1.5, z: this.focus.z }
    const free = Math.max(under ? 1.4 : 2.6, this.indoors ? 99 : this.physics.probe(eye, this.back, this.distance + 0.4) - 0.4)
    this.clear = free < this.clear ? damp(this.clear, free, 22, delta) : damp(this.clear, free, 3, delta)
    const reach = Math.min(this.distance, this.clear)

    const { camera } = this
    camera.position.set(eye.x + this.lead.x, eye.y, eye.z + this.lead.z).addScaledVector(this.back, reach)
    camera.position.y = Math.max(camera.position.y, this.terrain.height(camera.position.x, camera.position.z) + 0.8)
    const ahead = AHEAD * (reach / this.distance)
    const { pose } = this
    pose.aim.set(eye.x + this.lead.x + Math.sin(this.yaw) * ahead, eye.y, eye.z + this.lead.z + Math.cos(this.yaw) * ahead)

    // In conversation, come round to look over the player's shoulder.
    if (partner) this.partner.copy(partner)
    this.near = damp(this.near, partner ? 1 : 0, 4.5, delta)
    if (this.near > 0.002) {
      const across = pose.to.copy(this.partner).sub(target).setY(0).normalize()
      pose.eye.set(target.x - across.x * 1.7 - across.z * 0.95, target.y + 1.95, target.z - across.z * 1.7 + across.x * 0.95)
      pose.from.set(target.x, target.y + 1.6, target.z)
      const away = pose.eye.clone().sub(pose.from)
      const length = away.length()
      const room = Math.min(1, this.physics.probe(pose.from, away.normalize(), length + 0.2) / (length + 0.2))
      pose.eye.lerpVectors(pose.from, pose.eye, Math.max(0.35, room))
      const ease = this.near * this.near * (3 - 2 * this.near)
      camera.position.lerp(pose.eye, ease)
      pose.aim.lerp(pose.to.set(this.partner.x, this.partner.y + 1.42, this.partner.z), ease)
    }
    camera.lookAt(pose.aim)

    this.trauma = Math.max(0, this.trauma - delta * 2.4)
    const jolt = this.steady ? 0 : this.trauma * this.trauma
    camera.rotation.z += jolt * 0.035 * Math.sin(time * 71)
    camera.translateX(jolt * 0.28 * Math.sin(time * 83 + 1))
    camera.translateY(jolt * 0.28 * Math.sin(time * 97 + 2))
  }
}
