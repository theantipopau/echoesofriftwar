import type { Scene } from '@babylonjs/core/scene'
import type { Node } from '@babylonjs/core/node'
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Viewport } from '@babylonjs/core/Maths/math.viewport'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import type { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder'
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder'
import { CreatePolyhedron } from '@babylonjs/core/Meshes/Builders/polyhedronBuilder'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { PointLight } from '@babylonjs/core/Lights/pointLight'
import { GameConfig } from '../game/GameManager'
import { NpcData, RegionData, RegionSpecialEncounter, RegionTransition } from '../../data/types'
import { Player3D } from '../../entities/Player3D'
import { Enemy3D } from '../../entities/Enemy3D'
import { NPC3D } from '../../entities/NPC3D'
import { LootDrop3D } from '../../entities/LootDrop3D'
import { CameraController } from '../camera/CameraController'
import { InputManager } from '../input/InputManager'
import DungeonContentManager from '../../core/content/DungeonContentManager'
import EnemyManager from '../../core/content/EnemyManager'
import ItemManager from '../../core/content/ItemManager'
import NPCManager from '../../core/content/NPCManager'
import { UIManager } from '../ui/UIManager'
import type { InteractionPromptViewState, NavigationViewState, TutorialViewState } from '../ui/uiTypes'
import { ENEMY_SETTINGS, WORLD_SETTINGS } from '../../config/gameBalance'
import type { EventBus } from '../../core/events'
import { CombatTargeting } from '../../core/CombatTargeting'
import { DialogueController } from '../../core/DialogueController'
import type { QuestJournal } from '../../core/QuestJournal'
import type { RegionProgression } from '../../core/RegionProgression'
import { WorldSession, type WorldRuntimeSnapshot } from '../../core/WorldSession'
import DungeonManager from './DungeonManager'
import type { DungeonData } from '../../data/types'
import type { DungeonInteractableRuntime } from './DungeonManager'
import { assetPath } from '../../utils/assetPaths'
import { createTrackedTexture, type AssetLoadContext } from '../../utils/assetDiagnostics'
import { logSceneInspection } from '../../utils/sceneInspection'
import { getRegionEnvironment, type EnvironmentPropSpec, type RegionEnvironmentConfig } from './RegionEnvironments'
import { placeBuilding, preloadBuildingModels, createVegetationMarker } from './EnvironmentBuilder'
import { placeProp, preloadPropModels, type PropKind } from './PropModelRegistry'
import {
  createCampfireEffect,
  createRiftCorruptionEffect,
  createRiftGroundSigil,
  createWarScorchField,
  type RiftParticleHandle,
} from '../visual/RiftParticleEffects'

const PROP_MODEL_MAP: Partial<Record<EnvironmentPropSpec['type'], string>> = {
  crate: 'Prop_Crate.gltf',
  wagon: 'Prop_Wagon.gltf',
  fence: 'Prop_WoodenFence_Single.gltf',
  fallen_log: 'Roof_Log.gltf',
}

const PROP_MODEL_SCALE: Partial<Record<EnvironmentPropSpec['type'], number>> = {
  crate: 0.9,
  wagon: 1.1,
  fence: 1.25,
  fallen_log: 1.6,
}

interface WorldDependencies {
  enemyManager: EnemyManager
  itemManager: ItemManager
  npcManager: NPCManager
  questJournal: QuestJournal
  regionProgression: RegionProgression
  dungeonContentManager: DungeonContentManager
  uiManager: UIManager
  events: EventBus
  onTravelToRegion: (regionId: string) => Promise<boolean>
  onSaveRequested: (reason: 'auto' | 'checkpoint', source: string) => void
}

type RegionPoi = RegionData['pointsOfInterest'][number]

type ActiveInteraction =
  | { type: 'npc'; id: string; label: string; detail: string; distance: number; priority: number; npc: NPC3D }
  | { type: 'transition'; id: string; label: string; detail: string; distance: number; priority: number; transition: RegionTransition; poi: RegionPoi }
  | { type: 'dungeon'; id: string; label: string; detail: string; distance: number; priority: number; dungeon: DungeonData; poi: RegionPoi }
  | { type: 'dungeon-interactable'; id: string; label: string; detail: string; distance: number; priority: number; interactable: DungeonInteractableRuntime }

type TutorialStepId = 'move' | 'talk' | 'inventory' | 'map' | 'attack' | 'dodge' | 'loot'

interface WorldCollisionBound {
  label: string
  position: Vector3
  radius: number
}

export default class WorldManager {
  private scene: Scene
  private config: GameConfig
  private dependencies: WorldDependencies
  private terrain: Mesh | null = null
  /** Must match the ground mesh's subdivision count; see sampleGroundSurface. */
  private readonly terrainSubdivisions: number = 150
  private player: Player3D | null = null
  private camera: CameraController
  private input: InputManager
  private enemies: Map<string, Enemy3D> = new Map()
  private npcs: Map<string, NPC3D> = new Map()
  private lootDrops: LootDrop3D[] = []
  private propNodes: Node[] = []
  private poiMarkers: AbstractMesh[] = []
  private environmentNodes: Node[] = []
  private animatedDecorNodes: Node[] = []
  private collisionBounds: WorldCollisionBound[] = []
  private environmentEffects: RiftParticleHandle[] = []
  private propMaterialCache = new Map<string, StandardMaterial>()
  private deltaTime: number = 0
  private lastFrameTime: number = performance.now()
  private interactionCooldown = 0
  private currentRegion: RegionData | null = null
  private dialogue: DialogueController
  private readonly session: WorldSession
  private dungeonManager: DungeonManager
  private combatTargeting: CombatTargeting<Enemy3D>
  private defeatRespawnRemaining = 0
  private respawnInProgress = false
  private tutorialCompletedSteps = new Set<TutorialStepId>()
  private tutorialLastVisible = true

  constructor(scene: Scene, config: GameConfig, dependencies: WorldDependencies) {
    this.scene = scene
    this.config = config
    this.dependencies = dependencies
    this.camera = new CameraController(scene)
    this.input = new InputManager()
    this.dungeonManager = new DungeonManager(scene)
    this.combatTargeting = new CombatTargeting({ enemies: this.enemies, uiManager: dependencies.uiManager })
    this.dialogue = new DialogueController({
      questJournal: dependencies.questJournal,
      regionProgression: dependencies.regionProgression,
      itemManager: dependencies.itemManager,
      uiManager: dependencies.uiManager,
      onSaveRequested: dependencies.onSaveRequested,
    })
    this.session = new WorldSession({
      ...dependencies,
      dialogue: this.dialogue,
      ui: dependencies.uiManager,
    })
  }

  async generateWorld(region: RegionData, startOverride?: { x: number; y: number }): Promise<void> {
    this.currentRegion = region
    this.session.enterRegion(region)
    this.clearWorld(true)

    // Create terrain
    this.createTerrain(region)
    this.createPoiMarkers(region)
    await this.createRegionProps(region)
    this.spawnRegionAmbientEffects(region)
    await this.loadRegionEnvironment(region)

    const startPos = startOverride ?? region.startPosition ?? { x: 0, y: 0 }
    const playerPosition = new Vector3(
      startPos.x,
      this.sampleTerrainHeight(startPos.x, startPos.y, region.biome, region.id) + 2.2,
      startPos.y,
    )

    if (!this.player) {
      this.player = new Player3D(this.scene, playerPosition, this.input, this.dependencies.events)
      this.combatTargeting.setPlayer(this.player)
      this.dialogue.setPlayer(this.player.state)
    } else {
      this.player.setPosition(playerPosition)
    }

    this.camera.setTarget(this.player)

    this.spawnRegionNpcs(region)
    this.spawnRegionEnemies(region, startPos)
    region.specialEncounters
      ?.filter((encounter) => this.dependencies.regionProgression.hasDiscoveredPoi(encounter.poiId))
      .forEach((encounter) => this.spawnSpecialEncounter(this.session.triggerSpecialEncounter(encounter.poiId)))

    console.log(`🌍 Generated world: ${region.name}`)
    this.dependencies.uiManager.showNotification(`Entered ${region.name}`, 'success')
    
    // Log scene state for re-entry validation (development debugging aid)
    logSceneInspection(this.scene, `World Generation Complete: ${region.name}`)
  }

  private clearWorld(preservePlayer: boolean = false): void {
    this.enemies.forEach((enemy) => enemy.destroy())
    this.npcs.forEach((npc) => npc.destroy())
    this.lootDrops.forEach((drop) => drop.destroy())
    this.propNodes.forEach((node) => node.dispose())
    this.poiMarkers.forEach((marker) => marker.dispose())
    this.environmentNodes.forEach((node) => node.dispose())
    this.animatedDecorNodes = []
    this.collisionBounds = []
    this.environmentEffects.forEach((effect) => effect.dispose())
    this.enemies.clear()
    this.npcs.clear()
    this.lootDrops = []
    this.propNodes = []
    this.poiMarkers = []
    this.environmentNodes = []
    this.environmentEffects = []
    this.dungeonManager.clear()

    if (this.player && !preservePlayer) {
      this.player.destroy()
      this.player = null
      this.combatTargeting.setPlayer(null)
      this.dialogue.setPlayer(null)
    }

    if (this.terrain) {
      this.terrain.dispose()
      this.terrain = null
    }

    this.disposeTransientResources()
  }

  /**
   * Free materials and textures left behind by disposed per-visit geometry.
   *
   * Mesh disposal does not free materials or textures in Babylon, so without
   * this sweep every region transition and entity spawn accumulates GPU
   * resources indefinitely. Protected namespaces cover deliberately cached
   * resources:
   * - `prop_cached_*`: WorldManager prop material cache
   * - `veg_mat_*`: EnvironmentBuilder vegetation material cache
   * - `MI_*`: glTF building/character template materials (shared with cached
   *   templates and re-used by instances)
   * - `player*`: the persistent player entity
   * - `skybox*` / `skyOverlay*`: GameManager atmosphere singletons
   * Unnamed materials are kept as unknown ownership; render targets and
   * shadow maps are engine-owned and never appear as plain materials.
   */
  private disposeTransientResources(): void {
    const protectedPrefixes = ['prop_cached_', 'veg_mat_', 'player', 'skybox', 'skyOverlay']

    const isProtected = (name: string): boolean =>
      protectedPrefixes.some((prefix) => name.startsWith(prefix))

    // A material is only transient if no live mesh references it. This is the
    // authority on ownership: cached template meshes (buildings, characters)
    // keep their MI_* materials referenced, while per-entity tint clones and
    // all per-visit environment materials become unreferenced after disposal.
    const referenced = new Set<number>()
    this.scene.meshes.forEach((mesh) => {
      if (mesh.material && !mesh.isDisposed()) {
        referenced.add(mesh.material.uniqueId)
      }
    })

    const transient = this.scene.materials.filter(
      (material) =>
        material.name.length > 0 &&
        !isProtected(material.name) &&
        !referenced.has(material.uniqueId),
    )

    transient.forEach((material) => {
      material.dispose(true, true)
    })

    if (transient.length > 0) {
      console.log(`[world] disposed ${transient.length} transient materials (with textures)`)
    }
  }

  private createTerrain(region: RegionData): void {
    // Create ground plane
    const ground = CreateGround(
      'ground',
      { width: this.config.worldSize, height: this.config.worldSize, subdivisions: this.terrainSubdivisions },
      this.scene
    )
    ground.position.y = 0

    const groundMaterial = new StandardMaterial('groundMaterial', this.scene)
    groundMaterial.diffuseColor = this.getBiomeColor(region.biome).scale(0.82)
    groundMaterial.emissiveColor = this.getBiomeColor(region.biome).scale(0.26)

    const terrainTextureContext: Omit<AssetLoadContext, 'assetType' | 'originalReference'> = {
      requirement: 'required',
      fallback: 'biome material color',
      ownerRegion: region.id,
      ownerId: 'terrain',
    }
    const baseTexture = createTrackedTexture(this.scene, this.getBiomeGroundTexture(region.biome), terrainTextureContext)
    baseTexture.uScale = 20
    baseTexture.vScale = 20
    baseTexture.anisotropicFilteringLevel = 8
    groundMaterial.diffuseTexture = baseTexture

    const terrainTexture = createTrackedTexture(this.scene, 'textures/grass.png', terrainTextureContext)
    terrainTexture.uScale = 58
    terrainTexture.vScale = 58
    terrainTexture.anisotropicFilteringLevel = 8
    groundMaterial.ambientTexture = terrainTexture
    groundMaterial.ambientColor = new Color3(0.44, 0.48, 0.42)

    const detailTexture = createTrackedTexture(this.scene, 'groundlayer-circle.png', terrainTextureContext)
    detailTexture.uScale = 18
    detailTexture.vScale = 18
    detailTexture.anisotropicFilteringLevel = 8
    groundMaterial.emissiveTexture = detailTexture
    groundMaterial.emissiveTexture.level = 0.28

    const normalTexture = createTrackedTexture(this.scene, 'textures/rocktrim_normal.png', terrainTextureContext)
    normalTexture.uScale = 44
    normalTexture.vScale = 44
    groundMaterial.bumpTexture = normalTexture
    groundMaterial.useParallax = true
    groundMaterial.useParallaxOcclusion = true
    groundMaterial.parallaxScaleBias = 0.02
    groundMaterial.invertNormalMapX = true
    groundMaterial.invertNormalMapY = true
    groundMaterial.specularColor = new Color3(0.06, 0.06, 0.06)
    groundMaterial.specularPower = 12
    groundMaterial.checkReadyOnlyOnce = false
    ground.material = groundMaterial
    ground.receiveShadows = true

    const positions = ground.getVerticesData(VertexBuffer.PositionKind)
    const indices = ground.getIndices()
    if (positions && indices) {
      for (let index = 0; index < positions.length; index += 3) {
        const x = positions[index]
        const z = positions[index + 2]
        positions[index + 1] = this.sampleTerrainHeight(x, z, region.biome, region.id)
      }
      ground.updateVerticesData(VertexBuffer.PositionKind, positions)

      const normals: number[] = []
      VertexData.ComputeNormals(positions, indices, normals)
      ground.updateVerticesData(VertexBuffer.NormalKind, normals)
    }

    this.terrain = ground
  }

  private sampleTerrainHeight(x: number, z: number, biome: RegionData['biome'], regionId?: string): number {
    const biomeFactor = biome === 'forest' ? 8.5 : biome === 'coast' ? 4.8 : biome === 'ruins' ? 7 : biome === 'warfront' ? 6.5 : 5.8
    const waveA = Math.sin(x / 40) * 0.8
    const waveB = Math.cos(z / 55) * 0.6
    const waveC = Math.sin((x + z) / 70) * 0.5
    const microA = Math.sin((x * 0.73 + z * 0.21) / 19) * 0.42
    const microB = Math.cos((x * 0.17 - z * 0.81) / 27) * 0.34
    const broadRidge = Math.sin((x - z) / 180) * 1.2
    let height = (waveA + waveB + waveC + microA + microB + broadRidge) * biomeFactor

    const settlementTerrace = Math.max(
      Math.max(0, 1 - Vector3.Distance(new Vector3(x, 0, z), new Vector3(400, 0, 320)) / 170),
      Math.max(0, 1 - Vector3.Distance(new Vector3(x, 0, z), new Vector3(520, 0, 260)) / 150),
      Math.max(0, 1 - Vector3.Distance(new Vector3(x, 0, z), new Vector3(180, 0, 420)) / 160),
    )
    if (settlementTerrace > 0) {
      height *= 1 - settlementTerrace * 0.82
    }

    if (regionId === 'warfront_approach') {
      const roadCorridor = Math.max(0, 1 - Math.abs(z - 250) / 120) * -3.5
      const trenchCut = Math.max(0, 1 - Math.abs(z - 360) / 85) * -7.5
      const trenchMounds = Math.max(0, 1 - Math.abs(z - 360) / 130) * Math.sin(x / 18) * 2.2
      const redoubtRise = Math.max(0, 1 - Vector3.Distance(new Vector3(x, 0, z), new Vector3(300, 0, 210)) / 180) * 6
      const culvertSink = Math.max(0, 1 - Vector3.Distance(new Vector3(x, 0, z), new Vector3(890, 0, 410)) / 130) * -6
      height += roadCorridor + trenchCut + trenchMounds + redoubtRise + culvertSink
    }

    return height
  }

  /**
   * The height of the terrain a viewer actually sees, not the height function.
   *
   * The ground is a subdivided mesh whose vertices sample terrainHeight, so
   * between two vertices the renderer draws a straight line while
   * sampleTerrainHeight keeps curving. On a 5000-unit world those differ by
   * more than a metre, which is enough to bury a bush entirely -- geometry has
   * to be placed on the interpolated surface, whereas the old billboards were
   * lifted into the air and never had to agree with it.
   *
   * This mirrors the mesh exactly: same grid, same function, then bilinear
   * interpolation between the four surrounding vertices.
   */
  private sampleGroundSurface(
    x: number,
    z: number,
    biome: RegionData['biome'],
    regionId?: string
  ): number {
    const cells = this.terrainSubdivisions
    const cellSize = this.config.worldSize / cells
    const origin = -this.config.worldSize / 2

    const gridX = (x - origin) / cellSize
    const gridZ = (z - origin) / cellSize
    const x0 = Math.floor(gridX)
    const z0 = Math.floor(gridZ)
    const fracX = gridX - x0
    const fracZ = gridZ - z0

    const corner = (indexX: number, indexZ: number): number => {
      const clampedX = Math.min(cells, Math.max(0, indexX))
      const clampedZ = Math.min(cells, Math.max(0, indexZ))
      return this.sampleTerrainHeight(origin + clampedX * cellSize, origin + clampedZ * cellSize, biome, regionId)
    }

    const near = corner(x0, z0) * (1 - fracX) + corner(x0 + 1, z0) * fracX
    const far = corner(x0, z0 + 1) * (1 - fracX) + corner(x0 + 1, z0 + 1) * fracX
    return near * (1 - fracZ) + far * fracZ
  }

  private getBiomeColor(biome: string): Color3 {
    const colors: Record<string, Color3> = {
      forest: new Color3(0.2, 0.5, 0.2),
      coast: new Color3(0.8, 0.7, 0.3),
      wilderness: new Color3(0.6, 0.6, 0.4),
      city: new Color3(0.5, 0.5, 0.5),
      ruins: new Color3(0.4, 0.3, 0.3),
      warfront: new Color3(0.47, 0.39, 0.29),
    }
    return colors[biome] || new Color3(0.4, 0.4, 0.4)
  }

  private getBiomeGroundTexture(biome: string): string {
    const textures: Record<string, string> = {
      forest: 'art/terrain/ground-forest.png',
      coast: 'art/terrain/ground-coast.png',
      wilderness: 'art/terrain/ground-wilderness.png',
      city: 'models/buildings/T_UnevenBrick_BaseColor.png',
      ruins: 'models/buildings/T_RockTrim_BaseColor.png',
      warfront: 'art/terrain/ground-warfront.png',
    }
    return textures[biome] ?? 'art/terrain/ground-wilderness.png'
  }

  public update(): void {
    // Calculate delta time
    const now = performance.now()
    this.deltaTime = (now - this.lastFrameTime) / 1000
    this.lastFrameTime = now
    this.interactionCooldown = Math.max(0, this.interactionCooldown - this.deltaTime)

    if (!this.player) return

    // Update player
    this.player.update(this.deltaTime)
    this.resolvePlayerTerrainAndCollisions()
    if (this.player.isPlayerMoving()) {
      this.markTutorialStep('move')
    }

    if (this.handlePlayerDefeat(this.deltaTime)) {
      this.camera.update()
      return
    }

    if (this.input.wasKeyPressed('q')) {
      this.combatTargeting.cycleLockTarget()
    }

    this.combatTargeting.validateLockTarget()
    this.camera.setCombatFocus(this.combatTargeting.getLockedEnemy()?.getPosition() ?? null)
    this.dependencies.uiManager.updateCombatStatus(this.combatTargeting.getCombatStatusText())
    this.dependencies.uiManager.updateInteractionPrompt(this.buildInteractionPromptState())
    this.updateInteractionFocus()
    this.dependencies.uiManager.updateTutorial(this.buildTutorialState())

    // Update camera
    this.camera.update()

    if (this.session.getMode() === 'dungeon') {
      this.dungeonManager.update(this.deltaTime)
    }

    if (this.input.wasKeyPressed('i')) {
      this.markTutorialStep('inventory')
      void this.dependencies.uiManager.toggleInventory()
    }

    if (this.input.wasKeyPressed('m')) {
      this.markTutorialStep('map')
      this.dependencies.uiManager.toggleWorldMap()
    }

    if (this.input.wasKeyPressed('f2')) {
      this.debugDumpNpcVisibility()
    }

    if (this.input.wasKeyPressed(' ')) {
      if (this.player.attack()) {
        this.markTutorialStep('attack')
      }
    }

    if (this.input.wasKeyPressed('v')) {
      const dodged = this.player.state.tryDodge()
      if (dodged) {
        this.markTutorialStep('dodge')
      } else {
        this.dependencies.uiManager.showNotification('Dodge unavailable', 'warning')
      }
    }

    // Update enemies
    this.enemies.forEach((enemy) => {
      enemy.update(this.deltaTime)

      // Simple combat system
      const distance = Vector3.Distance(
        enemy.getMesh().position,
        this.player!.getMesh().position
      )

      if (distance < ENEMY_SETTINGS.aggroRadius) {
        enemy.setTarget(this.player!.getPosition())
      }

      if (distance < enemy.getAttackRange() && enemy.attack(this.player!)) {
        const damageTaken = this.player!.takeDamage(enemy.getAttackDamage())
        const popup = this.projectToScreen(this.player!.getPosition().add(new Vector3(0, 2.5, 0)))
        if (damageTaken <= 0) {
          this.dependencies.uiManager.showFloatingText('DODGE', popup.x, popup.y, 'success')
        } else {
          this.player!.applyHitReaction(enemy.getPosition(), 1.1)
          this.camera.addImpactKick(0.45)
          this.dependencies.uiManager.showFloatingText(`-${damageTaken}`, popup.x, popup.y, 'error')
        }
      }
    })

    if (this.player.state.consumeAttackHit()) {
      let landedHit = false
      const attackTargets = this.combatTargeting.getPlayerAttackTargets()
      attackTargets.forEach((enemy) => {
        landedHit = true
        const damage = enemy.takeDamage(this.player!.state.getDerivedStats().attack, this.player!.getPosition())
        const popup = this.projectToScreen(enemy.getPosition().add(new Vector3(0, 2.4, 0)))
        this.camera.addImpactKick(0.24)
        this.dependencies.uiManager.showFloatingText(`-${damage}`, popup.x, popup.y, 'warning')
      })
      if (!landedHit) {
        this.dependencies.uiManager.showNotification('Your strike cuts through empty air.', 'warning')
      }
    }

    // Update NPCs
    this.npcs.forEach((npc) => {
      if (this.dialogue.isTalkingWith(npc) && this.player) {
        npc.faceToward(this.player.getPosition())
      }
      npc.update(this.deltaTime)
    })

    this.animateWorldDecor(this.deltaTime)

    this.lootDrops = this.lootDrops.filter((drop) => {
      drop.update(this.deltaTime)
      const distance = Vector3.Distance(drop.getMesh().position, this.player!.getPosition())
      if (distance > WORLD_SETTINGS.lootPickupRange) {
        return true
      }

      const item = drop.getItem()
      this.player!.state.addToInventory(item)
      this.markTutorialStep('loot')
      this.dependencies.uiManager.showNotification(`Picked up ${item.name}`, 'success')
      drop.destroy()
      return false
    })

    if (this.session.getMode() === 'region') {
      this.checkPoiProgress()
    } else {
      this.checkDungeonProgress()
    }
    this.handleInteractions()

    // Clean up dead enemies
    this.enemies.forEach((enemy, id) => {
      if (enemy.isDead()) {
        this.combatTargeting.onEnemyRemoved(id)
        this.handleEnemyDefeat(enemy, id)
        enemy.destroy()
        this.enemies.delete(id)
      }
    })
  }



  private resolvePlayerTerrainAndCollisions(): void {
    if (!this.player || !this.currentRegion || this.session.getMode() !== 'region') {
      return
    }

    const position = this.player.getPosition()
    position.y = this.sampleTerrainHeight(position.x, position.z, this.currentRegion.biome, this.currentRegion.id) + 2.2

    this.collisionBounds.forEach((bound) => {
      const dx = position.x - bound.position.x
      const dz = position.z - bound.position.z
      const distanceSq = dx * dx + dz * dz
      const minDistance = bound.radius
      if (distanceSq <= 0.0001 || distanceSq >= minDistance * minDistance) {
        return
      }

      const distance = Math.sqrt(distanceSq)
      const push = (minDistance - distance) + 0.08
      position.x += (dx / distance) * push
      position.z += (dz / distance) * push
      position.y = this.sampleTerrainHeight(position.x, position.z, this.currentRegion!.biome, this.currentRegion!.id) + 2.2
    })
  }

  private handlePlayerDefeat(deltaTime: number): boolean {
    if (!this.player || !this.player.state.isDead()) {
      this.defeatRespawnRemaining = 0
      return false
    }

    if (this.defeatRespawnRemaining <= 0) {
      this.defeatRespawnRemaining = 2.4
      this.combatTargeting.clearLock()
      this.dependencies.uiManager.updateCombatStatus('Defeated - recovering')
      this.dependencies.uiManager.showNotification('You fall back to the nearest safe ground.', 'warning')
    }

    this.defeatRespawnRemaining -= deltaTime
    if (this.defeatRespawnRemaining > 0 || this.respawnInProgress) {
      return true
    }

    void this.respawnPlayer()
    return true
  }

  private async respawnPlayer(): Promise<void> {
    if (!this.player || !this.currentRegion) {
      return
    }

    this.respawnInProgress = true
    try {
      if (this.session.getMode() === 'dungeon') {
        await this.exitDungeon()
      }

      const safePoint = this.currentRegion.startPosition
        ?? this.currentRegion.fastTravelNodes[0]?.position
        ?? { x: 0, y: 0 }
      const safePosition = new Vector3(
        safePoint.x,
        this.sampleTerrainHeight(safePoint.x, safePoint.y, this.currentRegion.biome, this.currentRegion.id) + 2.2,
        safePoint.y,
      )
      this.player?.reviveAt(safePosition)
      this.dependencies.uiManager.showNotification('Recovered at a safe waypoint.', 'success')
      this.dependencies.onSaveRequested('checkpoint', 'player-respawn')
    } finally {
      this.respawnInProgress = false
    }
  }

  private handleInteractions(): void {
    if (!this.player || !this.input.wasKeyPressed('e') || this.interactionCooldown > 0) {
      return
    }

    const interaction = this.resolveActiveInteraction()
    if (!interaction) {
      this.dependencies.uiManager.showNotification('Move closer and face something you can interact with.', 'warning')
      this.interactionCooldown = WORLD_SETTINGS.interactionCooldownSeconds
      return
    }

    if (interaction.type === 'dungeon-interactable') {
      this.handleDungeonInteraction(interaction.interactable)
    } else if (interaction.type === 'transition') {
      this.handleTransitionInteraction()
    } else if (interaction.type === 'dungeon') {
      this.handleDungeonEntryInteraction()
    } else {
      interaction.npc.startConversation()
      this.markTutorialStep('talk')
      this.dialogue.startDialogue(interaction.npc)
    }

    this.interactionCooldown = WORLD_SETTINGS.interactionCooldownSeconds
  }

  private buildInteractionPromptState(): InteractionPromptViewState {
    const interaction = this.resolveActiveInteraction()
    if (!interaction || this.dialogue.isInDialogue()) {
      return { visible: false }
    }

    return {
      visible: true,
      action: 'E',
      label: interaction.label,
      detail: interaction.detail,
    }
  }

  private updateInteractionFocus(): void {
    const interaction = this.resolveActiveInteraction()
    this.npcs.forEach((npc) => npc.setInteractionFocused(interaction?.type === 'npc' && interaction.npc === npc))
  }

  private resolveActiveInteraction(): ActiveInteraction | null {
    return this.getActiveInteractions()[0] ?? null
  }

  private getActiveInteractions(): ActiveInteraction[] {
    if (!this.player || !this.currentRegion) {
      return []
    }

    if (this.session.getMode() === 'dungeon') {
      const interactable = this.dungeonManager.getNearestInteractable(
        this.player.getPosition(),
        WORLD_SETTINGS.dungeonInteractionRange,
        'interact',
      )

      return interactable
        ? [{
            type: 'dungeon-interactable',
            id: `dungeon-interactable:${interactable.data.id}`,
            label: interactable.data.kind === 'exit' ? 'Leave dungeon' : 'Use dungeon cache',
            detail: interactable.data.message ?? 'Ready',
            distance: Vector3.Distance(this.player.getPosition(), interactable.root.position),
            priority: 10,
            interactable,
          }]
        : []
    }

    const interactions: ActiveInteraction[] = []
    const npc = this.getNearbyTalkTarget()
    if (npc) {
      interactions.push({
        type: 'npc',
        id: `npc:${npc.npc.getData().id}`,
        label: `Talk to ${npc.npc.getName()}`,
        detail: `${Math.round(npc.distance)}m - ${npc.npc.getRole()}`,
        distance: npc.distance,
        priority: 10,
        npc: npc.npc,
      })
    }

    const dungeon = this.getNearbyDungeonEntry()
    if (dungeon) {
      interactions.push({
        type: 'dungeon',
        id: `dungeon:${dungeon.dungeon.id}`,
        label: `Enter ${dungeon.dungeon.name}`,
        detail: dungeon.poi.name,
        distance: dungeon.distance,
        priority: 30,
        dungeon: dungeon.dungeon,
        poi: dungeon.poi,
      })
    }

    const transition = this.getNearbyTransition()
    if (transition) {
      interactions.push({
        type: 'transition',
        id: `transition:${transition.transition.toRegionId}:${transition.poi.id}`,
        label: `Travel: ${transition.transition.label}`,
        detail: transition.poi.name,
        distance: transition.distance,
        priority: 40,
        transition: transition.transition,
        poi: transition.poi,
      })
    }

    return interactions.sort((left, right) => left.priority - right.priority || left.distance - right.distance)
  }

  private getNearbyTalkTarget(): { npc: NPC3D; distance: number } | null {
    if (!this.player) {
      return null
    }

    const playerPosition = this.player.getPosition()
    const facing = this.player.getFacingDirection().normalize()
    return Array.from(this.npcs.values())
      .map((npc) => {
        const toNpc = npc.getPosition().subtract(playerPosition)
        const distance = toNpc.length()
        toNpc.y = 0
        const alignment = toNpc.lengthSquared() > 0 ? Vector3.Dot(toNpc.normalize(), facing) : 1
        return { npc, distance, alignment }
      })
      .filter(({ distance, alignment }) => (
        distance <= WORLD_SETTINGS.npcCloseTalkRange
        || (distance <= WORLD_SETTINGS.npcTalkRange && alignment >= WORLD_SETTINGS.npcTalkFacingDot)
      ))
      .sort((left, right) => left.distance - right.distance)[0] ?? null
  }

  private markTutorialStep(stepId: TutorialStepId): void {
    if (this.tutorialCompletedSteps.has(stepId)) {
      return
    }

    this.tutorialCompletedSteps.add(stepId)
    const step = this.getTutorialSteps().find((entry) => entry.id === stepId)
    if (step) {
      this.dependencies.uiManager.showNotification(`Tutorial: ${step.label}`, 'success')
    }
  }

  private getTutorialSteps(): Array<{ id: TutorialStepId; label: string }> {
    return [
      { id: 'move', label: 'Move with WASD' },
      { id: 'talk', label: 'Talk to a named NPC' },
      { id: 'inventory', label: 'Open inventory' },
      { id: 'map', label: 'Open the map' },
      { id: 'attack', label: 'Swing your weapon' },
      { id: 'dodge', label: 'Dodge once' },
      { id: 'loot', label: 'Pick up loot' },
    ]
  }

  private buildTutorialState(): TutorialViewState {
    const steps = this.getTutorialSteps()
    const activeStep = steps.find((step) => !this.tutorialCompletedSteps.has(step.id))
    const complete = !activeStep

    if (complete && this.tutorialLastVisible) {
      this.tutorialLastVisible = false
      this.dependencies.uiManager.showNotification('Frontier basics complete.', 'success')
    }

    return {
      visible: !complete,
      title: 'Field Basics',
      steps: steps.map((step) => ({
        id: step.id,
        label: step.label,
        complete: this.tutorialCompletedSteps.has(step.id),
        active: activeStep?.id === step.id,
      })),
    }
  }

  private debugDumpNpcVisibility(): void {
    if (!this.player) {
      return
    }

    const playerPosition = this.player.getPosition()
    const rows = Array.from(this.npcs.values())
      .map((npc) => {
        const position = npc.getPosition()
        const visual = npc.getVisualDebugState()
        return {
          id: npc.getData().id,
          name: npc.getName(),
          role: npc.getRole(),
          x: Number(position.x.toFixed(1)),
          z: Number(position.z.toFixed(1)),
          distance: Number(Vector3.Distance(position, playerPosition).toFixed(1)),
          modelLoaded: visual.modelLoaded,
          meshVisible: visual.meshVisible,
          bounds: `${visual.bounds.x}/${visual.bounds.y}/${visual.bounds.z}`,
        }
      })
      .sort((left, right) => left.distance - right.distance)

    console.table(rows)
    this.dependencies.uiManager.showNotification(`NPC debug dumped: ${rows.length} NPCs`, 'info')
  }

  private spawnRegionEnemies(region: RegionData, startPos: { x: number; y: number }): void {
    if (region.spawnPoints?.length) {
      let spawnCount = 0
      region.spawnPoints.forEach((spawnPoint, zoneIndex) => {
        if (spawnCount >= WORLD_SETTINGS.enemySpawnLimit) {
          return
        }

        const enemyIds = (spawnPoint.enemyIds?.length ? spawnPoint.enemyIds : region.enemyPool).slice(0, WORLD_SETTINGS.enemySpawnLimit - spawnCount)
        enemyIds.forEach((enemyId, localIndex) => {
          const enemyData = this.dependencies.enemyManager.getEnemy(enemyId)
          if (!enemyData) {
            return
          }

          const angle = (Math.PI * 2 * localIndex) / Math.max(1, enemyIds.length)
          const radius = 8 + localIndex * 6
          const x = spawnPoint.position.x + Math.cos(angle) * radius
          const z = spawnPoint.position.y + Math.sin(angle) * radius
          const position = new Vector3(
            x,
            this.sampleTerrainHeight(x, z, region.biome, region.id) + 1,
            z,
          )

          const enemy = new Enemy3D(this.scene, enemyData, position, this.dependencies.events)
          this.enemies.set(`${enemyData.id}_${zoneIndex}_${localIndex}`, enemy)
          spawnCount++
        })
      })
      return
    }

    region.enemyPool.slice(0, WORLD_SETTINGS.enemySpawnLimit).forEach((enemyId, index) => {
      const enemyData = this.dependencies.enemyManager.getEnemy(enemyId)
      if (!enemyData) {
        return
      }

      const angle = (Math.PI * 2 * index) / Math.max(1, region.enemyPool.length)
      const radius = WORLD_SETTINGS.enemySpawnBaseRadius + index * WORLD_SETTINGS.enemySpawnRadiusStep
      const x = startPos.x + Math.cos(angle) * radius
      const z = startPos.y + Math.sin(angle) * radius
      const position = new Vector3(
        x,
        this.sampleTerrainHeight(x, z, region.biome, region.id) + 1,
        z
      )

      const enemy = new Enemy3D(this.scene, enemyData, position, this.dependencies.events)
      this.enemies.set(`${enemyData.id}_${index}`, enemy)
    })
  }

  private spawnRegionNpcs(region: RegionData): void {
    this.session.getRegionNpcs(region).forEach((npcData) => {
      const npc = new NPC3D(
        this.scene,
        npcData,
        new Vector3(
          npcData.position.x,
          this.sampleTerrainHeight(npcData.position.x, npcData.position.y, region.biome, region.id) + 1,
          npcData.position.y,
        ),
      )
      this.npcs.set(npcData.id, npc)
      this.createNpcRoleDressing(region, npcData)
    })
  }

  private createNpcRoleDressing(region: RegionData, npcData: NpcData): void {
    const x = npcData.position.x
    const z = npcData.position.y
    const y = this.sampleTerrainHeight(x, z, region.biome, region.id)
    const root = new TransformNode(`npc_dressing_${npcData.id}`, this.scene)
    root.position = new Vector3(x, y, z)
    root.rotation.y = ((npcData.id.length * 37) % 360) * Math.PI / 180

    const woodMat = this.getPropMaterial(`npc_dressing_wood_${npcData.role}`, {
      diffuseColor: new Color3(0.34, 0.22, 0.12),
      emissiveColor: new Color3(0.07, 0.04, 0.018),
    })
    const metalMat = this.getPropMaterial(`npc_dressing_metal_${npcData.role}`, {
      diffuseColor: new Color3(0.48, 0.46, 0.42),
      emissiveColor: new Color3(0.08, 0.075, 0.065),
    })
    const roleColor = this.getNpcRoleColor(npcData.role)

    if (npcData.role === 'merchant') {
      const counter = CreateBox(`npc_stall_counter_${npcData.id}`, { width: 2.4, depth: 0.65, height: 0.72 }, this.scene)
      counter.parent = root
      counter.position = new Vector3(1.35, 0.36, -0.25)
      counter.material = woodMat
      const cloth = CreatePlane(`npc_stall_cloth_${npcData.id}`, { width: 2.6, height: 0.8 }, this.scene)
      cloth.parent = root
      cloth.position = new Vector3(1.35, 0.78, -0.58)
      cloth.rotation.x = Math.PI / 2
      cloth.material = this.getPropMaterial(`npc_stall_cloth_${npcData.role}`, {
        texturePath: 'art/rift-lines.png',
        opacityPath: 'art/rift-lines.png',
        emissiveColor: roleColor.scale(0.14),
        doubleSided: true,
      })
      ;[-0.7, 0, 0.7].forEach((offset, index) => {
        const crate = CreateBox(`npc_stall_crate_${npcData.id}_${index}`, { width: 0.45, depth: 0.45, height: 0.38 }, this.scene)
        crate.parent = root
        crate.position = new Vector3(0.65 + offset, 1, -0.28)
        crate.material = woodMat
      })
    } else if (npcData.role === 'trainer') {
      const ring = CreatePlane(`npc_training_ring_${npcData.id}`, { width: 3.6, height: 3.6 }, this.scene)
      ring.parent = root
      ring.position.y = 0.05
      ring.rotation.x = Math.PI / 2
      ring.material = this.getPropMaterial(`npc_training_ring_${npcData.id}`, {
        texturePath: 'art/decal-rune-ring.png',
        opacityPath: 'art/decal-rune-ring.png',
        emissiveColor: roleColor.scale(0.18),
        doubleSided: true,
      })
      ring.isPickable = false

      const dummy = CreateCylinder(`npc_training_dummy_${npcData.id}`, { height: 1.45, diameter: 0.38, tessellation: 8 }, this.scene)
      dummy.parent = root
      dummy.position = new Vector3(1.45, 0.72, 0.35)
      dummy.material = woodMat
      const arm = CreateBox(`npc_training_arm_${npcData.id}`, { width: 1.2, depth: 0.12, height: 0.12 }, this.scene)
      arm.parent = dummy
      arm.position.y = 0.3
      arm.material = woodMat
    } else if (npcData.role === 'quest') {
      const plinth = CreateCylinder(`npc_quest_plinth_${npcData.id}`, { height: 0.38, diameter: 1.25, tessellation: 8 }, this.scene)
      plinth.parent = root
      plinth.position = new Vector3(1.05, 0.19, -0.2)
      plinth.material = metalMat
      const flame = CreateSphere(`npc_quest_flame_${npcData.id}`, { diameter: 0.38, segments: 8 }, this.scene)
      flame.parent = root
      flame.position = new Vector3(1.05, 0.75, -0.2)
      flame.material = this.getPropMaterial(`npc_quest_flame_${npcData.role}`, {
        diffuseColor: roleColor,
        emissiveColor: roleColor.scale(0.5),
        disableLighting: true,
      })
      this.registerAnimatedDecor(flame, 'beacon')
    } else {
      const bannerPole = CreateCylinder(`npc_story_banner_pole_${npcData.id}`, { height: 2.7, diameter: 0.08 }, this.scene)
      bannerPole.parent = root
      bannerPole.position = new Vector3(1.05, 1.35, -0.3)
      bannerPole.material = woodMat
      const banner = CreatePlane(`npc_story_banner_${npcData.id}`, { width: 0.76, height: 1.1 }, this.scene)
      banner.parent = root
      banner.position = new Vector3(1.25, 1.7, -0.3)
      banner.material = this.getPropMaterial(`npc_story_banner_${npcData.role}`, {
        texturePath: 'art/rift-lines.png',
        opacityPath: 'art/rift-lines.png',
        emissiveColor: roleColor.scale(0.14),
        doubleSided: true,
      })
      this.registerAnimatedDecor(banner, 'cloth')
    }

    this.propNodes.push(root)
  }

  private getNpcRoleColor(role: string): Color3 {
    switch (role) {
      case 'merchant':
        return new Color3(1, 0.72, 0.26)
      case 'quest':
        return new Color3(0.34, 0.9, 0.44)
      case 'trainer':
        return new Color3(0.76, 0.36, 0.94)
      case 'story':
        return new Color3(1, 0.48, 0.22)
      default:
        return new Color3(0.74, 0.74, 0.72)
    }
  }

  private handleEnemyDefeat(enemy: Enemy3D, enemyKey: string): void {
    if (!this.player) {
      return
    }

    this.session.defeatEnemy(enemy.getData(), enemyKey, this.player.state).forEach((item) => {
      const loot = new LootDrop3D(this.scene, item, enemy.getPosition().clone().add(new Vector3(0, 1.2, 0)))
      this.lootDrops.push(loot)
    })
  }

  private checkPoiProgress(): void {
    if (!this.player || !this.currentRegion) {
      return
    }

    this.currentRegion.pointsOfInterest.forEach((poi) => {
      const distance = Vector3.Distance(
        this.player!.getPosition(),
        new Vector3(poi.position.x, this.sampleTerrainHeight(poi.position.x, poi.position.y, this.currentRegion!.biome, this.currentRegion!.id), poi.position.y),
      )

      if (distance <= WORLD_SETTINGS.poiVisitRange) {
        this.spawnSpecialEncounter(this.session.visitPoi(poi, this.player!.state))
      }
    })
  }

  private checkDungeonProgress(): void {
    if (!this.player) {
      return
    }

    this.dungeonManager.getInteractablesByActivation('auto').forEach((runtime) => {
      const distance = Vector3.Distance(this.player!.getPosition(), runtime.root.position)
      if (distance <= WORLD_SETTINGS.poiVisitRange) {
        this.session.approachInteractable(runtime.data, this.player!.state)
      }
    })
  }

  private createPoiMarkers(region: RegionData): void {
    const iconColors: Record<string, Color3> = {
      town: new Color3(0.56, 0.73, 0.86),
      dungeon: new Color3(0.62, 0.57, 0.75),
      camp: new Color3(0.94, 0.69, 0.34),
      fort: new Color3(0.82, 0.54, 0.36),
      road: new Color3(0.84, 0.82, 0.63),
      rift: new Color3(0.78, 0.29, 0.92),
    }

    region.pointsOfInterest.forEach((poi) => {
      const height = this.sampleTerrainHeight(poi.position.x, poi.position.y, region.biome, region.id)
      const root = new TransformNode(`poi_${poi.id}`, this.scene)
      root.position = new Vector3(poi.position.x, height + 2, poi.position.y)

      const pole = CreateCylinder(`poi_pole_${poi.id}`, { height: 6, diameter: 0.18 }, this.scene)
      pole.parent = root
      pole.position.y = 2.5
      const poleMat = new StandardMaterial(`poi_pole_mat_${poi.id}`, this.scene)
      poleMat.diffuseColor = new Color3(0.28, 0.2, 0.12)
      poleMat.emissiveColor = new Color3(0.07, 0.045, 0.02)
      poleMat.specularColor = new Color3(0.18, 0.13, 0.08)
      pole.material = poleMat

      const sign = CreateBox(`poi_sign_${poi.id}`, { width: 2.6, depth: 0.18, height: 0.75 }, this.scene)
      sign.parent = root
      sign.position = new Vector3(0, 3.35, -0.08)
      sign.rotation.y = Math.sin(poi.position.x * 0.02) * 0.18
      sign.material = this.getPropMaterial(`poi_sign_mat_${poi.type}`, {
        diffuseColor: new Color3(0.34, 0.22, 0.12),
        emissiveColor: new Color3(0.08, 0.05, 0.025),
      })

      const signGlow = CreatePlane(`poi_sign_glow_${poi.id}`, { width: 2.2, height: 0.52 }, this.scene)
      signGlow.parent = sign
      signGlow.position.z = -0.1
      const signGlowMat = new StandardMaterial(`poi_sign_glow_mat_${poi.id}`, this.scene)
      signGlowMat.emissiveColor = iconColors[poi.type] ?? new Color3(0.9, 0.9, 0.9)
      signGlowMat.diffuseColor = iconColors[poi.type] ?? new Color3(0.9, 0.9, 0.9)
      signGlowMat.alpha = 0.2
      signGlowMat.disableLighting = true
      signGlow.material = signGlowMat
      signGlow.isPickable = false

      const gem = CreatePolyhedron(`poi_gem_${poi.id}`, { type: 1, size: 1.3 }, this.scene)
      gem.parent = root
      gem.position.y = 5.3
      gem.metadata = { kind: 'poi_gem', baseY: 5.3 }
      const gemMat = new StandardMaterial(`poi_gem_mat_${poi.id}`, this.scene)
      gemMat.diffuseColor = iconColors[poi.type] ?? new Color3(0.9, 0.9, 0.9)
      gemMat.emissiveColor = iconColors[poi.type] ?? new Color3(0.9, 0.9, 0.9)
      gemMat.alpha = 0.9
      gemMat.specularColor = new Color3(0.9, 0.82, 0.55)
      gemMat.specularPower = 48
      gem.material = gemMat

      this.propNodes.push(root)
      this.poiMarkers.push(pole, gem, signGlow)
    })
  }

  private async createRegionProps(region: RegionData): Promise<void> {
    region.pointsOfInterest.forEach((poi) => {
      this.createPoiProp(region, poi.type, poi.position.x, poi.position.y)
    })

    // Spawn props from state variants
    if (region.stateVariants && region.stateVariants.length > 0) {
      region.stateVariants.forEach((variant) => {
        // Check if all required tags are present
        if (variant.requiredWorldStateTags.every((tag) => this.dependencies.regionProgression.hasWorldStateTag(tag))) {
          // Spawn additional props
          if (variant.additionalProps && variant.additionalProps.length > 0) {
            variant.additionalProps.forEach((prop) => {
              this.createStateVariantProp(region, prop)
            })
          }
        }
      })
    }

    if (region.biome === 'warfront') {
      this.createWarfrontScatter(region)
    } else {
      for (let index = 0; index < 18; index++) {
        const x = 120 + ((index * 173) % 900)
        const z = 80 + ((index * 211) % 620)
        if (region.biome === 'forest') {
          this.createTree(region, x, z)
        } else {
          this.createRock(region, x, z)
        }
      }
    }

    await this.createVegetationScatter(region)
    this.createDimensionalGroundCover(region)
    this.createRoadNetwork(region)
    this.createTerrainArtScatter(region)
    this.propNodes.forEach((node) => this.markNodeAsShadowReceiver(node))
  }

  private animateWorldDecor(deltaTime: number): void {
    this.poiMarkers.forEach((marker) => {
      if (marker.metadata?.kind !== 'poi_gem') {
        return
      }

      marker.rotation.y += deltaTime * 1.8
      const baseY = marker.metadata.baseY as number
      const pulse = Math.sin(performance.now() * 0.003 + marker.uniqueId) * 0.18
      marker.position.y = baseY + pulse
      if (marker.material instanceof StandardMaterial) {
        marker.material.alpha = 0.82 + Math.max(0, pulse) * 0.45
      }
    })

    this.animatedDecorNodes.forEach((node) => {
      const metadata = node.metadata as { decorKind?: string; baseY?: number; phase?: number } | null
      if (!metadata?.decorKind) {
        return
      }

      const phase = metadata.phase ?? node.uniqueId * 0.37
      const time = performance.now() * 0.001 + phase
      const transform = node as TransformNode

      if (metadata.decorKind === 'cloth') {
        transform.rotation.y = Math.sin(time * 1.8) * 0.08
        transform.rotation.z = Math.sin(time * 2.35) * 0.035
        return
      }

      if (metadata.decorKind === 'flame') {
        const scale = 0.88 + Math.sin(time * 8.5) * 0.12
        transform.scaling = new Vector3(scale, 1.05 + Math.sin(time * 11) * 0.12, scale)
        return
      }

      if (metadata.decorKind === 'rift_anchor') {
        transform.rotation.y += deltaTime * 0.65
        transform.position.y = (metadata.baseY ?? transform.position.y) + Math.sin(time * 2.1) * 0.18
        return
      }

      if (metadata.decorKind === 'beacon') {
        const scale = 1 + Math.max(0, Math.sin(time * 3.2)) * 0.18
        transform.scaling = new Vector3(scale, scale, scale)
      }
    })
  }

  private registerAnimatedDecor(node: Node, decorKind: string, baseY?: number): void {
    node.metadata = {
      ...(node.metadata ?? {}),
      decorKind,
      baseY,
      phase: node.uniqueId * 0.37,
    }
    this.animatedDecorNodes.push(node)
  }

  private createRoadNetwork(region: RegionData): void {
    const routeMaterial = this.getPropMaterial(`route_decal_${region.biome}`, {
      texturePath: region.biome === 'warfront' ? 'art/decal-ash.png' : 'art/decal-path.png',
      opacityPath: region.biome === 'warfront' ? 'art/decal-ash.png' : 'art/decal-path.png',
      emissiveColor: region.biome === 'warfront' ? new Color3(0.12, 0.08, 0.06) : new Color3(0.1, 0.085, 0.045),
      doubleSided: true,
    })

    const anchorById = new Map<string, { x: number; z: number }>()
    region.pointsOfInterest.forEach((poi) => anchorById.set(poi.id, { x: poi.position.x, z: poi.position.y }))
    region.fastTravelNodes.forEach((node) => anchorById.set(node.id, { x: node.position.x, z: node.position.y }))

    const start = region.startPosition
      ? { x: region.startPosition.x, z: region.startPosition.y }
      : region.fastTravelNodes[0]
        ? { x: region.fastTravelNodes[0].position.x, z: region.fastTravelNodes[0].position.y }
        : null

    if (!start) {
      return
    }

    const routeAnchors = [
      ...region.pointsOfInterest.map((poi) => ({ x: poi.position.x, z: poi.position.y })),
      ...this.session.getRegionTransitions(region)
        .map((transition) => anchorById.get(transition.poiId))
        .filter((point): point is { x: number; z: number } => Boolean(point)),
    ]

    const seen = new Set<string>()
    routeAnchors.forEach((target, index) => {
      const key = `${Math.round(target.x)}_${Math.round(target.z)}`
      if (seen.has(key)) {
        return
      }
      seen.add(key)
      this.createRoadRibbon(region, start, target, routeMaterial, index)
    })
  }

  private createRoadRibbon(
    region: RegionData,
    from: { x: number; z: number },
    to: { x: number; z: number },
    material: StandardMaterial,
    routeIndex: number,
  ): void {
    const dx = to.x - from.x
    const dz = to.z - from.z
    const distance = Math.hypot(dx, dz)
    const segmentCount = Math.max(3, Math.ceil(distance / 34))

    for (let segment = 0; segment <= segmentCount; segment++) {
      const t = segment / segmentCount
      const curve = Math.sin(t * Math.PI) * (routeIndex % 2 === 0 ? 18 : -18)
      const tangentX = dx / Math.max(distance, 1)
      const tangentZ = dz / Math.max(distance, 1)
      const normalX = -tangentZ
      const normalZ = tangentX
      const x = from.x + dx * t + normalX * curve
      const z = from.z + dz * t + normalZ * curve
      const y = this.sampleTerrainHeight(x, z, region.biome, region.id)

      const plane = CreatePlane(`route_ribbon_${region.id}_${routeIndex}_${segment}`, { width: 28, height: 10 }, this.scene)
      plane.position = new Vector3(x, y + 0.055, z)
      plane.rotation.x = Math.PI / 2
      plane.rotation.z = Math.atan2(dz, dx) + Math.PI / 2 + Math.sin((segment + routeIndex) * 0.7) * 0.16
      plane.scaling = new Vector3(1.1 + (segment % 3) * 0.08, 1, 1)
      plane.material = material
      plane.isPickable = false
      this.propNodes.push(plane)
    }
  }

  private isInstancedMeshLike(mesh: AbstractMesh): boolean {
    return 'sourceMesh' in mesh && Boolean((mesh as AbstractMesh & { sourceMesh?: unknown }).sourceMesh)
  }

  private markNodeAsShadowReceiver(node: Node): void {
    if (node instanceof TransformNode) {
      node.getChildMeshes().forEach((mesh) => {
        if (!this.isInstancedMeshLike(mesh)) {
          mesh.receiveShadows = true
        }
      })
      return
    }

    const maybeMesh = node as Mesh
    if (typeof maybeMesh.receiveShadows === 'boolean' && !this.isInstancedMeshLike(maybeMesh)) {
      maybeMesh.receiveShadows = true
    }
  }

  private getPropMaterial(
    key: string,
    options: {
      diffuseColor?: Color3
      emissiveColor?: Color3
      texturePath?: string
      opacityPath?: string
      doubleSided?: boolean
      disableLighting?: boolean
    },
  ): StandardMaterial {
    const existing = this.propMaterialCache.get(key)
    if (existing) {
      return existing
    }

    const material = new StandardMaterial(`prop_cached_${key}`, this.scene)
    if (options.diffuseColor) {
      material.diffuseColor = options.diffuseColor.clone()
    }
    if (options.emissiveColor) {
      material.emissiveColor = options.emissiveColor.clone()
    }
    if (options.texturePath) {
      const texture = createTrackedTexture(this.scene, options.texturePath, {
        requirement: 'optional',
        fallback: 'untextured prop material',
        ownerRegion: this.currentRegion?.id,
        ownerId: key,
      })
      texture.anisotropicFilteringLevel = 8
      material.diffuseTexture = texture
      if (options.opacityPath) {
        const opacityTexture = createTrackedTexture(this.scene, options.opacityPath, {
          requirement: 'optional',
          fallback: 'opaque prop material',
          ownerRegion: this.currentRegion?.id,
          ownerId: `${key}:opacity`,
        }, { hasAlpha: true })
        opacityTexture.anisotropicFilteringLevel = 8
        material.opacityTexture = opacityTexture
        material.useAlphaFromDiffuseTexture = true
      }
    }
    material.backFaceCulling = !(options.doubleSided ?? false)
    material.disableLighting = options.disableLighting ?? false
    material.specularColor = Color3.Black()
    this.propMaterialCache.set(key, material)
    return material
  }

  public getShadowCasterMeshes(maxCount: number = 70): AbstractMesh[] {
    const unique = new Map<string, AbstractMesh>()

    const addMeshes = (meshes: AbstractMesh[]) => {
      meshes.forEach((mesh) => {
        if (!mesh || mesh.isDisposed()) {
          return
        }
        unique.set(mesh.uniqueId.toString(), mesh)
      })
    }

    const player = this.player
    if (player) {
      addMeshes(player.getShadowMeshes())
    }

    const priorityNpcIds = new Set([
      'captain_rennic',
      'scout_tavia',
      'camp_marshal_iona',
      'beren_thal',
      'torvin_hale',
      'larat_merchant',
      'crydee_guard',
    ])

    const npcEntries = Array.from(this.npcs.entries())
      .sort(([leftId], [rightId]) => {
        const leftPriority = priorityNpcIds.has(leftId) ? 0 : 1
        const rightPriority = priorityNpcIds.has(rightId) ? 0 : 1
        if (leftPriority !== rightPriority) {
          return leftPriority - rightPriority
        }
        return leftId.localeCompare(rightId)
      })

    npcEntries.forEach(([, npc]) => addMeshes(npc.getShadowMeshes()))

    const importantEnemyIds = new Set([
      'trench_raider',
      'ashbound_deserter',
      'siege_hound',
      'war_wretch',
    ])

    const enemyEntries = Array.from(this.enemies.values())
      .sort((left, right) => {
        const leftImportant = importantEnemyIds.has(left.getData().id) ? 0 : 1
        const rightImportant = importantEnemyIds.has(right.getData().id) ? 0 : 1
        if (leftImportant !== rightImportant) {
          return leftImportant - rightImportant
        }

        if (!player) {
          return 0
        }

        const leftDistance = Vector3.Distance(player.getPosition(), left.getPosition())
        const rightDistance = Vector3.Distance(player.getPosition(), right.getPosition())
        return leftDistance - rightDistance
      })

    enemyEntries.forEach((enemy) => addMeshes(enemy.getShadowMeshes()))
    return Array.from(unique.values()).slice(0, maxCount)
  }

  private createTerrainArtScatter(region: RegionData): void {
    const decalMaterialByBiome: Partial<Record<RegionData['biome'], StandardMaterial[]>> = {
      coast: [
        this.getPropMaterial('decal_meadow', {
          texturePath: 'art/decal-meadow.png',
          opacityPath: 'art/decal-meadow.png',
          emissiveColor: new Color3(0.08, 0.1, 0.06),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_path', {
          texturePath: 'art/decal-path.png',
          opacityPath: 'art/decal-path.png',
          emissiveColor: new Color3(0.08, 0.07, 0.04),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_cart_ruts', {
          texturePath: 'art/decal-cart-ruts.png',
          opacityPath: 'art/decal-cart-ruts.png',
          emissiveColor: new Color3(0.08, 0.065, 0.035),
          doubleSided: true,
        }),
      ],
      forest: [
        this.getPropMaterial('decal_meadow', {
          texturePath: 'art/decal-meadow.png',
          opacityPath: 'art/decal-meadow.png',
          emissiveColor: new Color3(0.08, 0.1, 0.06),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_flower_patch', {
          texturePath: 'art/decal-flower-patch.png',
          opacityPath: 'art/decal-flower-patch.png',
          emissiveColor: new Color3(0.07, 0.1, 0.055),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_riftscar', {
          texturePath: 'art/decal-riftscar.png',
          opacityPath: 'art/decal-riftscar.png',
          emissiveColor: new Color3(0.12, 0.08, 0.14),
          doubleSided: true,
        }),
      ],
      wilderness: [
        this.getPropMaterial('decal_path', {
          texturePath: 'art/decal-path.png',
          opacityPath: 'art/decal-path.png',
          emissiveColor: new Color3(0.08, 0.07, 0.04),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_cart_ruts', {
          texturePath: 'art/decal-cart-ruts.png',
          opacityPath: 'art/decal-cart-ruts.png',
          emissiveColor: new Color3(0.08, 0.065, 0.035),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_meadow', {
          texturePath: 'art/decal-meadow.png',
          opacityPath: 'art/decal-meadow.png',
          emissiveColor: new Color3(0.08, 0.1, 0.06),
          doubleSided: true,
        }),
      ],
      warfront: [
        this.getPropMaterial('decal_ash', {
          texturePath: 'art/decal-ash.png',
          opacityPath: 'art/decal-ash.png',
          emissiveColor: new Color3(0.1, 0.08, 0.07),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_battle_scraps', {
          texturePath: 'art/decal-battle-scraps.png',
          opacityPath: 'art/decal-battle-scraps.png',
          emissiveColor: new Color3(0.11, 0.075, 0.055),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_path', {
          texturePath: 'art/decal-path.png',
          opacityPath: 'art/decal-path.png',
          emissiveColor: new Color3(0.08, 0.07, 0.04),
          doubleSided: true,
        }),
      ],
      ruins: [
        this.getPropMaterial('decal_ash', {
          texturePath: 'art/decal-ash.png',
          opacityPath: 'art/decal-ash.png',
          emissiveColor: new Color3(0.1, 0.08, 0.07),
          doubleSided: true,
        }),
        this.getPropMaterial('decal_rune_ring', {
          texturePath: 'art/decal-rune-ring.png',
          opacityPath: 'art/decal-rune-ring.png',
          emissiveColor: new Color3(0.14, 0.08, 0.18),
          doubleSided: true,
        }),
      ],
    }

    const materials = decalMaterialByBiome[region.biome]
    if (!materials?.length) {
      return
    }

    const scatterCountByBiome: Partial<Record<RegionData['biome'], number>> = {
      coast: 70,
      forest: 90,
      wilderness: 80,
      warfront: 95,
      ruins: 48,
    }

    const worldMargin = 100
    const span = this.config.worldSize - worldMargin * 2
    const scatterCount = scatterCountByBiome[region.biome] ?? 60

    for (let index = 0; index < scatterCount; index++) {
      const x = worldMargin + (((index * 149) % span) + Math.sin(index * 0.41) * 38)
      const z = worldMargin + (((index * 197) % span) + Math.cos(index * 0.29) * 38)

      const nearPoi = region.pointsOfInterest.some((poi) => {
        const dx = poi.position.x - x
        const dz = poi.position.y - z
        return (dx * dx) + (dz * dz) < 1200
      })
      if (nearPoi) {
        continue
      }

      const y = this.sampleTerrainHeight(x, z, region.biome, region.id)
      const decal = CreatePlane(`terrain_art_${region.id}_${index}`, { width: 6.4, height: 6.4 }, this.scene)
      decal.position = new Vector3(x, y + 0.04, z)
      decal.rotation.x = Math.PI / 2
      decal.rotation.z = (index % 11) * 0.27
      decal.scaling = new Vector3(0.85 + (index % 5) * 0.22, 0.85 + (index % 7) * 0.18, 1)
      decal.material = materials[index % materials.length]
      decal.isPickable = false
      this.propNodes.push(decal)
    }
  }

  private async createVegetationScatter(region: RegionData): Promise<void> {
    if (region.biome === 'city') {
      return
    }

    const vegetationTextureContext = (reference: string): Omit<AssetLoadContext, 'assetType' | 'originalReference'> => ({
      requirement: 'optional',
      fallback: 'primitive vegetation marker',
      ownerRegion: region.id,
      ownerId: `vegetation-scatter:${reference}`,
    })
    const bushTexture = createTrackedTexture(this.scene, 'vegetation/bush.png', vegetationTextureContext('vegetation/bush.png'), { hasAlpha: true })
    const treePairTexture = createTrackedTexture(this.scene, 'vegetation/twotrees.png', vegetationTextureContext('vegetation/twotrees.png'), { hasAlpha: true })
    const treeLogTexture = createTrackedTexture(this.scene, 'vegetation/treesandlog.png', vegetationTextureContext('vegetation/treesandlog.png'), { hasAlpha: true })
    const rockTextureA = createTrackedTexture(this.scene, 'vegetation/rock1.png', vegetationTextureContext('vegetation/rock1.png'), { hasAlpha: true })
    const rockTextureB = createTrackedTexture(this.scene, 'vegetation/rock2.png', vegetationTextureContext('vegetation/rock2.png'), { hasAlpha: true })
    ;[bushTexture, treePairTexture, treeLogTexture, rockTextureA, rockTextureB].forEach((texture) => {
      texture.anisotropicFilteringLevel = 8
    })

    const bushMaterial = new StandardMaterial(`veg_bush_mat_${region.id}`, this.scene)
    bushMaterial.diffuseTexture = bushTexture
    bushMaterial.opacityTexture = bushTexture
    bushMaterial.useAlphaFromDiffuseTexture = true
    bushMaterial.backFaceCulling = false
    bushMaterial.specularColor = Color3.Black()
    bushMaterial.emissiveColor = new Color3(0.17, 0.24, 0.16)

    const treePairMaterial = new StandardMaterial(`veg_treepair_mat_${region.id}`, this.scene)
    treePairMaterial.diffuseTexture = treePairTexture
    treePairMaterial.opacityTexture = treePairTexture
    treePairMaterial.useAlphaFromDiffuseTexture = true
    treePairMaterial.backFaceCulling = false
    treePairMaterial.specularColor = Color3.Black()
    treePairMaterial.emissiveColor = new Color3(0.15, 0.2, 0.13)

    const treeLogMaterial = new StandardMaterial(`veg_treelog_mat_${region.id}`, this.scene)
    treeLogMaterial.diffuseTexture = treeLogTexture
    treeLogMaterial.opacityTexture = treeLogTexture
    treeLogMaterial.useAlphaFromDiffuseTexture = true
    treeLogMaterial.backFaceCulling = false
    treeLogMaterial.specularColor = Color3.Black()
    treeLogMaterial.emissiveColor = new Color3(0.18, 0.22, 0.14)

    const rockDecalMaterialA = new StandardMaterial(`veg_rockdecal_a_${region.id}`, this.scene)
    rockDecalMaterialA.diffuseTexture = rockTextureA
    rockDecalMaterialA.opacityTexture = rockTextureA
    rockDecalMaterialA.useAlphaFromDiffuseTexture = true
    rockDecalMaterialA.backFaceCulling = false
    rockDecalMaterialA.specularColor = Color3.Black()

    const rockDecalMaterialB = new StandardMaterial(`veg_rockdecal_b_${region.id}`, this.scene)
    rockDecalMaterialB.diffuseTexture = rockTextureB
    rockDecalMaterialB.opacityTexture = rockTextureB
    rockDecalMaterialB.useAlphaFromDiffuseTexture = true
    rockDecalMaterialB.backFaceCulling = false
    rockDecalMaterialB.specularColor = Color3.Black()

    const spawnCountByBiome: Record<string, number> = {
      forest: 220,
      wilderness: 170,
      coast: 120,
      ruins: 100,
      warfront: 55,
    }

    const spawnCount = spawnCountByBiome[region.biome] ?? 120
    const worldMargin = 90
    const span = this.config.worldSize - worldMargin * 2

    // Warm the cache once: 220 sequential first-loads would each pay a fetch.
    await preloadPropModels(this.scene)

    // The billboard the scatter used before, kept verbatim as the fallback. It
    // is only built when no model is available, never alongside one.
    const createBillboard = (
      index: number,
      x: number,
      y: number,
      z: number,
      pick: number,
      material: StandardMaterial,
    ): Mesh => {
      const plane = CreatePlane(`veg_${region.id}_${index}`, { width: 2.8, height: 2.2 }, this.scene)
      plane.position = new Vector3(x, y + 1.05, z)
      plane.billboardMode = 2 // BILLBOARDMODE_Y
      plane.isPickable = false
      plane.position.y += pick >= 5 ? 0.6 : 0
      plane.scaling = new Vector3(
        pick < 5 ? 1.2 + (pick * 0.12) : 1.8 + (pick * 0.1),
        pick < 5 ? 1.05 + (pick * 0.08) : 1.6 + (pick * 0.12),
        1,
      )
      plane.material = material
      return plane
    }

    const pending: Promise<Mesh | TransformNode>[] = []
    for (let index = 0; index < spawnCount; index++) {
      const x = worldMargin + (((index * 137) % span) + Math.sin(index * 0.61) * 24)
      const z = worldMargin + (((index * 223) % span) + Math.cos(index * 0.49) * 24)

      const nearPoi = region.pointsOfInterest.some((poi) => {
        const dx = poi.position.x - x
        const dz = poi.position.y - z
        return (dx * dx) + (dz * dz) < 900
      })
      if (nearPoi) {
        continue
      }

      const y = this.sampleGroundSurface(x, z, region.biome, region.id)
      const pick = index % 10

      // Same tier split and scale ramp the billboards used, so the scatter reads
      // the same, now as lit geometry. Rotation is derived from the index so a
      // placement keeps the same facing between loads.
      const kind: PropKind = pick < 5 ? 'bush' : pick < 8 ? 'tree' : 'fallen_log'
      const scale = pick < 5 ? 1.2 + (pick * 0.12) : pick < 8 ? 1.8 + (pick * 0.1) : 2 + (pick * 0.12)
      const rotation = (index * 0.7391) % (Math.PI * 2)
      const material = pick < 5 ? bushMaterial : pick < 8 ? treePairMaterial : treeLogMaterial

      pending.push(
        placeProp(
          this.scene,
          kind,
          index,
          `veg_${region.id}_${index}`,
          new Vector3(x, y, z),
          rotation,
          scale,
        ).then((node) => node ?? createBillboard(index, x, y, z, pick, material)),
      )
    }
    this.propNodes.push(...(await Promise.all(pending)))

    const clutterCountByBiome: Record<string, number> = {
      forest: 520,
      wilderness: 410,
      coast: 280,
      ruins: 240,
      warfront: 140,
    }

    const clutterCount = clutterCountByBiome[region.biome] ?? 220
    for (let index = 0; index < clutterCount; index++) {
      const x = worldMargin + (((index * 91) % span) + Math.sin(index * 0.43) * 32)
      const z = worldMargin + (((index * 173) % span) + Math.cos(index * 0.37) * 32)
      const y = this.sampleTerrainHeight(x, z, region.biome, region.id)
      const decal = CreatePlane(`veg_decal_${region.id}_${index}`, { width: 1.4, height: 1.4 }, this.scene)
      decal.position = new Vector3(x, y + 0.03, z)
      decal.rotation.x = Math.PI / 2
      decal.rotation.z = (index % 9) * 0.35
      const scale = 0.7 + ((index % 7) * 0.13)
      decal.scaling = new Vector3(scale, scale, 1)
      decal.isPickable = false
      decal.material = index % 2 === 0 ? rockDecalMaterialA : rockDecalMaterialB
      this.propNodes.push(decal)
    }
  }

  private createDimensionalGroundCover(region: RegionData): void {
    if (region.biome === 'city') {
      return
    }

    const paletteByBiome: Record<string, { blade: Color3; flower: Color3; debris: Color3; stone: Color3; count: number }> = {
      forest: {
        blade: new Color3(0.24, 0.42, 0.18),
        flower: new Color3(0.78, 0.72, 0.38),
        debris: new Color3(0.22, 0.15, 0.1),
        stone: new Color3(0.28, 0.32, 0.28),
        count: 72,
      },
      coast: {
        blade: new Color3(0.42, 0.52, 0.34),
        flower: new Color3(0.74, 0.68, 0.48),
        debris: new Color3(0.38, 0.26, 0.14),
        stone: new Color3(0.42, 0.46, 0.42),
        count: 48,
      },
      wilderness: {
        blade: new Color3(0.43, 0.45, 0.2),
        flower: new Color3(0.72, 0.62, 0.28),
        debris: new Color3(0.3, 0.22, 0.12),
        stone: new Color3(0.38, 0.36, 0.3),
        count: 58,
      },
      warfront: {
        blade: new Color3(0.24, 0.2, 0.16),
        flower: new Color3(0.62, 0.22, 0.14),
        debris: new Color3(0.16, 0.12, 0.1),
        stone: new Color3(0.3, 0.27, 0.25),
        count: 66,
      },
      ruins: {
        blade: new Color3(0.24, 0.28, 0.2),
        flower: new Color3(0.48, 0.3, 0.64),
        debris: new Color3(0.18, 0.16, 0.14),
        stone: new Color3(0.36, 0.34, 0.36),
        count: 42,
      },
    }

    const palette = paletteByBiome[region.biome] ?? paletteByBiome.wilderness
    const grassMat = this.getPropMaterial(`dimensional_grass_${region.biome}`, {
      diffuseColor: palette.blade,
      emissiveColor: palette.blade.scale(0.12),
    })
    const flowerMat = this.getPropMaterial(`dimensional_flower_${region.biome}`, {
      diffuseColor: palette.flower,
      emissiveColor: palette.flower.scale(0.16),
    })
    const debrisMat = this.getPropMaterial(`dimensional_debris_${region.biome}`, {
      diffuseColor: palette.debris,
      emissiveColor: palette.debris.scale(0.08),
    })
    const stoneMat = this.getPropMaterial(`dimensional_stone_${region.biome}`, {
      diffuseColor: palette.stone,
      emissiveColor: palette.stone.scale(0.06),
    })

    const startPosition = region.startPosition ?? region.pointsOfInterest[0]?.position ?? { x: this.config.worldSize / 2, y: this.config.worldSize / 2 }
    const anchors = [
      ...region.pointsOfInterest.map((poi) => ({ x: poi.position.x, z: poi.position.y, radius: 72 })),
      { x: startPosition.x, z: startPosition.y, radius: 58 },
    ]

    for (let index = 0; index < palette.count; index++) {
      const anchor = anchors[index % anchors.length]
      const angle = index * 2.399
      const distance = 18 + ((index * 37) % anchor.radius)
      const x = anchor.x + Math.cos(angle) * distance + Math.sin(index * 0.7) * 7
      const z = anchor.z + Math.sin(angle) * distance + Math.cos(index * 0.53) * 7
      const y = this.sampleTerrainHeight(x, z, region.biome, region.id)
      const root = new TransformNode(`ground_cover_${region.id}_${index}`, this.scene)
      root.position = new Vector3(x, y, z)
      root.rotation.y = angle

      const style = index % 6
      if (style <= 2) {
        const bladeCount = 3 + (index % 5)
        for (let bladeIndex = 0; bladeIndex < bladeCount; bladeIndex++) {
          const blade = CreateBox(`grass_blade_${region.id}_${index}_${bladeIndex}`, {
            width: 0.08,
            depth: 0.05,
            height: 0.7 + bladeIndex * 0.08,
          }, this.scene)
          blade.parent = root
          blade.position = new Vector3((bladeIndex - bladeCount / 2) * 0.18, 0.32, Math.sin(bladeIndex) * 0.12)
          blade.rotation.z = -0.32 + bladeIndex * 0.12
          blade.material = grassMat
          blade.isPickable = false
        }
      } else if (style === 3) {
        const stem = CreateCylinder(`flower_stem_${region.id}_${index}`, { height: 0.58, diameter: 0.045, tessellation: 5 }, this.scene)
        stem.parent = root
        stem.position.y = 0.29
        stem.material = grassMat
        const bud = CreateSphere(`flower_bud_${region.id}_${index}`, { diameter: 0.18, segments: 6 }, this.scene)
        bud.parent = root
        bud.position.y = 0.68
        bud.material = flowerMat
        bud.isPickable = false
      } else if (style === 4) {
        const stone = CreateSphere(`cover_stone_${region.id}_${index}`, { diameter: 0.6, segments: 8 }, this.scene)
        stone.parent = root
        stone.position.y = 0.22
        stone.scaling = new Vector3(1.2, 0.42, 0.82)
        stone.material = stoneMat
        stone.isPickable = false
      } else {
        const debris = CreateBox(`cover_debris_${region.id}_${index}`, { width: 1.1, depth: 0.18, height: 0.18 }, this.scene)
        debris.parent = root
        debris.position.y = 0.12
        debris.rotation.y = angle * 0.5
        debris.material = debrisMat
        debris.isPickable = false
      }

      this.propNodes.push(root)
    }
  }

  private createPoiProp(region: RegionData, type: string, x: number, z: number): void {
    if (type === 'town') {
      this.createBuilding(region, x, z)
      return
    }

    if (type === 'camp') {
      this.createCampfire(region, x, z)
      return
    }

    if (type === 'fort') {
      this.createFortification(region, x, z)
      return
    }

    if (type === 'road') {
      this.createMilestone(region, x, z)
      return
    }

    if (type === 'rift') {
      this.createRiftShard(region, x, z)
      return
    }

    this.createRuins(region, x, z)
  }

  private createStateVariantProp(region: RegionData, prop: any): void {
    const x = prop.position.x
    const z = prop.position.y
    const height = this.sampleTerrainHeight(x, z, region.biome, region.id)

    if (prop.kind === 'crate') {
      this.createCrate(region, x, z)
      return
    }

    if (prop.kind === 'signal') {
      this.createSignalCart(region, x, z)
      return
    }

    if (prop.kind === 'banner') {
      this.createBanner(region, x, z)
      return
    }

    if (prop.kind === 'brazier') {
      this.createBrazier(region, x, z)
      return
    }

    if (prop.kind === 'beacon') {
      this.createRelayBeacon(region, x, z)
      return
    }

    if (prop.kind === 'supplies') {
      this.createSuppliesCrates(region, x, z)
      return
    }
  }

  private createTree(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`tree_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const trunk = CreateCylinder(`trunk_${x}_${z}`, { height: 4.5, diameterTop: 0.6, diameterBottom: 0.9 }, this.scene)
    trunk.parent = root
    trunk.position.y = 2.2
    const trunkMat = new StandardMaterial(`trunk_mat_${x}_${z}`, this.scene)
    trunkMat.emissiveColor = new Color3(0.32, 0.22, 0.15)
    trunk.material = trunkMat
    const canopy = CreatePolyhedron(`canopy_${x}_${z}`, { type: 1, size: 3.8 }, this.scene)
    canopy.parent = root
    canopy.position.y = 5.4
    const canopyMat = new StandardMaterial(`canopy_mat_${x}_${z}`, this.scene)
    canopyMat.emissiveColor = new Color3(0.2, 0.46, 0.22)
    canopy.material = canopyMat
    this.propNodes.push(root)
  }

  private createRock(region: RegionData, x: number, z: number): void {
    const rock = CreatePolyhedron(`rock_${x}_${z}`, { type: 2, size: 2.6 }, this.scene)
    rock.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id) + 1.2, z)
    rock.scaling = new Vector3(1.2, 0.8, 1)
    const material = new StandardMaterial(`rock_mat_${x}_${z}`, this.scene)
    material.emissiveColor = new Color3(0.42, 0.42, 0.47)
    rock.material = material
    this.propNodes.push(rock)
  }

  private createBuilding(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`building_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const base = CreateBox(`building_base_${x}_${z}`, { width: 10, depth: 8, height: 5 }, this.scene)
    base.parent = root
    base.position.y = 2.5
    const roof = CreateCylinder(`building_roof_${x}_${z}`, { diameterTop: 0, diameterBottom: 11, height: 4, tessellation: 4 }, this.scene)
    roof.parent = root
    roof.position.y = 6.5
    roof.rotation.y = Math.PI / 4
    const wallMat = new StandardMaterial(`building_wall_mat_${x}_${z}`, this.scene)
    wallMat.emissiveColor = new Color3(0.58, 0.61, 0.66)
    base.material = wallMat
    const roofMat = new StandardMaterial(`building_roof_mat_${x}_${z}`, this.scene)
    roofMat.emissiveColor = new Color3(0.4, 0.22, 0.18)
    roof.material = roofMat
    this.propNodes.push(root)
  }

  private createCampfire(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`camp_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const fire = CreatePolyhedron(`camp_fire_${x}_${z}`, { type: 0, size: 1.4 }, this.scene)
    fire.parent = root
    fire.position.y = 1
    const fireMat = new StandardMaterial(`camp_fire_mat_${x}_${z}`, this.scene)
    fireMat.emissiveColor = new Color3(1, 0.57, 0.14)
    fire.material = fireMat
    this.propNodes.push(root)
  }

  private createRiftShard(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`rift_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const runeRing = CreatePlane(`rift_rune_ring_${x}_${z}`, { width: 18, height: 18 }, this.scene)
    runeRing.parent = root
    runeRing.position.y = 0.08
    runeRing.rotation.x = Math.PI / 2
    runeRing.material = this.getPropMaterial('rift_rune_ring', {
      texturePath: 'art/decal-rune-ring.png',
      opacityPath: 'art/decal-rune-ring.png',
      emissiveColor: new Color3(0.16, 0.08, 0.2),
      doubleSided: true,
    })
    runeRing.isPickable = false

    const shard = CreatePolyhedron(`rift_shard_${x}_${z}`, { type: 1, size: 4.5 }, this.scene)
    shard.parent = root
    shard.position.y = 4
    const mat = new StandardMaterial(`rift_mat_${x}_${z}`, this.scene)
    mat.emissiveColor = new Color3(0.72, 0.25, 0.9)
    shard.material = mat
    this.propNodes.push(root)
  }

  private createRuins(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`ruins_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    for (let index = 0; index < 3; index++) {
      const pillar = CreateBox(`ruin_pillar_${x}_${z}_${index}`, { width: 1.2, depth: 1.2, height: 4 + index }, this.scene)
      pillar.parent = root
      pillar.position = new Vector3(index * 1.8 - 1.8, 2 + index * 0.4, index - 1)
      const mat = new StandardMaterial(`ruin_mat_${x}_${z}_${index}`, this.scene)
      mat.emissiveColor = new Color3(0.46, 0.44, 0.48)
      pillar.material = mat
    }
    this.propNodes.push(root)
  }

  private createFortification(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`fort_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    for (let index = 0; index < 3; index++) {
      const wall = CreateBox(`fort_wall_${x}_${z}_${index}`, { width: 7, depth: 1.4, height: 2.4 }, this.scene)
      wall.parent = root
      wall.position = new Vector3(index * 6 - 6, 1.4, index === 1 ? -2 : 2)
      wall.rotation.y = index === 1 ? Math.PI / 2 : 0.16
      const wallMat = new StandardMaterial(`fort_wall_mat_${x}_${z}_${index}`, this.scene)
      wallMat.emissiveColor = new Color3(0.43, 0.31, 0.24)
      wall.material = wallMat
    }

    const banner = CreatePlane(`fort_banner_${x}_${z}`, { width: 2.4, height: 3.2 }, this.scene)
    banner.parent = root
    banner.position = new Vector3(0, 4.2, 0)
    banner.rotation.y = Math.PI / 6
    const bannerMat = new StandardMaterial(`fort_banner_mat_${x}_${z}`, this.scene)
    bannerMat.emissiveColor = new Color3(0.72, 0.18, 0.14)
    banner.material = bannerMat
    this.propNodes.push(root)
  }

  private createMilestone(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`road_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const pillar = CreateBox(`road_pillar_${x}_${z}`, { width: 1.4, depth: 0.8, height: 3 }, this.scene)
    pillar.parent = root
    pillar.position.y = 1.5
    const marker = CreateSphere(`road_marker_${x}_${z}`, { diameter: 1.2 }, this.scene)
    marker.parent = root
    marker.position = new Vector3(0, 3.3, 0)
    const pillarMat = new StandardMaterial(`road_pillar_mat_${x}_${z}`, this.scene)
    pillarMat.emissiveColor = new Color3(0.56, 0.54, 0.5)
    pillar.material = pillarMat
    const markerMat = new StandardMaterial(`road_marker_mat_${x}_${z}`, this.scene)
    markerMat.emissiveColor = new Color3(0.82, 0.76, 0.52)
    marker.material = markerMat
    this.propNodes.push(root)
  }

  private createBarricade(region: RegionData, x: number, z: number, rotationY: number): void {
    const root = new TransformNode(`barricade_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    root.rotation.y = rotationY
    for (let index = 0; index < 4; index++) {
      const plank = CreateBox(`barricade_plank_${x}_${z}_${index}`, { width: 5, depth: 0.45, height: 0.35 }, this.scene)
      plank.parent = root
      plank.position = new Vector3(index * 1.2 - 1.8, 1 + index * 0.35, 0)
      plank.rotation.z = Math.PI / 5
      const plankMat = new StandardMaterial(`barricade_plank_mat_${x}_${z}_${index}`, this.scene)
      plankMat.emissiveColor = new Color3(0.31, 0.2, 0.14)
      plank.material = plankMat
    }
    this.propNodes.push(root)
  }

  private createBurntTree(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`burnt_tree_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const trunk = CreateCylinder(`burnt_trunk_${x}_${z}`, { height: 5, diameterTop: 0.4, diameterBottom: 0.9 }, this.scene)
    trunk.parent = root
    trunk.position.y = 2.5
    trunk.rotation.z = 0.08
    const trunkMat = new StandardMaterial(`burnt_trunk_mat_${x}_${z}`, this.scene)
    trunkMat.emissiveColor = new Color3(0.16, 0.14, 0.14)
    trunk.material = trunkMat
    this.propNodes.push(root)
  }

  private createSignalTower(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`signal_tower_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    for (let index = 0; index < 4; index++) {
      const leg = CreateBox(`signal_leg_${x}_${z}_${index}`, { width: 0.4, depth: 0.4, height: 8 }, this.scene)
      leg.parent = root
      leg.position = new Vector3(index < 2 ? -1.8 : 1.8, 4, index % 2 === 0 ? -1.8 : 1.8)
      const legMat = new StandardMaterial(`signal_leg_mat_${x}_${z}_${index}`, this.scene)
      legMat.emissiveColor = new Color3(0.32, 0.24, 0.18)
      leg.material = legMat
    }
    const beacon = CreatePolyhedron(`signal_beacon_${x}_${z}`, { type: 0, size: 1.6 }, this.scene)
    beacon.parent = root
    beacon.position.y = 9.4
    const beaconMat = new StandardMaterial(`signal_beacon_mat_${x}_${z}`, this.scene)
    beaconMat.emissiveColor = new Color3(0.92, 0.44, 0.16)
    beacon.material = beaconMat
    this.propNodes.push(root)
  }

  private createCrate(region: RegionData, x: number, z: number): void {
    const crate = CreateBox(`crate_${x}_${z}`, { width: 1.2, depth: 1.2, height: 1.2 }, this.scene)
    crate.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id) + 0.6, z)
    const crateMat = new StandardMaterial(`crate_mat_${x}_${z}`, this.scene)
    crateMat.emissiveColor = new Color3(0.65, 0.52, 0.36)
    crate.material = crateMat
    this.propNodes.push(crate)
  }

  private createSignalCart(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`signal_cart_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const cart = CreateBox(`cart_body_${x}_${z}`, { width: 2.4, depth: 1.5, height: 0.85 }, this.scene)
    cart.parent = root
    cart.position.y = 0.92
    const cartMat = this.getPropMaterial('signal_cart_body', {
      diffuseColor: new Color3(0.34, 0.24, 0.16),
      emissiveColor: new Color3(0.12, 0.08, 0.04),
    })
    cart.material = cartMat

    ;[
      new Vector3(-0.96, 0.42, -0.82),
      new Vector3(-0.96, 0.42, 0.82),
      new Vector3(0.96, 0.42, -0.82),
      new Vector3(0.96, 0.42, 0.82),
    ].forEach((offset, index) => {
      const wheel = CreateCylinder(`signal_cart_wheel_${x}_${z}_${index}`, { height: 0.16, diameter: 0.84, tessellation: 16 }, this.scene)
      wheel.parent = root
      wheel.position = offset
      wheel.rotation.z = Math.PI / 2
      wheel.material = this.getPropMaterial('signal_cart_wheel', {
        diffuseColor: new Color3(0.2, 0.15, 0.1),
        emissiveColor: new Color3(0.05, 0.03, 0.02),
      })
    })

    const mast = CreateCylinder(`signal_cart_mast_${x}_${z}`, { height: 3.4, diameter: 0.12 }, this.scene)
    mast.parent = root
    mast.position = new Vector3(1.05, 1.9, 0)
    mast.material = this.getPropMaterial('signal_cart_mast', {
      diffuseColor: new Color3(0.28, 0.2, 0.12),
      emissiveColor: new Color3(0.08, 0.05, 0.02),
    })

    const pennant = CreatePlane(`cart_flag_${x}_${z}`, { width: 1.05, height: 1.55 }, this.scene)
    pennant.parent = root
    pennant.position = new Vector3(1.48, 2.45, 0)
    pennant.rotation.y = -0.12
    pennant.material = this.getPropMaterial('signal_cart_pennant', {
      texturePath: 'icons/quest.png',
      emissiveColor: new Color3(0.3, 0.2, 0.12),
      doubleSided: true,
    })

    const lantern = CreateSphere(`signal_cart_lantern_${x}_${z}`, { diameter: 0.36 }, this.scene)
    lantern.parent = root
    lantern.position = new Vector3(1.08, 3.35, 0)
    lantern.material = this.getPropMaterial('signal_cart_lantern', {
      diffuseColor: new Color3(0.9, 0.74, 0.28),
      emissiveColor: new Color3(0.32, 0.22, 0.06),
      disableLighting: true,
    })
    this.propNodes.push(root)
  }

  private createBanner(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`banner_root_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)

    const pole = CreateCylinder(`banner_pole_${x}_${z}`, { height: 4.8, diameter: 0.14 }, this.scene)
    pole.parent = root
    pole.position.y = 2.4
    pole.material = this.getPropMaterial('banner_pole', {
      diffuseColor: new Color3(0.28, 0.2, 0.12),
      emissiveColor: new Color3(0.08, 0.05, 0.02),
    })

    const crossbar = CreateBox(`banner_crossbar_${x}_${z}`, { width: 1.7, depth: 0.1, height: 0.1 }, this.scene)
    crossbar.parent = root
    crossbar.position = new Vector3(0.72, 4.2, 0)
    crossbar.material = pole.material

    const cloth = CreatePlane(`banner_cloth_${x}_${z}`, { width: 1.25, height: 2.1 }, this.scene)
    cloth.parent = root
    cloth.position = new Vector3(0.7, 3.05, 0)
    cloth.rotation.y = -0.05
    cloth.material = this.getPropMaterial('banner_cloth', {
      texturePath: 'art/rift-lines.png',
      emissiveColor: new Color3(0.18, 0.08, 0.06),
      doubleSided: true,
    })

    const emblem = CreatePlane(`banner_emblem_${x}_${z}`, { width: 0.62, height: 0.62 }, this.scene)
    emblem.parent = root
    emblem.position = new Vector3(0.7, 3.05, -0.02)
    emblem.material = this.getPropMaterial('banner_emblem', {
      texturePath: 'icons/quest.png',
      emissiveColor: new Color3(0.22, 0.16, 0.08),
      doubleSided: true,
    })

    this.propNodes.push(root)
  }

  private createBrazier(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`brazier_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const brazier = CreateCylinder(`brazier_vessel_${x}_${z}`, { height: 1.2, diameterTop: 1.4, diameterBottom: 1.8 }, this.scene)
    brazier.parent = root
    brazier.position.y = 0.8
    ;[-0.48, 0.48].forEach((xOffset, index) => {
      const leg = CreateCylinder(`brazier_leg_${x}_${z}_${index}`, { height: 1.3, diameterTop: 0.08, diameterBottom: 0.12 }, this.scene)
      leg.parent = root
      leg.position = new Vector3(xOffset, 0.5, index === 0 ? -0.34 : 0.34)
      leg.material = this.getPropMaterial('brazier_leg', {
        diffuseColor: new Color3(0.22, 0.18, 0.14),
        emissiveColor: new Color3(0.06, 0.04, 0.03),
      })
    })
    const flame = CreatePolyhedron(`brazier_flame_${x}_${z}`, { type: 0, size: 1 }, this.scene)
    flame.parent = root
    flame.position.y = 2.2
    const brazierMat = this.getPropMaterial('brazier_bowl', {
      diffuseColor: new Color3(0.36, 0.24, 0.18),
      emissiveColor: new Color3(0.09, 0.05, 0.03),
    })
    brazier.material = brazierMat
    const flameMat = this.getPropMaterial('brazier_flame', {
      diffuseColor: new Color3(1, 0.64, 0.18),
      emissiveColor: new Color3(0.34, 0.16, 0.04),
      disableLighting: true,
    })
    flame.material = flameMat
    this.propNodes.push(root)
    this.environmentEffects.push(createCampfireEffect(this.scene, root.position.add(new Vector3(0, 1.2, 0))))
  }

  private createRelayBeacon(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`relay_beacon_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    const post = CreateCylinder(`beacon_post_${x}_${z}`, { height: 6, diameterTop: 0.4, diameterBottom: 0.6 }, this.scene)
    post.parent = root
    post.position.y = 3
    const beacon = CreateSphere(`beacon_light_${x}_${z}`, { diameter: 1.4 }, this.scene)
    beacon.parent = root
    beacon.position.y = 6.4
    ;[
      new Vector3(-0.6, 1.3, -0.6),
      new Vector3(0.6, 1.3, -0.6),
      new Vector3(0, 1.3, 0.8),
    ].forEach((offset, index) => {
      const brace = CreateCylinder(`beacon_brace_${x}_${z}_${index}`, { height: 3.4, diameterTop: 0.08, diameterBottom: 0.12 }, this.scene)
      brace.parent = root
      brace.position = offset
      brace.rotation.x = index === 2 ? 0.3 : -0.3
      brace.rotation.z = index === 1 ? -0.34 : 0.34
      brace.material = this.getPropMaterial('beacon_brace', {
        diffuseColor: new Color3(0.26, 0.2, 0.14),
        emissiveColor: new Color3(0.06, 0.04, 0.02),
      })
    })
    const postMat = this.getPropMaterial('beacon_post', {
      diffuseColor: new Color3(0.42, 0.36, 0.28),
      emissiveColor: new Color3(0.08, 0.07, 0.04),
    })
    post.material = postMat
    const beaconMat = this.getPropMaterial('beacon_light', {
      diffuseColor: new Color3(0.95, 0.85, 0.3),
      emissiveColor: new Color3(0.36, 0.28, 0.08),
      disableLighting: true,
    })
    beacon.material = beaconMat

    const pennant = CreatePlane(`beacon_pennant_${x}_${z}`, { width: 0.85, height: 1.2 }, this.scene)
    pennant.parent = root
    pennant.position = new Vector3(0.54, 4.7, 0)
    pennant.rotation.y = 0.2
    pennant.material = this.getPropMaterial('beacon_pennant', {
      texturePath: 'icons/poi-town.png',
      emissiveColor: new Color3(0.18, 0.14, 0.08),
      doubleSided: true,
    })
    this.propNodes.push(root)
  }

  private createSuppliesCrates(region: RegionData, x: number, z: number): void {
    const root = new TransformNode(`supplies_${x}_${z}`, this.scene)
    root.position = new Vector3(x, this.sampleTerrainHeight(x, z, region.biome, region.id), z)
    for (let i = 0; i < 3; i++) {
      const crate = CreateBox(`supply_crate_${x}_${z}_${i}`, { width: 1.4, depth: 1.4, height: 1.2 }, this.scene)
      crate.parent = root
      crate.position = new Vector3(i * 1.6 - 1.6, 0.6 + i * 0.1, 0)
      const crateMat = new StandardMaterial(`supply_mat_${x}_${z}_${i}`, this.scene)
      crateMat.emissiveColor = new Color3(0.6, 0.48, 0.32)
      crate.material = crateMat
    }

    const tarp = CreatePlane(`supplies_tarp_${x}_${z}`, { width: 3.8, height: 1.4 }, this.scene)
    tarp.parent = root
    tarp.position = new Vector3(0, 1.72, 0)
    tarp.rotation.x = Math.PI / 2
    tarp.material = this.getPropMaterial('supplies_tarp', {
      texturePath: 'art/rift-noise.png',
      emissiveColor: new Color3(0.07, 0.08, 0.12),
      doubleSided: true,
    })

    this.propNodes.push(root)
  }

  private createWarfrontScatter(region: RegionData): void {
    const barricades = [
      { x: 230, z: 248, rotationY: 0.12 },
      { x: 420, z: 254, rotationY: -0.08 },
      { x: 610, z: 340, rotationY: 0.22 },
      { x: 820, z: 372, rotationY: -0.16 },
    ]
    barricades.forEach((barricade) => this.createBarricade(region, barricade.x, barricade.z, barricade.rotationY))

    ;[
      { x: 340, z: 310 },
      { x: 540, z: 280 },
      { x: 710, z: 420 },
      { x: 950, z: 330 },
    ].forEach((tree) => this.createBurntTree(region, tree.x, tree.z))

    this.createSignalTower(region, 620, 180)
    this.createRock(region, 760, 390)
    this.createRock(region, 910, 420)
  }

  private handleTransitionInteraction(): boolean {
    const nearbyTransition = this.getNearbyTransition()
    if (!nearbyTransition) {
      return false
    }

    if (!this.dependencies.regionProgression.isRegionUnlocked(nearbyTransition.transition.toRegionId)) {
      this.dependencies.uiManager.showNotification(
        this.dependencies.regionProgression.getUnlockHint(nearbyTransition.transition.toRegionId),
        'warning',
      )
      return true
    }

    this.dependencies.uiManager.showNotification(nearbyTransition.transition.description, 'info')
    void this.dependencies.onTravelToRegion(nearbyTransition.transition.toRegionId)
    return true
  }

  private getNearbyTransition(): { transition: RegionTransition; poi: RegionPoi; distance: number } | null {
    if (!this.player || !this.currentRegion) {
      return null
    }

    const transitions = this.session.getRegionTransitions(this.currentRegion)
    if (!transitions?.length) {
      return null
    }

    return transitions
      .map((transition) => ({
        transition,
        poi: this.currentRegion!.pointsOfInterest.find((poi) => poi.id === transition.poiId),
      }))
      .filter((entry): entry is { transition: RegionTransition; poi: RegionData['pointsOfInterest'][number] } => Boolean(entry.poi))
      .map((entry) => ({
        ...entry,
        distance: Vector3.Distance(
          this.player!.getPosition(),
          new Vector3(
            entry.poi.position.x,
            this.sampleTerrainHeight(entry.poi.position.x, entry.poi.position.y, this.currentRegion!.biome, this.currentRegion!.id),
            entry.poi.position.y,
          ),
        ),
      }))
      .filter((entry) => entry.distance < WORLD_SETTINGS.routeInteractionRange)
      .sort((left, right) => left.distance - right.distance)[0] ?? null
  }

  private handleDungeonEntryInteraction(): boolean {
    const nearbyPoi = this.getNearbyDungeonEntry()
    if (!nearbyPoi) {
      return false
    }

    void this.enterDungeon(nearbyPoi.dungeon)
    return true
  }

  private getNearbyDungeonEntry(): { poi: RegionPoi; dungeon: DungeonData; distance: number } | null {
    if (!this.player || !this.currentRegion) {
      return null
    }

    return this.currentRegion.pointsOfInterest
      .map((poi) => ({
        poi,
        dungeon: this.dependencies.dungeonContentManager.getByEntry(this.currentRegion!.id, poi.id),
      }))
      .filter((entry): entry is { poi: RegionData['pointsOfInterest'][number]; dungeon: DungeonData } => Boolean(entry.dungeon))
      .map((entry) => ({
        ...entry,
        distance: Vector3.Distance(
          this.player!.getPosition(),
          new Vector3(
            entry.poi.position.x,
            this.sampleTerrainHeight(entry.poi.position.x, entry.poi.position.y, this.currentRegion!.biome, this.currentRegion!.id),
            entry.poi.position.y,
          ),
        ),
      }))
      .filter((entry) => entry.distance < WORLD_SETTINGS.dungeonInteractionRange)
      .sort((left, right) => left.distance - right.distance)[0] ?? null
  }

  private handleDungeonInteraction(activeInteractable?: DungeonInteractableRuntime): void {
    if (!this.player) {
      return
    }

    const interactable = activeInteractable ?? this.dungeonManager.getNearestInteractable(
      this.player.getPosition(),
      WORLD_SETTINGS.dungeonInteractionRange,
      'interact',
    )
    if (!interactable) {
      this.dependencies.uiManager.showNotification('Only the dripping stone answers you here.', 'warning')
      return
    }

    const outcome = this.session.useInteractable(interactable.data, this.player.state)
    if (outcome === 'exit') {
      void this.exitDungeon()
    } else if (outcome === 'claimed') {
      this.dungeonManager.markInteractableResolved(interactable.data.id)
    }
  }

  private spawnSpecialEncounter(encounter: RegionSpecialEncounter | null): void {
    if (!encounter?.enemyId || !this.currentRegion) {
      return
    }

    const enemyData = this.dependencies.enemyManager.getEnemy(encounter.enemyId)
    const poi = this.currentRegion.pointsOfInterest.find((entry) => entry.id === encounter.poiId)
    if (!enemyData || !poi) {
      return
    }

    const spawnX = poi.position.x + (encounter.spawnOffset?.x ?? 10)
    const spawnZ = poi.position.y + (encounter.spawnOffset?.y ?? -6)
    const spawnPosition = new Vector3(
      spawnX,
      this.sampleTerrainHeight(spawnX, spawnZ, this.currentRegion.biome, this.currentRegion.id) + 1,
      spawnZ,
    )
    this.enemies.set(
      `${encounter.id}_${enemyData.id}`,
      new Enemy3D(this.scene, enemyData, spawnPosition, this.dependencies.events),
    )
  }

  private async enterDungeon(dungeon: DungeonData, restore?: WorldRuntimeSnapshot): Promise<void> {
    if (!this.player || this.session.getMode() === 'dungeon') {
      return
    }

    const spawns = this.session.enterDungeon(dungeon, this.player.state, restore)
    this.clearWorld(true)
    this.dungeonManager.generateDungeon(dungeon)
    dungeon.interactables
      .filter((interactable) => this.session.isInteractableResolved(interactable.id))
      .forEach((interactable) => this.dungeonManager.markInteractableResolved(interactable.id))

    spawns.forEach((spawn) => {
      const enemyData = this.dependencies.enemyManager.getEnemy(spawn.enemyId)
      if (enemyData) {
        const position = new Vector3(spawn.position.x, 1.2, spawn.position.y)
        this.enemies.set(spawn.key, new Enemy3D(this.scene, enemyData, position, this.dependencies.events))
      }
    })

    this.player.setPosition(this.dungeonManager.getSpawnPosition())
    if (!restore) {
      this.dependencies.uiManager.showNotification(`Entered ${dungeon.name}`, 'warning')
      this.dependencies.onSaveRequested('checkpoint', `enter-dungeon:${dungeon.id}`)
    }
  }

  private async exitDungeon(): Promise<void> {
    const dungeon = this.session.getActiveDungeon()
    if (!dungeon || !this.currentRegion) {
      return
    }

    await this.generateWorld(this.currentRegion, this.session.getDungeonReturnPoint())
    this.dependencies.uiManager.showNotification(`Returned to ${this.currentRegion.name}`, 'info')
    this.dependencies.onSaveRequested('checkpoint', `exit-dungeon:${dungeon.id}`)
  }

  private projectToScreen(position: Vector3): { x: number; y: number } {
    const engine = this.scene.getEngine()
    const width = engine.getRenderWidth()
    const height = engine.getRenderHeight()
    const viewport = this.scene.activeCamera?.viewport.toGlobal(width, height) ?? new Viewport(0, 0, width, height)
    const projected = Vector3.Project(position, Matrix.Identity(), this.scene.getTransformMatrix(), viewport)
    return { x: projected.x, y: projected.y }
  }

  public getPlayer(): Player3D | null {
    return this.player
  }

  public getCharacterController(): Player3D | null {
    return this.player
  }

  public spawnEnemy(enemy: Enemy3D): void {
    this.enemies.set(enemy.getData().id, enemy)
  }

  public spawnNPC(npc: NPC3D): void {
    this.npcs.set(npc.getData().id, npc)
  }

  public getEnemies(): Enemy3D[] {
    return Array.from(this.enemies.values())
  }

  /**
   * Enemies paired with their instance key. The map holds one entry per
   * spawned instance (`goblin_0`, `goblin_1`, ...), so several entries share a
   * data id -- the key is the only way to address one specific enemy.
   */
  public getEnemyEntries(): Array<[string, Enemy3D]> {
    return Array.from(this.enemies.entries())
  }

  public getNPCs(): NPC3D[] {
    return Array.from(this.npcs.values())
  }

  public getInputManager(): InputManager {
    return this.input
  }

  public getCameraController(): CameraController {
    return this.camera
  }

  public getRuntimeSnapshot(): WorldRuntimeSnapshot {
    return this.session.getRuntimeSnapshot()
  }

  public getNavigationState(): NavigationViewState | null {
    if (!this.player || !this.currentRegion) {
      return null
    }

    const playerPosition = this.player.getPosition()
    const facing = this.player.getFacingDirection()
    const activeTransitions = this.session.getRegionTransitions(this.currentRegion)
    const routeByPoiId = new Map(activeTransitions.map((transition) => [transition.poiId, transition.label]))
    const scanRadius = this.session.getMode() === 'dungeon' ? 120 : 260
    const pois = this.currentRegion.pointsOfInterest
      .map((poi) => {
        const x = poi.position.x
        const z = poi.position.y
        return {
          id: poi.id,
          name: poi.name,
          type: poi.type,
          x,
          z,
          distance: Vector3.Distance(new Vector3(x, 0, z), new Vector3(playerPosition.x, 0, playerPosition.z)),
          discovered: this.session.hasVisitedPoi(poi.id) || this.dependencies.regionProgression.hasDiscoveredPoi(poi.id),
          routeLabel: routeByPoiId.get(poi.id),
        }
      })
      .sort((left, right) => left.distance - right.distance)

    const enemies = Array.from(this.enemies.entries())
      .map(([id, enemy]) => {
        const position = enemy.getPosition()
        return {
          id,
          name: enemy.getData().name,
          x: position.x,
          z: position.z,
          distance: Vector3.Distance(new Vector3(position.x, 0, position.z), new Vector3(playerPosition.x, 0, playerPosition.z)),
          elite: Boolean(enemy.getData().isElite),
        }
      })
      .sort((left, right) => left.distance - right.distance)

    return {
      regionName: this.currentRegion.name,
      mode: this.session.getMode(),
      player: {
        x: playerPosition.x,
        z: playerPosition.z,
        facingX: facing.x,
        facingZ: facing.z,
      },
      scanRadius,
      nearestPoi: pois[0] ?? null,
      pois,
      enemies,
    }
  }

  public async restoreRuntimeSnapshot(snapshot: WorldRuntimeSnapshot | null | undefined): Promise<boolean> {
    if (snapshot?.environmentMode !== 'dungeon' || !snapshot.activeDungeon || !this.currentRegion) {
      return true
    }

    const dungeon = this.dependencies.dungeonContentManager.getDungeon(snapshot.activeDungeon.dungeonId)
    if (!dungeon) {
      return false
    }

    await this.enterDungeon(dungeon, snapshot)
    return true
  }

  private async loadRegionEnvironment(region: RegionData): Promise<void> {
    const envConfig = getRegionEnvironment(region.id)
    if (!envConfig) {
      return
    }

    // Preload building models
    const buildingFiles = [...new Set(envConfig.buildings.map((b) => b.model))]
    const propModelFiles = [...new Set(
      envConfig.props
        .map((prop) => PROP_MODEL_MAP[prop.type])
        .filter((file): file is string => Boolean(file)),
    )]
    await preloadBuildingModels(this.scene, [...buildingFiles, ...propModelFiles])

    // Place buildings
    for (const building of envConfig.buildings) {
      const instance = await placeBuilding(
        this.scene,
        {
          model: building.model,
          assetContext: {
            assetType: 'model',
            originalReference: building.model,
            ownerRegion: region.id,
            ownerId: building.id,
            requirement: 'required',
            fallback: 'authored primitive building geometry',
          },
          position: new Vector3(
            building.x,
              this.sampleTerrainHeight(building.x, building.z, region.biome, region.id) + (building.y ?? 0),
            building.z,
          ),
            rotation: building.rotation !== undefined ? new Vector3(0, building.rotation, 0) : undefined,
          scale: building.scale,
        },
        building.id,
      )

      if (instance) {
        this.environmentNodes.push(instance)
      } else {
        this.environmentNodes.push(this.createAuthoredBuildingFallback(region, building))
      }
      this.registerBuildingCollision(region, building)
    }

    // Create props from config
    for (const prop of envConfig.props) {
      const propPosition = new Vector3(
        prop.x,
        this.sampleTerrainHeight(prop.x, prop.z, region.biome, region.id),
        prop.z,
      )

      const propModel = PROP_MODEL_MAP[prop.type]
      if (propModel) {
        const modelNode = await placeBuilding(
          this.scene,
          {
            model: propModel,
            assetContext: {
              assetType: 'model',
              originalReference: propModel,
              ownerRegion: region.id,
              ownerId: `prop:${prop.id}`,
              requirement: 'optional',
              fallback: 'procedural prop geometry',
            },
            position: propPosition,
            rotation: prop.rotation ? new Vector3(0, prop.rotation, 0) : undefined,
            scale: prop.scale ?? PROP_MODEL_SCALE[prop.type] ?? 1,
          },
          `prop_${prop.id}`,
        )

        if (modelNode) {
          this.environmentNodes.push(modelNode)
          continue
        }
      }

      // Props are created using simple geometric placeholders for now
      // In the future, these would load from models
      let propNode: TransformNode | null = null
      let emitFireEffect = false
      let fireHeight = 1.2

      if (prop.type === 'crate') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const mesh = CreateBox(`crate_${prop.id}`, { width: 1, depth: 1, height: 1 }, this.scene)
        mesh.parent = propNode
        const mat = new StandardMaterial(`prop_mat_${prop.id}`, this.scene)
        mat.emissiveColor = new Color3(0.65, 0.52, 0.36)
        mesh.material = mat
      } else if (prop.type === 'barrel') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const mesh = CreateCylinder(`barrel_${prop.id}`, { height: 1.4, diameter: 0.8 }, this.scene)
        mesh.parent = propNode
        const mat = new StandardMaterial(`prop_mat_${prop.id}`, this.scene)
        mat.emissiveColor = new Color3(0.5, 0.3, 0.2)
        mesh.material = mat
      } else if (prop.type === 'wagon') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)

        const body = CreateBox(`wagon_body_${prop.id}`, { width: 2.8, depth: 1.6, height: 0.7 }, this.scene)
        body.parent = propNode
        body.position.y = 0.9
        const bodyMat = new StandardMaterial(`wagon_body_mat_${prop.id}`, this.scene)
        bodyMat.diffuseColor = new Color3(0.36, 0.24, 0.14)
        bodyMat.emissiveColor = new Color3(0.18, 0.11, 0.05)
        body.material = bodyMat

        const canopy = CreateBox(`wagon_canopy_${prop.id}`, { width: 2.4, depth: 1.2, height: 0.18 }, this.scene)
        canopy.parent = propNode
        canopy.position.y = 1.7
        const canopyMat = new StandardMaterial(`wagon_canopy_mat_${prop.id}`, this.scene)
        canopyMat.diffuseColor = new Color3(0.46, 0.42, 0.34)
        canopyMat.emissiveColor = new Color3(0.12, 0.1, 0.08)
        canopy.material = canopyMat

        ;[
          new Vector3(-1.05, 0.45, -0.85),
          new Vector3(-1.05, 0.45, 0.85),
          new Vector3(1.05, 0.45, -0.85),
          new Vector3(1.05, 0.45, 0.85),
        ].forEach((offset, index) => {
          const wheel = CreateCylinder(`wagon_wheel_${prop.id}_${index}`, { height: 0.18, diameter: 0.95, tessellation: 16 }, this.scene)
          wheel.parent = propNode
          wheel.position = offset
          wheel.rotation.z = Math.PI / 2
          const wheelMat = new StandardMaterial(`wagon_wheel_mat_${prop.id}_${index}`, this.scene)
          wheelMat.diffuseColor = new Color3(0.2, 0.14, 0.08)
          wheelMat.emissiveColor = new Color3(0.08, 0.06, 0.03)
          wheel.material = wheelMat
        })
      } else if (prop.type === 'torch' || prop.type === 'brazier') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const pole = CreateCylinder(`torch_pole_${prop.id}`, { height: 1.8, diameter: 0.12 }, this.scene)
        pole.parent = propNode
        pole.position.y = 0.9
        const poleMat = this.getPropMaterial('torch_pole', {
          diffuseColor: new Color3(0.22, 0.15, 0.08),
          emissiveColor: new Color3(0.08, 0.05, 0.02),
        })
        pole.material = poleMat

        const bracket = CreateBox(`torch_bracket_${prop.id}`, { width: 0.48, depth: 0.1, height: 0.1 }, this.scene)
        bracket.parent = propNode
        bracket.position = new Vector3(0.2, 1.55, 0)
        bracket.material = poleMat

        const flame = CreatePolyhedron(`flame_${prop.id}`, { type: 0, size: 0.45 }, this.scene)
        flame.parent = propNode
        flame.position.y = 1.8
        const flameMat = this.getPropMaterial('torch_flame', {
          diffuseColor: new Color3(1, 0.55, 0.12),
          emissiveColor: new Color3(0.34, 0.16, 0.04),
          disableLighting: true,
        })
        flame.material = flameMat
        this.registerAnimatedDecor(flame, 'flame')
        const light = new PointLight(`torch_light_${prop.id}`, new Vector3(0, 1.85, 0), this.scene)
        light.parent = propNode
        light.diffuse = new Color3(1, 0.58, 0.22)
        light.specular = new Color3(1, 0.45, 0.16)
        light.intensity = 0.45
        light.range = 11
        emitFireEffect = true
        fireHeight = prop.id.includes('fire') || prop.id.includes('camp') || prop.id.includes('brazier') ? 0.2 : 1.8
      } else if (prop.type === 'banner') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const pole = CreateCylinder(`banner_pole_${prop.id}`, { height: 4.7, diameter: 0.13 }, this.scene)
        pole.parent = propNode
        pole.position.y = 2.35
        const crossbar = CreateBox(`banner_crossbar_${prop.id}`, { width: 1.7, depth: 0.1, height: 0.1 }, this.scene)
        crossbar.parent = propNode
        crossbar.position = new Vector3(0.68, 4.1, 0)
        const poleMat = this.getPropMaterial('environment_banner_pole', {
          diffuseColor: new Color3(0.28, 0.2, 0.12),
          emissiveColor: new Color3(0.08, 0.05, 0.02),
        })
        pole.material = poleMat
        crossbar.material = poleMat

        const cloth = CreatePlane(`banner_cloth_${prop.id}`, { width: 1.15, height: 2 }, this.scene)
        cloth.parent = propNode
        cloth.position = new Vector3(0.68, 3.02, 0)
        cloth.material = this.getPropMaterial('environment_banner_cloth', {
          texturePath: 'art/rift-lines.png',
          emissiveColor: new Color3(0.2, 0.08, 0.05),
          doubleSided: true,
        })
        this.registerAnimatedDecor(cloth, 'cloth')
      } else if (prop.type === 'training_dummy') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const post = CreateCylinder(`dummy_post_${prop.id}`, { height: 2.3, diameter: 0.22 }, this.scene)
        post.parent = propNode
        post.position.y = 1.15
        const body = CreateCylinder(`dummy_body_${prop.id}`, { height: 1.35, diameterTop: 0.58, diameterBottom: 0.72, tessellation: 8 }, this.scene)
        body.parent = propNode
        body.position.y = 1.85
        const arm = CreateBox(`dummy_arm_${prop.id}`, { width: 1.8, depth: 0.18, height: 0.18 }, this.scene)
        arm.parent = propNode
        arm.position.y = 2.1
        const head = CreateSphere(`dummy_head_${prop.id}`, { diameter: 0.5, segments: 8 }, this.scene)
        head.parent = propNode
        head.position.y = 2.78
        const dummyMat = this.getPropMaterial('training_dummy_straw', {
          diffuseColor: new Color3(0.58, 0.45, 0.22),
          emissiveColor: new Color3(0.15, 0.1, 0.03),
        })
        post.material = this.getPropMaterial('training_dummy_post', {
          diffuseColor: new Color3(0.27, 0.19, 0.11),
          emissiveColor: new Color3(0.06, 0.035, 0.015),
        })
        body.material = dummyMat
        arm.material = dummyMat
        head.material = dummyMat
      } else if (prop.type === 'watch_post') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const woodMat = this.getPropMaterial('watch_post_wood', {
          diffuseColor: new Color3(0.32, 0.23, 0.14),
          emissiveColor: new Color3(0.08, 0.05, 0.025),
        })
        ;[
          new Vector3(-0.9, 1.9, -0.9),
          new Vector3(0.9, 1.9, -0.9),
          new Vector3(-0.9, 1.9, 0.9),
          new Vector3(0.9, 1.9, 0.9),
        ].forEach((offset, index) => {
          const leg = CreateCylinder(`watch_leg_${prop.id}_${index}`, { height: 3.8, diameter: 0.14 }, this.scene)
          leg.parent = propNode
          leg.position = offset
          leg.rotation.z = offset.x > 0 ? -0.08 : 0.08
          leg.rotation.x = offset.z > 0 ? 0.08 : -0.08
          leg.material = woodMat
        })
        const deck = CreateBox(`watch_deck_${prop.id}`, { width: 2.5, depth: 2.5, height: 0.22 }, this.scene)
        deck.parent = propNode
        deck.position.y = 3.25
        deck.material = woodMat
        const rail = CreateBox(`watch_rail_${prop.id}`, { width: 2.6, depth: 0.16, height: 0.5 }, this.scene)
        rail.parent = propNode
        rail.position = new Vector3(0, 3.72, -1.25)
        rail.material = woodMat
        const lantern = CreateSphere(`watch_lantern_${prop.id}`, { diameter: 0.42 }, this.scene)
        lantern.parent = propNode
        lantern.position = new Vector3(0.85, 4.1, -0.8)
        lantern.material = this.getPropMaterial('watch_lantern', {
          diffuseColor: new Color3(0.9, 0.68, 0.24),
          emissiveColor: new Color3(0.32, 0.2, 0.06),
          disableLighting: true,
        })
        this.registerAnimatedDecor(lantern, 'beacon')
        const lanternLight = new PointLight(`watch_light_${prop.id}`, new Vector3(0.85, 4.1, -0.8), this.scene)
        lanternLight.parent = propNode
        lanternLight.diffuse = new Color3(1, 0.68, 0.26)
        lanternLight.specular = new Color3(1, 0.5, 0.16)
        lanternLight.intensity = 0.35
        lanternLight.range = 14
      } else if (prop.type === 'arcane_anchor') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const base = CreateCylinder(`anchor_base_${prop.id}`, { height: 0.55, diameter: 2.1, tessellation: 6 }, this.scene)
        base.parent = propNode
        base.position.y = 0.28
        base.material = this.getPropMaterial('arcane_anchor_stone', {
          diffuseColor: new Color3(0.22, 0.2, 0.25),
          emissiveColor: new Color3(0.05, 0.035, 0.06),
        })

        const core = CreatePolyhedron(`anchor_core_${prop.id}`, { type: 1, size: 1.05 }, this.scene)
        core.parent = propNode
        core.position.y = 1.55
        core.material = this.getPropMaterial('arcane_anchor_core', {
          diffuseColor: new Color3(0.64, 0.22, 0.85),
          emissiveColor: new Color3(0.26, 0.08, 0.34),
          disableLighting: true,
        })
        this.registerAnimatedDecor(core, 'rift_anchor', core.position.y)

        const ring = CreatePlane(`anchor_ring_${prop.id}`, { width: 3.6, height: 3.6 }, this.scene)
        ring.parent = propNode
        ring.position.y = 0.62
        ring.rotation.x = Math.PI / 2
        ring.material = this.getPropMaterial('arcane_anchor_ring', {
          texturePath: 'art/decal-rune-ring.png',
          opacityPath: 'art/decal-rune-ring.png',
          emissiveColor: new Color3(0.14, 0.06, 0.2),
          doubleSided: true,
        })
        ring.isPickable = false
        const anchorLight = new PointLight(`anchor_light_${prop.id}`, new Vector3(0, 1.6, 0), this.scene)
        anchorLight.parent = propNode
        anchorLight.diffuse = new Color3(0.58, 0.24, 0.9)
        anchorLight.specular = new Color3(0.7, 0.32, 1)
        anchorLight.intensity = 0.55
        anchorLight.range = 18
      } else if (prop.type === 'fence') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        for (let i = 0; i < 3; i++) {
          const plank = CreateBox(`fence_${prop.id}_${i}`, { width: 2, depth: 0.2, height: 1 }, this.scene)
          plank.parent = propNode
          plank.position = new Vector3(0, i * 0.4, 0)
          const mat = new StandardMaterial(`fence_mat_${prop.id}_${i}`, this.scene)
          mat.emissiveColor = new Color3(0.4, 0.3, 0.2)
          plank.material = mat
        }
      } else if (prop.type === 'bench') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const seat = CreateBox(`bench_seat_${prop.id}`, { width: 1.8, depth: 0.5, height: 0.12 }, this.scene)
        seat.parent = propNode
        seat.position.y = 0.65
        const back = CreateBox(`bench_back_${prop.id}`, { width: 1.8, depth: 0.12, height: 0.8 }, this.scene)
        back.parent = propNode
        back.position = new Vector3(0, 1.0, -0.2)
        const benchMat = new StandardMaterial(`bench_mat_${prop.id}`, this.scene)
        benchMat.diffuseColor = new Color3(0.42, 0.3, 0.18)
        benchMat.emissiveColor = new Color3(0.14, 0.08, 0.03)
        seat.material = benchMat
        back.material = benchMat
        ;[-0.7, 0.7].forEach((xOffset, index) => {
          const leg = CreateBox(`bench_leg_${prop.id}_${index}`, { width: 0.14, depth: 0.14, height: 0.7 }, this.scene)
          leg.parent = propNode
          leg.position = new Vector3(xOffset, 0.35, 0)
          leg.material = benchMat
        })
      } else if (prop.type === 'sign') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const post = CreateCylinder(`sign_post_${prop.id}`, { height: 1.9, diameter: 0.14 }, this.scene)
        post.parent = propNode
        post.position.y = 0.95
        const plaque = CreateBox(`sign_plaque_${prop.id}`, { width: 1.1, height: 0.6, depth: 0.12 }, this.scene)
        plaque.parent = propNode
        plaque.position.y = 1.45
        const postMat = this.getPropMaterial('sign_post', {
          diffuseColor: new Color3(0.4, 0.26, 0.12),
          emissiveColor: new Color3(0.12, 0.08, 0.03),
        })
        post.material = postMat
        plaque.material = postMat

        const face = CreatePlane(`sign_face_${prop.id}`, { width: 0.88, height: 0.48 }, this.scene)
        face.parent = propNode
        face.position = new Vector3(0, 1.45, -0.07)
        face.material = this.getPropMaterial('sign_face', {
          texturePath: 'icons/poi-town.png',
          emissiveColor: new Color3(0.18, 0.14, 0.08),
          doubleSided: true,
        })
      } else if (prop.type === 'corpse') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const body = CreateBox(`corpse_${prop.id}`, { width: 0.9, depth: 2.1, height: 0.28 }, this.scene)
        body.parent = propNode
        body.position.y = 0.14
        body.rotation.z = 0.15
        const bodyMat = this.getPropMaterial('corpse_body', {
          diffuseColor: new Color3(0.32, 0.16, 0.16),
          emissiveColor: new Color3(0.08, 0.02, 0.02),
        })
        body.material = bodyMat

        const shroud = CreatePlane(`corpse_shroud_${prop.id}`, { width: 0.96, height: 1.8 }, this.scene)
        shroud.parent = propNode
        shroud.position = new Vector3(0, 0.26, 0.1)
        shroud.rotation.x = Math.PI / 2
        shroud.material = this.getPropMaterial('corpse_shroud', {
          texturePath: 'art/rift-noise.png',
          emissiveColor: new Color3(0.05, 0.03, 0.03),
          doubleSided: true,
        })
      } else if (prop.type === 'fallen_log') {
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
        const log = CreateCylinder(`fallen_log_${prop.id}`, { height: 2.6, diameterTop: 0.45, diameterBottom: 0.6, tessellation: 10 }, this.scene)
        log.parent = propNode
        log.rotation.z = Math.PI / 2
        log.rotation.x = 0.18
        log.position.y = 0.35
        const logMat = new StandardMaterial(`fallen_log_mat_${prop.id}`, this.scene)
        logMat.diffuseColor = new Color3(0.28, 0.2, 0.1)
        logMat.emissiveColor = new Color3(0.08, 0.05, 0.02)
        log.material = logMat
      } else {
        // Generic prop
        propNode = new TransformNode(`prop_${prop.id}`, this.scene)
      }

      if (propNode) {
        propNode.position = propPosition
        if (prop.rotation) {
          propNode.rotation.y = prop.rotation
        }
        if (prop.scale) {
          propNode.scaling = new Vector3(prop.scale, prop.scale, prop.scale)
        }
        this.markNodeAsShadowReceiver(propNode)
        this.environmentNodes.push(propNode)

        if (emitFireEffect) {
          this.environmentEffects.push(
            createCampfireEffect(this.scene, propPosition.add(new Vector3(0, fireHeight, 0))),
          )
        }
      }
    }

    // Create vegetation from config
    const vegetationNodes = await Promise.all(envConfig.vegetation.map((veg, index) => createVegetationMarker(
      this.scene,
      new Vector3(veg.x, this.sampleGroundSurface(veg.x, veg.z, region.biome, region.id), veg.z),
      veg.type,
      index,
    )))
    this.environmentNodes.push(...vegetationNodes)

    console.log(`🏘️ Loaded environment for ${region.name} (${envConfig.buildings.length} buildings, ${envConfig.props.length} props)`)
  }

  private createAuthoredBuildingFallback(region: RegionData, building: RegionEnvironmentConfig['buildings'][number]): TransformNode {
    const root = new TransformNode(`fallback_building_${building.id}`, this.scene)
    root.position = new Vector3(
      building.x,
      this.sampleTerrainHeight(building.x, building.z, region.biome, region.id) + (building.y ?? 0),
      building.z,
    )
    root.rotation.y = building.rotation ?? 0
    const scale = building.scale ?? 1
    root.scaling = new Vector3(scale, scale, scale)

    const isWall = building.model.includes('Wall') || building.model.includes('DoorFrame')
    const isRoof = building.model.includes('Roof')
    const isStair = building.model.includes('Stair')
    const isProp = building.model.includes('Prop_')

    if (isRoof) {
      const roof = CreateCylinder(`fallback_roof_${building.id}`, { diameterTop: 0.6, diameterBottom: 7.4, height: 2.4, tessellation: 4 }, this.scene)
      roof.parent = root
      roof.position.y = 1.2
      roof.rotation.y = Math.PI / 4
      roof.material = this.getPropMaterial('fallback_roof_tiles', {
        diffuseColor: new Color3(0.42, 0.18, 0.12),
        emissiveColor: new Color3(0.12, 0.045, 0.025),
      })
    } else if (isWall) {
      const wall = CreateBox(`fallback_wall_${building.id}`, { width: 6.8, depth: 0.7, height: 4.4 }, this.scene)
      wall.parent = root
      wall.position.y = 2.2
      wall.material = this.getPropMaterial('fallback_plaster_wall', {
        diffuseColor: new Color3(0.64, 0.58, 0.48),
        emissiveColor: new Color3(0.16, 0.13, 0.095),
      })

      if (building.model.includes('Door')) {
        const door = CreateBox(`fallback_door_${building.id}`, { width: 1.45, depth: 0.78, height: 2.35 }, this.scene)
        door.parent = root
        door.position = new Vector3(0, 1.18, -0.42)
        door.material = this.getPropMaterial('fallback_dark_wood', {
          diffuseColor: new Color3(0.24, 0.13, 0.06),
          emissiveColor: new Color3(0.06, 0.025, 0.01),
        })
      }

      if (building.model.includes('Window')) {
        const window = CreateBox(`fallback_window_${building.id}`, { width: 1.4, depth: 0.8, height: 1.05 }, this.scene)
        window.parent = root
        window.position = new Vector3(1.55, 2.55, -0.43)
        window.material = this.getPropMaterial('fallback_window_glow', {
          diffuseColor: new Color3(0.62, 0.47, 0.23),
          emissiveColor: new Color3(0.38, 0.22, 0.07),
        })
      }
    } else if (isStair) {
      for (let step = 0; step < 4; step++) {
        const block = CreateBox(`fallback_step_${building.id}_${step}`, { width: 4.2, depth: 1.1, height: 0.45 }, this.scene)
        block.parent = root
        block.position = new Vector3(0, 0.22 + step * 0.34, step * 0.72)
        block.material = this.getPropMaterial('fallback_stone', {
          diffuseColor: new Color3(0.44, 0.42, 0.38),
          emissiveColor: new Color3(0.09, 0.085, 0.075),
        })
      }
    } else if (isProp) {
      const prop = CreateBox(`fallback_prop_${building.id}`, { width: 1.4, depth: 1.4, height: 1.4 }, this.scene)
      prop.parent = root
      prop.position.y = 0.7
      prop.material = this.getPropMaterial('fallback_prop_wood', {
        diffuseColor: new Color3(0.36, 0.24, 0.13),
        emissiveColor: new Color3(0.08, 0.045, 0.02),
      })
    } else {
      const base = CreateBox(`fallback_house_${building.id}`, { width: 5.8, depth: 5.2, height: 3.6 }, this.scene)
      base.parent = root
      base.position.y = 1.8
      base.material = this.getPropMaterial('fallback_plaster_wall', {
        diffuseColor: new Color3(0.64, 0.58, 0.48),
        emissiveColor: new Color3(0.16, 0.13, 0.095),
      })
    }

    this.markNodeAsShadowReceiver(root)
    return root
  }

  private registerBuildingCollision(region: RegionData, building: RegionEnvironmentConfig['buildings'][number]): void {
    if ((building.y ?? 0) > 1.5 || building.model.includes('Roof') || building.model.includes('Floor')) {
      return
    }

    const scale = building.scale ?? 1
    const baseRadius = building.model.includes('Door') || building.model.includes('Wall') || building.model.includes('Corner')
      ? 3.8
      : building.model.includes('Stair')
        ? 2.4
        : 2.8

    this.collisionBounds.push({
      label: building.id,
      position: new Vector3(
        building.x,
        this.sampleTerrainHeight(building.x, building.z, region.biome, region.id),
        building.z,
      ),
      radius: Math.max(1.4, baseRadius * scale),
    })
  }

  private spawnRegionAmbientEffects(region: RegionData): void {
    const envConfig = getRegionEnvironment(region.id)

    const hasNearbyFireProp = (x: number, z: number): boolean => (
      envConfig?.props.some((prop) => (
        prop.type === 'torch'
        && Vector3.DistanceSquared(new Vector3(prop.x, 0, prop.z), new Vector3(x, 0, z)) <= 55 * 55
      )) ?? false
    )

    for (const poi of region.pointsOfInterest) {
      const groundY = this.sampleTerrainHeight(poi.position.x, poi.position.y, region.biome, region.id)
      const position = new Vector3(poi.position.x, groundY, poi.position.y)

      if (poi.type === 'rift') {
        const radius = 8 + region.dangerLevel * 1.4
        this.environmentEffects.push(createRiftCorruptionEffect(this.scene, position, radius))
        this.environmentEffects.push(createRiftGroundSigil(this.scene, position, radius * 1.25))
        continue
      }

      if (poi.type === 'camp' && !hasNearbyFireProp(poi.position.x, poi.position.y)) {
        this.environmentEffects.push(createCampfireEffect(this.scene, position.add(new Vector3(0, 0.2, 0))))
      }

      if (region.biome === 'warfront' && (poi.type === 'fort' || poi.type === 'camp' || poi.type === 'road')) {
        this.environmentEffects.push(createWarScorchField(this.scene, position, 24, 7))
      }
    }
  }
}
