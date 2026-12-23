import type { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Entity3D } from './Entity3D'
import type { InputManager } from '../systems/input/InputManager'
import type { EventBus } from '../core/events'
import { PlayerState, type PlayerSnapshot } from '../core/PlayerState'
import type { ItemData } from '../data/types'
import { PLAYER_SETTINGS } from '../config/gameBalance'
import { PLAYER_MODEL_SPEC } from '../systems/visual/characterModelMappings'
import { createCharacterModelInstance } from '../systems/visual/characterModelRegistry'

export class Player3D extends Entity3D {
  /** The rules. This class only gives them a body. */
  public readonly state: PlayerState
  private isMoving: boolean = false
  private dodgeDirection = new Vector3(0, 0, 1)
  private facingYaw = 0
  private isSprinting = false
  private readonly material: StandardMaterial
  private hitFlashRemaining = 0
  private modelRoot: TransformNode | null = null
  private animationTime = 0
  private modelBaseY = 0
  private leftArm: TransformNode | null = null
  private rightArm: TransformNode | null = null
  private leftLeg: TransformNode | null = null
  private rightLeg: TransformNode | null = null
  private shoulder: TransformNode | null = null
  private weaponRoot: TransformNode | null = null
  private attackArc: Mesh | null = null
  private movementPulse: Mesh | null = null
  private cape: Mesh | null = null

  constructor(scene: Scene, position: Vector3, private readonly input: InputManager, events?: EventBus) {
    super(scene, 'player', position)
    this.state = new PlayerState(events)

    // Customize player mesh
    this.mesh.dispose()
    this.mesh = CreateBox('player', {
      width: 0.9,
      depth: 0.55,
      height: 1.35,
    }, scene)
    this.mesh.position = position

    this.material = new StandardMaterial('playerMaterial', scene)
    // Armor blue with reduced emissive, more metallic feel
    this.material.diffuseColor = new Color3(0.35, 0.55, 0.75)
    this.material.emissiveColor = new Color3(0.08, 0.12, 0.18)
    this.material.specularColor = new Color3(0.6, 0.6, 0.65)
    this.material.specularPower = 32
    this.createPlayerVisual(scene)
    this.createReadableCombatRig(scene)
    this.createMovementPulse(scene)
    void this.tryLoadDetailedModel()
  }

  private createPlayerVisual(scene: Scene): void {
    this.mesh.material = this.material

    const head = CreateSphere('player_head', { diameter: 0.52, segments: 8 }, scene)
    head.parent = this.mesh
    head.position.y = 0.95
    head.material = this.material
    this.fallbackMeshes.push(head)

    const leftArm = CreateBox('player_arm_l', { width: 0.22, depth: 0.22, height: 0.9 }, scene)
    leftArm.parent = this.mesh
    leftArm.position = new Vector3(-0.55, 0.22, 0)
    leftArm.rotation.z = 0.08
    leftArm.material = this.material
    this.leftArm = leftArm
    this.fallbackMeshes.push(leftArm)

    const rightArm = CreateBox('player_arm_r', { width: 0.22, depth: 0.22, height: 0.9 }, scene)
    rightArm.parent = this.mesh
    rightArm.position = new Vector3(0.55, 0.22, 0)
    rightArm.rotation.z = -0.08
    rightArm.material = this.material
    this.rightArm = rightArm
    this.fallbackMeshes.push(rightArm)

    const leftLeg = CreateBox('player_leg_l', { width: 0.24, depth: 0.24, height: 0.95 }, scene)
    leftLeg.parent = this.mesh
    leftLeg.position = new Vector3(-0.2, -1.08, 0)
    leftLeg.material = this.material
    this.leftLeg = leftLeg
    this.fallbackMeshes.push(leftLeg)

    const rightLeg = CreateBox('player_leg_r', { width: 0.24, depth: 0.24, height: 0.95 }, scene)
    rightLeg.parent = this.mesh
    rightLeg.position = new Vector3(0.2, -1.08, 0)
    rightLeg.material = this.material
    this.rightLeg = rightLeg
    this.fallbackMeshes.push(rightLeg)

    const shoulder = CreateCylinder('player_shoulder', { diameter: 0.9, height: 0.22, tessellation: 8 }, scene)
    shoulder.parent = this.mesh
    shoulder.position.y = 0.58
    shoulder.rotation.z = Math.PI / 2
    shoulder.material = this.material
    this.shoulder = shoulder
    this.fallbackMeshes.push(shoulder)

    const cape = CreatePlane('player_cape', { width: 0.95, height: 1.45 }, scene)
    cape.parent = this.mesh
    cape.position = new Vector3(0, -0.06, -0.38)
    cape.rotation.x = 0.15
    const capeMat = new StandardMaterial('player_cape_mat', scene)
    capeMat.diffuseColor = new Color3(0.44, 0.08, 0.1)
    capeMat.emissiveColor = new Color3(0.08, 0.01, 0.02)
    capeMat.specularColor = new Color3(0.14, 0.04, 0.03)
    capeMat.backFaceCulling = false
    cape.material = capeMat
    cape.isPickable = false
    this.cape = cape
    this.fallbackMeshes.push(cape)
  }

  private async tryLoadDetailedModel(): Promise<void> {
    const modelRoot = await createCharacterModelInstance(this.scene, PLAYER_MODEL_SPEC, 'player_model_root')
    // Fired and not awaited, so a region change can destroy the player while
    // the glTF is still in flight. See Enemy3D.tryLoadDetailedModel.
    if (!this.isActive) {
      modelRoot?.dispose()
      return
    }
    if (!modelRoot) {
      this.setFallbackRig(true, this.material, 1)
      return
    }

    modelRoot.parent = this.mesh
    this.modelRoot = modelRoot
    this.modelBaseY = modelRoot.position.y
    this.attachAnimator(modelRoot)
    this.setFallbackRig(false, this.material, 1)
  }

  private createReadableCombatRig(scene: Scene): void {
    const weaponRoot = new TransformNode('player_weapon_root', scene)
    weaponRoot.parent = this.mesh
    weaponRoot.position = new Vector3(0.55, 0.24, 0.12)
    this.weaponRoot = weaponRoot

    const blade = CreateBox('player_sword_blade', { width: 0.12, depth: 0.08, height: 1.35 }, scene)
    blade.parent = weaponRoot
    blade.position = new Vector3(0.28, -0.12, 0.48)
    blade.rotation.x = Math.PI / 2
    const bladeMat = new StandardMaterial('player_sword_blade_mat', scene)
    bladeMat.diffuseColor = new Color3(0.82, 0.86, 0.9)
    bladeMat.emissiveColor = new Color3(0.16, 0.18, 0.2)
    bladeMat.specularColor = new Color3(0.9, 0.9, 0.85)
    bladeMat.specularPower = 48
    blade.material = bladeMat

    const guard = CreateBox('player_sword_guard', { width: 0.55, depth: 0.08, height: 0.1 }, scene)
    guard.parent = weaponRoot
    guard.position = new Vector3(0.1, -0.1, -0.1)
    guard.material = bladeMat

    const arc = CreatePlane('player_attack_arc', { width: 3.2, height: 1.15 }, scene)
    arc.parent = this.mesh
    arc.position = new Vector3(0.75, 0.35, 1.55)
    arc.rotation.x = Math.PI / 2
    arc.rotation.z = -0.25
    const arcMat = new StandardMaterial('player_attack_arc_mat', scene)
    arcMat.diffuseColor = new Color3(0.95, 0.82, 0.45)
    arcMat.emissiveColor = new Color3(0.65, 0.42, 0.12)
    arcMat.alpha = 0
    arcMat.disableLighting = true
    arc.material = arcMat
    arc.isPickable = false
    this.attackArc = arc
  }

  private createMovementPulse(scene: Scene): void {
    const pulse = CreatePlane('player_movement_pulse', { width: 2.2, height: 2.2 }, scene)
    pulse.parent = this.mesh
    pulse.position.y = -0.72
    pulse.rotation.x = Math.PI / 2
    pulse.isPickable = false

    const texture = new DynamicTexture('player_movement_pulse_tex', { width: 256, height: 256 }, scene, true)
    const context = texture.getContext() as unknown as CanvasRenderingContext2D
    context.clearRect(0, 0, 256, 256)
    const gradient = context.createRadialGradient(128, 128, 20, 128, 128, 118)
    gradient.addColorStop(0, 'rgba(222, 196, 125, 0.0)')
    gradient.addColorStop(0.5, 'rgba(222, 196, 125, 0.42)')
    gradient.addColorStop(0.72, 'rgba(120, 180, 230, 0.22)')
    gradient.addColorStop(1, 'rgba(222, 196, 125, 0.0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 256, 256)
    texture.update()
    texture.hasAlpha = true

    const material = new StandardMaterial('player_movement_pulse_mat', scene)
    material.diffuseTexture = texture
    material.opacityTexture = texture
    material.emissiveTexture = texture
    material.useAlphaFromDiffuseTexture = true
    material.disableLighting = true
    material.backFaceCulling = false
    material.alpha = 0
    pulse.material = material
    this.movementPulse = pulse
  }

  private syncModelRoot(deltaTime: number): void {
    if (!this.modelRoot) {
      return
    }

    const dir = this.dodgeDirection
    if (dir.lengthSquared() > 0.0001) {
      // Ease towards the target heading so the character pivots instead of
      // snapping, which reads much better at isometric camera distance.
      const targetYaw = Math.atan2(dir.x, dir.z)
      const difference = Player3D.shortestAngle(this.facingYaw, targetYaw)
      const turnRate = Math.min(1, PLAYER_SETTINGS.turnSmoothingRadiansPerSecond * deltaTime)
      this.facingYaw += difference * turnRate
      this.modelRoot.rotation.y = this.facingYaw
    }
  }

  /** Signed smallest rotation from one yaw to another, in radians. */
  private static shortestAngle(from: number, to: number): number {
    const fullTurn = Math.PI * 2
    let difference = (to - from) % fullTurn
    if (difference > Math.PI) difference -= fullTurn
    if (difference < -Math.PI) difference += fullTurn
    return difference
  }

  /**
   * Rotates raw WASD input into the camera's horizontal frame. Without this the
   * controls stay locked to world axes, so rotating the camera makes the
   * player walk sideways relative to the screen.
   */
  private toCameraRelative(input: Vector3): Vector3 {
    if (input.lengthSquared() < 0.0001) {
      return Vector3.Zero()
    }

    const camera = this.mesh.getScene()?.activeCamera
    if (!camera) {
      return input
    }

    // Cameras look down local +Z in Babylon's left-handed space. Deriving the
    // forward vector from the world matrix avoids Camera.getForwardRay(),
    // which needs a Ray side-effect import that this bundle does not pull in.
    const forward = Vector3.TransformNormal(Vector3.Forward(), camera.getWorldMatrix())
    forward.y = 0
    if (forward.lengthSquared() < 0.0001) {
      return input
    }
    forward.normalize()

    // Babylon is left-handed, so right = up x forward.
    const right = Vector3.Cross(Vector3.Up(), forward)
    return forward.scale(input.z).addInPlace(right.scale(input.x)).normalize()
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime)

    // Movement
    const moveVector = Vector3.Zero()
    if (this.input.isKeyDown('w') || this.input.isKeyDown('arrowup')) moveVector.z += 1
    if (this.input.isKeyDown('s') || this.input.isKeyDown('arrowdown')) moveVector.z -= 1
    if (this.input.isKeyDown('a') || this.input.isKeyDown('arrowleft')) moveVector.x -= 1
    if (this.input.isKeyDown('d') || this.input.isKeyDown('arrowright')) moveVector.x += 1

    const hasInput = moveVector.length() > 0
    if (hasInput) {
      moveVector.normalize()
    }
    const cameraRelativeMove = this.toCameraRelative(moveVector)

    if (cameraRelativeMove.length() > 0) {
      this.dodgeDirection.copyFrom(cameraRelativeMove)
    }

    const canMoveNormally = this.state.getStaggerRemaining() <= 0
    const effectiveMoveDirection = this.state.isDodging()
      ? this.dodgeDirection
      : canMoveNormally
        ? cameraRelativeMove
        : Vector3.Zero()

    // Sprint drains mana, so it cannot be held permanently alongside dodging.
    const wantsSprint = this.input.isKeyDown('shift') && effectiveMoveDirection.length() > 0
    this.isSprinting = wantsSprint && this.state.trySprint(deltaTime)

    if (effectiveMoveDirection.length() > 0) {
      const dodgeMultiplier = this.state.isDodging() ? PLAYER_SETTINGS.dodgeSpeedMultiplier : 1
      const sprintMultiplier = this.isSprinting ? PLAYER_SETTINGS.sprintSpeedMultiplier : 1
      const move = effectiveMoveDirection.scale(this.state.getDerivedStats().speed * dodgeMultiplier * sprintMultiplier * deltaTime)
      this.mesh.position.addInPlace(move)
      this.isMoving = true
    } else {
      this.isMoving = false
      this.isSprinting = false
    }

    this.state.tick(deltaTime)
    if (this.hitFlashRemaining > 0) {
      this.hitFlashRemaining -= deltaTime
      this.material.emissiveColor = Color3.Lerp(new Color3(0.08, 0.12, 0.18), new Color3(0.95, 0.2, 0.2), 0.7)
    } else if (this.state.isInvulnerable()) {
      this.material.emissiveColor = Color3.Lerp(new Color3(0.08, 0.12, 0.18), new Color3(0.4, 0.8, 1), 0.6)
    } else {
      this.material.emissiveColor = new Color3(0.08, 0.12, 0.18)
    }

    this.updateProceduralAnimation(deltaTime)
    this.syncModelRoot(deltaTime)
  }

  private updateProceduralAnimation(deltaTime: number): void {
    // Sprinting quickens the cycle, so the legs read faster at higher speed.
    const cycleRate = this.isMoving ? (this.isSprinting ? 13.5 : 10) : 2.5
    this.animationTime += deltaTime * cycleRate
    const stride = Math.sin(this.animationTime)
    const counterStride = Math.sin(this.animationTime + Math.PI)
    const bob = this.isMoving ? Math.abs(Math.sin(this.animationTime * 2)) * 0.16 : Math.sin(this.animationTime) * 0.04
    const attackBlend = this.state.getAttackWindupRemaining() > 0
      ? 1 - Math.max(0, this.state.getAttackWindupRemaining() / PLAYER_SETTINGS.attackWindupSeconds)
      : 0
    const dodgeLean = this.state.isDodging() ? 0.22 : 0
    // A hit shoves the whole body back along its facing axis, then recovers.
    const staggerLean = this.state.getStaggerRemaining() > 0
      ? Math.min(1, this.state.getStaggerRemaining() / 0.3) * 0.3
      : 0

    this.mesh.rotation.x = dodgeLean - staggerLean
    this.mesh.rotation.z = this.isMoving ? stride * 0.055 : 0
    if (this.leftArm) {
      this.leftArm.rotation.x = counterStride * 0.7 - attackBlend * 0.35
      this.leftArm.rotation.z = 0.08 + stride * 0.08
    }
    if (this.rightArm) {
      this.rightArm.rotation.x = stride * 0.7 - attackBlend * 1.75
      this.rightArm.rotation.z = -0.08 + attackBlend * 0.55
    }
    if (this.leftLeg) {
      this.leftLeg.rotation.x = stride * 0.58
      this.leftLeg.position.y = -1.08 + Math.max(0, counterStride) * 0.08
    }
    if (this.rightLeg) {
      this.rightLeg.rotation.x = counterStride * 0.58
      this.rightLeg.position.y = -1.08 + Math.max(0, stride) * 0.08
    }
    if (this.shoulder) this.shoulder.position.y = 0.58 + bob
    if (this.cape) {
      this.cape.rotation.x = 0.16 + Math.abs(stride) * 0.18 + (this.state.isDodging() ? 0.32 : 0)
      this.cape.rotation.z = stride * 0.08
      this.cape.position.y = -0.06 + bob * 0.35
    }

    if (this.modelRoot) {
      this.modelRoot.position.y = this.modelBaseY + bob
      this.modelRoot.rotation.x = dodgeLean - staggerLean
      this.modelRoot.rotation.z = this.isMoving ? stride * 0.085 : Math.sin(this.animationTime) * 0.02
      this.updateAnimator(deltaTime, this.isMoving)
    }

    if (this.weaponRoot) {
      this.weaponRoot.rotation.x = -0.35 + stride * 0.08 - attackBlend * 1.45
      this.weaponRoot.rotation.y = 0.28 + attackBlend * 0.85
      this.weaponRoot.rotation.z = -0.18 + attackBlend * 1.2
    }

    if (this.attackArc?.material instanceof StandardMaterial) {
      this.attackArc.material.alpha = attackBlend > 0 ? Math.sin(attackBlend * Math.PI) * 0.55 : 0
      this.attackArc.scaling = new Vector3(1 + attackBlend * 0.3, 1, 1)
    }

    if (this.movementPulse?.material instanceof StandardMaterial) {
      const dodgeGlow = this.state.isDodging() ? 0.65 : 0
      const moveGlow = this.isMoving ? 0.22 + Math.abs(Math.sin(this.animationTime * 2)) * 0.18 : 0
      const pulseAlpha = Math.max(dodgeGlow, moveGlow)
      this.movementPulse.material.alpha = pulseAlpha
      this.movementPulse.scaling = new Vector3(1 + pulseAlpha * 1.2, 1 + pulseAlpha * 1.2, 1)
      this.movementPulse.rotation.z += deltaTime * (this.state.isDodging() ? 7 : 2.6)
    }
  }

  public override destroy(): void {
    this.modelRoot?.dispose()
    this.modelRoot = null
    this.releaseAnimator()
    this.weaponRoot?.dispose()
    this.weaponRoot = null
    this.movementPulse?.dispose()
    this.movementPulse = null
    super.destroy()
  }

  public getShadowMeshes(): AbstractMesh[] {
    if (this.modelRoot) {
      const meshes = this.modelRoot.getChildMeshes()
      if (meshes.length > 0) {
        return meshes
      }
    }
    return [this.mesh]
  }

  public takeDamage(amount: number): number {
    const dealt = this.state.takeDamage(amount)
    if (dealt > 0) {
      this.hitFlashRemaining = 0.14
    }
    return dealt
  }

  public isPlayerMoving(): boolean {
    return this.isMoving
  }

  public attack(): boolean {
    if (!this.state.tryAttack()) {
      return false
    }

    // The windup is 0.12s, too short to read as a swing, so the arm carries a
    // little past the hit to sell the follow-through. The hit itself still
    // lands on the windup boundary the combat code uses.
    this.playAttackAnimation(PLAYER_SETTINGS.attackWindupSeconds + 0.18, 1)
    return true
  }

  public reviveAt(position: Vector3): void {
    this.state.revive()
    this.hitFlashRemaining = 0
    this.setPosition(position)
  }

  public applyHitReaction(sourcePosition: Vector3, strength: number): void {
    const away = this.mesh.position.subtract(sourcePosition)
    away.y = 0
    if (away.lengthSquared() === 0) {
      away.copyFromFloats(0, 0, 1)
    }
    away.normalize()
    this.mesh.position.addInPlace(away.scale(strength))
    this.dodgeDirection.copyFrom(away)
    this.hitFlashRemaining = 0.14
    this.state.applyStagger()
  }

  public getFacingDirection(): Vector3 {
    return this.dodgeDirection.clone()
  }

  public getSnapshot(): PlayerSnapshot {
    return this.state.getSnapshot(this.mesh.position)
  }

  public restoreFromSnapshot(snapshot: PlayerSnapshot, itemResolver: (itemId: string) => ItemData | undefined): void {
    this.state.restoreFromSnapshot(snapshot, itemResolver)
    this.setPosition(new Vector3(snapshot.position.x, snapshot.position.y, snapshot.position.z))
  }
}
