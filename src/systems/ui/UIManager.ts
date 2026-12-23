import type { DialogueViewState, InteractionPromptViewState, InventoryViewState, NavigationViewState, QuestViewState, RegionProgressViewState, TutorialViewState, WorldMapViewState } from './uiTypes'
import type { InventoryPanelHandlers } from './panels/renderInventoryPanel'
import { assetPath } from '../../utils/assetPaths'
import type { InputManager } from '../input/InputManager'
import { createUiIcon, poiIcon } from './uiIcons'

type NotificationType = 'info' | 'warning' | 'error' | 'success'

export class UIManager {
  private readonly baseAssetPath = assetPath('')
  private container: HTMLDivElement
  private hud: HTMLDivElement
  private tutorialShell: HTMLDivElement
  private questTracker: HTMLDivElement
  private navigationShell: HTMLDivElement
  private overlayMount: HTMLDivElement
  private interactionPrompt: HTMLDivElement
  private inventoryMount: HTMLDivElement
  private dialogueMount: HTMLDivElement
  private worldMapMount: HTMLDivElement
  private questState: QuestViewState[] = []
  private regionState: RegionProgressViewState | null = null
  private navigationState: NavigationViewState | null = null
  private worldMapState: WorldMapViewState | null = null
  private lastNavigationRenderMs = 0
  private healthBarFill: HTMLElement | null = null
  private manaBarFill: HTMLElement | null = null
  private inventoryState: InventoryViewState | null = null
  private inventoryHandlers: InventoryPanelHandlers | null = null
  private inventoryOpen = false
  private worldMapOpen = false
  private dialogueOpen = false
  private input: InputManager | null = null
  private inputSuspended = false
  private inventoryRendererPromise: Promise<typeof import('./panels/renderInventoryPanel')> | null = null
  private dialogueRendererPromise: Promise<typeof import('./panels/renderDialoguePanel')> | null = null

  constructor() {
    this.container = document.createElement('div')
    this.container.id = 'ui-container'
    this.container.className = 'ui-root'
    this.hud = document.createElement('div')
    this.hud.className = 'hud-shell'
    this.tutorialShell = document.createElement('div')
    this.tutorialShell.className = 'tutorial-shell hidden'
    this.questTracker = document.createElement('div')
    this.questTracker.className = 'quest-shell'
    this.navigationShell = document.createElement('div')
    this.navigationShell.className = 'navigation-shell'
    this.overlayMount = document.createElement('div')
    this.overlayMount.className = 'overlay-mount'
    this.interactionPrompt = document.createElement('div')
    this.interactionPrompt.className = 'interaction-prompt hidden'
    this.inventoryMount = document.createElement('div')
    this.inventoryMount.className = 'modal-mount hidden'
    this.dialogueMount = document.createElement('div')
    this.dialogueMount.className = 'modal-mount hidden'
    this.worldMapMount = document.createElement('div')
    this.worldMapMount.className = 'modal-mount hidden'

    this.injectStyles()
    this.container.append(this.hud, this.tutorialShell, this.questTracker, this.navigationShell, this.interactionPrompt, this.overlayMount, this.inventoryMount, this.dialogueMount, this.worldMapMount)
    document.body.appendChild(this.container)
    this.createHUD()
    this.renderQuestShell()
    this.renderNavigationShell()
  }

  public setInventoryHandlers(handlers: InventoryPanelHandlers): void {
    this.inventoryHandlers = handlers
  }

  /**
   * The UIManager is constructed before WorldManager owns the InputManager, so
   * it is handed in afterwards. Modal panels take the keyboard away from the
   * world while they are up; see syncInputFocus.
   */
  public setInputManager(input: InputManager): void {
    this.input = input
    this.syncInputFocus()
  }

  /**
   * One place decides whether the world gets the keyboard.
   *
   * Any modal up means the player should not be walking around behind it, and
   * a key held at the moment the panel opened must not carry on. Suspending
   * clears the held keys and stops the listeners recording, which is also why
   * resuming cannot race a key that was down the whole time back on.
   */
  private syncInputFocus(): void {
    const modalOpen = this.inventoryOpen || this.worldMapOpen || this.dialogueOpen
    if (modalOpen === this.inputSuspended) {
      return
    }
    this.inputSuspended = modalOpen
    this.input?.setSuspended(modalOpen)
  }

  public updateInventoryState(state: InventoryViewState): void {
    this.inventoryState = state
    if (this.inventoryOpen) {
      void this.renderInventory()
    }
  }

  public async toggleInventory(): Promise<void> {
    this.inventoryOpen = !this.inventoryOpen
    this.inventoryMount.classList.toggle('hidden', !this.inventoryOpen)
    this.syncInputFocus()
    if (this.inventoryOpen) {
      await this.renderInventory()
    }
  }

  public updateQuestTracker(quests: QuestViewState[]): void {
    this.questState = quests
    this.renderQuestShell()
  }

  public updateRegionProgress(state: RegionProgressViewState): void {
    this.regionState = state
    this.renderQuestShell()
  }

  public toggleWorldMap(): void {
    this.worldMapOpen = !this.worldMapOpen
    this.worldMapMount.classList.toggle('hidden', !this.worldMapOpen)
    this.syncInputFocus()
    if (this.worldMapOpen) {
      this.renderWorldMap()
    }
  }

  public updateNavigationState(state: NavigationViewState): void {
    this.navigationState = state
    const now = performance.now()
    if (now - this.lastNavigationRenderMs < 180) {
      return
    }
    this.lastNavigationRenderMs = now
    this.renderNavigationShell()
  }

  public updateInteractionPrompt(state: InteractionPromptViewState): void {
    this.interactionPrompt.classList.toggle('hidden', !state.visible)
    if (!state.visible) {
      this.interactionPrompt.innerHTML = ''
      return
    }

    this.interactionPrompt.innerHTML = `
      <span class="interaction-key">${state.action ?? 'E'}</span>
      <span class="interaction-copy">
        <strong>${state.label ?? 'Interact'}</strong>
        ${state.detail ? `<small>${state.detail}</small>` : ''}
      </span>
    `
  }

  public updateTutorial(state: TutorialViewState): void {
    this.tutorialShell.classList.toggle('hidden', !state.visible)
    if (!state.visible) {
      this.tutorialShell.innerHTML = ''
      return
    }

    this.tutorialShell.innerHTML = `
      <div class="panel-title panel-title--compact">${state.title}</div>
      <div class="tutorial-steps">
        ${state.steps.map((step) => `
          <div class="tutorial-step ${step.complete ? 'complete' : ''} ${step.active ? 'active' : ''}">
            <span>${step.complete ? '✓' : step.active ? '›' : '•'}</span>
            <strong>${step.label}</strong>
          </div>
        `).join('')}
      </div>
    `
  }

  public updateWorldMapState(state: WorldMapViewState): void {
    this.worldMapState = state
    if (this.worldMapOpen) {
      this.renderWorldMap()
    }
  }

  private renderWorldMap(): void {
    const state = this.worldMapState
    if (!state) {
      this.worldMapMount.innerHTML = '<div class="worldmap-shell"><div class="panel-title">World Map</div><div class="quest-empty">Charting routes...</div></div>'
      return
    }

    const regionById = new Map(state.regions.map((region) => [region.id, region]))
    const routeLines: string[] = []
    state.regions.forEach((region) => {
      region.routes.forEach((targetId) => {
        const target = regionById.get(targetId)
        if (!target || region.id >= target.id) {
          return
        }

        const dx = target.x - region.x
        const dy = target.y - region.y
        const length = Math.hypot(dx, dy)
        const angle = Math.atan2(dy, dx)
        const locked = !region.unlocked || !target.unlocked
        routeLines.push(`<span class="worldmap-route ${locked ? 'worldmap-route--locked' : ''}" style="left:${region.x}%; top:${region.y}%; width:${length}%; transform: rotate(${angle}rad);"></span>`)
      })
    })

    this.worldMapMount.innerHTML = `
      <div class="worldmap-shell">
        <div class="worldmap-header">
          <div>
            <div class="panel-title">World Map</div>
            <div class="worldmap-subtitle">Routes, danger, and secured frontiers</div>
          </div>
          <button type="button" class="dialogue-close worldmap-close">Close</button>
        </div>
        <div class="worldmap-canvas">
          ${routeLines.join('')}
          ${state.regions.map((region) => `
            <button
              type="button"
              class="worldmap-node worldmap-node--${region.biome} ${region.unlocked ? 'worldmap-node--open' : 'worldmap-node--locked'} ${region.current ? 'worldmap-node--current' : ''}"
              style="left:${region.x}%; top:${region.y}%;"
              title="${region.description}"
            >
              <span class="worldmap-node__name">${region.name}</span>
              <span class="worldmap-node__meta">${region.unlocked ? `Danger ${region.dangerLevel}` : 'Locked'}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `

    this.worldMapMount.querySelector('.worldmap-close')?.addEventListener('click', () => this.toggleWorldMap())
  }

  private renderNavigationShell(): void {
    const state = this.navigationState
    if (!state) {
      this.navigationShell.innerHTML = `
        <div class="panel-title panel-title--compact">Field Map</div>
        <div class="nav-map nav-map--empty">Locating...</div>
      `
      return
    }

    const radius = state.scanRadius
    const toPercent = (value: number): number => Math.max(6, Math.min(94, 50 + (value / radius) * 44))
    const visiblePois = state.pois.filter((poi) => poi.distance <= radius)
    const visibleEnemies = state.enemies.filter((enemy) => enemy.distance <= radius)
    const routePois = state.pois.filter((poi) => poi.routeLabel)
    const nearest = state.nearestPoi
    const facingAngle = Math.atan2(state.player.facingX, state.player.facingZ)

    this.navigationShell.innerHTML = `
      <div class="panel-title panel-title--compact">Field Map</div>
      <div class="nav-map" aria-label="Nearby field map">
        <span class="nav-player" style="left: 50%; top: 50%; transform: translate(-50%, -50%) rotate(${facingAngle}rad);"></span>
        ${visiblePois.map((poi) => `
          <span
            class="nav-dot nav-dot--${poi.type} ${poi.discovered ? 'nav-dot--known' : ''} ${poi.routeLabel ? 'nav-dot--route' : ''}"
            title="${poi.name}"
            data-poi-icon="${poi.type}"
            style="left: ${toPercent(poi.x - state.player.x)}%; top: ${toPercent(poi.z - state.player.z)}%;"
          ></span>
        `).join('')}
        ${visibleEnemies.map((enemy) => `
          <span
            class="nav-enemy ${enemy.elite ? 'nav-enemy--elite' : ''}"
            title="${enemy.name}"
            data-enemy-icon="${enemy.elite ? 'elite' : 'hostile'}"
            style="left: ${toPercent(enemy.x - state.player.x)}%; top: ${toPercent(enemy.z - state.player.z)}%;"
          ></span>
        `).join('')}
      </div>
      <div class="nav-readout">
        <div><strong>${state.mode === 'dungeon' ? 'Dungeon' : state.regionName}</strong></div>
        <div>${nearest ? `${nearest.name} - ${Math.round(nearest.distance)}m` : 'No nearby landmarks'}</div>
        <div>${visibleEnemies.length} hostile${visibleEnemies.length === 1 ? '' : 's'} in range</div>
      </div>
      ${routePois.length > 0 ? `<div class="nav-routes">${routePois.map((poi) => `<span>${poi.routeLabel}</span>`).join('')}</div>` : ''}
    `

    // The coloured dot stays put underneath, so a marker whose icon will not
    // load degrades to exactly the map this game shipped with.
    this.navigationShell.querySelectorAll<HTMLElement>('[data-poi-icon]').forEach((dot) => {
      const key = poiIcon(dot.dataset.poiIcon ?? '')
      if (key) {
        dot.appendChild(createUiIcon(key, 'ui-icon--marker'))
      }
    })
    this.navigationShell.querySelectorAll<HTMLElement>('[data-enemy-icon]').forEach((dot) => {
      dot.appendChild(createUiIcon(dot.dataset.enemyIcon === 'elite' ? 'marker-elite' : 'marker-hostile', 'ui-icon--marker'))
    })
  }

  private renderQuestShell(): void {
    this.questTracker.innerHTML = `
      <div class="panel-title"><span class="panel-title__icon" data-quest-icon></span> Frontier Journal</div>
    `

    const questIconSlot = this.questTracker.querySelector('[data-quest-icon]')
    if (questIconSlot) {
      questIconSlot.appendChild(createUiIcon('quest-panel', 'ui-icon--panel'))
    }

    if (this.regionState?.currentRegion) {
      const regionCard = document.createElement('div')
      regionCard.className = 'region-card'
      regionCard.innerHTML = `
        <div class="region-card__eyebrow">Current Region</div>
        <div class="region-card__title">${this.regionState.currentRegion.name}</div>
        <div class="region-card__text">${this.regionState.currentRegion.description}</div>
        <div class="region-card__meta">Danger ${this.regionState.currentRegion.dangerLevel} / Recommended Level ${this.regionState.currentRegion.recommendedLevel ?? this.regionState.currentRegion.dangerLevel}</div>
      `
      this.questTracker.appendChild(regionCard)

      if (this.regionState.routes.length > 0) {
        const routesTitle = document.createElement('div')
        routesTitle.className = 'panel-title panel-title--spaced panel-title--small'
        routesTitle.textContent = 'Routes'
        this.questTracker.appendChild(routesTitle)

        this.regionState.routes.forEach((route) => {
          const routeCard = document.createElement('div')
          routeCard.className = `route-card ${route.unlocked ? 'route-card--open' : 'route-card--locked'}`
          const routeState = route.unlocked
            ? route.playable === false
              ? 'Route secured'
              : 'Route open'
            : 'Route sealed'
          routeCard.innerHTML = `
            <div class="route-card__title">${route.name}</div>
            <div class="route-card__text">${route.description}</div>
            <div class="route-card__meta">${routeState} / Danger ${route.dangerLevel} / Level ${route.recommendedLevel ?? route.dangerLevel}</div>
          `
          this.questTracker.appendChild(routeCard)
        })
      }
    }

    const questsTitle = document.createElement('div')
    questsTitle.className = 'panel-title panel-title--spaced panel-title--small'
    questsTitle.textContent = 'Active Quests'
    this.questTracker.appendChild(questsTitle)

    if (this.questState.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'quest-empty'
      empty.textContent = 'No active quests'
      this.questTracker.appendChild(empty)
      return
    }

    this.questState.forEach((quest) => {
      const card = document.createElement('div')
      card.className = 'quest-card'
      card.innerHTML = `<div class="quest-card__title">${quest.title}</div>`
      quest.objectives.forEach((objective) => {
        const line = document.createElement('div')
        line.className = `quest-card__objective ${objective.complete ? 'complete' : ''}`
        const marker = document.createElement('span')
        marker.className = 'quest-card__marker'
        marker.appendChild(createUiIcon(objective.complete ? 'objective-complete' : 'objective-pending'))
        const text = document.createElement('span')
        text.textContent = `${objective.description} (${objective.current}/${objective.target})`
        line.appendChild(marker)
        line.appendChild(text)
        card.appendChild(line)
      })
      this.questTracker.appendChild(card)
    })
  }

  public updateHealth(current: number, max: number): void {
    if (this.healthBarFill) {
      const percentage = Math.max(0, Math.min(100, (current / max) * 100))
      this.healthBarFill.style.width = `${percentage}%`
      this.healthBarFill.style.background = this.getHealthColor(percentage)
    }
    this.setText('health-text', `${Math.ceil(current)}/${max}`)
  }

  public updateMana(current: number, max: number): void {
    if (this.manaBarFill) {
      const percentage = Math.max(0, Math.min(100, (current / max) * 100))
      this.manaBarFill.style.width = `${percentage}%`
    }
    this.setText('mana-text', `${Math.ceil(current)}/${max}`)
  }

  public updateLevel(level: number, experience: number): void {
    this.setText('level-text', level.toString())
    this.setText('exp-text', experience.toString())
  }

  public updateCombatStatus(text: string): void {
    this.setText('combat-status-text', text)
  }

  public async showDialogue(dialogue: DialogueViewState, onSelect: (optionId: string) => void, onClose: () => void): Promise<void> {
    this.dialogueOpen = true
    this.syncInputFocus()
    this.dialogueMount.classList.remove('hidden')
    const renderer = await this.ensureDialogueRenderer()
    renderer.renderDialoguePanel(this.dialogueMount, dialogue, onSelect, onClose)
  }

  public hideDialogue(): void {
    this.dialogueOpen = false
    this.syncInputFocus()
    this.dialogueMount.classList.add('hidden')
    this.dialogueMount.innerHTML = ''
  }

  public showNotification(message: string, type: NotificationType = 'info'): void {
    const note = document.createElement('div')
    note.className = `toast toast--${type}`
    note.textContent = message
    this.overlayMount.appendChild(note)
    window.setTimeout(() => note.remove(), 2200)
  }

  public showFloatingText(text: string, x: number, y: number, type: NotificationType = 'info'): void {
    const popup = document.createElement('div')
    popup.className = `world-popup world-popup--${type}`
    popup.textContent = text
    popup.style.left = `${x}px`
    popup.style.top = `${y}px`
    this.overlayMount.appendChild(popup)
    window.setTimeout(() => popup.remove(), 900)
  }

  public destroy(): void {
    this.container.remove()
  }

  private async renderInventory(): Promise<void> {
    if (!this.inventoryState || !this.inventoryHandlers) {
      return
    }

    const renderer = await this.ensureInventoryRenderer()
    renderer.renderInventoryPanel(this.inventoryMount, this.inventoryState, this.inventoryHandlers)
  }

  private createHUD(): void {
    this.hud.innerHTML = `
      <div class="panel-title"><img class="panel-title__logo" src="${assetPath('squarelogo.PNG')}" alt="Echoes crest" /> Echoes of the Riftwar</div>
      <div class="hud-block">
        <div class="bar-label"><span>Health</span><span id="health-text">100/100</span></div>
        <div class="bar-track"><div id="health-fill" class="bar-fill bar-fill--health"></div></div>
      </div>
      <div class="hud-block">
        <div class="bar-label"><span>Mana</span><span id="mana-text">50/50</span></div>
        <div class="bar-track"><div id="mana-fill" class="bar-fill bar-fill--mana"></div></div>
      </div>
      <div class="hud-meta">
        <div>Level <strong id="level-text">1</strong></div>
        <div>EXP <strong id="exp-text">0</strong></div>
      </div>
      <div class="hud-status">Combat: <strong id="combat-status-text">Free target</strong></div>
      <div class="hud-next-step">
        <strong>First step</strong>
        Face a named character until the <span>E</span> prompt appears, then talk to begin.
      </div>
      <div class="hud-controls">WASD move / Q lock / V dodge / Space attack / E talk / I inventory / M map / F5 save / F9 load</div>
    `

    this.healthBarFill = this.hud.querySelector('#health-fill')
    this.manaBarFill = this.hud.querySelector('#mana-fill')
  }

  private ensureInventoryRenderer(): Promise<typeof import('./panels/renderInventoryPanel')> {
    if (!this.inventoryRendererPromise) {
      this.inventoryRendererPromise = import('./panels/renderInventoryPanel')
    }
    return this.inventoryRendererPromise
  }

  private ensureDialogueRenderer(): Promise<typeof import('./panels/renderDialoguePanel')> {
    if (!this.dialogueRendererPromise) {
      this.dialogueRendererPromise = import('./panels/renderDialoguePanel')
    }
    return this.dialogueRendererPromise
  }

  private setText(id: string, value: string): void {
    const node = document.getElementById(id)
    if (node) {
      node.textContent = value
    }
  }

  private getHealthColor(percentage: number): string {
    if (percentage > 50) {
      return 'linear-gradient(90deg, #3ac47d, #f0d264)'
    }
    if (percentage > 25) {
      return 'linear-gradient(90deg, #f0d264, #f08a5d)'
    }
    return 'linear-gradient(90deg, #f08a5d, #e84545)'
  }

  private injectStyles(): void {
    const style = document.createElement('style')
    style.textContent = `
      /* ============================================================
         Echoes of the Riftwar — Premium UI Theme
         Palette: deep onyx + amber/gold + blood-crimson + rift-violet
      ============================================================ */
      :root {
        --ui-bg:          rgba(6, 10, 18, 0.90);
        --ui-panel:       rgba(14, 20, 34, 0.95);
        --ui-panel-warm:  rgba(22, 14, 10, 0.95);
        --ui-border:      rgba(180, 148, 72, 0.42);
        --ui-border-dim:  rgba(180, 148, 72, 0.18);
        --ui-text:        #e8dfc8;
        --ui-text-bright: #f5edda;
        --ui-muted:       #9a8e76;
        --ui-gold:        #c9a84c;
        --ui-gold-bright: #f0d060;
        --ui-red:         #c43030;
        --ui-green:       #4aad6a;
        --ui-blue:        #4a80cc;
        --ui-rift:        #8840cc;
        --ui-shadow:      0 20px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(180,148,72,0.12);
        --ui-inner-glow:  inset 0 1px 0 rgba(255,220,120,0.12);
        --font-serif:     Georgia, 'Palatino Linotype', 'Book Antiqua', Palatino, serif;
      }

      /* ─── Root ──────────────────────────────────────────────── */
      .ui-root {
        position: absolute;
        inset: 0;
        pointer-events: none;
        font-family: var(--font-serif);
        color: var(--ui-text);
        font-size: 14px;
      }

      /* ─── Shared panel shell ─────────────────────────────────── */
      .hud-shell, .quest-shell, .navigation-shell {
        position: absolute;
        backdrop-filter: blur(14px) saturate(1.1);
        background:
          linear-gradient(160deg, rgba(22,16,10,0.92) 0%, rgba(8,12,22,0.96) 100%),
          url('${this.baseAssetPath}art/rift-noise.svg');
        background-size: cover, 240px 240px;
        background-repeat: no-repeat, repeat;
        border: 1px solid var(--ui-border);
        border-top-color: rgba(240,210,100,0.55);
        border-radius: 4px;
        box-shadow: var(--ui-shadow), var(--ui-inner-glow);
        pointer-events: auto;
      }

      /* Decorative corner notch using outline + clip-path */
      .hud-shell::before, .quest-shell::before, .navigation-shell::before {
        content: '';
        position: absolute;
        inset: -1px;
        border-radius: 4px;
        background: linear-gradient(135deg, rgba(240,210,80,0.18) 0%, transparent 40%, transparent 60%, rgba(240,210,80,0.10) 100%);
        pointer-events: none;
      }

      .hud-shell  { top: 16px; left: 16px;  width: 290px; padding: 16px 18px; }
      .tutorial-shell { left: 16px; top: 254px; width: 290px; padding: 14px; }
      .quest-shell { top: 16px; right: 16px; width: 310px; padding: 16px 18px; max-height: calc(100vh - 80px); overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--ui-gold) transparent; }
      .navigation-shell { left: 16px; bottom: 16px; width: 290px; padding: 14px; }
      .tutorial-shell.hidden { display: none; }

      /* ─── Panel title ────────────────────────────────────────── */
      .panel-title {
        display: flex;
        align-items: center;
        gap: 10px;
        font-size: 15px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--ui-gold-bright);
        margin-bottom: 12px;
        padding-bottom: 8px;
        border-bottom: 1px solid var(--ui-border-dim);
      }
      .panel-title img { width: 18px; height: 18px; opacity: 0.85; }
      .panel-title__logo { width: 22px; height: 22px; border-radius: 4px; border: 1px solid var(--ui-border); }
      .panel-title--spaced { margin-top: 16px; }
      .panel-title--small {
        font-size: 11px;
        letter-spacing: 0.16em;
        color: var(--ui-muted);
        border-bottom-color: transparent;
        padding-bottom: 0;
        margin-bottom: 6px;
      }
      .panel-title--compact { margin-bottom: 9px; padding-bottom: 7px; }

      /* ─── HUD — bars ─────────────────────────────────────────── */
      .hud-block { margin-bottom: 10px; }

      .bar-label, .hud-meta {
        display: flex;
        justify-content: space-between;
        font-size: 11px;
        letter-spacing: 0.04em;
        color: var(--ui-muted);
        margin-bottom: 5px;
      }
      .hud-meta { margin-top: 10px; color: var(--ui-text); font-size: 13px; }

      .bar-track {
        height: 12px;
        border-radius: 2px;
        background: rgba(0,0,0,0.55);
        overflow: hidden;
        border: 1px solid rgba(180,148,72,0.22);
        box-shadow: inset 0 2px 4px rgba(0,0,0,0.4);
        position: relative;
      }
      .bar-track::before {
        content: '';
        position: absolute;
        inset: 0 0 50% 0;
        background: rgba(255,255,255,0.04);
        pointer-events: none;
      }
      .bar-fill {
        height: 100%;
        border-radius: inherit;
        transition: width 180ms ease, background 500ms ease;
        box-shadow: 0 0 8px rgba(255,200,80,0.20);
      }
      .bar-fill--health { background: linear-gradient(90deg, #962020 0%, #d44040 35%, #f07030 65%, #e8c040 100%); }
      .bar-fill--mana   { background: linear-gradient(90deg, #2040a0 0%, #4070e0 40%, #60b0ff 100%); }

      .hud-status {
        margin-top: 10px;
        font-size: 11px;
        color: var(--ui-muted);
        letter-spacing: 0.02em;
      }
      .hud-status strong { color: var(--ui-gold-bright); }

      .hud-next-step {
        margin-top: 10px;
        padding: 9px 10px;
        border: 1px solid rgba(226,188,94,0.22);
        border-left-color: rgba(226,188,94,0.62);
        background: rgba(226,188,94,0.07);
        color: var(--ui-text);
        font-size: 11px;
        line-height: 1.45;
      }
      .hud-next-step strong {
        display: block;
        margin-bottom: 2px;
        color: var(--ui-gold-bright);
        text-transform: uppercase;
        letter-spacing: 0.08em;
        font-size: 10px;
      }
      .hud-next-step span {
        display: inline-grid;
        place-items: center;
        min-width: 18px;
        height: 18px;
        border: 1px solid rgba(240,210,120,0.48);
        border-radius: 2px;
        background: rgba(226,188,94,0.12);
        color: #f6dc90;
        font-weight: 800;
      }

      .hud-controls {
        margin-top: 10px;
        font-size: 10px;
        color: rgba(154,142,118,0.55);
        letter-spacing: 0.02em;
        line-height: 1.6;
      }

      .tutorial-steps {
        display: grid;
        gap: 7px;
      }
      .tutorial-step {
        display: grid;
        grid-template-columns: 20px minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        min-height: 28px;
        padding: 6px 8px;
        border: 1px solid rgba(180,148,72,0.12);
        background: rgba(0,0,0,0.18);
        color: var(--ui-muted);
        font-size: 11px;
      }
      .tutorial-step span {
        display: grid;
        place-items: center;
        color: rgba(226,188,94,0.7);
        font-size: 15px;
        line-height: 1;
      }
      .tutorial-step strong {
        font-weight: 600;
        color: inherit;
      }
      .tutorial-step.active {
        border-color: rgba(226,188,94,0.5);
        background: rgba(226,188,94,0.08);
        color: var(--ui-text);
      }
      .tutorial-step.complete {
        border-color: rgba(110,220,150,0.3);
        color: var(--ui-green);
        background: rgba(110,220,150,0.055);
      }

      .nav-map {
        position: relative;
        width: 100%;
        aspect-ratio: 1 / 1;
        min-height: 190px;
        overflow: hidden;
        border-radius: 3px;
        border: 1px solid var(--ui-border-dim);
        background:
          radial-gradient(circle at 50% 50%, rgba(230, 190, 90, 0.12), transparent 31%),
          linear-gradient(rgba(255,255,255,0.04) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,0.04) 1px, transparent 1px),
          rgba(5, 8, 14, 0.76);
        background-size: auto, 32px 32px, 32px 32px, auto;
      }
      .nav-map::after {
        content: '';
        position: absolute;
        inset: 18%;
        border: 1px dashed rgba(230, 190, 90, 0.18);
        border-radius: 50%;
      }
      .nav-map--empty {
        display: grid;
        place-items: center;
        color: var(--ui-muted);
        font-size: 12px;
      }
      .nav-player {
        position: absolute;
        width: 0;
        height: 0;
        border-left: 7px solid transparent;
        border-right: 7px solid transparent;
        border-bottom: 18px solid var(--ui-gold-bright);
        filter: drop-shadow(0 0 8px rgba(240, 210, 96, 0.5));
        z-index: 3;
      }
      .nav-dot, .nav-enemy {
        position: absolute;
        width: 10px;
        height: 10px;
        transform: translate(-50%, -50%);
        border-radius: 50%;
        border: 1px solid rgba(0, 0, 0, 0.55);
        z-index: 2;
      }
      .nav-dot { background: #b8c6d8; box-shadow: 0 0 8px rgba(184, 198, 216, 0.35); }
      .nav-dot--town { background: #76b5d6; }
      .nav-dot--camp { background: #e5a74f; }
      .nav-dot--fort { background: #cb7652; }
      .nav-dot--road { background: #d9d48a; }
      .nav-dot--dungeon { background: #9d84d6; }
      .nav-dot--rift { background: #c157e8; box-shadow: 0 0 12px rgba(193, 87, 232, 0.6); }
      .nav-dot--route { outline: 2px solid rgba(125, 232, 168, 0.7); }
      .nav-dot--known { width: 12px; height: 12px; }
      .nav-enemy { background: #d94a42; box-shadow: 0 0 9px rgba(217, 74, 66, 0.55); }
      .nav-enemy--elite { width: 13px; height: 13px; background: #f0d060; }
      .nav-readout {
        display: grid;
        gap: 3px;
        margin-top: 10px;
        font-size: 11px;
        line-height: 1.45;
        color: var(--ui-muted);
      }
      .nav-readout strong { color: var(--ui-text-bright); }
      .nav-routes {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 10px;
      }
      .nav-routes span {
        border: 1px solid rgba(125, 232, 168, 0.28);
        color: #8fe8ae;
        background: rgba(48, 120, 78, 0.12);
        border-radius: 3px;
        padding: 3px 6px;
        font-size: 10px;
        letter-spacing: 0.04em;
      }

      /* ─── Region & route cards ───────────────────────────────── */
      .region-card {
        padding: 12px 14px;
        border-radius: 3px;
        margin-top: 8px;
        border: 1px solid rgba(200,155,60,0.30);
        background: linear-gradient(160deg, rgba(50,28,10,0.55) 0%, rgba(18,10,6,0.60) 100%);
      }
      .route-card {
        padding: 10px 12px;
        border-radius: 3px;
        margin-top: 6px;
        border: 1px solid var(--ui-border-dim);
        background: rgba(255,255,255,0.03);
      }
      .route-card--open  { border-color: rgba(74,173,106,0.35); }
      .route-card--locked { border-color: rgba(180,148,72,0.14); opacity: 0.70; }

      .region-card__eyebrow {
        font-size: 10px;
        letter-spacing: 0.18em;
        text-transform: uppercase;
        color: var(--ui-gold);
        margin-bottom: 5px;
      }
      .region-card__title, .route-card__title {
        font-size: 14px;
        font-weight: 700;
        color: var(--ui-text-bright);
        margin-bottom: 5px;
      }
      .region-card__text, .route-card__text,
      .region-card__meta,  .route-card__meta {
        font-size: 11px;
        line-height: 1.5;
        color: var(--ui-muted);
      }
      .region-card__meta, .route-card__meta { margin-top: 7px; }

      /* ─── Quest cards ────────────────────────────────────────── */
      .quest-card {
        padding: 10px 12px;
        border-radius: 3px;
        background: rgba(255,255,255,0.03);
        border: 1px solid var(--ui-border-dim);
        margin-top: 8px;
      }
      .quest-card__title {
        font-size: 13px;
        font-weight: 700;
        color: var(--ui-gold-bright);
        margin-bottom: 6px;
      }
      .quest-card__objective {
        font-size: 11px;
        color: var(--ui-muted);
        margin-top: 5px;
        padding-left: 10px;
        border-left: 2px solid rgba(180,148,72,0.25);
      }
      .quest-card__objective.complete {
        color: var(--ui-green);
        border-left-color: var(--ui-green);
      }
      .quest-empty { color: var(--ui-muted); font-size: 12px; margin-top: 8px; }

      /* ─── Generated icon set ───────────────────────────────────
         Icons sit on top of information that is already present --
         objective text and counts, the map's coloured dots -- so a
         missing file costs the picture and nothing else. */
      .ui-icon {
        display: block;
        flex: none;
        object-fit: contain;
        image-rendering: auto;
        user-select: none;
        -webkit-user-drag: none;
      }
      .ui-icon--missing { display: none; }
      .ui-icon--panel { width: 18px; height: 18px; }
      .ui-icon--marker { width: 100%; height: 100%; }
      .panel-title__icon, .quest-card__marker, .inventory-card__icon, .equipment-row__slot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
      }
      .panel-title__icon { width: 18px; height: 18px; }
      .quest-card__objective {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .quest-card__marker { width: 12px; height: 12px; margin-top: 5px; }
      .quest-card__marker .ui-icon { width: 12px; height: 12px; }
      .nav-dot, .nav-enemy { overflow: hidden; }

      /* ─── Overlay / toasts ───────────────────────────────────── */
      .overlay-mount { position: absolute; inset: 0; pointer-events: none; }

      .toast {
        position: absolute;
        left: 50%;
        top: 18%;
        transform: translateX(-50%);
        padding: 10px 20px;
        border-radius: 2px;
        background: rgba(8,12,20,0.95);
        border: 1px solid var(--ui-border);
        border-top-color: rgba(240,210,80,0.50);
        font-size: 13px;
        letter-spacing: 0.04em;
        animation: toast-rise 2.4s ease forwards;
      }
      .toast--success { color: #7de8a8; }
      .toast--warning { color: #f0d060; }
      .toast--error   { color: #e86060; }
      .toast--info    { color: #90bcf0; }

      .world-popup {
        position: absolute;
        transform: translate(-50%, -50%);
        font-size: 14px;
        font-weight: 700;
        font-family: var(--font-serif);
        letter-spacing: 0.04em;
        text-shadow: 0 2px 12px rgba(0,0,0,0.8);
        animation: world-popup 1.0s ease forwards;
      }
      .world-popup--success { color: #80ffb0; }
      .world-popup--warning { color: #f0d060; }
      .world-popup--error   { color: #ff8080; }
      .world-popup--info    { color: #c0dcff; }

      .interaction-prompt {
        position: absolute;
        left: 50%;
        bottom: 92px;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 12px;
        max-width: min(520px, calc(100vw - 32px));
        padding: 10px 14px;
        border: 1px solid rgba(226, 188, 94, 0.46);
        border-radius: 4px;
        background: rgba(5, 8, 14, 0.88);
        box-shadow: 0 14px 36px rgba(0,0,0,0.36);
        pointer-events: none;
      }
      .interaction-prompt.hidden { display: none; }
      .interaction-key {
        display: grid;
        place-items: center;
        width: 34px;
        height: 34px;
        border-radius: 3px;
        border: 1px solid rgba(240, 210, 120, 0.62);
        background: rgba(226, 188, 94, 0.14);
        color: #f6dc90;
        font-weight: 800;
        font-size: 15px;
      }
      .interaction-copy {
        display: grid;
        gap: 2px;
        min-width: 0;
      }
      .interaction-copy strong {
        font-size: 14px;
        color: var(--ui-text);
      }
      .interaction-copy small {
        color: var(--ui-muted);
        font-size: 12px;
      }

      /* ─── Modal backdrop ─────────────────────────────────────── */
      .modal-mount {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 32px;
        pointer-events: auto;
        background: rgba(2, 4, 10, 0.65);
      }
      .modal-mount.hidden { display: none; }

      /* ─── Inventory shell ────────────────────────────────────── */
      .inventory-shell, .dialogue-shell {
        width: min(1080px, calc(100vw - 80px));
        border-radius: 4px;
        background:
          linear-gradient(160deg, rgba(18,14,10,0.99) 0%, rgba(8,12,22,0.99) 100%),
          url('${this.baseAssetPath}art/rift-lines.svg');
        background-size: cover, 300px 300px;
        border: 1px solid var(--ui-border);
        border-top: 1px solid rgba(240,210,80,0.50);
        box-shadow: var(--ui-shadow);
      }
      .inventory-shell {
        display: grid;
        grid-template-columns: minmax(0, 1.6fr) minmax(260px, 0.9fr);
        gap: 0;
        padding: 0;
      }
      .inventory-column {
        min-width: 0;
        padding: 22px;
      }
      .inventory-column--narrow {
        border-left: 1px solid var(--ui-border-dim);
        padding: 22px;
      }
      .inventory-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
        gap: 10px;
      }

      /* ─── Interactive elements (cards / buttons) ─────────────── */
      .inventory-card, .equipment-row, .dialogue-option, .dialogue-close {
        font: inherit;
        color: var(--ui-text);
        background: rgba(255,255,255,0.04);
        border: 1px solid var(--ui-border-dim);
        border-radius: 3px;
        padding: 10px 12px;
        cursor: pointer;
        text-align: left;
        transition: transform 100ms ease, background 120ms ease, border-color 120ms ease;
      }
      .inventory-card:hover, .equipment-row:hover, .dialogue-option:hover {
        transform: translateY(-1px);
        background: rgba(200,160,60,0.10);
        border-color: rgba(200,160,60,0.45);
      }
      .dialogue-close {
        padding: 6px 14px;
        font-size: 12px;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--ui-muted);
      }
      .dialogue-close:hover { background: rgba(220,60,60,0.15); border-color: rgba(220,60,60,0.40); color: #ff9090; }

      .worldmap-shell {
        width: min(980px, calc(100vw - 70px));
        height: min(680px, calc(100vh - 70px));
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        border-radius: 4px;
        background:
          linear-gradient(160deg, rgba(17, 14, 10, 0.98), rgba(7, 11, 20, 0.99)),
          url('${this.baseAssetPath}art/rift-lines.svg');
        background-size: cover, 280px 280px;
        border: 1px solid var(--ui-border);
        box-shadow: var(--ui-shadow);
        overflow: hidden;
      }
      .worldmap-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 18px;
        padding: 20px 22px 12px;
        border-bottom: 1px solid var(--ui-border-dim);
        background: rgba(0, 0, 0, 0.22);
      }
      .worldmap-header .panel-title { margin-bottom: 4px; }
      .worldmap-subtitle {
        color: var(--ui-muted);
        font-size: 12px;
        letter-spacing: 0.04em;
      }
      .worldmap-canvas {
        position: relative;
        margin: 20px;
        min-height: 0;
        overflow: hidden;
        border: 1px solid rgba(180, 148, 72, 0.2);
        background:
          radial-gradient(circle at 18% 35%, rgba(76, 119, 144, 0.16), transparent 22%),
          radial-gradient(circle at 70% 42%, rgba(104, 72, 132, 0.16), transparent 24%),
          linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px),
          linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px),
          rgba(4, 8, 14, 0.72);
        background-size: auto, auto, 48px 48px, 48px 48px, auto;
      }
      .worldmap-route {
        position: absolute;
        height: 2px;
        transform-origin: left center;
        background: linear-gradient(90deg, rgba(224, 185, 88, 0.18), rgba(224, 185, 88, 0.78), rgba(224, 185, 88, 0.18));
        z-index: 1;
      }
      .worldmap-route--locked {
        opacity: 0.32;
        filter: grayscale(1);
      }
      .worldmap-node {
        position: absolute;
        width: 148px;
        min-height: 58px;
        transform: translate(-50%, -50%);
        display: grid;
        gap: 3px;
        align-content: center;
        border-radius: 4px;
        border: 1px solid var(--ui-border);
        background: rgba(9, 14, 24, 0.94);
        color: var(--ui-text);
        font: inherit;
        text-align: center;
        padding: 8px 10px;
        z-index: 2;
      }
      .worldmap-node--current {
        border-color: rgba(240, 210, 96, 0.95);
        box-shadow: 0 0 24px rgba(240, 210, 96, 0.18);
      }
      .worldmap-node--locked {
        opacity: 0.42;
      }
      .worldmap-node--coast { background: linear-gradient(160deg, rgba(21, 55, 70, 0.94), rgba(10, 17, 26, 0.96)); }
      .worldmap-node--forest { background: linear-gradient(160deg, rgba(24, 62, 38, 0.94), rgba(10, 17, 26, 0.96)); }
      .worldmap-node--warfront { background: linear-gradient(160deg, rgba(76, 45, 30, 0.94), rgba(10, 17, 26, 0.96)); }
      .worldmap-node--wilderness { background: linear-gradient(160deg, rgba(62, 58, 35, 0.94), rgba(10, 17, 26, 0.96)); }
      .worldmap-node__name {
        font-size: 13px;
        font-weight: 700;
        color: var(--ui-text-bright);
      }
      .worldmap-node__meta {
        color: var(--ui-muted);
        font-size: 10px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
      }

      .inventory-card__head { display: flex; align-items: center; gap: 9px; }
      .inventory-card__icon { width: 26px; height: 26px; }
      .inventory-card__icon .ui-icon { width: 26px; height: 26px; }
      .inventory-card__name { font-weight: 700; color: var(--ui-text-bright); margin-bottom: 4px; }
      .inventory-card__meta, .inventory-card__stats, .inventory-card__desc {
        font-size: 11px;
        color: var(--ui-muted);
        margin-top: 5px;
        line-height: 1.45;
      }
      .inventory-card__action {
        display: inline-block;
        margin-top: 10px;
        font-size: 10px;
        text-transform: uppercase;
        letter-spacing: 0.10em;
        color: var(--ui-gold);
      }
      .inventory-empty {
        padding: 18px;
        border-radius: 3px;
        background: rgba(255,255,255,0.03);
        color: var(--ui-muted);
        font-size: 12px;
      }
      .equipment-list, .stats-card { display: grid; gap: 8px; }
      .equipment-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        width: 100%;
      }
      .equipment-row:disabled { cursor: default; opacity: 0.55; }
      .equipment-row__slot { width: 22px; height: 22px; }
      .equipment-row__slot .ui-icon { width: 22px; height: 22px; }
      .equipment-row__label { text-transform: capitalize; color: var(--ui-muted); font-size: 12px; }
      .stats-card {
        padding: 12px 14px;
        border-radius: 3px;
        background: rgba(255,255,255,0.03);
        border: 1px solid var(--ui-border-dim);
        font-size: 12px;
        line-height: 1.9;
        color: var(--ui-text);
      }

      /* ─── Dialogue shell ─────────────────────────────────────── */
      .dialogue-shell {
        max-width: 800px;
        width: min(800px, calc(100vw - 80px));
        padding: 0;
        overflow: hidden;
      }
      .dialogue-header {
        display: flex;
        align-items: flex-start;
        gap: 16px;
        padding: 20px 22px 16px;
        border-bottom: 1px solid var(--ui-border-dim);
        background: rgba(0,0,0,0.25);
      }
      .dialogue-portrait-frame {
        flex-shrink: 0;
        width: 90px;
        height: 90px;
        border: 2px solid var(--ui-border);
        border-radius: 3px;
        overflow: hidden;
        box-shadow: 0 0 0 1px rgba(0,0,0,0.5), 0 4px 16px rgba(0,0,0,0.4);
        background: rgba(0,0,0,0.4);
        /* Amber corner highlight */
        outline: 1px solid rgba(240,200,80,0.15);
        outline-offset: 2px;
      }
      .dialogue-portrait {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
        filter: saturate(0.85) contrast(1.05);
      }
      .dialogue-header-info {
        flex: 1;
        min-width: 0;
        align-self: center;
      }
      .dialogue-npc-name {
        font-size: 20px;
        font-weight: 700;
        color: var(--ui-gold-bright);
        letter-spacing: 0.04em;
        margin-bottom: 4px;
      }
      .dialogue-npc-title {
        font-size: 11px;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: var(--ui-muted);
      }
      .dialogue-body {
        margin: 0;
        padding: 18px 22px;
        font-size: 15px;
        line-height: 1.75;
        color: var(--ui-text);
        border-bottom: 1px solid var(--ui-border-dim);
      }
      .dialogue-options {
        display: grid;
        gap: 8px;
        padding: 16px 22px 20px;
      }
      .dialogue-option {
        font-size: 14px;
        padding: 10px 14px;
        text-align: left;
      }
      .dialogue-option::before {
        content: '> ';
        font-size: 9px;
        color: var(--ui-gold);
        vertical-align: middle;
        margin-right: 4px;
        opacity: 0.6;
      }

      /* ─── Animations ─────────────────────────────────────────── */
      @keyframes toast-rise {
        0%   { opacity: 0; transform: translate(-50%, 16px); }
        10%  { opacity: 1; transform: translate(-50%, 0); }
        80%  { opacity: 1; }
        100% { opacity: 0; transform: translate(-50%, -24px); }
      }
      @keyframes world-popup {
        0%   { opacity: 0;   transform: translate(-50%, -10%); }
        18%  { opacity: 1; }
        100% { opacity: 0;   transform: translate(-50%, -160%); }
      }

      /* ─── Responsive ─────────────────────────────────────────── */
      @media (max-width: 900px) {
        .inventory-shell { grid-template-columns: 1fr; }
        .inventory-column--narrow { border-left: 0; padding-top: 0; border-top: 1px solid var(--ui-border-dim); }
        .quest-shell { width: 270px; }
        .navigation-shell { width: 240px; }
        .dialogue-portrait-frame { width: 64px; height: 64px; }
        .dialogue-npc-name { font-size: 17px; }
      }
    `
    document.head.appendChild(style)
  }
}
