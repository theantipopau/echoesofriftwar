import type { GameUi } from '../core/DialogueController'
import type { PlayerState } from '../core/PlayerState'
import type { Lesson } from '../core/Lessons'
import type { DialogueViewState, QuestViewState } from '../core/viewTypes'
import type { SpellData } from '../data/types'
import type { Point, Terrain } from '../world/terrain'
import { el, lamp } from './dom'
import { picture } from './icons'
import { cap, currentDevice } from './keys'
import { arrow, drawMap } from './map'
import './hud.css'

function bar(className: string): { root: HTMLElement; set: (fraction: number) => void } {
  const root = el('div', `bar ${className}`)
  const [lag, fill] = [el('b'), el('i')]
  root.append(lag, fill)
  return {
    root,
    set: (fraction) => {
      const scale = `scaleX(${Math.max(0, Math.min(1, fraction))})`
      if (fill.style.transform !== scale) fill.style.transform = lag.style.transform = scale
    },
  }
}

export interface ScreenFoe {
  key: object
  name: string
  health: number
  /** Somebody with a name, whose life is shown across the top. */
  boss: boolean
  x: number
  y: number
}

export interface MapMark {
  at: Point
  name: string
}

const ROLES: Record<string, string> = { merchant: 'Trader', trainer: 'Teacher' }

/** Everything drawn in HTML over the world while you play. */
export class Hud implements GameUi {
  private readonly health = bar('health')
  private readonly life = el('span')
  private readonly stamina = bar('stamina')
  private readonly boss = el('div', 'boss')
  private readonly bossLife = bar('health')
  private readonly bossName = el('span')
  private readonly focus = bar('focus')
  private readonly spellBar = el('div', 'spells')
  private readonly slots: Array<{ spell: SpellData; root: HTMLElement; wait: HTMLElement }>
  private readonly level = el('div', 'level')
  /** The one quest being followed: its name, how far, and its steps. */
  private readonly tracker = el('div', 'tracker')
  private readonly distance = el('span')
  private readonly toasts = el('div', 'toasts')
  private readonly place = el('div', 'place')
  private readonly prompt = el('div', 'prompt')
  private readonly edge = el('div', 'hurt-edge')
  private readonly fallen = el('div', 'fallen', 'You have fallen')
  private readonly talk = el('div', 'talk')
  private readonly bubbles = new Map<object, HTMLElement>()
  private readonly clock = el('div', 'clock')
  private readonly points = el('div', 'points')
  /** Drawn over the world: people's words, foes' names. Kept under everything else. */
  private readonly scene = el('div', 'scene')
  private readonly debug = el('div', 'debug')
  private readonly minimap = el('canvas', 'minimap')
  private readonly foes = new Map<object, { root: HTMLElement; set: (fraction: number) => void }>()
  readonly map: HTMLCanvasElement
  private questKey = ''
  private choose: ((id: string) => void) | null = null
  private closeTalk: (() => void) | null = null

  constructor(private readonly root: HTMLElement, spells: SpellData[], private readonly terrain: Terrain, buildings: Point[], private readonly portraitOf: (npcId: string) => string | null) {
    this.map = drawMap(terrain, buildings)
    this.minimap.width = this.minimap.height = 180
    const vitals = el('div', 'vitals')
    const gauges = el('div', 'gauges')
    gauges.append(this.stamina.root, this.focus.root)
    const life = el('div', 'life')
    life.append(this.health.root, this.life)
    vitals.append(life, this.level, gauges, this.points)
    this.boss.append(this.bossName, this.bossLife.root)
    const acts = [['follow_through', 'Mouse0', 'Strike'], ['light_feet', 'Space', 'Roll']].map(([mark, key, name]) => {
      const slot = el('div', 'slot act')
      slot.setAttribute('aria-label', name)
      slot.append(picture('skills', mark), cap(key))
      return slot
    })
    this.slots = spells.map((spell, i) => {
      const slot = el('div', 'slot spell')
      const wait = el('i')
      slot.style.setProperty('--spell', spell.color)
      slot.setAttribute('aria-label', spell.name)
      slot.append(picture('skills', `${spell.id}_art`), wait, cap(`Digit${i + 1}`))
      return { spell, root: slot, wait }
    })
    this.spellBar.append(...acts, ...this.slots.map(({ root: slot }) => slot))
    this.talk.setAttribute('role', 'dialog')
    this.toasts.setAttribute('role', 'status')
    this.lesson.setAttribute('role', 'status')
    this.lesson.hidden = this.prompt.hidden = this.talk.hidden = this.debug.hidden = this.fallen.hidden = this.boss.hidden = true
    root.append(this.scene, this.edge, vitals, this.spellBar, this.tracker, this.minimap, this.clock, this.boss, this.toasts, this.place, this.prompt, this.lesson, this.fallen, this.debug, this.talk)
  }

  private readonly lesson = el('div', 'lesson')
  private taught: string | null = null
  /** One thing to try next. The list of every key is in the menu. */
  setLesson(lesson: Lesson | null, show = true): void {
    this.lesson.hidden = !lesson || !show
    const device = currentDevice()
    const key = lesson && `${lesson.id}:${device}`
    if (this.taught === key) return
    this.taught = key
    if (!lesson) return
    const { keys, text = lesson.text } = device === 'keys' ? lesson : lesson[device]
    this.lesson.replaceChildren(el('kbd', '', keys), el('span', '', text))
  }

  // --- GameUi, called by the core -------------------------------------------

  showNotification(message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info'): void {
    // The same news twice in a row is one toast with a count.
    const last = this.toasts.lastElementChild as HTMLElement | null
    if (last?.dataset.message === message) {
      last.dataset.count = String(Number(last.dataset.count ?? 1) + 1)
      last.textContent = `${message} (${last.dataset.count})`
      return
    }
    const toast = el('div', `toast ${type}`, message)
    toast.dataset.message = message
    this.toasts.append(toast)
    while (this.toasts.children.length > 4) this.toasts.firstChild!.remove()
    toast.addEventListener('animationend', () => toast.remove())
  }

  showDialogue(view: DialogueViewState, onChoice: (id: string) => void, onClose: () => void): void {
    this.choose = onChoice
    this.closeTalk = onClose
    const title = el('h2', '', view.name)
    title.append(el('small', '', ROLES[view.role ?? ''] ?? ''))
    const portrait = el('img', 'portrait')
    const picture = view.npcId ? this.portraitOf(view.npcId) : null
    portrait.alt = ''
    portrait.hidden = !picture
    if (picture) portrait.src = picture
    const options = view.options.map((option, i) => {
      const button = el('button')
      button.append(cap(`Digit${i + 1}`, true), option.text)
      button.addEventListener('click', () => onChoice(option.id))
      return button
    })
    if (!options.length) {
      const leave = el('button')
      leave.append(cap('KeyE', true), 'Farewell')
      leave.addEventListener('click', onClose)
      options.push(leave)
    }
    const words = el('div', 'words')
    words.append(title, el('p', '', view.text), ...options)
    this.talk.replaceChildren(portrait, words)
    this.optionIds = view.options.map((option) => option.id)
    this.talk.hidden = false
    this.root.classList.add('talking')
    this.onSpeech(view.text, view.npcId)
  }

  /** Told what is being said and by whom, so that it can be heard, and lips can move with it. */
  onSpeech: (text: string, npcId?: string) => void = () => {}
  /** Told when a talk is over. */
  onSilence: () => void = () => {}
  private optionIds: string[] = []

  hideDialogue(): void {
    this.onSilence()
    this.talk.hidden = true
    this.root.classList.remove('talking')
    this.choose = this.closeTalk = null
  }

  isTalking(): boolean {
    return !this.talk.hidden
  }

  /** Number keys choose; E or Escape leaves when there is nothing to choose. */
  dialogueKey(pressed: (code: string) => boolean): void {
    const index = this.optionIds.findIndex((_, i) => pressed(`Digit${i + 1}`))
    if (index >= 0) this.choose?.(this.optionIds[index])
    else if (pressed('Escape') || (pressed('KeyE') && !this.optionIds.length)) this.closeTalk?.()
  }

  // --- Per frame -------------------------------------------------------------

  /** Only what has been learned is shown, but each keeps its own key. */
  drawSpells(player: PlayerState): void {
    this.focus.set(player.getFocus() / player.getMaxFocus())
    let known = false
    for (const { spell, root, wait } of this.slots) {
      const learned = player.getSpellRank(spell.id) > 0
      known ||= learned
      if (root.hidden === learned) root.hidden = !learned
      const left = `scaleY(${(player.getSpellCooldown(spell.id) / spell.cooldown).toFixed(2)})`
      if (wait.style.transform !== left) wait.style.transform = left
      root.classList.toggle('dear', player.getFocus() < spell.cost)
    }
    this.focus.root.hidden = !known
  }

  update(player: PlayerState, quests: QuestViewState[], tracked: string | null, needed: (level: number) => number): void {
    this.health.set(player.getHealth() / player.getMaxHealth())
    this.stamina.set(player.getMana() / player.getMaxMana())
    const left = String(Math.ceil(player.getHealth()))
    if (this.life.textContent !== left) this.life.textContent = left
    this.root.classList.toggle('low', !player.isDead() && player.getHealth() < player.getMaxHealth() * 0.3)
    const level = String(player.getLevel())
    if (this.level.textContent !== level) {
      this.level.textContent = level
      this.level.setAttribute('aria-label', `Level ${level}`)
    }
    this.level.style.setProperty('--xp', Math.min(1, player.getExperience() / needed(player.getLevel())).toFixed(3))
    const points = player.getSkillPoints()
    this.points.hidden = points < 1
    if (points > 0 && this.points.dataset.count !== String(points)) {
      this.points.dataset.count = String(points)
      this.points.replaceChildren(cap('KeyK'), ` ${points} skill ${points === 1 ? 'point' : 'points'}`)
    }
    const open = quests.filter((quest) => !quest.complete)
    const quest = open.find(({ id }) => id === tracked) ?? open[0]
    const key = JSON.stringify(quest ?? null)
    if (key === this.questKey) return
    this.questKey = key
    if (!quest) return this.tracker.replaceChildren()
    const head = el('header')
    head.append(el('span', '', quest.title), this.distance)
    this.tracker.replaceChildren(head, ...questSteps(quest, false))
  }

  drawMinimap(x: number, z: number, yaw: number, foes: Point[], npcs: Array<{ at: Point; mark: 'offer' | 'return' | null }>, goal: Point | null): void {
    const context = this.minimap.getContext('2d')!
    const { bounds } = this.terrain.layout
    const span = 120
    context.save()
    context.clearRect(0, 0, 180, 180)
    context.beginPath()
    context.arc(90, 90, 90, 0, 7)
    context.clip()
    context.drawImage(this.map, x - bounds.minX - span / 2, z - bounds.minZ - span / 2, span, span, 0, 0, 180, 180)
    const dot = ([px, pz]: Point, color: string, size: number) => {
      context.fillStyle = color
      context.beginPath()
      context.arc(90 + (px - x) * 1.5, 90 + (pz - z) * 1.5, size, 0, 7)
      context.fill()
    }
    npcs.forEach(({ at }) => dot(at, '#eef2ee', 2.4))
    for (const { at, mark } of npcs) if (mark) glyph(context, 90 + (at[0] - x) * 1.5, 90 + (at[1] - z) * 1.5, mark === 'offer' ? '!' : '?')
    foes.forEach((at) => dot(at, '#ec6a54', 3))
    if (goal) {
      const [dx, dz] = [goal[0] - x, goal[1] - z]
      const pull = Math.min(1, 78 / (Math.hypot(dx, dz) * 1.5 || 1))
      context.save()
      context.translate(90 + dx * 1.5 * pull, 90 + dz * 1.5 * pull)
      context.rotate(Math.PI / 4)
      context.fillStyle = '#ffcb6b'
      context.strokeStyle = '#12171a'
      context.fillRect(-5, -5, 10, 10)
      context.strokeRect(-5, -5, 10, 10)
      context.restore()
    }
    arrow(context, 90, 90, yaw)
    context.restore()
  }

  setClock(hour: number, where: string, goal: string | null): void {
    const text = `${where}, ${timeOfDay(hour)}`
    if (this.clock.textContent !== text) this.clock.textContent = text
    if (this.distance.textContent !== (goal ?? '')) this.distance.textContent = goal ?? ''
  }

  /** Words over people's heads, and marks over those with work to give. */
  showBubbles(bubbles: Array<{ key: object; text: string; kind: 'speech' | 'mark'; x: number; y: number }>): void {
    const seen = new Set<object>()
    for (const { key, text, kind, x, y } of bubbles) {
      seen.add(key)
      let bubble = this.bubbles.get(key)
      if (!bubble) {
        bubble = el('div', kind)
        bubble.append(el('span'))
        this.scene.append(bubble)
        this.bubbles.set(key, bubble)
      }
      const words = bubble.firstElementChild!
      if (words.textContent !== text) words.textContent = text
      bubble.style.transform = `translate(${x}px, ${y}px)`
    }
    for (const [key, bubble] of this.bubbles) {
      if (seen.has(key)) continue
      bubble.remove()
      this.bubbles.delete(key)
    }
  }

  setVisible(visible: boolean): void {
    this.root.classList.toggle('away', !visible)
  }

  showFoes(foes: ScreenFoe[]): void {
    const boss = foes.find((foe) => foe.boss)
    if (this.boss.hidden === !!boss) this.boss.hidden = !boss
    if (boss) {
      if (this.bossName.textContent !== boss.name) this.bossName.textContent = boss.name
      this.bossLife.set(boss.health)
    }
    const seen = new Set<object>()
    for (const foe of foes) {
      if (foe === boss) continue
      seen.add(foe.key)
      let view = this.foes.get(foe.key)
      if (!view) {
        const life = bar('health')
        const root = el('div', 'foe', foe.name)
        root.append(life.root)
        this.scene.append(root)
        view = { root, set: life.set }
        this.foes.set(foe.key, view)
      }
      view.set(foe.health)
      view.root.style.transform = `translate(${foe.x}px, ${foe.y}px)`
    }
    for (const [key, view] of this.foes) {
      if (seen.has(key)) continue
      view.root.remove()
      this.foes.delete(key)
    }
  }

  popNumber(x: number, y: number, text: string, kind: '' | 'big' | 'hurt' | 'heal'): void {
    const number = el('div', `number ${kind}`)
    number.append(el('span', '', text))
    number.style.transform = `translate(${x + (Math.random() - 0.5) * 34}px, ${y}px)`
    number.addEventListener('animationend', () => number.remove())
    this.scene.append(number)
  }

  flashHurt(): void {
    this.edge.animate([{ opacity: 0.75 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' })
  }

  setFallen(fallen: boolean): void {
    this.fallen.hidden = !fallen
  }

  /** A name across the top of the view, with what it is, or what somebody once said about it. */
  announcePlace(name: string, quote?: { text: string; by: string }, what = ''): void {
    this.place.replaceChildren(...(what ? [el('small', '', what)] : []), el('span', '', name))
    this.place.classList.toggle('quoted', !!quote)
    if (quote) this.place.append(Object.assign(document.createElement('q'), { textContent: quote.text }), Object.assign(document.createElement('cite'), { textContent: quote.by }))
    this.place.classList.remove('show')
    void this.place.offsetWidth // restart the animation
    this.place.classList.add('show')
  }

  setPrompt(text: string | null): void {
    this.prompt.hidden = text === null
    if (text !== null && this.prompt.dataset.text !== text) {
      this.prompt.dataset.text = text
      this.prompt.replaceChildren(cap('KeyE'), text)
    }
  }

  setDebug(text: string): void {
    this.debug.hidden = false
    this.debug.textContent = text
  }

}

/** A quest's steps, each with its lamp. Steps not yet open are left out unless asked for. */
export function questSteps(quest: QuestViewState, later: boolean): HTMLElement[] {
  return quest.objectives.filter((step) => later || step.open !== false).map((step) => {
    const line = el('div', `step ${step.complete ? 'done' : step.open === false ? 'later' : ''}`)
    const count = step.target > 1 ? `, ${Math.min(step.current, step.target)} of ${step.target}` : ''
    line.append(lamp(step.complete), el('span', '', step.description.replace(/\.$/, '') + count))
    return line
  })
}

export function timeOfDay(hour: number): string {
  if (hour < 4.5 || hour >= 22) return 'night'
  if (hour < 7) return 'dawn'
  if (hour < 11) return 'morning'
  if (hour < 14) return 'midday'
  if (hour < 17.5) return 'afternoon'
  return hour < 19.5 ? 'dusk' : 'evening'
}

function glyph(context: CanvasRenderingContext2D, x: number, y: number, text: string): void {
  context.font = '700 18px "Palatino Linotype", Palatino, Georgia, serif'
  context.textAlign = 'center'
  context.lineWidth = 3
  context.strokeStyle = '#12171a'
  context.fillStyle = '#ffcb6b'
  context.strokeText(text, x, y + 6)
  context.fillText(text, x, y + 6)
}
