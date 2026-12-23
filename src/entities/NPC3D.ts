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
import { NpcData } from '../data/types'
import { NPC_MODEL_BY_ID } from '../systems/visual/characterModelMappings'
import { createCharacterModelInstance } from '../systems/visual/characterModelRegistry'

/** Opacity of the primitive rig while it is the visible body. */
const FALLBACK_ALPHA = 0.62

export class NPC3D extends Entity3D {
  private data: NpcData
  private isInConversation: boolean = false
  private dialogueIndex: number = 0
  private modelRoot: TransformNode | null = null
  private modelBaseY = 0
  private idleTime = Math.random() * 10
  private readonly fallbackMaterial: StandardMaterial
  private readonly roleMarker: AbstractMesh
  private readonly nameplate: AbstractMesh
  private readonly focusRing: AbstractMesh
  private readonly talkBubble: AbstractMesh
  private leftArm: AbstractMesh | null = null
  private rightArm: AbstractMesh | null = null
  private shoulder: AbstractMesh | null = null
  private hood: AbstractMesh | null = null
  /**
   * Every mesh that makes up the primitive NPC body. The generated model
   * supplies its own head, arms and torso, so this rig has to be hidden while a
   * model is bound or the NPC renders as two overlapping bodies. Nameplate,
   * role marker, focus ring and talk bubble are deliberately not in here:
   * they are gameplay readouts and stay visible either way.
   */

  constructor(scene: Scene, data: NpcData, position: Vector3) {
    super(scene, `npc_${data.id}`, position)

    this.data = data

    // Customize NPC mesh
    this.mesh.dispose()
    this.mesh = CreateBox(`npc_${data.id}`, {
      width: 0.82,
      depth: 0.48,
      height: 1.18,
    }, scene)
    this.mesh.position = position

    this.fallbackMaterial = new StandardMaterial(`npcMaterial_${data.id}`, scene)
    this.fallbackMaterial.diffuseColor = this.getRoleColor(data.role).scale(0.9)
    this.fallbackMaterial.emissiveColor = this.getRoleColor(data.role).scale(0.35)
    this.fallbackMaterial.specularColor = new Color3(0.4, 0.4, 0.4)
    this.fallbackMaterial.alpha = FALLBACK_ALPHA
    this.mesh.material = this.fallbackMaterial

    this.createReadableFallbackParts(scene)
    this.roleMarker = this.createRoleMarker(scene)
    this.nameplate = this.createNameplate(scene)
    this.focusRing = this.createFocusRing(scene)
    this.talkBubble = this.createTalkBubble(scene)

    // Velocity is zero for NPCs (stationary)
    this.velocity = Vector3.Zero()

    void this.tryLoadDetailedModel()
  }

  private createReadableFallbackParts(scene: Scene): void {
    const skinMaterial = new StandardMaterial(`npc_skin_mat_${this.data.id}`, scene)
    skinMaterial.diffuseColor = new Color3(0.72, 0.54, 0.39)
    skinMaterial.emissiveColor = new Color3(0.08, 0.045, 0.026)
    skinMaterial.specularColor = new Color3(0.12, 0.1, 0.08)

    const accentMaterial = new StandardMaterial(`npc_accent_mat_${this.data.id}`, scene)
    accentMaterial.diffuseColor = this.getRoleColor(this.data.role).scale(0.8)
    accentMaterial.emissiveColor = this.getRoleColor(this.data.role).scale(0.12)
    accentMaterial.specularColor = new Color3(0.18, 0.16, 0.12)

    const head = CreateSphere(`npc_head_${this.data.id}`, { diameter: 0.5, segments: 12 }, scene)
    head.parent = this.mesh
    head.position.y = 0.94
    head.material = skinMaterial
    head.isPickable = false
    this.fallbackMeshes.push(head)

    const hood = CreateSphere(`npc_hood_${this.data.id}`, { diameter: 0.58, segments: 12 }, scene)
    hood.parent = this.mesh
    hood.position = new Vector3(0, 0.99, -0.05)
    hood.scaling = new Vector3(1.02, 0.74, 0.82)
    hood.material = accentMaterial
    hood.isPickable = false
    this.hood = hood
    this.fallbackMeshes.push(hood)

    const shoulder = CreateCylinder(`npc_shoulders_${this.data.id}`, { diameter: 0.9, height: 0.2, tessellation: 10 }, scene)
    shoulder.parent = this.mesh
    shoulder.position.y = 0.52
    shoulder.rotation.z = Math.PI / 2
    shoulder.material = accentMaterial
    shoulder.isPickable = false
    this.shoulder = shoulder
    this.fallbackMeshes.push(shoulder)

    ;[
      { name: 'left', x: -0.52, z: 0.06, rot: 0.12 },
      { name: 'right', x: 0.52, z: 0.06, rot: -0.12 },
    ].forEach((arm, index) => {
      const mesh = CreateBox(`npc_${arm.name}_arm_${this.data.id}`, { width: 0.18, depth: 0.18, height: 0.78 }, scene)
      mesh.parent = this.mesh
      mesh.position = new Vector3(arm.x, 0.14, arm.z)
      mesh.rotation.z = arm.rot
      mesh.material = accentMaterial
      mesh.isPickable = false
      this.fallbackMeshes.push(mesh)
      if (index === 0) {
        this.leftArm = mesh
      } else {
        this.rightArm = mesh
      }
    })
  }

  private createRoleMarker(scene: Scene): AbstractMesh {
    const marker = CreateSphere(`npc_role_marker_${this.data.id}`, { diameter: 0.34, segments: 8 }, scene)
    marker.parent = this.mesh
    marker.position.y = 1.42
    marker.isPickable = false
    const material = new StandardMaterial(`npc_role_marker_mat_${this.data.id}`, scene)
    material.emissiveColor = this.getRoleColor(this.data.role)
    material.diffuseColor = this.getRoleColor(this.data.role)
    material.disableLighting = true
    marker.material = material
    return marker
  }

  private createNameplate(scene: Scene): AbstractMesh {
    const plate = CreatePlane(`npc_nameplate_${this.data.id}`, { width: 3.1, height: 0.58 }, scene)
    plate.parent = this.mesh
    plate.position.y = 2.2
    plate.billboardMode = Mesh.BILLBOARDMODE_ALL
    plate.isPickable = false

    const texture = new DynamicTexture(`npc_nameplate_tex_${this.data.id}`, { width: 512, height: 128 }, scene, true)
    const context = texture.getContext() as unknown as CanvasRenderingContext2D
    context.clearRect(0, 0, 512, 128)
    context.fillStyle = 'rgba(6, 10, 18, 0.78)'
    context.fillRect(0, 18, 512, 92)
    context.strokeStyle = 'rgba(230, 190, 92, 0.72)'
    context.lineWidth = 4
    context.strokeRect(6, 24, 500, 80)
    context.fillStyle = '#f3deb2'
    context.font = '700 34px Georgia'
    context.textAlign = 'center'
    context.fillText(this.data.name, 256, 62)
    context.fillStyle = '#aeb7c7'
    context.font = '500 20px Georgia'
    context.fillText(this.data.role.toUpperCase(), 256, 91)
    texture.update()
    texture.hasAlpha = true

    const material = new StandardMaterial(`npc_nameplate_mat_${this.data.id}`, scene)
    material.diffuseTexture = texture
    material.opacityTexture = texture
    material.emissiveTexture = texture
    material.useAlphaFromDiffuseTexture = true
    material.disableLighting = true
    material.backFaceCulling = false
    plate.material = material
    return plate
  }

  private createFocusRing(scene: Scene): AbstractMesh {
    const ring = CreatePlane(`npc_focus_ring_${this.data.id}`, { width: 2.4, height: 2.4 }, scene)
    ring.parent = this.mesh
    ring.position.y = -0.58
    ring.rotation.x = Math.PI / 2
    ring.isPickable = false
    ring.setEnabled(false)

    const texture = new DynamicTexture(`npc_focus_ring_tex_${this.data.id}`, { width: 256, height: 256 }, scene, true)
    const context = texture.getContext() as unknown as CanvasRenderingContext2D
    context.clearRect(0, 0, 256, 256)
    context.strokeStyle = 'rgba(245, 211, 120, 0.92)'
    context.lineWidth = 14
    context.beginPath()
    context.arc(128, 128, 92, 0, Math.PI * 2)
    context.stroke()
    context.strokeStyle = 'rgba(120, 190, 255, 0.45)'
    context.lineWidth = 5
    context.beginPath()
    context.arc(128, 128, 64, 0, Math.PI * 2)
    context.stroke()
    texture.update()
    texture.hasAlpha = true

    const material = new StandardMaterial(`npc_focus_ring_mat_${this.data.id}`, scene)
    material.diffuseTexture = texture
    material.opacityTexture = texture
    material.emissiveTexture = texture
    material.useAlphaFromDiffuseTexture = true
    material.disableLighting = true
    material.backFaceCulling = false
    ring.material = material
    return ring
  }

  private createTalkBubble(scene: Scene): AbstractMesh {
    const bubble = CreatePlane(`npc_talk_bubble_${this.data.id}`, { width: 0.82, height: 0.42 }, scene)
    bubble.parent = this.mesh
    bubble.position = new Vector3(0.92, 1.92, 0)
    bubble.billboardMode = Mesh.BILLBOARDMODE_ALL
    bubble.isPickable = false
    bubble.setEnabled(false)

    const texture = new DynamicTexture(`npc_talk_bubble_tex_${this.data.id}`, { width: 256, height: 128 }, scene, true)
    const context = texture.getContext() as unknown as CanvasRenderingContext2D
    context.clearRect(0, 0, 256, 128)
    context.fillStyle = 'rgba(9, 13, 22, 0.82)'
    context.strokeStyle = 'rgba(239, 207, 126, 0.88)'
    context.lineWidth = 8
    context.beginPath()
    context.roundRect(18, 20, 190, 68, 24)
    context.fill()
    context.stroke()
    context.beginPath()
    context.moveTo(60, 86)
    context.lineTo(42, 110)
    context.lineTo(88, 88)
    context.fill()
    context.fillStyle = '#f4dd9e'
    ;[72, 112, 152].forEach((x) => {
      context.beginPath()
      context.arc(x, 54, 9, 0, Math.PI * 2)
      context.fill()
    })
    texture.update()
    texture.hasAlpha = true

    const material = new StandardMaterial(`npc_talk_bubble_mat_${this.data.id}`, scene)
    material.diffuseTexture = texture
    material.opacityTexture = texture
    material.emissiveTexture = texture
    material.useAlphaFromDiffuseTexture = true
    material.disableLighting = true
    material.backFaceCulling = false
    bubble.material = material
    return bubble
  }

  private async tryLoadDetailedModel(): Promise<void> {
    const modelSpec = NPC_MODEL_BY_ID[this.data.id]
    if (!modelSpec) {
      this.setFallbackRig(true, this.fallbackMaterial, FALLBACK_ALPHA)
      return
    }

    const modelRoot = await createCharacterModelInstance(this.scene, modelSpec, `npc_model_${this.data.id}`)
    // Fired and not awaited, so a region change can destroy this NPC while the
    // glTF is still in flight. See Enemy3D.tryLoadDetailedModel.
    if (!this.isActive) {
      modelRoot?.dispose()
      return
    }
    if (!modelRoot) {
      this.setFallbackRig(true, this.fallbackMaterial, FALLBACK_ALPHA)
      return
    }

    modelRoot.parent = this.mesh
    this.modelRoot = modelRoot
    this.modelBaseY = modelRoot.position.y
    this.attachAnimator(modelRoot)
    this.setFallbackRig(false, this.fallbackMaterial, FALLBACK_ALPHA)
  }

  private getRoleColor(role: string): Color3 {
    switch (role) {
      case 'merchant':
        return new Color3(1, 0.84, 0)
      case 'quest':
        return new Color3(0.2, 0.8, 0.2)
      case 'trainer':
        return new Color3(0.8, 0.2, 0.8)
      case 'story':
        return new Color3(1, 0.5, 0)
      default:
        return new Color3(0.7, 0.7, 0.7)
    }
  }

  public override update(deltaTime: number): void {
    this.idleTime += deltaTime
    const talkEnergy = this.isInConversation ? 1.8 : 1
    const bob = Math.sin(this.idleTime * talkEnergy) * 0.045
    const gesture = Math.sin(this.idleTime * (this.isInConversation ? 5.5 : 1.4))
    this.mesh.rotation.y += Math.sin(this.idleTime * 0.6) * 0.0012
    this.mesh.rotation.z = Math.sin(this.idleTime * 0.75) * 0.026
    if (this.leftArm) {
      this.leftArm.rotation.x = this.isInConversation ? 0.22 + gesture * 0.26 : gesture * 0.08
      this.leftArm.rotation.z = 0.12 + (this.isInConversation ? gesture * 0.08 : 0)
    }
    if (this.rightArm) {
      this.rightArm.rotation.x = this.isInConversation ? -0.18 - gesture * 0.3 : -gesture * 0.08
      this.rightArm.rotation.z = -0.12 + (this.isInConversation ? gesture * 0.1 : 0)
    }
    if (this.shoulder) {
      this.shoulder.position.y = 0.52 + bob * 0.45
    }
    if (this.hood) {
      this.hood.rotation.z = Math.sin(this.idleTime * 0.9) * 0.035
    }

    if (this.modelRoot) {
      this.modelRoot.position.y = this.modelBaseY + bob
      this.modelRoot.rotation.z = this.mesh.rotation.z
      // NPCs hold station, so they only ever idle-sway; the gate inside
      // updateAnimator also ignores anything that is not actually travelling.
      this.updateAnimator(deltaTime, false)
    }

    this.talkBubble.setEnabled(this.isInConversation)
    if (this.isInConversation) {
      const pulse = 1 + Math.sin(this.idleTime * 7) * 0.06
      this.talkBubble.scaling = new Vector3(pulse, pulse, pulse)
      this.roleMarker.scaling = new Vector3(1.18, 1.18, 1.18)
    } else {
      this.roleMarker.scaling = Vector3.One()
    }

    if (this.focusRing.isEnabled()) {
      this.focusRing.rotation.z += deltaTime * 1.5
    }
  }

  public setInteractionFocused(focused: boolean): void {
    this.focusRing.setEnabled(focused)
  }

  public faceToward(target: Vector3): void {
    const direction = target.subtract(this.mesh.position)
    direction.y = 0
    if (direction.lengthSquared() <= 0.001) {
      return
    }

    direction.normalize()
    this.mesh.rotation.y = Math.atan2(direction.x, direction.z)
  }

  public startConversation(): void {
    this.isInConversation = true
    this.dialogueIndex = 0
    console.log(`💬 ${this.data.name}: ${this.data.shortBio}`)
  }

  public endConversation(): void {
    this.isInConversation = false
    this.dialogueIndex = 0
  }

  public isInDialog(): boolean {
    return this.isInConversation
  }

  public getData(): NpcData {
    return this.data
  }

  public getName(): string {
    return this.data.name
  }

  public getRole(): string {
    return this.data.role
  }

  public getShortBio(): string {
    return this.data.shortBio
  }

  public getDialogueTree(): Record<string, any> {
    return this.data.dialogueTree
  }

  public getShadowMeshes(): AbstractMesh[] {
    if (this.modelRoot) {
      const meshes = this.modelRoot.getChildMeshes()
      if (meshes.length > 0) {
        return [...meshes, this.mesh]
      }
    }
    return [this.mesh]
  }

  public getVisualDebugState(): { modelLoaded: boolean; bounds: { x: number; y: number; z: number }; meshVisible: number } {
    const bounds = this.mesh.getBoundingInfo().boundingBox.extendSizeWorld
    return {
      modelLoaded: Boolean(this.modelRoot),
      bounds: {
        x: Number(bounds.x.toFixed(2)),
        y: Number(bounds.y.toFixed(2)),
        z: Number(bounds.z.toFixed(2)),
      },
      meshVisible: Number(this.mesh.visibility.toFixed(2)),
    }
  }

  public override destroy(): void {
    this.modelRoot?.dispose()
    this.modelRoot = null
    this.releaseAnimator()
    super.destroy()
  }
}
