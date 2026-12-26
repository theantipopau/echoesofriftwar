import type { Rivalry } from '../actors/Rivalry'
import { baseOf } from '../core/Fortune'
import { resolveEquipmentSlot, type PlayerState } from '../core/PlayerState'
import { SLOTS, type SaveSlots, type SlotId } from '../core/SaveSlots'
import type { QuestViewState } from '../core/viewTypes'
import type { EquipmentSlot, ItemData, SkillData } from '../data/types'
import type { Point, Terrain } from '../world/terrain'
import { button, el, lamp } from './dom'
import { cap, currentDevice } from './keys'
import type { Hardship } from '../core/Hardship'
import { icon, itemIcon, picture } from './icons'
import { questSteps, timeOfDay } from './Hud'
import { arrow } from './map'
import { QUALITIES, changeSettings, firstQuality, settings } from './settings'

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
  /** Rivals met so far, and what lies between you. */
  rivals: () => Array<Omit<ReturnType<Rivalry['known']>[number], 'look'> & { portrait: string }>
  itemName: (id: string) => string
  /** Where rivals are said to rest. */
  haunts: () => Point[]
  lore: LoreData[]
  hasRead: (loreId: string) => boolean
  skills: { branches: Array<{ id: string; name: string; description: string }>; skills: SkillData[] }
  map: HTMLCanvasElement
  hardships: Hardship[]
  hardship: () => string
  setHardship: (id: string) => void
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

const KEYS = [['W A S D', 'Move'], ['Shift', 'Run'], ['Click', 'Strike'], ['Space', 'Roll'], ['1 to 6', 'Spells'], ['E', 'Talk, open, take, ride'], ['H', 'Whistle for your horse'], ['I', 'Pack'], ['K', 'Skills'], ['L', 'Journal'], ['M', 'Map'], ['Right drag', 'Look round'], ['Wheel', 'Zoom']]
const PAD_KEYS = [['Left stick', 'Move'], ['Left trigger', 'Run'], ['X', 'Strike'], ['B', 'Roll'], ['Arrows, LB, RB', 'Spells'], ['A', 'Talk, open, take, ride'], ['Y', 'Pack'], ['Right stick, press', 'Journal'], ['View', 'Map'], ['Menu', 'This menu'], ['Right stick', 'Look round and zoom'], ['LB and RB', 'Turn the page']]
const TOUCH_KEYS = [['Left thumb', 'Move'], ['Push further', 'Run'], ['Right thumb', 'Look round and zoom'], ['Level ring', 'Pack'], ['Quest', 'Journal'], ['Small map', 'Map']]

const STAT_NAMES: Record<string, string> = { maxHealth: 'health', maxMana: 'stamina', defense: 'defence', spellPower: 'spell strength' }
const SLOT_NAMES: Record<string, string> = { head: 'Headgear', chest: 'Armour', hands: 'Gloves', legs: 'Legwear', weapon: 'Weapon', offhand: 'Shield', accessory: 'Charm' }
/** Where each thing hangs beside the figure, as a row and column. */
const DOLL: Array<[EquipmentSlot, string, string, string]> = [
  ['head', 'Head', 'head', '1 / 1'], ['chest', 'Body', 'armor', '2 / 1'], ['hands', 'Hands', 'hands', '3 / 1'], ['legs', 'Legs', 'feet', '4 / 1'],
  ['weapon', 'Weapon', 'weapon', '1 / 3'], ['offhand', 'Shield', 'shield', '2 / 3'], ['accessory', 'Extra', 'relic', '3 / 3'],
]
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)
const amount = (stat: string, value: number) => (stat === 'spellPower' ? `${Math.round(value * 100)}%` : String(value))

/** The panel that stops the game: pack, skills, journal, map and menu behind one row of tabs. */
export class Book {
  private readonly panel = el('div', 'panel book')
  private readonly body = el('div', 'page')
  private readonly tabs = el('div', 'tabs')
  private open: Page | null = null
  private section: 'quests' | 'done' | 'rivals' | 'lore' = 'quests'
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

  /** What was last looked at in the pack, so that it is still there after it is put on. */
  private viewed: string | null = null

  private pack(): HTMLElement[] {
    const { player } = this.world
    const about = el('div', 'about')
    const equipment = player.getEquipment()
    const describe = (item: ItemData, act: string | null, run?: () => void) => {
      this.viewed = item.id
      about.className = `about ${item.rarity}`
      const slot = resolveEquipmentSlot(item)
      const worn = slot ? equipment[slot] : undefined
      about.replaceChildren(itemIcon(item), el('h3', '', item.name), el('small', '', `${capital(item.rarity)} ${/cloak/.test(item.visual?.part ?? '') ? 'cloak' : SLOT_NAMES[slot ?? '']?.toLowerCase() ?? (item.type === 'consumable' ? 'provision' : 'thing')}`))
      const table = el('dl')
      for (const stat of new Set([...Object.keys(item.stats), ...(slot && worn ? Object.keys(worn.stats) : [])]) as Set<keyof ItemData['stats']>) {
        const [value, now] = [item.stats[stat] ?? 0, worn?.stats[stat] ?? 0]
        if (!value && !now) continue
        // Against what is worn there now, so the choice can be made without sums.
        const change = slot && worn !== item ? value - now : 0
        table.append(el('dt', '', capital(STAT_NAMES[stat] ?? stat)), el('dd', '', amount(stat, value)), el('dd', change > 0 ? 'up' : 'down', change ? `${change > 0 ? '+' : '\u2212'}${amount(stat, Math.abs(change))}` : ''))
      }
      if (table.children.length) about.append(table)
      if (slot && worn && worn !== item) about.append(el('small', '', `Compared with your ${worn.name}`))
      if (item.description) about.append(el('p', '', item.description))
      if (item.power?.text) about.append(el('p', 'power', item.power.text))
      const set = player.sets.find((entry) => entry.pieces.includes(baseOf(item.id)))
      if (set) about.append(el('small', 'set', `Part of ${set.name}`))
      if (act && run) {
        const row = el('div', 'row')
        row.append(button(act, run, 'primary'))
        about.append(row)
      }
    }
    /** Make a node show an item when looked at, and do its work when clicked. */
    const wire = (node: HTMLElement, item: ItemData, act: string | null, run?: () => string) => {
      const go = run && (() => {
        this.world.notify(run())
        this.render()
      })
      const look = () => describe(item, act, go)
      node.tabIndex = 0
      node.addEventListener('pointerenter', look)
      node.addEventListener('focus', look)
      if (go) node.addEventListener('click', go)
      if (item.id === this.viewed || !about.children.length) look()
      return node
    }

    const [self, doll, things] = [el('div', 'self'), el('div', 'doll'), el('div')]
    const figure = el('img', 'figure')
    figure.src = this.world.portrait()
    figure.alt = ''
    doll.append(figure)
    for (const [slot, name, empty, at] of DOLL) {
      const item = equipment[slot]
      const place = el(item ? 'button' : 'div', `worn ${item?.rarity ?? ''}`)
      place.style.gridArea = at
      place.append(item ? itemIcon(item) : icon(empty), el('small', '', name))
      place.setAttribute('aria-label', `${name}: ${item?.name ?? 'nothing'}`)
      if (item) wire(place, item, 'Take off', () => player.unequipToInventory(slot))
      doll.append(place)
    }
    const stats = player.getDerivedStats()
    const table = el('div', 'stats')
    for (const [name, value] of [['Level', player.getLevel()], ['Health', `${Math.ceil(player.getHealth())}/${stats.maxHealth}`], ['Attack', stats.attack], ['Stamina', stats.maxMana], ['Defence', stats.defense], ['Focus', player.getMaxFocus()]]) table.append(el('span', '', String(name)), el('span', '', String(value)))
    self.append(el('h3', '', this.world.heroName()), doll, table)
    for (const { set, count } of player.getWornSets()) {
      self.append(el('h3', '', `${set.name}, ${count} of ${set.pieces.length}`))
      for (const bonus of set.bonuses) self.append(el('small', count >= bonus.count ? 'set' : '', `${bonus.count} worn: ${bonus.text}`))
    }

    const stacks = new Map<string, { item: ItemData; count: number }>()
    for (const item of player.getInventory()) {
      const stack = stacks.get(item.id)
      if (stack) stack.count++
      else stacks.set(item.id, { item, count: 1 })
    }
    const kinds: Array<[string, (item: ItemData) => boolean, string | null]> = [
      ['Arms and armour', (item) => resolveEquipmentSlot(item) !== null, 'Put on'],
      ['Provisions', (item) => item.type === 'consumable', 'Use'],
      ['Everything else', (item) => resolveEquipmentSlot(item) === null && item.type !== 'consumable', null],
    ]
    for (const [title, belongs, act] of kinds) {
      const held = [...stacks.values()].filter(({ item }) => belongs(item))
      if (!held.length) continue
      const goods = el('div', 'goods')
      for (const { item, count } of held) {
        const line = el(act ? 'button' : 'div', `item ${item.rarity}`)
        const words = el('span', '', item.name + (count > 1 ? ` (${count})` : ''))
        const sum = Object.entries(item.stats).filter(([, value]) => value).map(([stat, value]) => `+${amount(stat, value)} ${STAT_NAMES[stat] ?? stat}`).join(', ')
        if (sum) words.append(el('small', '', sum))
        line.append(itemIcon(item), words)
        goods.append(wire(line, item, act, act ? () => (act === 'Use' ? player.consumeItem(item.id) : player.equipFromInventory(item.id)) : undefined))
      }
      things.append(el('h3', '', title), goods)
    }
    if (!stacks.size) things.append(el('h3', '', 'Carried'), el('p', 'empty', 'Your pack is empty. Traders and fallen foes will fill it.'))
    if (!about.children.length) about.append(el('small', '', 'Nothing to look at yet.'))
    const columns = el('div', 'columns kit')
    columns.append(self, things, about)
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
        }, `item skill ${rank ? 'known' : ''}`)
        line.disabled = !player.canLearn(skill)
        const pips = el('span', 'pips')
        for (let i = 0; i < skill.ranks; i++) pips.append(lamp(i < rank))
        pips.setAttribute('aria-label', `${rank} of ${skill.ranks}`)
        const head = el('span', '', skill.name)
        head.append(pips)
        const words = el('span', 'words')
        words.append(head, el('small', '', needs ? `${skill.description} Needs ${needs}.` : skill.description))
        line.append(picture('skills', skill.id), words)
        column.append(line)
      }
      columns.append(column)
    }
    return [el('p', 'lead', points > 0 ? `${points} ${points === 1 ? 'point' : 'points'} to spend.` : 'Each new level gives a point to spend.'), columns]
  }

  private journal(): HTMLElement[] {
    const { world } = this
    const quests = world.quests()
    const rivals = world.rivals()
    const lists = {
      quests: quests.filter((quest) => !quest.complete).map(({ id, title }) => ({ id, title })),
      done: quests.filter((quest) => quest.complete).map(({ id, title }) => ({ id, title })),
      rivals: rivals.map(({ id, name }) => ({ id, title: name })),
      lore: world.lore.filter(({ id }) => world.hasRead(id)).map(({ id, title }) => ({ id, title })),
    }
    const sections = el('div', 'sections')
    for (const [id, name] of [['quests', `Quests, ${lists.quests.length}`], ['done', `Finished, ${lists.done.length}`], ['rivals', `Rivals, ${rivals.length}`], ['lore', `Things read, ${lists.lore.length} of ${world.lore.length}`]] as const) {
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
    else if (this.section === 'rivals' && rivals.length) {
      const { name, bouts, lost, spared, last, friend, portrait, wary, scars, rests, taken } = rivals.find(({ id }) => id === this.chosen)!
      const face = el('img', 'likeness')
      Object.assign(face, { src: portrait, alt: '' })
      detail.append(face, el('h3', '', name), el('p', '', last === 'slain' ? 'Dead, by your hand.' : friend ? 'You let them go once too often to be enemies. If you are hard pressed in the open, they may come.' : { won: 'They beat you, and will say so.', lost: 'You beat them, and they got away. They will come better dressed.', fled: 'You left before it was settled.', spared: 'You had them beaten, and let them go. They have not decided what to make of it.' }[last]))
      const table = el('dl', 'tally')
      for (const [what, times] of [['Meetings', bouts], ['Beaten', lost], ['Spared', spared]] as const) table.append(el('dt', '', what), el('dd', '', String(times)))
      const facts: Array<[string, string | undefined]> = last === 'slain' ? [] : [['Marked by', scars.join(', ')], ['Ready for', wary], ['Fears', rests?.dread], ['Rests in', rests?.place], ['Has your', taken && world.itemName(taken)]]
      for (const [what, is] of facts) if (is) table.append(el('dt', '', what), el('dd', '', is))
      detail.append(table)
      if (!rests && !friend && last !== 'slain') detail.append(el('small', '', 'Ask people on the road whether anybody has been looking for you.'))
    } else if (quest) {
      detail.append(el('h3', '', quest.title), el('p', '', quest.description ?? ''))
      const steps = el('div', 'steps-left')
      steps.append(...questSteps(quest, true))
      detail.append(steps)
      if (quest.rewards?.length) detail.append(el('small', '', `${quest.complete ? 'You were given' : 'Reward'}: ${quest.rewards.join(', ')}`))
      if (!quest.complete && quest.id !== world.tracked()) detail.append(button('Follow this quest', () => {
        world.track(quest.id)
        this.render()
      }, 'primary'))
    } else detail.append(el('p', 'empty', { quests: 'No quests yet. Look for people with a yellow mark, and for notice boards.', done: 'Nothing finished yet.', rivals: 'Nobody has a grudge against you yet. Give it time.', lore: 'What you read on lecterns, stones and cairns is kept here.' }[this.section]))
    const columns = el('div', list.length ? 'columns' : 'columns bare')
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
    context.strokeStyle = 'rgba(12, 16, 18, 0.9)'
    context.fillStyle = '#eef2ee'
    context.font = '600 26px "Palatino Linotype", Palatino, Georgia, serif'
    const written: Array<[number, number, number]> = []
    for (const { at, name } of world.marks) {
      const [x, z] = spot(at)
      const half = context.measureText(name).width / 2 + 6
      const px = Math.min(width - half, Math.max(half, x))
      // Over the place if there is room, else under it, else a line further off.
      const clear = (y: number) => written.every(([ox, oy, reach]) => Math.abs(ox - px) > half + reach || Math.abs(oy - y) > 25)
      const y = [z - 14, z + 32, z - 42, z + 60].find(clear) ?? z - 14
      written.push([px, y, half])
      context.strokeText(name, px, y)
      context.fillText(name, px, y)
    }
    context.font = '700 34px "Palatino Linotype", Palatino, Georgia, serif'
    context.fillStyle = '#ffcb6b'
    for (const { at, mark } of world.people()) {
      if (!mark) continue
      const [x, z] = spot(at)
      context.strokeText(mark === 'offer' ? '!' : '?', x, z + 12)
      context.fillText(mark === 'offer' ? '!' : '?', x, z + 12)
    }
    context.fillStyle = '#e8705a'
    for (const at of world.haunts()) {
      const [x, z] = spot(at)
      context.strokeText('×', x, z + 12)
      context.fillText('×', x, z + 12)
    }
    context.fillStyle = '#ffcb6b'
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
    const war = el('div', 'settings')
    for (const { id, name, text } of world.hardships) {
      const [label, pick] = [el('label', 'hardship'), el('input')]
      Object.assign(pick, { type: 'radio', name: 'hardship', checked: id === world.hardship() })
      pick.addEventListener('change', () => {
        world.setHardship(id)
        world.save('auto')
      })
      const words = el('span', '', name)
      words.append(el('small', '', text))
      label.append(words, pick)
      war.append(label)
    }
    right.append(el('h3', '', 'The war'), war, el('p', 'empty hardship-note', 'It holds for foes you meet from now on.'), el('h3', '', 'Settings'), settingsForm())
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
  quality.append(new Option('Automatic', 'auto', false, settings.auto))
  for (const value of QUALITIES) quality.append(new Option(value[0].toUpperCase() + value.slice(1), value, false, !settings.auto && settings.quality === value))
  quality.addEventListener('change', () => {
    const auto = quality.value === 'auto'
    changeSettings({ auto, quality: auto ? firstQuality() : (quality.value as typeof settings.quality) })
  })
  line('Picture quality', quality)
  const slider = (key: 'cameraSpeed' | 'textSize' | 'volume' | 'music' | 'voice', min: number, max: number) => {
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
  line('Voices', slider('voice', 0, 1))
  const shake = el('input')
  shake.type = 'checkbox'
  shake.checked = settings.shake
  shake.addEventListener('change', () => changeSettings({ shake: shake.checked }))
  line('Camera shake', shake)
  return form
}
