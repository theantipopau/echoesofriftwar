import * as THREE from 'three'

/** Seconds: how long one foot takes to step into place, and when the second one sets off. */
const STEP = 0.18
const SECOND = 0.16
const LIFT = 0.07
/** Only a run needs catching. Someone walking stops within a stride. */
const RUNNING = 3

const [hip, knee, ankle, goal, a, b, axis] = Array.from({ length: 7 }, () => new THREE.Vector3())
const [turn, parent, sole] = Array.from({ length: 3 }, () => new THREE.Quaternion())

interface Leg {
  thigh: THREE.Object3D
  calf: THREE.Object3D
  foot: THREE.Object3D
  /** Where the foot was when the run ended, in the world, but with its height taken from the root. */
  from: THREE.Vector3
  /** Seconds after the run ended when this foot sets off. */
  wait: number
}

/** Stops a run in two steps. One foot holds the ground while the other comes down, and then it follows. */
export class Halt {
  private readonly legs: Leg[]
  private peak = 0
  private time = Infinity

  constructor(private readonly root: THREE.Object3D, body: THREE.Object3D) {
    this.legs = ['l', 'r'].flatMap((side) => {
      const [thigh, calf, foot] = ['thigh', 'calf', 'foot'].map((name) => body.getObjectByName(`${name}_${side}`))
      return thigh && calf && foot ? [{ thigh, calf, foot, from: new THREE.Vector3(), wait: 0 }] : []
    })
  }

  /** Call once the pose is set. A blow, a roll or setting off again calls it off. */
  update(delta: number, speed: number, busy: boolean): void {
    if (delta <= 0) return
    const slowing = speed < this.peak * 0.5
    if (busy || (this.time < Infinity && !slowing)) this.time = Infinity
    else if (this.time === Infinity && this.peak > RUNNING && slowing) this.begin()
    if (busy || slowing) this.peak = this.time < Infinity ? this.peak : 0
    else this.peak = Math.max(speed, this.peak - delta * 10)
    if (this.time === Infinity) return
    this.time += delta
    for (const leg of this.legs) this.place(leg)
    if (this.time > SECOND + STEP) {
      this.time = Infinity
      this.peak = 0
    }
  }

  private begin(): void {
    this.time = 0
    for (const { thigh, foot, from } of this.legs) {
      thigh.updateWorldMatrix(true, true)
      foot.getWorldPosition(from)
      from.y -= this.root.position.y
    }
    const [left, right] = this.legs
    if (!right) return
    // The lower foot has the weight on it.
    left.wait = left.from.y < right.from.y ? SECOND : 0
    right.wait = SECOND - left.wait
  }

  private place({ thigh, calf, foot, from, wait }: Leg): void {
    thigh.updateWorldMatrix(true, true)
    foot.getWorldPosition(ankle)
    const t = THREE.MathUtils.clamp((this.time - wait) / STEP, 0, 1)
    const ease = t * t * (3 - 2 * t)
    goal.copy(from).setY(from.y + this.root.position.y)
    // A foot caught in the air comes down first.
    goal.y = THREE.MathUtils.lerp(goal.y, ankle.y, Math.max(ease, Math.min(1, this.time / 0.08)))
    goal.lerp(ankle, ease)
    goal.y += Math.sin(t * Math.PI) * LIFT * Math.min(1, Math.hypot(from.x - ankle.x, from.z - ankle.z) / 0.3)
    foot.getWorldQuaternion(sole)
    thigh.getWorldPosition(hip)
    calf.getWorldPosition(knee)
    const [upper, lower] = [hip.distanceTo(knee), knee.distanceTo(ankle)]
    const reach = THREE.MathUtils.clamp(hip.distanceTo(goal), Math.abs(upper - lower) + 0.01, (upper + lower) * 0.998)
    // Bend the knee until the leg is the right length, then swing it from the hip.
    a.subVectors(hip, knee).normalize()
    b.subVectors(ankle, knee).normalize()
    const now = a.angleTo(b)
    if (now > 3.13) axis.set(-1, 0, 0).applyQuaternion(this.root.quaternion)
    else axis.crossVectors(a, b).normalize()
    const wanted = Math.acos(THREE.MathUtils.clamp((upper * upper + lower * lower - reach * reach) / (2 * upper * lower), -1, 1))
    rotate(calf, turn.setFromAxisAngle(axis, wanted - now))
    foot.getWorldPosition(ankle)
    rotate(thigh, turn.setFromUnitVectors(a.subVectors(ankle, hip).normalize(), b.subVectors(goal, hip).normalize()))
    // The sole keeps the angle it had.
    foot.quaternion.copy(foot.parent!.getWorldQuaternion(parent).invert().multiply(sole))
    foot.updateWorldMatrix(false, true)
  }
}

/** Turn a bone by a rotation given in the world. */
function rotate(bone: THREE.Object3D, by: THREE.Quaternion): void {
  bone.parent!.getWorldQuaternion(parent)
  bone.quaternion.premultiply(parent).premultiply(by).premultiply(parent.invert())
  bone.updateWorldMatrix(false, true)
}
