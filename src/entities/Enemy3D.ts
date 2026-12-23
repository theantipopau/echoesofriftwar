import type { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Entity3D } from './Entity3D'
import type { EventBus } from '../core/events'
import { EnemyState } from '../core/EnemyState'
import { EnemyData } from '../data/types'
import { ENEMY_SETTINGS } from '../config/gameBalance'
import { ENEMY_MODEL_BY_ID, ENEMY_MODEL_BY_TYPE } from '../systems/visual/characterModelMappings'
import type { CharacterModelSpec } from '../systems/visual/characterModelRegistry'
import { createCharacterModelInstance } from '../systems/visual/characterModelRegistry'

export class Enemy3D extends Entity3D {
  private readonly state: EnemyState
  private aggro: boolean = false
  private targetPosition: Vector3 | null = null
  private patrolRange: number = ENEMY_SETTINGS.patrolRange
  private readonly material: StandardMaterial
  private readonly baseColor: Color3
  private hitFlashRemaining = 0
  private telegraphPulse = 0
  private readonly healthBarRoot: TransformNode
  private readonly healthBarFill: Mesh
  private readonly attackWarning: Mesh
  private readonly windupMarker: Mesh
  private modelRoot: TransformNode | null = null
  private animationTime = 0
  private modelBaseY = 0
  private leftArm: TransformNode | null = null
  private rightArm: TransformNode | null = null
  private leftLeg: TransformNode | null = null
  private rightLeg: TransformNode | null = null

  constructor(scene: Scene, data: EnemyData, position: Vector3, events?: EventBus) {
    super(scene, `enemy_${data.id}`, position)

    this.state = new EnemyState(data, events)

    // Customize enemy mesh
    this.mesh.dispose()
    this.mesh = CreateBox(`enemy_${data.id}`, {
      width: 0.85,
      depth: 0.5,
      height: 1.2,
    }, scene)
    this.mesh.position = position

    this.baseColor = this.getEnemyColor(data.type)
    this.material = new StandardMaterial(`enemyMaterial_${data.id}`, scene)
    this.material.diffuseColor = this.baseColor.clone()
    this.material.emissiveColor = this.baseColor.scale(0.15)
    this.material.specularColor = new Color3(0.4, 0.4, 0.4)
    this.material.specularPower = 28
    this.createEnemyVisual(scene)
    void this.tryLoadDetailedModel()

    this.healthBarRoot = new TransformNode(`enemyHealth_${data.id}`, scene)
    this.healthBarRoot.parent = this.mesh
    this.healthBarRoot.position = new Vector3(0, 1.6, 0)

    const healthBarBg = CreatePlane(`enemyHealthBg_${data.id}`, { width: 1.6, height: 0.18 }, scene)
    healthBarBg.parent = this.healthBarRoot
    healthBarBg.billboardMode = Mesh.BILLBOARDMODE_ALL
    const bgMaterial = new StandardMaterial(`enemyHealthBgMat_${data.id}`, scene)
    bgMaterial.emissiveColor = new Color3(0.12, 0.12, 0.16)
    bgMaterial.disableLighting = true
    healthBarBg.material = bgMaterial

    this.healthBarFill = CreatePlane(`enemyHealthFill_${data.id}`, { width: 1.52, height: 0.1 }, scene)
    this.healthBarFill.parent = this.healthBarRoot
    this.healthBarFill.position.z = -0.01
    this.healthBarFill.billboardMode = Mesh.BILLBOARDMODE_ALL
    const fillMaterial = new StandardMaterial(`enemyHealthFillMat_${data.id}`, scene)
    fillMaterial.emissiveColor = new Color3(0.88, 0.24, 0.2)
    fillMaterial.disableLighting = true
    this.healthBarFill.material = fillMaterial

    this.attackWarning = this.createAttackWarning(scene)
    this.windupMarker = this.createWindupMarker(scene)
  }

  private createAttackWarning(scene: Scene): Mesh {
    const warning = CreatePlane(`enemy_attack_warning_${this.state.data.id}`, { width: 2, height: 2 }, scene)
    warning.rotation.x = Math.PI / 2
    warning.isPickable = false
    warning.setEnabled(false)

    const texture = new DynamicTexture(`enemy_attack_warning_tex_${this.state.data.id}`, { width: 256, height: 256 }, scene, true)
    const context = texture.getContext() as unknown as CanvasRenderingContext2D
    context.clearRect(0, 0, 256, 256)
    context.strokeStyle = 'rgba(255, 72, 45, 0.95)'
    context.lineWidth = 14
    context.beginPath()
    context.arc(128, 128, 94, 0, Math.PI * 2)
    context.stroke()
    context.fillStyle = 'rgba(255, 72, 45, 0.18)'
    context.beginPath()
    context.moveTo(128, 128)
    context.arc(128, 128, 90, -Math.PI * 0.22, Math.PI * 0.22)
    context.closePath()
    context.fill()
    texture.update()
    texture.hasAlpha = true

    const material = new StandardMaterial(`enemy_attack_warning_mat_${this.state.data.id}`, scene)
    material.diffuseTexture = texture
    material.opacityTexture = texture
    material.emissiveTexture = texture
    material.useAlphaFromDiffuseTexture = true
    material.disableLighting = true
    material.backFaceCulling = false
    warning.material = material
    return warning
  }

  private createWindupMarker(scene: Scene): Mesh {
    const marker = CreateSphere(`enemy_windup_marker_${this.state.data.id}`, { diameter: 0.42, segments: 8 }, scene)
    marker.parent = this.mesh
    marker.position.y = 1.55
    marker.isPickable = false
    marker.setEnabled(false)

    const material = new StandardMaterial(`enemy_windup_marker_mat_${this.state.data.id}`, scene)
    material.diffuseColor = new Color3(1, 0.22, 0.12)
    material.emissiveColor = new Color3(0.8, 0.08, 0.03)
    material.disableLighting = true
    marker.material = material
    return marker
  }

  private resolveModelSpec(): CharacterModelSpec | null {
    return ENEMY_MODEL_BY_ID[this.state.data.id] ?? ENEMY_MODEL_BY_TYPE[this.state.data.type] ?? null
  }

  private async tryLoadDetailedModel(): Promise<void> {
    const modelSpec = this.resolveModelSpec()
    if (!modelSpec) {
      this.setFallbackRig(true, this.material, 1)
      return
    }

    const modelRoot = await createCharacterModelInstance(this.scene, modelSpec, `enemy_model_${this.state.data.id}`)
    // This load is fired and not awaited, so the enemy can be destroyed while
    // the glTF is still in flight -- it died, or the region changed underneath
    // it. Parenting the result to a disposed mesh would strand the whole tree,
    // and the animator bound below could never be released.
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
    this.healthBarRoot.position.y = 2.2
  }

  private createEnemyVisual(scene: Scene): void {
    this.mesh.material = this.material

    const head = CreateSphere(`enemy_head_${this.state.data.id}`, { diameter: 0.5, segments: 8 }, scene)
    head.parent = this.mesh
    head.position.y = 0.88
    head.material = this.material
    this.fallbackMeshes.push(head)

    const leftArm = CreateBox(`enemy_arm_l_${this.state.data.id}`, { width: 0.2, depth: 0.2, height: 0.85 }, scene)
    leftArm.parent = this.mesh
    leftArm.position = new Vector3(-0.5, 0.15, 0)
    leftArm.material = this.material
    this.leftArm = leftArm
    this.fallbackMeshes.push(leftArm)

    const rightArm = CreateBox(`enemy_arm_r_${this.state.data.id}`, { width: 0.2, depth: 0.2, height: 0.85 }, scene)
    rightArm.parent = this.mesh
    rightArm.position = new Vector3(0.5, 0.15, 0)
    rightArm.material = this.material
    this.rightArm = rightArm
    this.fallbackMeshes.push(rightArm)

    const leftLeg = CreateBox(`enemy_leg_l_${this.state.data.id}`, { width: 0.22, depth: 0.22, height: 0.9 }, scene)
    leftLeg.parent = this.mesh
    leftLeg.position = new Vector3(-0.18, -1, 0)
    leftLeg.material = this.material
    this.leftLeg = leftLeg
    this.fallbackMeshes.push(leftLeg)

    const rightLeg = CreateBox(`enemy_leg_r_${this.state.data.id}`, { width: 0.22, depth: 0.22, height: 0.9 }, scene)
    rightLeg.parent = this.mesh
    rightLeg.position = new Vector3(0.18, -1, 0)
    rightLeg.material = this.material
    this.rightLeg = rightLeg
    this.fallbackMeshes.push(rightLeg)

    const shoulder = CreateCylinder(`enemy_shoulder_${this.state.data.id}`, { diameter: 0.82, height: 0.2, tessellation: 8 }, scene)
    shoulder.parent = this.mesh
    shoulder.position.y = 0.52
    shoulder.rotation.z = Math.PI / 2
    shoulder.material = this.material
    this.fallbackMeshes.push(shoulder)
  }

  private getEnemyColor(type: string): Color3 {
    switch (type) {
      case 'goblin':
        return new Color3(0.2, 0.8, 0.2)
      case 'bandit':
        return new Color3(0.8, 0.2, 0.2)
      case 'rift_hound':
        return new Color3(0.5, 0.2, 0.8)
      case 'raider':
        return new Color3(0.85, 0.42, 0.18)
      case 'wretch':
        return new Color3(0.45, 0.72, 0.58)
      default:
        return new Color3(0.5, 0.5, 0.5)
    }
  }

  public override update(deltaTime: number): void {
    super.update(deltaTime)

    // Simple patrol/aggro behavior
    if (this.state.isStaggered()) {
      // Reeling from a hit: no movement this frame.
    } else if (this.aggro && this.targetPosition) {
      this.moveToward(this.targetPosition, deltaTime)
    } else {
      this.patrol(deltaTime)
    }

    if (this.state.isWindingUp()) {
      this.telegraphPulse += deltaTime * 16
    }
    this.state.tick(deltaTime)

    if (this.hitFlashRemaining > 0) {
      this.hitFlashRemaining -= deltaTime
      this.material.emissiveColor = Color3.Lerp(this.baseColor, Color3.White(), 0.6)
    } else if (this.state.isWindingUp()) {
      const pulse = 0.45 + Math.abs(Math.sin(this.telegraphPulse)) * 0.35
      this.material.emissiveColor = Color3.Lerp(this.baseColor, new Color3(1, 0.22, 0.12), pulse)
    } else {
      this.material.emissiveColor = this.baseColor.clone()
    }

    const healthPercent = Math.max(0.05, this.state.getHealth() / this.getMaxHealth())
    this.healthBarFill.scaling.x = healthPercent
    this.healthBarFill.position.x = -(1 - healthPercent) * 0.38
    this.updateAttackTelegraph()
    this.updateProceduralAnimation(deltaTime)
  }

  private updateAttackTelegraph(): void {
    const windingUp = this.state.isWindingUp()
    this.attackWarning.setEnabled(windingUp)
    this.windupMarker.setEnabled(windingUp)
    if (!windingUp) {
      return
    }

    const facing = this.targetPosition
      ? this.targetPosition.subtract(this.mesh.position)
      : new Vector3(0, 0, 1)
    facing.y = 0
    if (facing.lengthSquared() > 0.001) {
      facing.normalize()
    } else {
      facing.copyFromFloats(0, 0, 1)
    }

    const warningDistance = this.state.profile.attackRange * 0.48
    this.attackWarning.position = new Vector3(
      this.mesh.position.x + facing.x * warningDistance,
      this.mesh.position.y - 0.55,
      this.mesh.position.z + facing.z * warningDistance,
    )
    this.attackWarning.rotation.z = Math.atan2(facing.x, facing.z)
    const progress = this.state.getWindupProgress()
    const pulse = 0.82 + Math.sin(this.telegraphPulse * 1.4) * 0.08 + progress * 0.28
    this.attackWarning.scaling = new Vector3(this.state.profile.attackRange * pulse, this.state.profile.attackRange * pulse, 1)
    this.windupMarker.scaling = new Vector3(1 + progress * 0.9, 1 + progress * 0.9, 1 + progress * 0.9)
  }

  private updateProceduralAnimation(deltaTime: number): void {
    this.animationTime += deltaTime * (this.aggro ? 8.5 : 3.2)
    const stride = Math.sin(this.animationTime)
    const counterStride = Math.sin(this.animationTime + Math.PI)
    const attackBlend = this.state.getWindupProgress()
    const bob = this.aggro ? Math.abs(Math.sin(this.animationTime * 2)) * 0.12 : Math.sin(this.animationTime) * 0.032
    const windupLean = this.state.isWindingUp() ? 0.18 : 0

    this.mesh.rotation.x = windupLean
    this.mesh.rotation.z = this.aggro ? stride * 0.075 : Math.sin(this.animationTime) * 0.022
    if (this.leftArm) {
      this.leftArm.rotation.x = counterStride * 0.62 - attackBlend * 0.55
      this.leftArm.rotation.z = -0.08 + stride * 0.08
    }
    if (this.rightArm) {
      this.rightArm.rotation.x = stride * 0.62 - attackBlend * 1.55
      this.rightArm.rotation.z = 0.08 + attackBlend * 0.5
    }
    if (this.leftLeg) {
      this.leftLeg.rotation.x = stride * 0.52
      this.leftLeg.position.y = -1 + Math.max(0, counterStride) * 0.07
    }
    if (this.rightLeg) {
      this.rightLeg.rotation.x = counterStride * 0.52
      this.rightLeg.position.y = -1 + Math.max(0, stride) * 0.07
    }

    if (this.modelRoot) {
      this.modelRoot.position.y = this.modelBaseY + bob
      this.modelRoot.rotation.x = windupLean
      this.modelRoot.rotation.z = this.mesh.rotation.z
      this.updateAnimator(deltaTime, this.aggro)
    }
  }

  private moveToward(target: Vector3, deltaTime: number): void {
    const direction = target.subtract(this.mesh.position)
    const distance = direction.length()

    if (distance === 0) {
      return
    }

    direction.normalize()
    const tangent = new Vector3(-direction.z, 0, direction.x)
    const standoff = this.state.profile.preferredDistance
    let moveDirection = Vector3.Zero()

    if (distance > standoff + 0.4) {
      moveDirection = direction.add(tangent.scale(this.state.profile.strafeStrength))
    } else if (distance < Math.max(1.4, standoff - 0.55)) {
      moveDirection = direction.scale(-0.75).add(tangent.scale(this.state.profile.strafeStrength * 0.5))
    } else if (this.state.profile.strafeStrength > 0) {
      moveDirection = tangent.scale(this.state.profile.strafeStrength)
    }

    if (moveDirection.lengthSquared() > 0) {
      moveDirection.normalize()
      const moveVector = moveDirection.scale(this.state.speed * deltaTime)
      this.mesh.position.addInPlace(moveVector)
    }
  }

  private patrol(deltaTime: number): void {
    if (!this.targetPosition) {
      const randomAngle = Math.random() * Math.PI * 2
      const randomDistance = Math.random() * this.patrolRange
      this.targetPosition = new Vector3(
        this.mesh.position.x + Math.cos(randomAngle) * randomDistance,
        this.mesh.position.y,
        this.mesh.position.z + Math.sin(randomAngle) * randomDistance
      )
    }

    const direction = this.targetPosition.subtract(this.mesh.position)
    if (direction.length() < 1) {
      this.targetPosition = null
    } else {
      direction.normalize()
      const moveVector = direction.scale(this.state.speed * 0.5 * deltaTime)
      this.mesh.position.addInPlace(moveVector)
    }
  }

  public takeDamage(amount: number, sourcePosition?: Vector3): number {
    const dealt = this.state.takeDamage(amount)
    this.aggro = true
    this.hitFlashRemaining = 0.12
    if (sourcePosition) {
      const away = this.mesh.position.subtract(sourcePosition)
      away.y = 0
      if (away.lengthSquared() > 0) {
        away.normalize()
        this.mesh.position.addInPlace(away.scale(this.state.profile.knockbackStrength))
      }
    }
    return dealt
  }

  public attack(player: Entity3D): boolean {
    const distance = Vector3.Distance(this.mesh.position, player.getPosition())
    const result = this.state.tryAttack(distance)
    if (result === 'windup') {
      // Same duration as the windup, so the swing and the hit land together.
      this.playAttackAnimation(this.state.profile.attackWindupSeconds, 1)
      this.telegraphPulse = 0
    }
    return result === 'strike'
  }

  public setTarget(target: Vector3): void {
    this.targetPosition = target
    this.aggro = true
  }

  public getHealth(): number {
    return this.state.getHealth()
  }

  public getMaxHealth(): number {
    return this.state.data.stats.maxHealth
  }

  public getAttackDamage(): number {
    return this.state.attackDamage
  }

  public getAttackRange(): number {
    return this.state.profile.attackRange
  }

  public isWindingUpAttack(): boolean {
    return this.state.isWindingUp()
  }

  public isDead(): boolean {
    return this.state.isDead()
  }

  public getData(): EnemyData {
    return this.state.data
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

  public override destroy(): void {
    this.modelRoot?.dispose()
    this.modelRoot = null
    this.releaseAnimator()
    this.attackWarning.dispose()
    this.windupMarker.dispose()
    super.destroy()
  }
}
