import { DEFAULT_HERO, type HeroLook } from '../actors/heroLook'
import { EMBLEMS } from '../actors/wardrobe'
import type { SaveSlots, SlotId } from '../core/SaveSlots'
import { saveList, settingsForm } from './Book'
import game from '../data/content/game.json'
import tales from '../data/content/tales.json'
import { button, el, lamp } from './dom'

const SKINS = ['#e8c4a4', '#d9ae8e', '#d0a07e', '#b98563', '#a06f4c', '#7f5538', '#5d3c28', '#432a1d']
const HAIRS = ['#15100e', '#2e1f16', '#4a2f1c', '#6b4526', '#94652f', '#b8853c', '#a8481f', '#6a1f12', '#8a8176', '#d2ccc0']
const DYES = ['#4a5a5c', '#37505a', '#4a5878', '#3d4a34', '#6a7040', '#8a7a58', '#a8843c', '#8a4a28', '#6a3a2c', '#7a2a2a', '#5a3a48', '#3a3a42', '#b8ab90']
const STYLES: Array<[string, string]> = [['hair_cropped', 'Cropped'], ['hair_short', 'Short'], ['hair_swept', 'Swept'], ['hair_curly', 'Curled'], ['hair_long', 'Long'], ['hair_tied', 'Tied back'], ['hair_bun', 'Bun'], ['hair_plaits', 'Plaits'], ['', 'None']]
const FACES = 12
const BEARDS: Array<[string, string]> = [['', 'None'], ['beard_moustache', 'Moustache'], ['beard_short', 'Short'], ['beard_full', 'Full']]
const HATS: Array<[string, string]> = [['', 'None'], ['hat_hood', 'Hood'], ['hat_cap', 'Cap'], ['hat_coif', 'Coif'], ['hat_straw', 'Straw hat'], ['hat_kettle', 'Kettle hat'], ['hat_veil', 'Veil']]
const CLOTHES: Array<[string, string]> = [['kit_wayfarer', 'Wayfarer'], ['kit_tunic', 'Tunic'], ['kit_jerkin', 'Jerkin'], ['kit_robe', 'Robe']]
const NAMES = ['Aldith', 'Corin', 'Edda', 'Garrick', 'Isolde', 'Merrin', 'Osbert', 'Rowan', 'Sabra', 'Tobin', 'Wynn', 'Hale']
const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]

/** The first screen, and the one where the hero is made. */
export class Title {
  private readonly screen = el('div', 'title')
  private readonly creator = el('div', 'creator')

  constructor(root: HTMLElement, private readonly saves: SaveSlots, private readonly actions: {
    load: (slot: SlotId) => void
    begin: (name: string, hero: HeroLook, origin: string) => void
    /** `close` asks for a look at the face. */
    preview: (hero: HeroLook | null, close?: boolean) => void
    tell: (tale: string) => void
  }) {
    this.creator.hidden = this.screen.hidden = true
    root.append(this.screen, this.creator)
  }

  show(): void {
    this.creator.hidden = true
    this.screen.hidden = false
    this.actions.preview(null)
    const latest = this.saves.latest()
    const menu = el('div', 'choices')
    const side = el('div', 'side')
    side.hidden = true
    const open = (name: string, make: () => HTMLElement) => () => {
      if (!side.hidden && side.dataset.name === name) return void (side.hidden = true)
      side.dataset.name = name
      side.hidden = false
      side.replaceChildren(el('h3', '', name), make())
    }
    const slots = (): HTMLElement => saveList(this.saves, {
      pickLabel: 'Play',
      onPick: (slot) => this.leave(() => this.actions.load(slot)),
      refresh: () => side.replaceChildren(el('h3', '', 'Saved games'), slots()),
    })
    if (latest) menu.append(button('Continue', () => this.leave(() => this.actions.load(latest)), 'primary'))
    menu.append(button('New game', () => this.create(), latest ? '' : 'primary'))
    if (latest) menu.append(button('Saved games', open('Saved games', slots)))
    menu.append(button('Tales', open('Tales', () => {
      const list = el('div')
      for (const { id, name } of tales) list.append(button(name, () => this.leave(() => this.actions.tell(id)), 'item'))
      return list
    })))
    menu.append(button('Settings', open('Settings', settingsForm)))
    for (const choice of menu.children) choice.prepend(lamp())
    const words = el('div', 'words')
    // The last word of the title is the drawn one.
    const [, before, last] = /^(.*) (\S+)$/.exec(game.title)!
    const logo = el('h1', 'logo')
    const drawn = el('img')
    drawn.src = './brand/riftwar.svg'
    drawn.alt = last
    logo.append(el('span', '', before), drawn)
    words.append(logo, el('p', '', game.tagline), menu)
    this.screen.replaceChildren(words, side)
    menu.querySelector('button')!.focus()
  }

  private leave(then: () => void): void {
    this.screen.hidden = this.creator.hidden = true
    then()
  }

  /** Make a hero, or, with `onDone`, change one who is already on the road. */
  create(current: HeroLook = { ...DEFAULT_HERO }, onDone?: (hero: HeroLook) => void): void {
    this.screen.hidden = true
    this.creator.hidden = false
    let hero = { ...current }
    const name = el('input')
    name.type = 'text'
    name.maxLength = 24
    name.value = any(NAMES)
    name.setAttribute('aria-label', 'Name')
    const warning = el('p', 'warning')
    let agreed = false
    let origin = game.origins[0].id
    let step = 0

    const draw = () => {
      this.actions.preview(hero, step === 1)
      const set = (change: Partial<HeroLook>) => () => {
        hero = { ...hero, ...change }
        draw()
      }
      const group = (title: string, ...nodes: HTMLElement[]) => {
        const box = el('fieldset')
        box.append(el('legend', '', title), ...nodes)
        return box
      }
      const words = (key: keyof HeroLook, options: Array<[string, string]>) => {
        const row = el('div', 'options')
        for (const [value, label] of options) {
          const option = button(label, set({ [key]: value }))
          option.setAttribute('aria-pressed', String(hero[key] === value))
          row.append(option)
        }
        return row
      }
      const faces = el('div', 'options')
      for (let n = 0; n < FACES; n++) {
        const option = button(String(n + 1), set({ face: n }))
        option.setAttribute('aria-label', `Face ${n + 1}`)
        option.setAttribute('aria-pressed', String(hero.face === n))
        faces.append(option)
      }
      const swatches = (key: keyof HeroLook, colors: string[], title: string) => {
        const row = el('div', 'swatches')
        for (const color of colors) {
          const swatch = button('', set({ [key]: color }), 'swatch')
          swatch.style.background = color
          swatch.title = `${title} ${color}`
          swatch.setAttribute('aria-label', `${title} ${color}`)
          swatch.setAttribute('aria-pressed', String(hero[key] === color))
          row.append(swatch)
        }
        return row
      }
      const list = el('div', 'groups')
      const past = el('div', 'origins')
      for (const { id, name: label, text } of game.origins) {
        const card = button('', () => { origin = id; draw() })
        card.setAttribute('aria-pressed', String(origin === id))
        card.append(el('strong', '', label), el('small', '', text))
        past.append(card)
      }
      const pages: Array<[string, HTMLElement[]]> = [
        ['Body', [...(onDone ? [] : [group('Name', name)]),
        group('Body', words('body', [['man', 'Man'], ['woman', 'Woman']]), swatches('skin', SKINS, 'Skin'))]],
        ['Face', [
        group('Face', faces),
        group('Hair', words('hairStyle', STYLES), swatches('hair', HAIRS, 'Hair')),
        ...(hero.body === 'man' ? [group('Beard', words('beard', BEARDS))] : [])]],
        ['Clothes', [
        group('Clothes', words('clothes', CLOTHES), swatches('cloth', DYES, 'Cloth')),
        group('Head and cloak', words('hat', HATS), swatches('cloak', DYES, 'Hat and cloak')),
        group('Arms', button(hero.tabard ? 'Tabard: worn' : 'Tabard: not worn', set({ tabard: !hero.tabard }), 'wide'), words('emblem', EMBLEMS.map((id): [string, string] => [id, id[0].toUpperCase() + id.slice(1)])), swatches('field', DYES, 'Field'), swatches('ink', ['#e6d8b4', '#d9a441', '#1c1a1a', '#7a2a2a', '#2a3a5a', '#3d5a34'], 'Device'))]],
        ...(onDone ? [] : [['Past', [group('Where are you from?', past)]] as [string, HTMLElement[]]]),
      ]
      const steps = el('div', 'steps')
      pages.forEach(([label], i) => {
        const tab = button('', () => { step = i; draw() })
        tab.append(lamp(i <= step), label)
        if (step === i) tab.setAttribute('aria-current', 'step')
        steps.append(tab)
      })
      list.append(...pages[step][1])
      const last = step === pages.length - 1
      const row = el('div', 'row')
      if (!last && !onDone) row.append(button('Next', () => { step++; draw() }, 'primary'))
      row.append(
        button(onDone ? 'Done' : 'Begin', () => {
          if (onDone) return this.leave(() => onDone(hero))
          if (!agreed && !this.saves.shelveAutosave()) {
            agreed = true
            warning.textContent = 'Every slot is full, so your current autosave will be replaced. Press Begin again to go on.'
            return
          }
          this.leave(() => this.actions.begin(name.value.trim() || 'Traveller', hero, origin))
        }, last || onDone ? 'primary' : ''),
        button('Surprise me', () => {
          const body = any(['man', 'woman'] as const)
          hero = {
            body, skin: any(SKINS), face: Math.floor(Math.random() * FACES), hairStyle: any(STYLES)[0], hair: any(HAIRS), beard: body === 'man' ? any(BEARDS)[0] : '', hat: Math.random() < 0.35 ? any(HATS)[0] : '',
            clothes: any(CLOTHES)[0], cloth: any(DYES), legs: any(DYES), cloak: any(DYES), tabard: Math.random() < 0.4, field: any(DYES), ink: '#e6d8b4', emblem: any(EMBLEMS),
          }
          if (!onDone) name.value = any(NAMES)
          draw()
        }),
        button(onDone ? 'Leave as it was' : 'Back', () => (onDone ? this.leave(() => onDone(current)) : this.show())),
      )
      const scrolled = this.creator.querySelector('.groups')?.scrollTop ?? 0
      this.creator.replaceChildren(el('h2', '', onDone ? 'Your appearance' : 'Who are you?'), steps, list, warning, row)
      list.scrollTop = scrolled
    }
    draw()
  }
}
