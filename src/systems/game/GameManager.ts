import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { SkyMaterial } from '@babylonjs/materials/sky'
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer'
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline'
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh'
import { applyRegionAtmosphere, getRegionAtmosphere } from '../visual/RegionAtmosphere'
import { createWarAshEffect, createDustEffect, type RiftParticleHandle } from '../visual/RiftParticleEffects'
import { RegionalSoundscape } from '../visual/RegionalSoundscape'
import WorldManager from '../world/WorldManager'
import ItemManager from '../../core/content/ItemManager'
import NPCManager from '../../core/content/NPCManager'
import EnemyManager from '../../core/content/EnemyManager'
import RegionManager from '../../core/content/RegionManager'
import QuestManager from '../../core/content/QuestManager'
import DungeonContentManager from '../../core/content/DungeonContentManager'
import { UIManager } from '../ui/UIManager'
import { EventBus } from '../../core/events'
import { QuestJournal } from '../../core/QuestJournal'
import { RegionProgression } from '../../core/RegionProgression'
import SaveManager from '../../core/SaveManager'
import type { InventoryViewState } from '../ui/uiTypes'
import type { WorldMapViewState } from '../ui/uiTypes'
import type { ItemData, ItemStats } from '../../data/types'
import { assetPath } from '../../utils/assetPaths'

export interface GameConfig {
  engine: Engine
  canvas: HTMLCanvasElement
  worldSize: number
  tileSize: number
  heightmapScale: number
}

export default class GameManager {
  private scene: Scene
  private engine: Engine
  private config: GameConfig
  private worldManager: WorldManager
  private uiManager: UIManager
  private readonly events = new EventBus()
  private questJournal: QuestJournal
  private regionProgression: RegionProgression
  private saveManager: SaveManager
  private shadowGenerator: ShadowGenerator | null = null
  private sunLight: DirectionalLight | null = null
  private ambientLight: HemisphericLight | null = null
  private skyMaterial: SkyMaterial | null = null
  private skyOverlayMaterial: StandardMaterial | null = null
  private skyOverlayTexturePath: string | null = null
  /** Cache of per-biome sky overlay textures, so region revisits reuse them instead of reloading. */
  private skyOverlayTextureCache = new Map<string, Texture>()
  private glowLayer: GlowLayer | null = null
  private renderingPipeline: DefaultRenderingPipeline | null = null
  private ambientEffects: RiftParticleHandle[] = []
  private regionalSoundscape: RegionalSoundscape
  private lastShadowCasterRefreshMs = 0
  private suppressPersistence = false

  // Content managers
  private itemManager: ItemManager
  private npcManager: NPCManager
  private enemyManager: EnemyManager
  private regionManager: RegionManager
  private questManager: QuestManager
  private dungeonContentManager: DungeonContentManager

  constructor(config: GameConfig) {
    this.config = config
    this.engine = config.engine
    this.scene = new Scene(this.engine)
    this.scene.collisionsEnabled = true
    this.scene.clearColor.set(0.025, 0.035, 0.055, 1)

    // Initialize UI
    this.uiManager = new UIManager()

    // Initialize content managers
    this.itemManager = new ItemManager()
    this.npcManager = new NPCManager()
    this.enemyManager = new EnemyManager()
    this.regionManager = new RegionManager()
    this.questManager = new QuestManager()
    this.dungeonContentManager = new DungeonContentManager()
    this.questJournal = new QuestJournal(this.questManager, this.itemManager, this.events)
    this.regionProgression = new RegionProgression(this.regionManager, this.events)
    this.saveManager = new SaveManager()
    this.regionalSoundscape = new RegionalSoundscape()

    this.uiManager.setInventoryHandlers({
      onEquip: (itemId) => {
        const player = this.worldManager.getPlayer()
        if (!player) {
          return
        }
        this.uiManager.showNotification(player.state.equipFromInventory(itemId), 'info')
      },
      onConsume: (itemId) => {
        const player = this.worldManager.getPlayer()
        if (!player) {
          return
        }
        this.uiManager.showNotification(player.state.consumeItem(itemId), 'success')
      },
      onUnequip: (slot) => {
        const player = this.worldManager.getPlayer()
        if (!player) {
          return
        }
        this.uiManager.showNotification(player.state.unequipToInventory(slot), 'info')
      },
    })

    // Initialize world manager
    this.worldManager = new WorldManager(this.scene, config, {
      enemyManager: this.enemyManager,
      itemManager: this.itemManager,
      npcManager: this.npcManager,
      questJournal: this.questJournal,
      regionProgression: this.regionProgression,
      dungeonContentManager: this.dungeonContentManager,
      uiManager: this.uiManager,
      events: this.events,
      onTravelToRegion: (regionId: string) => this.travelToRegion(regionId),
      onSaveRequested: (reason, source) => {
        this.saveGame(reason, source)
      },
    })

    this.setupScene()
    // Wheel-zoom and drag-orbit. The controller owns the camera, so it owns the
    // gestures; GameManager only supplies the canvas because that is the one
    // thing it has and the controller does not.
    this.worldManager.getCameraController().attachControls(this.config.canvas)
    // The UIManager exists before the InputManager does, so the panels get the
    // keyboard handed to them here rather than through the constructor.
    this.uiManager.setInputManager(this.worldManager.getInputManager())
    this.setupPersistenceShortcuts()
  }

  private setupScene(): void {
    // Lighting
    const ambientLight = new HemisphericLight('ambientLight', new Vector3(0.5, 1, 0.5), this.scene)
    ambientLight.intensity = 0.56
    this.ambientLight = ambientLight

    const sunLight = new DirectionalLight('sunLight', new Vector3(-0.45, -1, -0.15), this.scene)
    sunLight.position = new Vector3(420, 650, 280)
    sunLight.intensity = 1.28
    this.sunLight = sunLight

    this.shadowGenerator = new ShadowGenerator(1024, sunLight)
    this.shadowGenerator.usePoissonSampling = true
    this.shadowGenerator.bias = 0.0008
    this.shadowGenerator.normalBias = 0.02
    this.shadowGenerator.darkness = 0.35
    this.shadowGenerator.transparencyShadow = true

    // High quality procedural sky and atmospheric fog
    const skybox = CreateBox('skybox', { size: 5000 }, this.scene)
    const skyboxMaterial = new SkyMaterial('skyboxMaterial', this.scene)
    skyboxMaterial.backFaceCulling = false
    skyboxMaterial.luminance = 0.7
    skyboxMaterial.turbidity = 9
    skyboxMaterial.rayleigh = 2.1
    skyboxMaterial.mieCoefficient = 0.006
    skyboxMaterial.mieDirectionalG = 0.93
    skyboxMaterial.inclination = 0.46
    skyboxMaterial.azimuth = 0.27
    skybox.material = skyboxMaterial
    this.skyMaterial = skyboxMaterial

    const skyOverlay = CreatePlane('skyOverlay', { width: 3600, height: 3600 }, this.scene)
    skyOverlay.position = new Vector3(0, 780, 0)
    skyOverlay.rotation.x = Math.PI / 2
    skyOverlay.isPickable = false
    const skyOverlayMaterial = new StandardMaterial('skyOverlayMaterial', this.scene)
    skyOverlayMaterial.backFaceCulling = false
    skyOverlayMaterial.disableLighting = true
    skyOverlayMaterial.alpha = 0.22
    skyOverlayMaterial.emissiveColor = new Color3(0.24, 0.24, 0.26)
    skyOverlay.material = skyOverlayMaterial
    this.skyOverlayMaterial = skyOverlayMaterial

    this.scene.fogMode = Scene.FOGMODE_EXP2
    this.scene.fogDensity = 0.00075
    this.scene.fogColor = new Color3(0.12, 0.15, 0.22)

    // Color grading — cool, desaturated rift atmosphere (no external LUT file needed)
    const imgProc = this.scene.imageProcessingConfiguration
    imgProc.isEnabled = true
    imgProc.contrast = 1.35
    imgProc.exposure = 0.82
    imgProc.colorCurvesEnabled = true
    const curves = new ColorCurves()
    curves.globalSaturation = 65        // slightly desaturated / gritty
    curves.highlightsHue = 215          // cool blue-purple highlights
    curves.shadowsHue = 220             // blue-purple shadows
    curves.shadowsDensity = 0.4
    imgProc.colorCurves = curves

    const glow = new GlowLayer('riftGlow', this.scene, {
      mainTextureFixedSize: 1024,
      blurKernelSize: 48,
    })
    glow.intensity = 0.32
    this.glowLayer = glow

    const pipeline = new DefaultRenderingPipeline('riftPipeline', true, this.scene)
    pipeline.samples = 4
    pipeline.fxaaEnabled = true
    pipeline.bloomEnabled = true
    pipeline.bloomThreshold = 0.56
    pipeline.bloomWeight = 0.18
    pipeline.bloomKernel = 48
    pipeline.imageProcessingEnabled = true
    pipeline.chromaticAberrationEnabled = true
    pipeline.chromaticAberration.aberrationAmount = 4
    pipeline.chromaticAberration.radialIntensity = 0.24
    pipeline.grainEnabled = true
    pipeline.grain.intensity = 4.5
    pipeline.grain.animated = true
    this.renderingPipeline = pipeline
  }

  async start(mode: 'continue' | 'new' = 'new'): Promise<void> {
    // Load all content data
    await Promise.all([
      this.itemManager.load(),
      this.npcManager.load(),
      this.enemyManager.load(),
      this.regionManager.load(),
      this.questManager.load(),
      this.dungeonContentManager.load()
    ])

    console.log('✅ Game initialized with Babylon.js')
    console.log('📦 Items loaded:', this.itemManager.getItems().length)
    console.log('🧙 NPCs loaded:', this.npcManager.getNPCs().length)
    console.log('👹 Enemies loaded:', this.enemyManager.getEnemies().length)
    console.log('🗺️  Regions loaded:', this.regionManager.getRegions().length)
    console.log('🕳️  Dungeons loaded:', this.dungeonContentManager.getDungeons().length)

    this.regionProgression.initialize('crydee')

    if (mode === 'continue') {
      const restored = await this.loadGameFromDisk('startup')
      if (!restored) {
        this.saveManager.clear()
        await this.initializeNewGame()
      }
    } else {
      this.saveManager.clear()
      await this.initializeNewGame()
    }

    this.uiManager.updateRegionProgress(this.regionProgression.getViewState())
  }

  public update(): void {
    // Game logic updates
    this.worldManager.update()
    this.refreshShadowCasters()

    // Update UI with player stats
    const player = this.worldManager.getPlayer()
    if (player) {
      this.uiManager.updateHealth(player.state.getHealth(), player.state.getMaxHealth())
      this.uiManager.updateMana(player.state.getMana(), player.state.getMaxMana())
      this.uiManager.updateLevel(player.state.getLevel(), player.state.getExperience())
      this.uiManager.updateInventoryState(this.buildInventoryState(player))
    }

    this.uiManager.updateQuestTracker(this.questJournal.getViewState())
    this.uiManager.updateRegionProgress(this.regionProgression.getViewState())
    const navigationState = this.worldManager.getNavigationState()
    if (navigationState) {
      this.uiManager.updateNavigationState(navigationState)
    }
    this.uiManager.updateWorldMapState(this.buildWorldMapState())
  }

  public getScene(): Scene {
    return this.scene
  }

  public getEngine(): Engine {
    return this.engine
  }

  public getConfig(): GameConfig {
    return this.config
  }

  // Accessor methods for managers
  public getItemManager(): ItemManager {
    return this.itemManager
  }

  public getNPCManager(): NPCManager {
    return this.npcManager
  }

  public getEnemyManager(): EnemyManager {
    return this.enemyManager
  }

  public getRegionManager(): RegionManager {
    return this.regionManager
  }

  public getQuestManager(): QuestManager {
    return this.questManager
  }

  public getWorldManager(): WorldManager {
    return this.worldManager
  }

  public getUIManager(): UIManager {
    return this.uiManager
  }

  private refreshShadowCasters(): void {
    if (!this.shadowGenerator) {
      return
    }

    const now = performance.now()
    if (now - this.lastShadowCasterRefreshMs < 1000) {
      return
    }
    this.lastShadowCasterRefreshMs = now

    const shadowMeshes: AbstractMesh[] = this.worldManager.getShadowCasterMeshes(70)
    const shadowMap = this.shadowGenerator.getShadowMap()
    if (!shadowMap) {
      return
    }

    shadowMap.renderList = []
    shadowMeshes.forEach((mesh) => {
      this.shadowGenerator?.addShadowCaster(mesh, true)
    })
  }

  private async travelToRegion(regionId: string): Promise<boolean> {
    if (!this.regionProgression.isRegionUnlocked(regionId)) {
      const message = this.regionProgression.getUnlockHint(regionId)
      this.uiManager.showNotification(message, 'warning')
      return false
    }

    const region = this.regionManager.getRegionById(regionId)
    if (!region) {
      this.uiManager.showNotification(`Region not found: ${regionId}`, 'error')
      return false
    }

    if (region.playable === false) {
      this.uiManager.showNotification(`Route to ${region.name} secured. The forward sector is charted and ready for the next expansion.`, 'success')
      this.uiManager.updateRegionProgress(this.regionProgression.getViewState())
      return true
    }

    await this.worldManager.generateWorld(region)
    this.regionProgression.setCurrentRegion(region.id)
    this.uiManager.updateRegionProgress(this.regionProgression.getViewState())
    this.applyRegionAtmosphereEffects(region.id, region.biome)
    this.regionalSoundscape.applyRegion(region)
    this.saveGame('checkpoint', `region-transition:${region.id}`)
    return true
  }

  private applyRegionAtmosphereEffects(regionId: string, biome?: string): void {
    if (!this.scene || !this.ambientLight || !this.sunLight) return

    // Dispose previous ambient particle effects
    for (const handle of this.ambientEffects) handle.dispose()
    this.ambientEffects = []

    // Apply per-region atmosphere (lighting, fog, color grading)
    const atmosphere = getRegionAtmosphere(regionId)
    if (!atmosphere) return
    applyRegionAtmosphere(this.scene, atmosphere)

    // Update light colours and intensities
    const { ambientColor, sunColor, sunIntensity, sunDirection } = atmosphere
    this.ambientLight.diffuse.set(ambientColor.r, ambientColor.g, ambientColor.b)
    this.ambientLight.intensity = atmosphere.ambientIntensity ?? 0.56

    this.sunLight.diffuse.set(sunColor.r, sunColor.g, sunColor.b)
    this.sunLight.intensity = sunIntensity
    this.sunLight.direction.set(sunDirection.x, sunDirection.y, sunDirection.z)

    // Sky material tweaks based on rift influence / haze
    if (this.skyMaterial) {
      const haze = atmosphere.hazeFactor
      const rift = atmosphere.riftInfluence
      this.skyMaterial.luminance = 0.7 - rift * 0.3
      this.skyMaterial.turbidity = 9 + haze * 12
      this.skyMaterial.rayleigh = 2.1 - rift * 1.0
      this.skyMaterial.inclination = 0.46 + haze * 0.08
      this.skyMaterial.mieCoefficient = 0.006 + haze * 0.004 + rift * 0.003
      this.skyMaterial.mieDirectionalG = 0.9 + haze * 0.06
      this.skyMaterial.azimuth = 0.25 + atmosphere.hueShift * 0.08
    }

    this.updateSkyOverlay(regionId, biome, atmosphere.hazeFactor, atmosphere.riftInfluence)

    if (this.glowLayer) {
      this.glowLayer.intensity = 0.22 + atmosphere.riftInfluence * 0.22
    }

    if (this.renderingPipeline) {
      this.renderingPipeline.bloomWeight = 0.13 + atmosphere.riftInfluence * 0.13
      this.renderingPipeline.chromaticAberration.aberrationAmount = 2 + atmosphere.riftInfluence * 5
    }

    // Spawn ambient particle effects per biome
    const centre = new Vector3(0, 0, 0)
    if (biome === 'warfront') {
      this.ambientEffects.push(createWarAshEffect(this.scene, centre, 120))
      this.ambientEffects.push(createDustEffect(this.scene, centre, 120))
    }
  }

  private updateSkyOverlay(regionId: string, biome: string | undefined, hazeFactor: number, riftInfluence: number): void {
    if (!this.skyOverlayMaterial) {
      return
    }

    const texturePathByBiome: Partial<Record<NonNullable<typeof biome>, string>> = {
      coast: 'art/sky-coast.png',
      forest: 'art/sky-forest.png',
      wilderness: 'art/sky-wilderness.png',
      warfront: 'art/sky-warfront.png',
    }

    const texturePath = regionId === 'culvert_breach' ? null : (biome ? texturePathByBiome[biome] ?? null : null)
    if (!texturePath) {
      this.skyOverlayMaterial.alpha = 0
      this.skyOverlayTexturePath = null
      this.skyOverlayMaterial.diffuseTexture = null
      this.skyOverlayMaterial.opacityTexture = null
      return
    }

    if (this.skyOverlayTexturePath !== texturePath) {
      let texture = this.skyOverlayTextureCache.get(texturePath)
      if (!texture) {
        texture = new Texture(assetPath(texturePath), this.scene)
        texture.hasAlpha = true
        texture.anisotropicFilteringLevel = 4
        this.skyOverlayTextureCache.set(texturePath, texture)
      }
      this.skyOverlayMaterial.diffuseTexture = texture
      this.skyOverlayMaterial.opacityTexture = texture
      this.skyOverlayMaterial.useAlphaFromDiffuseTexture = true
      this.skyOverlayTexturePath = texturePath
    }

    this.skyOverlayMaterial.alpha = 0.14 + hazeFactor * 0.12 + riftInfluence * 0.08
    this.skyOverlayMaterial.emissiveColor = Color3.Lerp(new Color3(0.2, 0.22, 0.24), new Color3(0.34, 0.18, 0.38), riftInfluence)
  }

  private setupPersistenceShortcuts(): void {
    window.addEventListener('keydown', (event) => {
      if (event.key === 'F5') {
        event.preventDefault()
        this.saveGame('manual')
      }

      if (event.key === 'F9') {
        event.preventDefault()
        void this.loadGameFromDisk('manual')
      }
    })
  }

  private async initializeNewGame(): Promise<void> {
    if (!(await this.travelToRegion('crydee'))) {
      console.warn('⚠️  Start region not found, using first available region')
      const regions = this.regionManager.getRegions()
      if (regions.length > 0) {
        await this.travelToRegion(regions[0].id)
      }
    }

    const player = this.worldManager.getPlayer()
    if (!player) {
      return
    }

    const starterItems = ['bronze_sword', 'leather_armor', 'healing_potion']
    starterItems.forEach((itemId) => {
      const item = this.itemManager.getItem(itemId)
      if (item) {
        player.state.addToInventory(item)
      }
    })
    player.state.equipFromInventory('bronze_sword')
    player.state.equipFromInventory('leather_armor')
    this.saveGame('checkpoint', 'new-game')
  }

  private saveGame(reason: 'manual' | 'auto' | 'checkpoint', source: string = 'unspecified'): boolean {
    if (this.suppressPersistence) {
      return false
    }

    const player = this.worldManager.getPlayer()
    if (!player) {
      return false
    }

    const summary = this.saveManager.save({
      currentRegionId: this.regionProgression.getCurrentRegionId(),
      player: player.getSnapshot(),
      questJournal: this.questJournal.getSnapshot(),
      regionProgression: this.regionProgression.getSnapshot(),
      world: this.worldManager.getRuntimeSnapshot(),
    })
    const saved = Boolean(summary)

    if (reason === 'manual') {
      this.uiManager.showNotification(saved ? 'Game saved.' : 'Save failed.', saved ? 'success' : 'error')
    } else if (saved && (reason === 'auto' || reason === 'checkpoint')) {
      const message = reason === 'checkpoint' ? 'Checkpoint saved.' : 'Game saved.'
      this.uiManager.showNotification(message, 'success')
    }

    if (!saved) {
      console.warn(`Save failed for ${source}`)
    }

    return saved
  }

  private async loadGameFromDisk(trigger: 'startup' | 'manual'): Promise<boolean> {
    const result = this.saveManager.load()
    if (result.status !== 'ok') {
      if (trigger === 'manual') {
        const message = result.status === 'missing'
          ? 'No save slot found.'
          : result.status === 'version-mismatch'
            ? 'Save version mismatch. Starting fresh is recommended.'
            : 'Save data is corrupt.'
        this.uiManager.showNotification(message, 'warning')
      }
      return false
    }

    const { snapshot } = result
    this.suppressPersistence = true

    try {
      this.questJournal.restoreFromSnapshot(snapshot.questJournal)
      this.regionProgression.restoreFromSnapshot(snapshot.regionProgression)

      const fallbackRegionId = this.regionManager.getRegions()[0]?.id ?? 'crydee'
      const targetRegionId = snapshot.currentRegionId || this.regionProgression.getCurrentRegionId() || fallbackRegionId

      if (!(await this.travelToRegion(targetRegionId))) {
        if (!(await this.travelToRegion(fallbackRegionId))) {
          return false
        }
      }

      const restoredWorld = await this.worldManager.restoreRuntimeSnapshot(snapshot.world)
      if (!restoredWorld) {
        this.uiManager.showNotification('Dungeon state could not be restored; returning to the regional checkpoint.', 'warning')
      }

      const player = this.worldManager.getPlayer()
      if (!player) {
        return false
      }

      player.restoreFromSnapshot(snapshot.player, (itemId) => this.itemManager.getItem(itemId))
      if (trigger === 'manual') {
        this.uiManager.showNotification('Save loaded.', 'success')
      }
      return true
    } finally {
      this.suppressPersistence = false
    }
  }

  private buildInventoryState(player: import('../../entities/Player3D').Player3D): InventoryViewState {
    return {
      items: player.state.getInventory().map((item) => ({
        id: item.id,
        name: item.name,
        type: item.type,
        rarity: item.rarity,
        description: item.description,
        stats: this.normalizeStats(item.stats),
      })),
      equipment: ['weapon', 'chest', 'accessory'].map((slot) => {
        const item = player.state.getEquipment()[slot as keyof ReturnType<typeof player.state.getEquipment>] ?? null
        return {
          slot,
          item: item ? this.mapInventoryItem(item) : null,
        }
      }),
      stats: player.state.getDerivedStats(),
    }
  }

  private buildWorldMapState(): WorldMapViewState {
    const layout: Record<string, { x: number; y: number }> = {
      crydee: { x: 18, y: 56 },
      forest_outskirts: { x: 38, y: 38 },
      warfront_approach: { x: 58, y: 55 },
      outer_roads_to_krondor: { x: 80, y: 38 },
    }

    const currentRegionId = this.regionProgression.getCurrentRegionId()
    return {
      currentRegionId,
      regions: this.regionManager.getRegions().map((region, index) => {
        const point = layout[region.id] ?? {
          x: 18 + (index % 4) * 20,
          y: 24 + Math.floor(index / 4) * 22,
        }

        return {
          id: region.id,
          name: region.name,
          description: region.description,
          biome: region.biome,
          dangerLevel: region.dangerLevel,
          recommendedLevel: region.recommendedLevel,
          unlocked: this.regionProgression.isRegionUnlocked(region.id),
          current: region.id === currentRegionId,
          playable: region.playable ?? true,
          x: point.x,
          y: point.y,
          routes: region.connectedRegionIds,
        }
      }),
    }
  }

  private mapInventoryItem(item: ItemData) {
    return {
      id: item.id,
      name: item.name,
      type: item.type,
      rarity: item.rarity,
      description: item.description,
      stats: this.normalizeStats(item.stats),
    }
  }

  private normalizeStats(stats: ItemStats): Record<string, number | undefined> {
    return {
      attack: stats.attack,
      defense: stats.defense,
      maxHealth: stats.maxHealth,
      maxMana: stats.maxMana,
      crit: stats.crit,
      speed: stats.speed,
    }
  }
}
