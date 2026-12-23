import type { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CharacterAnimator } from '../systems/visual/characterAnimator'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { CreateCapsule } from '@babylonjs/core/Meshes/Builders/capsuleBuilder'

export class Entity3D {
  protected mesh: Mesh
  protected scene: Scene
  protected position: Vector3
  protected velocity: Vector3 = Vector3.Zero()
  protected isActive: boolean = true
  /** Primitive limbs that stand in for a generated model. Subclasses push their own. */
  protected readonly fallbackMeshes: Mesh[] = []
  /**
   * Locomotion for the bound model, or null when the model has no joint it can
   * name and so nothing to drive.
   */
  protected animator: CharacterAnimator | null = null
  private animatorAnchor: Vector3 | null = null
  private animatorSpeed = 0

  constructor(scene: Scene, name: string, position: Vector3) {
    this.scene = scene
    this.position = position

    // Create default mesh (capsule)
    this.mesh = CreateCapsule(name, {
      height: 2,
      radius: 0.5
    }, scene)
    this.mesh.position = position
  }

  public update(deltaTime: number): void {
    if (!this.isActive) return

    // Apply gravity
    this.velocity.y -= 9.8 * deltaTime

    // Update position
    this.mesh.position.addInPlace(
      this.velocity.scale(deltaTime)
    )

    // Keep above ground
    if (this.mesh.position.y < 1) {
      this.mesh.position.y = 1
      this.velocity.y = 0
    }
  }

  /**
   * Bind locomotion to a freshly loaded model.
   *
   * One mechanism for every asset: CharacterAnimator names the model's joints
   * and swings them, whether they are a flat hierarchy of parts or a skinned
   * rig's own joint tree. Returns null silently when the model has no joint it
   * can name, leaving it static rather than wrong.
   */
  protected attachAnimator(modelRoot: TransformNode): void {
    this.animator?.dispose()
    this.animator = CharacterAnimator.attach(modelRoot)
    this.animatorAnchor = null
    this.animatorSpeed = 0
  }

  /**
   * Advance locomotion.
   *
   * Speed is measured from real displacement rather than taken from a nominal
   * constant, so the stride length stays honest at any frame rate and cannot
   * moonwalk. `moving` stays the caller's judgement of intent, so a dodge or a
   * knockback slides the body without the legs pumping.
   */
  protected updateAnimator(deltaTime: number, moving: boolean): void {
    const animator = this.animator
    if (!animator) {
      return
    }

    const position = this.mesh.position
    if (this.animatorAnchor && deltaTime > 0) {
      const travelled = Math.hypot(position.x - this.animatorAnchor.x, position.z - this.animatorAnchor.z)
      const instant = travelled / deltaTime
      // Smooth so a teleport or a region handover does not fling the legs.
      this.animatorSpeed += (instant - this.animatorSpeed) * Math.min(1, deltaTime * 12)
    }
    this.animatorAnchor = position.clone()

    animator.update(moving && this.animatorSpeed > 0.15, this.animatorSpeed, deltaTime)
  }

  /**
   * Swing over `duration`, which callers should pass the same timing the
   * attack itself uses so the animation and the hit agree.
   */
  protected playAttackAnimation(duration: number, side: -1 | 1 = 1): void {
    this.animator?.playAttack(duration, side)
  }

  protected releaseAnimator(): void {
    this.animator?.dispose()
    this.animator = null
    this.animatorAnchor = null
  }

  /**
   * Show or hide the primitive rig, which is the load-failure fallback and
   * must not draw while a generated model is bound -- it has its own head,
   * arms and legs, so leaving it on renders a second body over the first.
   *
   * Both of the ways this goes wrong are properties of `this.mesh`, so the
   * rule lives here rather than in each subclass:
   *
   * 1. The body mesh is the PARENT of the loaded model. `setEnabled(false)`
   *    on a parent cascades to every child, so disabling it would delete the
   *    model as well. `isVisible`/`visibility` are per-mesh and leave
   *    modelRoot alone.
   * 2. Babylon applies parent scaling to children, so resizing the body box
   *    to make a "core" or a fallback quietly shrinks the model, the health
   *    bar and the attack telegraph along with it. Never scale `this.mesh`
   *    while a model is bound.
   *
   * Subclasses supply their own rig meshes via `fallbackMeshes` and their own
   * restore opacity, which genuinely differ per entity type.
   */
  protected setFallbackRig(visible: boolean, material: StandardMaterial, restoreAlpha: number): void {
    this.fallbackMeshes.forEach((mesh) => mesh.setEnabled(visible))
    this.mesh.isVisible = visible
    this.mesh.visibility = visible ? 1 : 0
    material.alpha = visible ? restoreAlpha : 0
  }

  public getMesh(): Mesh {
    return this.mesh
  }

  public setPosition(pos: Vector3): void {
    this.position = pos
    this.mesh.position = pos
  }

  public getPosition(): Vector3 {
    return this.mesh.position
  }

  public destroy(): void {
    this.mesh.dispose()
    this.isActive = false
  }
}
