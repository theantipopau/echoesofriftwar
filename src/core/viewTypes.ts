/** Plain data the core hands to a UI. Nothing here may depend on a renderer. */

export interface DialogueViewState {
  npcId?: string
  name: string
  role?: string
  text: string
  options: Array<{ id: string; text: string }>
  portraitKey?: string
}

export interface QuestViewState {
  id: string
  title: string
  description?: string
  rewards?: string[]
  complete: boolean
  objectives: Array<{
    id: string
    description: string
    type?: 'visit' | 'kill' | 'talk' | 'collect'
    targetId?: string
    /** False while an earlier objective stands in its way. */
    open?: boolean
    current: number
    target: number
    complete: boolean
  }>
}

export interface RegionProgressViewState {
  currentRegion: {
    id: string
    name: string
    description: string
    dangerLevel: number
    recommendedLevel?: number
  } | null
  routes: Array<{
    id: string
    name: string
    description: string
    unlocked: boolean
    playable?: boolean
    dangerLevel: number
    recommendedLevel?: number
  }>
}
