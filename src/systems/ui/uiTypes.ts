export type { DialogueViewState, QuestViewState, RegionProgressViewState } from '../../core/viewTypes'
export interface InventoryViewItem {
  id: string
  name: string
  type: string
  rarity: string
  description: string
  stats: Record<string, number | undefined>
}

export interface InventoryViewState {
  items: InventoryViewItem[]
  equipment: Array<{ slot: string; item: InventoryViewItem | null }>
  stats: {
    attack: number
    defense: number
    maxHealth: number
    maxMana: number
    speed: number
  }
}

export interface NavigationPoiState {
  id: string
  name: string
  type: string
  x: number
  z: number
  distance: number
  discovered: boolean
  routeLabel?: string
}

export interface NavigationEnemyState {
  id: string
  name: string
  x: number
  z: number
  distance: number
  elite: boolean
}

export interface NavigationViewState {
  regionName: string
  mode: 'region' | 'dungeon'
  player: {
    x: number
    z: number
    facingX: number
    facingZ: number
  }
  scanRadius: number
  nearestPoi: NavigationPoiState | null
  pois: NavigationPoiState[]
  enemies: NavigationEnemyState[]
}

export interface InteractionPromptViewState {
  visible: boolean
  action?: string
  label?: string
  detail?: string
}

export interface TutorialStepViewState {
  id: string
  label: string
  complete: boolean
  active: boolean
}

export interface TutorialViewState {
  visible: boolean
  title: string
  steps: TutorialStepViewState[]
}

export interface WorldMapRegionState {
  id: string
  name: string
  description: string
  biome: string
  dangerLevel: number
  recommendedLevel?: number
  unlocked: boolean
  current: boolean
  playable: boolean
  x: number
  y: number
  routes: string[]
}

export interface WorldMapViewState {
  currentRegionId: string
  regions: WorldMapRegionState[]
}
