import type { PlayerState } from '../core/PlayerState'
import { SLOTS, type SaveSlots, type SlotId } from '../core/SaveSlots'
import type { QuestViewState } from '../core/viewTypes'
import type { ItemData, SkillData } from '../data/types'
import type { Point, Terrain } from '../world/terrain'
import { button, el, lamp } from './dom'
import { cap, currentDevice } from './keys'
import { itemIcon } from './icons'
import { questSteps, timeOfDay } from './Hud'
import { arrow } from './map'
import { changeSettings, settings } from './settings'

export type Page = 'pack' | 'skills' | 'journal' | 'map' | 'menu'
export interface LoreData {
  id: string
  title: string
  place: string
  text: string
}

export interface BookWorld {
  player: PlayerState
  heroName: () => string
  /** A picture of the hero as they are dressed now. */
  portrait: () => string
  quests: () => QuestViewState[]
  tracked: () => string | null
  track: (questId: string) => void
  goal: () => Point | null
  lore: LoreData[]
  hasRead: (loreId: string) => boolean
  skills: { branches: Array<{ id: string; name: string; description: string }>; skills: SkillData[] }
  map: HTMLCanvasElement
  terrain: Terrain
  marks: Array<{ at: Point; name: string }>
  people: () => Array<{ at: Point; mark: 'offer' | 'return' | null }>
  where: () => { x: number; z: number; yaw: number }
  saves: SaveSlots
  save: (slot: SlotId) => boolean
  load: (slot: SlotId) => void
  quit: () => void
  notify: (message: string, type?: 'info' | 'success' | 'warning') => void
}

const PAGES: Array<[Page, string, string]> = [['pack', 'Pack', 'I'], ['skills', 'Skills', 'K'], ['journal', 'Journal', 'L'], ['map', 'Map', 'M'], ['menu', 'Menu', 'Esc']]

const KEYS = [['W A S D', 'Move'], ['Shift', 'Run'], ['Click', 'Strike'], ['Space', 'Roll'], ['1 to 6', 'Spells'], ['E', 'Talk, open, take'], ['I', 'Pack'], ['K', 'Skills'], ['L', 'Journal'], ['M', 'Map'], ['Right drag', 'Look round'], ['Wheel', 'Zoom']]
const PAD_KEYS = [['Left stick', 'Move'], ['Left trigger', 'Run'], ['X', 'Strike'], ['B', 'Roll'], ['Arrows, LB, RB', 'Spells'], ['A', 'Talk, open, take'], ['Y', 'Pack'], ['Right stick, press', 'Journal'], ['View', 'Map'], ['Menu', 'This menu'], ['Right stick', 'Look round and zoom'], ['LB and RB', 'Turn the page']]
const TOUCH_KEYS = [['Left thumb', 'Move'], ['Push further', 'Run'], ['Right thumb', 'Look round and zoom'], ['Level ring', 'Pack'], ['Quest', 'Journal'], ['Small map', 'Map']]

/** The panel that stops the game: pack, skills, journal, map and menu behind one row of tabs. */
export class Book {
  private readonly panel = el('div', 'panel book')
  private readonly body = el('div', 'page')
  private readonly tabs = el('div', 'tabs')
  private open: Page | null = null
  private section: 'quests' | 'done' | 'lore' = 'quests'
  private chosen: string | null = null

  constructor(root: HTMLElement, private readonly world: BookWorld) {
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-label', 'Journal')
    this.panel.hidden = true
    this.tabs.setAttribute('role', 'tablist')
    for (const [page, name, key] of PAGES) {
      const tab = button('', () => this.show(page))
      tab.append(lamp(true), name)
      tab.title = `${name} (${key})`
      tab.dataset.page = page
      tab.setAttribute('role', 'tab')
      this.tabs.append(tab)
    }
    const close = button('', () => this.close(), 'close')
    close.append('Close', cap('Escape'))
    this.tabs.append(close)
    this.panel.append(this.tabs, this.body)
    root.append(this.panel)
  }

  isOpen(): boolean {
    return this.open !== null
  }

  close(): void {
    this.open = null
    this.panel.hidden = true
  }

  toggle(page: Page): void {
    if (this.open === page) this.close()
    else this.show(page)
  }

  /** Open the journal at something just read. */
  showLore(id: string): void {
    this.section = 'lore'
    this.chosen = id
    this.show('journal')
  }

  show(page: Page): void {
    this.open = page
    this.panel.hidden = false
    this.panel.dataset.page = page
    for (const tab of this.tabs.querySelectorAll('[data-page]')) (tab as HTMLElement).setAttribute('aria-selected', String((tab as HTMLElement).dataset.page === page))
    this.render()
  }

  private render(): void {
    const pages: Record<Page, () => HTMLElement[]> = { pack: () => this.pack(), skills: () => this.skills(), journal: () => this.journal(), map: () => this.map(), menu: () => this.menu() }
    const scrolled = this.body.scrollTop
    this.body.replaceChildren(...pages[this.open!]())
    this.body.scrollTop = scrolled
  }

  private pack(): HTMLElement[] {
    const { player } = this.world
    const about = el('div', 'about')
    about.append(el('small', '', 'Choose something to read about it.'))
    const names: Record<string, string> = { maxHealth: 'health', maxMana: 'stamina', defense: 'defence', spellPower: 'spell strength' }
    const row = (item: ItemData, count: number, action: string | null, run?: () => string) => {
      const line = el(run ? 'button' : 'div', `item ${item.rarity}`)
      const stats = Object.entries(item.stats).filter(([, value]) => value).map(([stat, value]) => `+${stat === 'spellPower' ? `${Math.round(value * 100)}%` : value} ${names[stat] ?? stat}`).join(', ')
      const words = el('span', '', item.name + (count > 1 ? ` (${count})` : ''))
      if (stats) words.append(el('small', '', stats))
      line.append(itemIcon(item), words)
      const describe = () => {
        const set = player.sets.find((entry) => entry.pieces.includes(item.id))
        about.replaceChildren(el('span', '', [item.description, item.power?.text].filter(Boolean).join(' ')))
        if (set) about.append(el('small', 'set', `Part of ${set.name}`))
        if (action) about.append(el('small', '', `Click to ${action}.`))
      }
      line.tabIndex = 0
      line.addEventListener('pointerenter', describe)
      line.addEventListener('focus', describe)
      if (run) line.addEventListener('click', () => {
        this.world.notify(run())
        this.render()
      })
      return line
    }
    const [self, things, worn, carried] = [el('div', 'self'), el('div'), el('div', 'goods'), el('div', 'goods')]
    const stats = player.getDerivedStats()
    const table = el('div', 'stats')
    for (const [name, value] of [['Level', player.getLevel()], ['Attack', stats.attack], ['Defence', stats.defense], ['Health', `${Math.ceil(player.getHealth())} of ${stats.maxHealth}`], ['Stamina', stats.maxMana], ['Focus', player.getMaxFocus()]]) table.append(el('span', '', String(name)), el('span', '', String(value)))
    const portrait = el('img', 'portrait')
    portrait.src = this.world.portrait()
    portrait.alt = ''
    self.append(portrait, el('h3', '', this.world.heroName()), table)
    for (const { set, count } of player.getWornSets()) {
      self.append(el('h3', '', `${set.name}, ${count} of ${set.pieces.length}`))
      for (const bonus of set.bonuses) self.append(el('small', count >= bonus.count ? 'set' : '', `${bonus.count} worn: ${bonus.text}`))
    }
    for (const [slot, item] of Object.entries(player.getEquipment())) if (item) worn.append(row(item, 1, 'take it off', () => player.unequipToInventory(slot)))
    const stacks = new Map<string, { item: ItemData; count: number }>()
    for (const item of player.getInventory()) {
      const stack = stacks.get(item.id)
      if (stack) stack.count++
      else stacks.set(item.id, { item, count: 1 })
    }
    for (const { item, count } of stacks.values()) {
      if (item.type === 'consumable') carried.append(row(item, count, 'use it', () => player.consumeItem(item.id)))
      else if (['weapon', 'armor', 'relic'].includes(item.type)) carried.append(row(item, count, 'put it on', () => player.equipFromInventory(item.id)))
      else carried.append(row(item, count, null))
    }
    if (!worn.children.length) worn.append(el('p', 'empty', 'Only your clothes.'))
    if (!stacks.size) carried.append(el('p', 'empty', 'Your pack is empty. Traders and fallen foes will fill it.'))
    things.append(el('h3', '', 'Worn'), worn, el('h3', '', 'Carried'), carried, about)
    const columns = el('div', 'columns')
    columns.append(self, things)
    return [columns]
  }

  private skills(): HTMLElement[] {
    const { player, skills } = this.world
    const points = player.getSkillPoints()
    const columns = el('div', 'columns four')
    for (const branch of skills.branches) {
      const column = el('div')
      column.append(el('h3', '', branch.name), el('small', '', branch.description))
      for (const skill of skills.skills.filter((entry) => entry.branch === branch.id)) {
        const rank = player.getSkillRank(skill.id)
        const needs = skill.requires && !player.getSkillRank(skill.requires) ? skills.skills.find((entry) => entry.id === skill.requires)!.name : null
        const line = button('', () => {
          if (player.learn(skill)) this.render()
        }, 'item skill')
        line.disabled = !player.canLearn(skill)
        const pips = el('span', 'pips')
        for (let i = 0; i < skill.ranks; i++) pips.append(lamp(i < rank))
        pips.setAttribute('aria-label', `${rank} of ${skill.ranks}`)
        const head = el('span', '', skill.name)
        head.append(pips)
        line.append(head, el('small', '', needs ? `${skill.description} Needs ${needs}.` : skill.description))
        column.append(line)
      }
      columns.append(column)
    }
    return [el('p', 'lead', points > 0 ? `${points} ${points === 1 ? 'point' : 'points'} to spend.` : 'Each new level gives a point to spend.'), columns]
  }

  private journal(): HTMLElement[] {
    const { world } = this
    const quests = world.quests()
    const lists = {
      quests: quests.filter((quest) => !quest.complete).map(({ id, title }) => ({ id, title })),
      done: quests.filter((quest) => quest.complete).map(({ id, title }) => ({ id, title })),
      lore: world.lore.filter(({ id }) => world.hasRead(id)).map(({ id, title }) => ({ id, title })),
    }
    const sections = el('div', 'sections')
    for (const [id, name] of [['quests', `Quests, ${lists.quests.length}`], ['done', `Finished, ${lists.done.length}`], ['lore', `Things read, ${lists.lore.length} of ${world.lore.length}`]] as const) {
      const pick = button(name, () => {
        this.section = id
        this.chosen = null
        this.render()
      })
      pick.setAttribute('aria-pressed', String(this.section === id))
      sections.append(pick)
    }
    const list = lists[this.section]
    if (!list.some(({ id }) => id === this.chosen)) this.chosen = (this.section === 'quests' && list.find(({ id }) => id === world.tracked())?.id) || list[0]?.id || null
    const index = el('div', 'index')
    for (const { id, title } of list) {
      const entry = button(title, () => {
        this.chosen = id
        this.render()
      }, 'item')
      entry.setAttribute('aria-pressed', String(id === this.chosen))
      if (id === world.tracked() && this.section === 'quests') entry.append(el('small', '', 'Following'))
      index.append(entry)
    }
    const detail = el('div', 'detail')
    const quest = quests.find(({ id }) => id === this.chosen)
    const lore = world.lore.find(({ id }) => id === this.chosen)
    if (this.section === 'lore' && lore) detail.append(el('h3', '', lore.title), el('small', '', lore.place), el('p', 'script', lore.text))
    else if (quest) {
      detail.append(el('h3', '', quest.title), el('p', '', quest.description ?? ''))
      const steps = el('div', 'steps-left')
      steps.append(...questSteps(quest, true))
      detail.append(steps)
      if (quest.rewards?.length) detail.append(el('small', '', `${quest.complete ? 'You were given' : 'Reward'}: ${quest.rewards.join(', ')}`))
      if (!quest.complete && quest.id !== world.tracked()) detail.append(button('Follow this quest', () => {
        world.track(quest.id)
        this.render()
      }, 'primary'))
    } else detail.append(el('p', 'empty', { quests: 'No quests yet. Look for people with a lamp-yellow mark, and for notice boards.', done: 'Nothing finished yet.', lore: 'What you read on lecterns, stones and cairns is kept here.' }[this.section]))
    const columns = el('div', 'columns')
    columns.append(index, detail)
    return [sections, columns]
  }

  private map(): HTMLElement[] {
    const { world } = this
    const { bounds } = world.terrain.layout
    const canvas = el('canvas')
    const [width, height] = [bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ]
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')!
    context.drawImage(world.map, 0, 0)
    const spot = (at: Point): Point => [at[0] - bounds.minX, at[1] - bounds.minZ]
    context.textAlign = 'center'
    context.lineWidth = 5
    context.strokeStyle = 'rgba(20, 34, 42, 0.88)'
    context.fillStyle = '#eef2ee'
    context.font = '600 25px Optima, Candara, sans-serif'
    for (const { at, name } of world.marks) {
      const [x, z] = spot(at)
      const half = context.measureText(name).width / 2 + 6
      const px = Math.min(width - half, Math.max(half, x))
      context.strokeText(name, px, z - 14)
      context.fillText(name, px, z - 14)
    }
    context.font = '700 34px Optima, Candara, sans-serif'
    context.fillStyle = '#ffcb6b'
    for (const { at, mark } of world.people()) {
      if (!mark) continue
      const [x, z] = spot(at)
      context.strokeText(mark === 'offer' ? '!' : '?', x, z + 12)
      context.fillText(mark === 'offer' ? '!' : '?', x, z + 12)
    }
    const goal = world.goal()
    if (goal) {
      const [x, z] = spot(goal)
      context.save()
      context.translate(x, z)
      context.rotate(Math.PI / 4)
      context.strokeRect(-9, -9, 18, 18)
      context.fillRect(-9, -9, 18, 18)
      context.restore()
    }
    const { x, z, yaw } = world.where()
    const [px, pz] = spot([x, z])
    if (px > 0 && px < width) {
      context.translate(px, pz)
      context.scale(2.4, 2.4)
      arrow(context, 0, 0, yaw)
    }
    const key = el('p', 'lead map-key')
    key.append(...['Arrow: you', 'Diamond: your quest', '!: has work for you', '?: waiting to hear from you'].map((text) => el('span', '', text)))
    const view = el('div', 'map-view')
    view.append(canvas)
    // Opens with the player in the middle.
    requestAnimationFrame(() => view.scrollTo((px / width) * canvas.clientWidth - view.clientWidth / 2, (pz / height) * canvas.clientHeight - view.clientHeight / 2))
    return [key, view]
  }

  private menu(): HTMLElement[] {
    const { world } = this
    const [left, right] = [el('div'), el('div')]
    left.append(el('h3', '', 'Saved games'), saveList(world.saves, {
      onPick: (slot) => world.load(slot),
      pickLabel: 'Load',
      onSave: (slot) => {
        world.notify(world.save(slot) ? 'Game saved.' : 'The game could not be saved here.', world.saves ? 'success' : 'warning')
        this.render()
      },
      refresh: () => this.render(),
    }))
    const keys = el('div', 'keys')
    for (const [key, does] of { keys: KEYS, pad: PAD_KEYS, touch: TOUCH_KEYS }[currentDevice()]) keys.append(el('kbd', '', key), el('span', '', does))
    right.append(el('h3', '', 'Settings'), settingsForm())
    const buttons = el('div', 'row menu-acts')
    buttons.append(button('Resume', () => this.close(), 'primary'), button('Save and quit', () => world.quit()))
    left.prepend(buttons)
    left.append(el('h3', '', 'Controls'), keys)
    const columns = el('div', 'columns even')
    columns.append(left, right)
    return [columns]
  }
}

/** A list of save slots, shared by the title screen and the menu. */
export function saveList(saves: SaveSlots, actions: { onPick: (slot: SlotId) => void; pickLabel: string; onSave?: (slot: SlotId) => void; refresh: () => void }): HTMLElement {
  const list = el('div', 'saves')
  /** A button that must be pressed twice, because what it does cannot be undone. */
  const sure = (label: string, ask: string, run: () => void) => {
    const node = button(label, () => {
      if (node.dataset.armed) return run()
      node.dataset.armed = '1'
      node.textContent = ask
      setTimeout(() => {
        delete node.dataset.armed
        node.textContent = label
      }, 3500)
    })
    return node
  }
  for (const slot of SLOTS) {
    const found = saves.load(slot)
    const card = el('div', 'save')
    const facts = el('div')
    facts.append(el('strong', '', slot === 'auto' ? 'Autosave' : `Slot ${slot}`))
    if (found.status === 'ok') {
      const { player, extra, savedAtIso, currentRegionId } = found.snapshot
      const minutes = Math.round((extra?.playSeconds ?? 0) / 60)
      const region = currentRegionId.replace(/_/g, ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
      facts.append(
        el('span', '', `${extra?.name ?? 'Traveller'}, level ${player.level}`),
        el('small', '', `${region}, ${minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`} played`),
      )
      card.title = new Date(savedAtIso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
    } else facts.append(el('span', 'empty', found.status === 'missing' ? 'Empty' : 'This save cannot be read'))
    card.append(facts)
    const row = el('div', 'row')
    if (found.status === 'ok') row.append(button(actions.pickLabel, () => actions.onPick(slot)))
    if (actions.onSave && slot !== 'auto') row.append(found.status === 'missing' ? button('Save here', () => actions.onSave!(slot)) : sure('Save here', 'Replace it?', () => actions.onSave!(slot)))
    if (found.status !== 'missing') row.append(sure('Delete', 'Delete for good?', () => {
      saves.clear(slot)
      actions.refresh()
    }))
    card.append(row)
    list.append(card)
  }
  return list
}

export function settingsForm(): HTMLElement {
  const form = el('div', 'settings')
  const line = (name: string, control: HTMLElement) => {
    const label = el('label', '', name)
    label.append(control)
    form.append(label)
  }
  const quality = el('select')
  for (const value of ['low', 'medium', 'high'] as const) quality.append(new Option(value[0].toUpperCase() + value.slice(1), value, false, settings.quality === value))
  quality.addEventListener('change', () => changeSettings({ quality: quality.value as typeof settings.quality }))
  line('Picture quality', quality)
  const slider = (key: 'cameraSpeed' | 'textSize' | 'volume' | 'music', min: number, max: number) => {
    const input = el('input')
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: '0.05' })
    input.value = String(settings[key])
    input.addEventListener('input', () => changeSettings({ [key]: Number(input.value) }))
    return input
  }
  line('Camera speed', slider('cameraSpeed', 0.4, 2.5))
  line('Text size', slider('textSize', 0.85, 1.4))
  line('Sound', slider('volume', 0, 1))
  line('Music', slider('music', 0, 1))
  const shake = el('input')
  shake.type = 'checkbox'
  shake.checked = settings.shake
  shake.addEventListener('change', () => changeSettings({ shake: shake.checked }))
  line('Camera shake', shake)
  return form
}
