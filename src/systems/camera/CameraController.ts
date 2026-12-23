import type { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera'
import { Entity3D } from '../../entities/Entity3D'

export class CameraController {
  private camera: UniversalCamera
  private target: Entity3D | null = null
  private offset: Vector3 = new Vector3(18, 26, -24)
  private smoothness: number = 0.09
  private distance: number = 34
  private height: number = 26
  private angle: number = -0.92
  private combatFocus: Vector3 | null = null
  private kickOffset = Vector3.Zero()
  private dragAnchor: { x: number; y: number } | null = null
  private dragging = false
  private detachControls: (() => void) | null = null

  constructor(scene: Scene) {
    this.camera = new UniversalCamera('camera', new Vector3(18, 26, -24), scene)

    this.camera.fov = 0.72
    this.camera.minZ = 0.25
    this.camera.maxZ = 6500
    this.camera.inertia = 0.82
    this.camera.angularSensibility = 1000
    this.camera.speed = 0
    this.recalculateOffset()
  }

  public setTarget(entity: Entity3D): void {
    this.target = entity
  }

  public setCombatFocus(point: Vector3 | null): void {
    this.combatFocus = point ? point.clone() : null
  }

  public addImpactKick(intensity: number): void {
    this.kickOffset.addInPlace(new Vector3((Math.random() - 0.5) * intensity, intensity * 0.4, -intensity))
  }

  public update(): void {
    if (!this.target) return

    const targetPos = this.target.getPosition()
    const cameraPos = this.camera.position
    const anchorPoint = this.combatFocus
      ? Vector3.Lerp(targetPos, this.combatFocus, 0.35)
      : targetPos.clone()

    this.kickOffset.scaleInPlace(0.82)

    // Calculate desired position
    const focusDistanceBoost = this.combatFocus ? 1.08 : 1
    const desiredX = anchorPoint.x + this.offset.x * focusDistanceBoost + this.kickOffset.x
    const desiredY = anchorPoint.y + this.offset.y + this.kickOffset.y
    const desiredZ = anchorPoint.z + this.offset.z * focusDistanceBoost + this.kickOffset.z

    // Smooth camera movement
    cameraPos.x += (desiredX - cameraPos.x) * this.smoothness
    cameraPos.y += (desiredY - cameraPos.y) * this.smoothness
    cameraPos.z += (desiredZ - cameraPos.z) * this.smoothness

    // Look at player with slight offset above
    const lookAtPoint = anchorPoint.clone()
    lookAtPoint.y += 2.2
    this.camera.setTarget(lookAtPoint)
  }

  public rotateAround(deltaX: number, deltaY: number): void {
    this.angle += deltaX * 0.01
    this.height = Math.max(7, Math.min(38, this.height + deltaY * 0.02))
    this.recalculateOffset()
  }

  public zoom(delta: number): void {
    this.distance = Math.max(7, Math.min(48, this.distance + delta))
    this.recalculateOffset()
  }

  /**
   * Bind wheel-zoom and drag-orbit.
   *
   * Left-drag is safe here because nothing in the game consumes a primary click
   * -- interaction is the E key plus proximity -- and the listeners sit on the
   * canvas, so open UI panels swallow the events before they arrive. A drag has
   * to clear a few pixels before it turns into a rotation, so a stray click does
   * not jerk the view.
   */
  public attachControls(canvas: HTMLCanvasElement): void {
    this.detachControls?.()

    const onWheel = (event: WheelEvent): void => {
      event.preventDefault()
      this.zoom(Math.sign(event.deltaY) * 2.5)
    }

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) return
      this.dragAnchor = { x: event.clientX, y: event.clientY }
      this.dragging = false
    }

    const onPointerMove = (event: PointerEvent): void => {
      if (!this.dragAnchor) return
      const deltaX = event.clientX - this.dragAnchor.x
      const deltaY = event.clientY - this.dragAnchor.y
      if (!this.dragging && Math.abs(deltaX) + Math.abs(deltaY) < 4) return
      this.dragging = true
      this.dragAnchor = { x: event.clientX, y: event.clientY }
      this.rotateAround(deltaX, deltaY)
    }

    const endDrag = (): void => {
      this.dragAnchor = null
      this.dragging = false
    }

    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', endDrag)
    canvas.addEventListener('pointercancel', endDrag)
    canvas.addEventListener('pointerleave', endDrag)

    this.detachControls = () => {
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', endDrag)
      canvas.removeEventListener('pointercancel', endDrag)
      canvas.removeEventListener('pointerleave', endDrag)
      this.detachControls = null
    }
  }

  public isDragging(): boolean {
    return this.dragging
  }

  public getCamera(): UniversalCamera {
    return this.camera
  }

  private recalculateOffset(): void {
    this.offset = new Vector3(
      Math.cos(this.angle) * this.distance,
      this.height,
      Math.sin(this.angle) * this.distance,
    )
  }
}
