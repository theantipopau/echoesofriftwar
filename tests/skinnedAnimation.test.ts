/**
 * Skinned character models: one rig per entity, posed by the shipped animator.
 *
 * The character registry used to build every entity from a hidden template by
 * re-parenting the loaded *meshes*. A skinned glTF keeps its rig in a separate
 * node tree, so all instances ended up sharing one skeleton -- which was
 * survivable while nothing posed it, and not survivable the moment
 * CharacterAnimator started writing to rig joints.
 *
 * This drives the real glTF loader under a NullEngine against a local static
 * server, so the proof needs no browser, no frame loop and no screenshot -- the
 * preview environment could not measure a stride reliably, and a test that
 * trusts requestAnimationFrame would inherit the same weakness.
 *
 * The retired clip path is what made this file hard. It used to carry a bake
 * script's constant `Jog_Fwd_Loop`, a re-target step, a per-instance
 * AnimationGroup and a weight blend, all of it to play a pose that never
 * changed. `tests/flatAnimationChannels.test.ts` is what stops that returning.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine'
import { Scene } from '@babylonjs/core/scene'
import { SceneLoader } from '@babylonjs/core/Loading/sceneLoader'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { Bone } from '@babylonjs/core/Bones/bone'
import { CharacterAnimator } from '../src/systems/visual/characterAnimator'
import { createCharacterModelInstance } from '../src/systems/visual/characterModelRegistry'
// Same side-effect imports main.ts uses. Without the loader registration the
// import is a no-op.
import '@babylonjs/loaders/glTF'

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public')
const OUTFIT_FOLDER = 'models/outfits/'
const OUTFIT_FILE = 'Male_Peasant.gltf'

const MIME: Record<string, string> = {
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
}

/**
 * Babylon's file loader goes through XMLHttpRequest unconditionally, and
 * node's fetch cannot read file:// URLs, so the assets are served over loopback
 * and this is the smallest XMLHttpRequest that satisfies Tools.RequestFile:
 * readystatechange, DONE, status and either response or responseText.
 */
function installXMLHttpRequestShim(): void {
  const globals = globalThis as unknown as { XMLHttpRequest?: unknown }
  if (globals.XMLHttpRequest) {
    return
  }

  class NodeXMLHttpRequest {
    static readonly DONE = 4
    readyState = 0
    status = 0
    statusText = ''
    response: unknown = null
    responseText = ''
    responseURL = ''
    responseType = ''
    onreadystatechange: (() => void) | null = null
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    onprogress: (() => void) | null = null
    private url = ''
    private readonly listeners = new Map<string, Array<() => void>>()

    open(_method: string, url: string): void {
      this.url = url
      this.readyState = 1
    }
    setRequestHeader(): void {}
    getResponseHeader(): string | null {
      return null
    }
    addEventListener(type: string, handler: () => void): void {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), handler])
    }
    removeEventListener(type: string, handler: () => void): void {
      this.listeners.set(type, (this.listeners.get(type) ?? []).filter((fn) => fn !== handler))
    }
    abort(): void {}

    async send(): Promise<void> {
      try {
        // `assetPath` is baked to a root-relative URL at build time, so the
        // registry under test asks for `/models/...`; resolve that against the
        // loopback server the same way a browser resolves it against its origin.
        const url = this.url.startsWith('/') ? `${assetOrigin}${this.url.slice(1)}` : this.url
        const response = await fetch(url)
        this.status = response.status
        this.statusText = response.statusText
        this.responseURL = response.url
        if (this.responseType === 'arraybuffer') {
          this.response = await response.arrayBuffer()
        } else {
          this.responseText = await response.text()
          this.response = this.responseText
        }
        this.readyState = NodeXMLHttpRequest.DONE
      } catch {
        this.status = 0
        this.readyState = NodeXMLHttpRequest.DONE
        this.onerror?.()
        this.emit('loadend')
        return
      }
      this.onreadystatechange?.()
      this.emit('readystatechange')
      this.onload?.()
      this.emit('loadend')
    }

    private emit(type: string): void {
      for (const handler of this.listeners.get(type) ?? []) {
        handler()
      }
    }
  }

  globals.XMLHttpRequest = NodeXMLHttpRequest
}

let engine: NullEngine
let scene: Scene
let server: http.Server
let assetRoot = ''
/** Origin the shim resolves root-relative asset URLs against, set once listening. */
let assetOrigin = ''

function startStaticServer(): Promise<http.Server> {
  const created = http.createServer((request, response) => {
    const requested = decodeURIComponent((request.url ?? '/').split('?')[0]).replace(/^\/+/, '')
    const file = path.join(PUBLIC_DIR, requested)
    if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      response.writeHead(404).end('not found')
      return
    }
    response.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(response)
  })
  return new Promise((resolve) => {
    created.listen(0, '127.0.0.1', () => {
      const address = created.address()
      const port = typeof address === 'object' && address ? address.port : 0
      assetRoot = `http://127.0.0.1:${port}/`
      resolve(created)
    })
  })
}

/** One entity's own parse of a skinned model, rooted at its own node. */
async function importEntity(name: string): Promise<{ root: TransformNode; bones: Bone[]; clips: number; mesh: Mesh }> {
  // Folder as rootUrl, file as filename, exactly how the registry calls it, so
  // the glTF's relative buffer URI resolves the same way it does in the app.
  const result = await SceneLoader.ImportMeshAsync('', assetRoot + OUTFIT_FOLDER, OUTFIT_FILE, scene)
  const root = new TransformNode(name, scene)
  const skinned = result.meshes.filter((mesh) => Boolean((mesh as Mesh).skeleton)) as Mesh[]
  expect(skinned.length).toBeGreaterThan(0)
  // Walk up from a skinned mesh to the node the loader rooted the file at --
  // the glTF scene root arrives as a Mesh, so it is not the parentless entry
  // in result.transformNodes. This mirrors the registry's importPerEntity.
  let loadedRoot: { parent: unknown } | null = skinned[0]
  while (loadedRoot?.parent) {
    loadedRoot = loadedRoot.parent as { parent: unknown }
  }
  if (loadedRoot) {
    ;(loadedRoot as unknown as { parent: TransformNode | null }).parent = root
  }
  return { root, bones: skinned[0].skeleton!.bones, clips: result.animationGroups.length, mesh: skinned[0] }
}

/** Every rig joint of an instance, by name: descendants that are not geometry. */
function rigJoints(root: TransformNode): Map<string, TransformNode> {
  const geometry = new Set(root.getChildMeshes(false))
  const joints = new Map<string, TransformNode>()
  for (const node of root.getDescendants(false)) {
    if (node instanceof TransformNode && !geometry.has(node) && node.name && !joints.has(node.name)) {
      joints.set(node.name, node)
    }
  }
  return joints
}

type Quat = { x: number; y: number; z: number; w: number }

/**
 * The four component copy.
 *
 * Spreading a quaternion copies Babylon's `_x/_y/_z/_w` internals and silently
 * yields NaN, so a bind pose has to be taken by hand.
 */
function quat(node: TransformNode): Quat | null {
  const q = node.rotationQuaternion
  return q ? { x: q.x, y: q.y, z: q.z, w: q.w } : null
}

function deviation(node: TransformNode, bind: Quat): number {
  const current = quat(node)
  if (!current) return 0
  return Math.hypot(current.x - bind.x, current.y - bind.y, current.z - bind.z, current.w - bind.w)
}

/** Signed local X rotation relative to the joint's bind quaternion. */
function swingFromBind(node: TransformNode, bind: Quat): number {
  const current = quat(node)
  if (!current) return 0
  const currentRotation = Quaternion.FromArray([current.x, current.y, current.z, current.w])
  const bindRotation = Quaternion.FromArray([bind.x, bind.y, bind.z, bind.w])
  const relative = currentRotation.multiply(bindRotation.conjugate())
  return 2 * Math.atan2(relative.x, relative.w)
}

/**
 * A node's world position, composed from the transforms above it.
 *
 * `getWorldMatrix()` alone is not an instrument here: a child's cached world
 * matrix is built from its parent's *cached* matrix, so reading one node reports
 * the previous frame's pose for everything above it. Refreshing ancestors first
 * is what makes a "did the foot move" number mean what it says.
 */
function worldXZ(node: TransformNode): { x: number; y: number; z: number } {
  const chain: TransformNode[] = []
  for (let walk = node; walk; walk = walk.parent) chain.push(walk)
  // Root first, then down. A node's world matrix is built from its parent's
  // *cached* one, so refreshing bottom-up leaves every node reading the frame
  // before last and the whole measurement comes out as zero travel.
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    chain[index].computeWorldMatrix(true)
  }
  const m = node.getWorldMatrix().m
  return { x: m[12], y: m[13], z: m[14] }
}

/**
 * How far a foot slides across the ground while an attack runs, in model units.
 *
 * `travelling` moves the host with the stride, so the foot is measured relative
 * to the ground under it. A stride that is doing its job keeps that near zero.
 */
function footSlideDuringAttack(
  animator: CharacterAnimator,
  foot: TransformNode,
  host: TransformNode,
  travelling: boolean,
): { slide: number; lift: number } {
  const speed = 3.2
  const frame = 1 / 60
  const home = host.position.clone()
  // The window has to stay inside the swing. The stride advances by distance, so
  // 0.8s at walking speed is only about half a leg cycle and the foot's height
  // then depends on where the window started -- measuring the window, not the
  // stride. A travelling attacker therefore gets a longer swing, which is the
  // caller's timing to choose, so the window can cover a whole cycle.
  const duration = travelling ? 2 : 0.8
  const samples = Math.ceil(duration / frame)
  let travelled = 0
  const step = (moving: boolean): void => {
    // Along Z, because that is the direction the stride advances the feet: the
    // swing is a rotation about local X, so a foot travels in the YZ plane and
    // forward is Z. Travelling along any other axis walks the character
    // sideways, which turns a correct stride into a 0.6-unit ground slide.
    // Accumulated, not an absolute offset, or the host only ever steps once.
    if (moving) {
      travelled += speed * frame
      host.position.z = home.z + travelled
    }
    animator.update(moving, moving ? speed : 0, frame)
  }
  for (let index = 0; index < 30; index += 1) step(travelling)

  animator.playAttack(duration, 1)
  const points: Array<{ z: number; y: number }> = []
  for (let index = 0; index < samples; index += 1) {
    step(travelling)
    // Stop when the swing ends. The frame after it, the idle clock takes the
    // legs back into their breath sway, and counting that as swing motion makes
    // a perfectly still planted foot look like it travelled half a unit.
    if (animator.currentState !== 'attack') break
    const at = worldXZ(foot)
    // Relative to the ground, so the body's own travel cancels.
    points.push({ z: at.z - host.position.z, y: at.y })
  }
  host.position.copyFrom(home)

  // Skip the first two samples: they carry the entry into the attack pose and
  // the loader's first bone-link composition, neither of which is foot motion.
  let slide = 0
  for (let index = 3; index < points.length; index += 1) {
    slide += Math.abs(points[index].z - points[index - 1].z)
  }
  const heights = points.map((point) => point.y)
  return { slide, lift: Math.max(...heights) - Math.min(...heights) }
}

beforeAll(async () => {
  installXMLHttpRequestShim()
  server = await startStaticServer()
  assetOrigin = assetRoot
  engine = new NullEngine()
  scene = new Scene(engine)
  scene.activeCamera = new FreeCamera('proof_camera', new Vector3(0, 1, -4), scene)
}, 30000)

afterAll(async () => {
  await scene?.dispose()
  engine?.dispose()
  await new Promise<void>((resolve) => server?.close(() => resolve()))
}, 10000)

describe('skinned outfit loaded per entity', () => {
  it('gives each entity its own skeleton and its own bone objects', async () => {
    const a = await importEntity('entity_a')
    const b = await importEntity('entity_b')

    expect(a.bones.length).toBe(65)
    expect(b.bones.length).toBe(65)

    // Distinct Skeleton instances...
    expect(a.bones[0].getSkeleton()).not.toBe(b.bones[0].getSkeleton())
    // ...and distinct Bone objects, so posing one cannot move the other.
    expect(a.bones[0]).not.toBe(b.bones[0])
    expect(a.bones.map((bone) => bone.name)).toEqual(b.bones.map((bone) => bone.name))
    expect(a.root).not.toBe(b.root)
  }, 30000)

  it('carries no clip, so nothing has to be re-targeted or kept alive', async () => {
    // The pack's one clip was 195 channels whose every keyframe held the same
    // value: a running animation that plays a constant pose. It is out of the
    // shipped assets, and this is the assertion that it stays out. A clip coming
    // back would be a clip nothing plays, which is the silent failure this file
    // exists to prevent.
    const entity = await importEntity('entity_no_clip')
    expect(entity.clips).toBe(0)
    expect(scene.animationGroups.length).toBe(0)
  }, 30000)

  it("binds the rig's own joints and swings them about their rest pose", async () => {
    // The animator's whole job for a skinned model: find the joints by name in
    // the instance's own rig, and rotate them. No mesh is repositioned, because
    // the rig is already a hierarchy and does its own forward kinematics.
    const target = await importEntity('entity_animator_target')
    const bystander = await importEntity('entity_animator_bystander')
    const joints = rigJoints(target.root)
    expect(joints.has('thigh_l')).toBe(true)
    expect(joints.has('upperarm_l')).toBe(true)

    const animator = CharacterAnimator.attach(target.root)
    expect(animator).not.toBeNull()

    // A bind pose is a per-instance read, taken before anything has posed it.
    const bind = quat(joints.get('thigh_l')!)
    expect(bind).not.toBeNull()
    const bystanderThigh = rigJoints(bystander.root).get('thigh_l')!
    const bystanderBind = quat(bystanderThigh)
    expect(bystanderBind).not.toBeNull()

    animator!.update(true, 3, 1 / 60)
    // Moved off the bind pose...
    expect(deviation(joints.get('thigh_l')!, bind!)).toBeGreaterThan(0.01)
    // ...and the bystander is untouched, which is the per-instance guarantee.
    expect(deviation(bystanderThigh, bystanderBind!)).toBe(0)
  }, 30000)

  it('swings a leg through a stride and leaves the mesh skinning matrices moved', async () => {
    // The assertion the whole feature rests on. `getTransformMatrices` is the
    // flat Float32Array Babylon uploads as bone matrices -- what the vertex
    // shader actually uses. If it does not change, the character is a statue
    // that merely reports that it is animating, which is exactly what a
    // constant clip looked like from here.
    //
    // The shape of that array matters: 16 floats per bone in one buffer, not an
    // array of matrices. An earlier probe indexed it as though it were nested
    // and summed zeros.
    const target = await importEntity('entity_deform_target')
    const skinned = target.mesh
    const skeleton = skinned.skeleton!
    const animator = CharacterAnimator.attach(target.root)
    expect(animator).not.toBeNull()

    const skinSignature = (): number => {
      skeleton.prepare(true)
      const flat = skeleton.getTransformMatrices(skinned) as unknown as ArrayLike<number>
      let sum = 0
      for (let index = 0; index < flat.length; index += 1) {
        sum += Math.abs(flat[index])
      }
      return sum
    }

    // The bind pose is the baseline, so the walking comparison is against the
    // mesh's own rest state rather than against whatever a previous test left.
    const bindSum = skinSignature()
    animator!.update(true, 3, 1 / 60)
    expect(Math.abs(skinSignature() - bindSum)).toBeGreaterThan(1e-3)

    // And a stride, not a nudge. The hip sweeps a real arc through the cycle:
    // a constant "animation" cannot do that no matter how it is sampled.
    const thigh = rigJoints(target.root).get('thigh_l')!
    const bind = quat(thigh)!
    const samples: number[] = []
    let peak = 0
    for (let frame = 0; frame < 120; frame += 1) {
      animator!.update(true, 3, 1 / 60)
      const current = deviation(thigh, bind)
      samples.push(current)
      peak = Math.max(peak, current)
    }
    expect(peak).toBeGreaterThan(0.05)
    // A quarter cycle apart the hip is on the other side of its travel, which is
    // what a cycle is and what a constant is not.
    expect(Math.abs(samples[10] - samples[40])).toBeGreaterThan(0.01)
  }, 30000)

  it('binds the knee on the real rig, which names it calf, and reports when it cannot', async () => {
    // Three exporters spell one joint three ways: `shin` on the flat outfits,
    // `lowerleg` on the creatures, `calf` on this rig -- the one the game spawns
    // as a goblin. The leg spec knew only the first two, so the chain bound hip
    // straight to ankle, and the `>= 2` gate read a two-of-three chain as a whole
    // one. Nothing warned, for three passes, about a leg with no knee.
    const target = await importEntity('entity_knee_target')
    const joints = rigJoints(target.root)
    // The rig really does carry a knee; this is not a spec asking for a joint
    // the asset lacks.
    expect(joints.has('calf_l')).toBe(true)
    expect(joints.has('calf_r')).toBe(true)

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const animator = CharacterAnimator.attach(target.root)
      expect(animator).not.toBeNull()
      // Asked of the animator rather than read off its private bind structures.
      // Those are two different shapes now -- a flat chain has `segments`, a rig
      // chain has `joints` -- so a test that read them would be asserting which
      // mechanism this particular rig happens to be, not that the knee bound.
      const legs = animator!.describeChains().filter((chain) => chain.kind === 'leg')
      expect(legs.length).toBe(2)
      for (const leg of legs) {
        // All three segments, and the knee among them.
        expect(leg.bound.length, `${leg.bound.join('>')} is short a segment`).toBe(3)
        expect(
          leg.bound.some((name) => name.startsWith('calf_')),
          `${leg.bound.join('>')} has no knee`,
        ).toBe(true)
      }
      // Bound in full, so nothing to report. Silence here is the assertion: it is
      // what makes the warning mean something when it does fire.
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }

    // And a named joint is not enough -- the knee has to be *written*. This is
    // the joint the planted stance was measured without.
    const animator = CharacterAnimator.attach(target.root)!
    const knee = joints.get('calf_l')!
    const bind = quat(knee)!
    let peak = 0
    for (let frame = 0; frame < 120; frame += 1) {
      animator.update(true, 3, 1 / 60)
      peak = Math.max(peak, deviation(knee, bind))
    }
    expect(peak, 'calf_l never moved').toBeGreaterThan(0.1)
  }, 30000)

  it('eases the arms through a swing and leaves the legs in a stance', async () => {
    // There is no attack animation to switch to, so the swing is synthesised:
    // the arm arc is driven off the caller's own attack timing, and planted
    // legs hold the chosen hip/knee/ankle stance.
    //
    // The planted stance is asserted at its measured hip and knee pose below;
    // distance advancement additionally ensures a moving attacker keeps stride.
    // See `ATTACK_STRIDE` for the live pixel and foot-travel measurements.
    //
    // So a *planted* swing holds its stance rather than marching, and this
    // asserts what that means: the hips leave the bind pose and stay off it,
    // rather than sitting at bind or walking a stride on the spot.
    const target = await importEntity('entity_attack_target')
    const joints = rigJoints(target.root)
    const animator = CharacterAnimator.attach(target.root)
    expect(animator).not.toBeNull()

    const arm = joints.get('upperarm_l')!
    const hip = joints.get('thigh_l')!
    const knee = joints.get('calf_l')!
    const ankle = joints.get('foot_l')!
    const armBind = quat(arm)!
    const hipBind = quat(hip)!
    const kneeBind = quat(knee)!
    const ankleBind = quat(ankle)!

    animator!.playAttack(0.8, 1)

    let peakArm = 0
    for (let frame = 0; frame < 12; frame += 1) {
      animator!.update(false, 0, 1 / 60)
      peakArm = Math.max(peakArm, deviation(arm, armBind))
    }
    // The swing winds the arm right up.
    expect(peakArm).toBeGreaterThan(0.2)

    // Compare each quaternion to its bind orientation to recover the actual
    // local stance angles; raw component distance depends on the asset's bind pose.
    const hipStance: number[] = []
    const kneeStance: number[] = []
    const ankleStance: number[] = []
    for (let frame = 0; frame < 24; frame += 1) {
      animator!.update(false, 0, 1 / 60)
      hipStance.push(swingFromBind(hip, hipBind))
      kneeStance.push(swingFromBind(knee, kneeBind))
      ankleStance.push(swingFromBind(ankle, ankleBind))
    }
    for (const measured of hipStance) expect(measured).toBeCloseTo(0.12, 3)
    for (const measured of kneeStance) expect(measured).toBeCloseTo(-0.3, 3)
    for (const measured of ankleStance) expect(measured).toBeCloseTo(0.06, 3)
    // Every sample has the same stance, not just two convenient points.
    for (const samples of [hipStance, kneeStance, ankleStance]) {
      expect(Math.max(...samples) - Math.min(...samples)).toBeLessThan(1e-6)
    }

    // And it comes back off the pose rather than snapping, so the character is
    // never left standing mid-stance.
    animator!.update(false, 0, 1.2)
    for (let frame = 0; frame < 60; frame += 1) {
      animator!.update(false, 0, 1 / 60)
    }
    expect(animator!.currentState).toBe('idle')
    expect(deviation(arm, armBind)).toBeLessThan(peakArm * 0.2)
  }, 30000)

  it('does not slide a planted foot during a swing, and does stride a moving one', async () => {
    // The invariant the attack-leg decision rests on, stated as a test because
    // it is the thing that regresses: a stride is advanced by distance
    // travelled, so feet cannot slide. An attack that advanced it on a clock
    // instead kept cycling the stride while the entity stood still, which
    // measured as the foot sliding 0.217 units while lifting 0.038 -- skating.
    //
    // Both directions matter, and the thresholds are loose because this is a
    // null engine reading transforms rather than pixels: the shipped proof sheet
    // is what pins the numbers, this is what stops the clock coming back.
    const target = await importEntity('entity_slide_target')
    const joints = rigJoints(target.root)
    const animator = CharacterAnimator.attach(target.root)
    expect(animator).not.toBeNull()

    const foot = joints.get('foot_l') ?? joints.get('foot_r') ?? [...joints.values()].pop()!
    expect(foot).toBeTruthy()
    // The leg chain binds thigh then foot, so the tip of the chain is the foot.
    const host = target.root.parent ?? target.root

    const planted = footSlideDuringAttack(animator!, foot, host, false)
    // A planted attacker has nowhere to put a stride, so the foot must not
    // travel at all. The clock-driven version orbited the hip instead and slid.
    expect(planted.slide).toBeLessThan(0.01)

    const moving = footSlideDuringAttack(animator!, foot, host, true)
    // A travelling attacker keeps a real stride: the foot leaves the ground
    // rather than being held at a fixed offset, which is what the original
    // 0.12 hold did (a fifth of this much lift -- 0.005, a locked leg on a
    // character that is moving).
    expect(moving.lift).toBeGreaterThan(0.02)

    // Only the planted slide is asserted, and the reason is the rig rather than
    // the attack. A foot on the end of a leg this rig binds orbits the hip, so
    // any stride slides it somewhat, and pinning that here would encode the
    // chain's geometry as a requirement on the attack.
  }, 30000)

  it('advances a travelling attack\'s stride by distance, not by the clock', async () => {
    // What the distance advance is actually for, stated as behaviour rather than
    // as mechanism: the same ground covered must take the same number of steps.
    //
    // This is the one property the planted-slide test above cannot see. Scaling
    // the stance by travel already stops a planted attacker sliding, whichever
    // way the phase advances, so that test guards the outcome and no longer
    // distinguishes the two. A travelling attacker is where they differ, and
    // they differ on speed: advance the stride on a clock and four times the
    // speed walks four times the stride, so the feet slip under the body no
    // matter how far it goes.
    //
    // Counted in zero crossings rather than compared as a pose, because the
    // stride's *amplitude* is meant to scale with speed -- a faster character
    // takes longer steps -- and a pose comparison would be asserting that
    // amplitude away. Where a crossing happens does not depend on amplitude.
    const target = await importEntity('entity_stride_rate_target')
    const joints = rigJoints(target.root)
    const animator = CharacterAnimator.attach(target.root)
    expect(animator).not.toBeNull()
    const hip = joints.get('thigh_l')!
    const home = target.root.position.clone()
    const bind = quat(hip)!

    /**
     * The signed swing about the limb axis, in radians.
     *
     * The animator writes `swingRotation * rest`, so the rest orientation has to
     * come off first -- reading `q.x` directly measures the bind pose as much as
     * the stride, and the bind pose alone never crosses vertical.
     */
    const bindInverse = Quaternion.FromArray([bind.x, bind.y, bind.z, bind.w]).conjugate()
    const swingOf = (current: Quat): number => {
      const relative = Quaternion.FromArray([current.x, current.y, current.z, current.w]).multiply(bindInverse)
      return 2 * Math.atan2(relative.x, relative.w)
    }

    // Cover `distance` units at `speed` mid-swing; count how many times the leg
    // reversed direction.
    const reversalsPerDistance = (distance: number, speed: number): number => {
      const frames = 240
      const dt = distance / speed / frames
      target.root.position.copyFrom(home)
      // Long enough that the whole run is the swing: the state flips to idle the
      // frame after this elapses, and the idle clock would answer instead.
      animator!.playAttack(distance / speed + 1, 1)
      let reversals = 0
      let previousSwing = swingOf(quat(hip)!)
      let previousDelta = 0
      for (let frame = 0; frame < frames; frame += 1) {
        target.root.position.z = home.z + speed * dt * (frame + 1)
        animator!.update(true, speed, dt)
        const swing = swingOf(quat(hip)!)
        const delta = swing - previousSwing
        if (previousDelta !== 0 && delta !== 0 && Math.sign(delta) !== Math.sign(previousDelta)) {
          reversals += 1
        }
        previousDelta = delta
        previousSwing = swing
      }
      target.root.position.copyFrom(home)
      return reversals
    }

    // A whole number of leg cycles, so the count cannot depend on the phase the
    // run happened to start from -- the animator is shared between the two calls.
    const cycles = 3
    const distance = 0.8 * 2 * Math.PI * cycles
    const slow = reversalsPerDistance(distance, 1.6)
    const fast = reversalsPerDistance(distance, 6.4)
    // Four times the speed, the same ground. The counts should match; on a clock
    // the fast run would cover four times less phase and land on a third of the
    // reversals.
    expect(slow).toBeGreaterThan(0)
    expect(fast).toBe(slow)
  }, 30000)

  it('leaves another instance of the same asset bit-identical', async () => {
    // The per-instance guarantee, end to end: two imports of one asset, one
    // posed, the other exactly as it loaded.
    const a = await importEntity('entity_isolation_a')
    const b = await importEntity('entity_isolation_b')
    const bJoints = rigJoints(b.root)
    const before = new Map([...bJoints].map(([name, node]) => [name, quat(node)!]))

    const animator = CharacterAnimator.attach(a.root)
    expect(animator).not.toBeNull()
    for (let frame = 0; frame < 30; frame += 1) {
      animator!.update(true, 3, 1 / 60)
    }

    for (const [name, node] of bJoints) {
      const bind = before.get(name)!
      if (!bind) continue
      expect(deviation(node, bind), `${name} moved on an instance nobody posed`).toBe(0)
    }
  }, 30000)

  it('gives every skinned entity its own parse, through the registry the game calls', async () => {
    // The cold path, end to end. A skinned asset cannot be served from a
    // template -- the template re-parents meshes and leaves the rig behind at
    // scene level, so every instance would share one set of joints and swing in
    // lockstep. The registry therefore probes once and imports per entity, and
    // the probe's tree has to be torn down or its rig competes with the real
    // instances for joint-name lookups.
    const spec = { folder: 'models/outfits/', file: OUTFIT_FILE, scale: 0.95, yOffset: -1.08 }
    const load = SceneLoader.ImportMeshAsync
    const calls: string[] = []
    const spy = vi.spyOn(SceneLoader, 'ImportMeshAsync').mockImplementation((...args: unknown[]) => {
      calls.push('parse')
      return (load as unknown as (...rest: unknown[]) => Promise<unknown>).apply(SceneLoader, args)
    })

    try {
      const root = await createCharacterModelInstance(scene, spec, 'entity_registry_cold')
      expect(root).not.toBeNull()
      // Probe plus instance.
      expect(calls.length).toBe(2)
      // No clip means no AnimationGroup anywhere, so nothing to leak per entity.
      expect(scene.animationGroups.length).toBe(0)

      const animator = CharacterAnimator.attach(root!)
      expect(animator).not.toBeNull()
      animator!.update(true, 3, 1 / 60)
      const thigh = rigJoints(root!).get('thigh_l')!
      expect(thigh).toBeDefined()
      // Posing left the instance alone -- bound once, and the bind pose is
      // captured at attach, so a second update keeps swinging rather than
      // stacking on top of the last one.
      const once = quat(thigh)!
      animator!.update(true, 3, 1 / 60)
      expect(deviation(thigh, once)).toBeGreaterThan(1e-6)
    } finally {
      spy.mockRestore()
    }
  }, 60000)

  it("degrades to the caller's fallback rig when a per-entity import fails", async () => {
    // The failure contract, because the two halves of the registry disagree: the
    // template load catches its own errors and this per-entity load used to let
    // them through. Every entity class fires this without awaiting it, so a
    // rejection was unhandled and -- the part that reaches the player -- the
    // entity got no model *and* no primitive rig, since the `!modelRoot` branch
    // that builds the fallback sits after the await.
    //
    // A different outfit, so this runs its own cold probe and does not depend on
    // the registry cache being warm.
    const spec = { folder: 'models/outfits/', file: 'Male_Ranger.gltf', scale: 0.95, yOffset: -1.08 }
    const load = SceneLoader.ImportMeshAsync
    let calls = 0
    const spy = vi.spyOn(SceneLoader, 'ImportMeshAsync').mockImplementation((...args: unknown[]) => {
      calls += 1
      if (calls > 1) {
        return Promise.reject(new Error('simulated transport failure'))
      }
      return (load as unknown as (...rest: unknown[]) => Promise<unknown>).apply(SceneLoader, args)
    })

    try {
      const root = await createCharacterModelInstance(scene, spec, 'entity_registry_failed')
      // Resolves null so the caller's `if (!modelRoot)` builds the fallback rig.
      expect(root).toBeNull()
      expect(calls).toBe(2)
    } finally {
      spy.mockRestore()
    }
  }, 60000)
})
