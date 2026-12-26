import fortune from './data/content/fortune.json'
import rivalData from './data/content/rivals.json'
import { isHidden, rollFind } from './core/Fortune'
import * as THREE from 'three'
import { Sound, type Surroundings } from './audio/Sound'
import { Voice } from './audio/Voice'
import { Fauna } from './actors/Fauna'
import { Foes, type Foe } from './actors/Foes'
import { Cast, type Extras } from './actors/Cast'
import { composeHero, DEFAULT_HERO, type HeroLook } from './actors/heroLook'
import { Magic } from './actors/Magic'
import { Ally } from './actors/Ally'
import { RIVAL, Rivalry } from './actors/Rivalry'
import { People, type Person } from './actors/People'
import { footing, Player } from './actors/Player'
import { Steed } from './actors/Steed'
import { PLAYER_SETTINGS } from './config/gameBalance'
import DungeonContentManager from './core/content/DungeonContentManager'
import EnemyManager from './core/content/EnemyManager'
import ItemManager from './core/content/ItemManager'
import NPCManager from './core/content/NPCManager'
import QuestManager from './core/content/QuestManager'
import RegionManager from './core/content/RegionManager'
import { DialogueController } from './core/DialogueController'
import { EventBus } from './core/events'
import { PlayerState } from './core/PlayerState'
import { QuestJournal } from './core/QuestJournal'
import { RegionProgression } from './core/RegionProgression'
import type { GameSaveSnapshot } from './core/SaveManager'
import { SaveSlots, type SlotId } from './core/SaveSlots'
import { WorldSession } from './core/WorldSession'
import loreData from './data/content/lore.json'
import setData from './data/content/sets.json'
import skillTree from './data/content/skills.json'
import spellData from './data/content/spells.json'
import type { DungeonData, DungeonInteractableData, ItemData, NpcData, RegionData, SetData, SkillData, SpellData } from './data/types'
import { loadAssets } from './render/assets'
import { CameraRig } from './render/CameraRig'
import { Portraits } from './render/Portraits'
import { SHADOW_REACH, Stage } from './render/Stage'
import { WorldView } from './render/WorldView'
import { Book, type LoreData } from './ui/Book'
import { Hud } from './ui/Hud'
import { Input } from './ui/Input'
import { changeSettings, onSettings, QUALITIES, settings } from './ui/settings'
import { boardTalk, smallTalk } from './ui/smallTalk'
import { Title } from './ui/Title'
import { Effects } from './vfx/Effects'
import { roomShade } from './render/roomShade'
import { planDungeon, planRoom, type RoomData } from './world/Dungeon'
import { harden } from './core/Hardship'
import gameData from './data/content/game.json'
import music from './data/content/music.json'
import quotes from './data/content/quotes.json'
import tales from './data/content/tales.json'
import { Story, type Tale } from './ui/Story'
import interiors from './data/content/worlds/interiors.json'
import { worldLayout as layout, type AllyData, type Look } from './world/layout'
import { Character } from './actors/Character'
import { Physics } from './world/Physics'
import { Weather } from './core/Weather'
import lessonData from './data/content/lessons.json'
import { toneOf } from './core/moods'
import { Lessons } from './core/Lessons'
import weatherData from './data/content/weather.json'
import { Terrain, UNDERGROUND_X, type Point } from './world/terrain'

const TALK_RANGE = 2.8
const TOUCH_RANGE = 2.6
/** Content is balanced for the Babylon game, where foes swarm and rarely miss. */
const FOE_DAMAGE = 2.4
const EXPERIENCE_PER_HEALTH = 0.4
const LORE_EXPERIENCE = 20
const PICKUP_RANGE = 1.5
const LANDMARK_RANGE = 48
/** Metres from a place of the war at which its own tune is played. */
const WAR_REACH = 90
/** Health a second while resting by a fire with nothing hunting you. */
const REST_HEALING = 9
const REST_RANGE = 3.2
const FALLEN_SECONDS = 3
const AUTOSAVE_SECONDS = 30
/** Real seconds for one hour of the day: a day lasts 24 minutes. */
const HOUR_SECONDS = 60
const START_HOUR = 9
const CRITICAL = 1.5
/** How much more a blow does to somebody caught open. */
const OPEN_BONUS = 1.35
/** The light of a thing on the ground, and how many metres high it stands. */
const RARITY = {
  common: { color: 0x7a4a10, beam: 0 },
  uncommon: { color: 0x7fae3c, beam: 0 },
  rare: { color: 0x4f94e0, beam: 2.4 },
  epic: { color: 0xb95fe0, beam: 4 },
  legendary: { color: 0xffa02c, beam: 7 },
}
const NOBODY: Extras[] = []
const LOAD_KEY = 'echoes_of_riftwar_three_load'
const BUILDINGS = new Set(['cottage', 'longhouse', 'townhouse', 'inn', 'smithy', 'hut', 'lighthouse', 'ruin', 'barn', 'chapel', 'stilt_house', 'windmill', 'watermill', 'watchtower'])

/** Let the browser paint the loading screen between heavy steps. */
const breathe = () => new Promise((resolve) => setTimeout(resolve))
const flat = (at: Point, to: THREE.Vector3) => Math.hypot(at[0] - to.x, at[1] - to.z)

/** Something you can walk up to and use. */
interface Thing {
  at: Point
  range: number
  prompt: () => string | null
  use: () => void
}

async function start(): Promise<void> {
  const note = document.getElementById('load-note')!
  const fill = document.getElementById('load-fill')!
  const said = quotes.loading[Math.floor(Math.random() * quotes.loading.length)]
  document.getElementById('load-quote')!.append(Object.assign(document.createElement('q'), { textContent: said.text }), Object.assign(document.createElement('cite'), { textContent: said.by }))
  const canvas = document.getElementById('game') as unknown as HTMLCanvasElement

  // --- Content and rules
  const [items, npcs, enemies, regions, quests, dungeons] = [new ItemManager(), new NPCManager(), new EnemyManager(), new RegionManager(), new QuestManager(), new DungeonContentManager()]
  const models = [...Object.keys(layout.models).filter((id) => id !== 'hero'), 'man', 'woman', 'goblin', 'troll', 'lampkeeper']
  const [assets] = await Promise.all([
    loadAssets(models, settings.quality === 'low', (fraction) => (fill.style.width = `${fraction * 80}%`)),
    ...[items, npcs, enemies, regions, quests, dungeons].map((manager) => manager.load()),
  ])

  // --- World
  note.textContent = 'Drawing the coastline'
  await breathe()
  const terrain = new Terrain(layout)
  const physics = await Physics.create(terrain)
  const stage = new Stage(canvas)
  const { scene, camera } = stage
  note.textContent = 'Planting the forest'
  fill.style.width = '88%'
  await breathe()
  const world = new WorldView(scene, terrain, physics, assets, layout, stage.renderer, settings.quality === 'low')
  const spawnAt = new THREE.Vector3(layout.spawn.at[0], 0, layout.spawn.at[1])
  world.settle(spawnAt)
  const effects = new Effects(scene, terrain)
  const sound = new Sound()
  const voice = new Voice()
  const fauna = new Fauna(scene, assets, terrain, layout.fauna)
  const portraits = new Portraits(stage.renderer, assets)
  const hudRoot = document.getElementById('hud')!
  const hud = new Hud(hudRoot, spellData as SpellData[], terrain, layout.places.filter((place) => BUILDINGS.has(place.asset)).map((place) => place.at), (id) => {
    const look = layout.looks[id] ?? layout.npcs[id]?.model
    return look ? portraits.of(id, look) : null
  })
  fill.style.width = '96%'
  await breathe()

  // --- Session
  const events = new EventBus()
  const skills = skillTree as { branches: Array<{ id: string; name: string; description: string }>; skills: SkillData[] }
  const lore = loreData as LoreData[]
  const spells = spellData as SpellData[]
  const state = new PlayerState(events, skills.skills, setData as SetData[])
  const questJournal = new QuestJournal(quests, items, events)
  const regionProgression = new RegionProgression(regions, events)
  regionProgression.initialize(layout.regionId)
  const saves = new SaveSlots('echoes_of_riftwar_three_save')
  const shared = { itemManager: items, questJournal, regionProgression, onSaveRequested: () => void save() }
  const dialogue = new DialogueController({ ...shared, uiManager: hud })
  dialogue.setPlayer(state)
  const session = new WorldSession({ ...shared, npcManager: npcs, dialogue, ui: hud, events, experienceFor: (enemy) => Math.round(enemy.stats.maxHealth * EXPERIENCE_PER_HEALTH) })

  let seed = Math.floor(Math.random() * 2 ** 31)
  let phase: 'title' | 'create' | 'story' | 'play' = 'title'
  let closeUp = false
  let hero: HeroLook = { ...DEFAULT_HERO }
  let heroName = 'Traveller'
  let hour = START_HOUR
  const weather = new Weather(weatherData)
  /** Thunder on its way: seconds until it is heard, and how loud. */
  const claps: Array<{ in: number; near: number }> = []
  let playSeconds = 0
  let tracked: string | null = null
  /** How hard the war is: one of `hardships` in game.json. */
  let hardship = gameData.hardships[0].id
  let region: RegionData = regions.getRegionById(layout.regionId)!
  /** The house you are in, if you are in one. */
  let room: { name: string; back: Point; update: (delta: number) => void; close: () => void } | null = null
  let delve: { data: DungeonData; toWorld: (position: { x: number; y: number }) => Point; close: () => void } | null = null
  let saving = true

  const player = new Player(scene, assets, composeHero(hero, []), state, physics, terrain, effects)
  const spawnYaw = THREE.MathUtils.degToRad(layout.spawn.yaw)
  player.place(...layout.spawn.at, spawnYaw)
  player.onNoise = (noise) => sound.play(noise, player.position)
  player.onStep = (ground, effort) => sound.step(ground, effort, delve || room ? 0 : weather.wet)
  let worn = ''
  /** Show the hero as they are dressed now, if that has changed. */
  const redress = () => {
    const look = composeHero(hero, Object.values(state.getEquipment()))
    const key = JSON.stringify(look)
    if (key === worn || state.isDead()) return
    worn = key
    player.wear(look)
  }

  const allNpcs = () => regions.getRegions().flatMap((entry) => session.getRegionNpcs(entry))
  /** Rifts that are still open within so many metres, nearest first. */
  const torn = (at: THREE.Vector3, reach: number) => world.rifts.filter((rift) => rift.open.value > 0.01 && rift.at.distanceTo(at) < reach).sort((a, b) => a.at.distanceToSquared(at) - b.at.distanceToSquared(at))
  const people = new People(scene, assets, terrain, physics, layout, allNpcs())
  const steed = new Steed(scene, assets, terrain, (from, to) => people.route(from, to))
  steed.place(layout.horse.at, THREE.MathUtils.degToRad(layout.horse.yaw))
  steed.onStep = (at, effort) => {
    if (at.distanceTo(player.position) > 45) return
    sound.play('hoof', steed.ridden ? undefined : at, 0.45 + effort * 0.6, 1.08 - effort * 0.16)
    if (effort > 0.55) effects.dust(at, 1)
  }
  people.remark = () => weather.remark()
  people.deeds = (where) => layout.deeds.filter(({ quest, region }) => region === where && questJournal.hasCompletedQuest(quest)).flatMap(({ lines }) => lines)
  const finished = (id: string) => questJournal.hasCompletedQuest(id)
  // The title looks out over the land as the war left it.
  world.follow(finished, true)
  /** Changes in the world bring new people to it. */
  const arrivals = () => allNpcs().forEach((data) => (layout.leaves[data.id]?.some((tag) => regionProgression.hasWorldStateTag(tag)) ? people.dismiss(data.id) : people.addResident(data)))
  events.on('WorldStateChanged', arrivals)
  events.on('EntityDefeated', ({ kind }) => kind === 'enemy' && people.stir('cheer', player.position, 30))

  function snapshot(): Omit<GameSaveSnapshot, 'version' | 'savedAtIso'> {
    // A save made underground wakes at the way in.
    const at = room ? room.back : delve ? layout.dungeons[delve.data.entryPoiId].back : [player.position.x, player.position.z]
    return {
      currentRegionId: region.id,
      player: state.getSnapshot({ x: at[0], y: player.position.y, z: at[1] }),
      questJournal: questJournal.getSnapshot(),
      regionProgression: regionProgression.getSnapshot(),
      world: { environmentMode: 'region', activeDungeon: null, dungeonAutoVisitedIds: [] },
      extra: { name: heroName, look: hero, hour, playSeconds, trackedQuestId: tracked, weather: weather.getSnapshot(), hardship, seed, grudges: rivalry.grudges },
    }
  }
  function save(slot: SlotId = 'auto'): boolean {
    return phase === 'play' && saving && !state.isDead() && saves.save(slot, snapshot())
  }
  function restore(slot: SlotId): boolean {
    const found = saves.load(slot)
    if (found.status !== 'ok') return false
    const { player: saved, questJournal: journal, regionProgression: progress, extra } = found.snapshot
    state.restoreFromSnapshot(saved, (id) => items.getItem(id))
    questJournal.restoreFromSnapshot(journal)
    regionProgression.restoreFromSnapshot(progress)
    if (extra) {
      hero = { ...DEFAULT_HERO, ...(extra.look as Partial<HeroLook>) }
      heroName = extra.name
      hour = extra.hour
      playSeconds = extra.playSeconds
      tracked = extra.trackedQuestId
      if (extra.weather) weather.restore(extra.weather)
      hardship = extra.hardship ?? gameData.hardships[0].id
      seed = extra.seed ?? seed
      rivalry.grudges = extra.grudges ?? {}
    }
    const { x, z } = saved.position
    const { bounds } = layout
    const inside = x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ
    if (inside && terrain.waterLevel(x, z) < terrain.height(x, z)) player.place(x, z, spawnYaw)
    arrivals()
    return true
  }

  const foes = new Foes({
    scene, assets, physics, terrain, effects, events, looks: layout.foes, scales: layout.models,
    getEnemy: (id) => { const enemy = enemies.getEnemy(id); return enemy && harden(enemy, gameData.hardships.find((step) => step.id === hardship)) },
    noise: (noise, at) => sound.play(noise, at),
    step: (at, weight) => at.distanceTo(player.position) < 20 && sound.step(footing(terrain, at), 0.6, delve ? 0 : weather.wet, at, weight),
    slammed: (at) => {
      sound.play('slam', at)
      rig.shake(Math.max(0, 0.9 - at.distanceTo(player.position) * 0.05))
    },
    yielded: (foe) => rivalry.yielded(foe),
    route: (from, to) => (delve || room ? null : people.route(from, to)),
    turned: (foe) => {
      sound.play('clang', foe.position)
      chest.copy(foe.position).lerp(player.position, 0.45).setY(player.position.y + 1.35)
      effects.sparks(chest, lean.copy(player.position).sub(foe.position).setY(0.6).normalize(), 1.8)
      number(chest.setY(player.position.y + 2), 'turned', '')
      hitStop = 0.09
      rig.shake(0.35)
    },
    rallied: (foe) => {
      const { calls, taunt } = foe.look
      if (taunt) hud.showNotification(`${foe.data.name}: ${taunt}`, 'warning')
      effects.dust(foe.position.clone(), 26)
      rig.shake(0.6)
      Object.entries(calls ?? {}).forEach(([id, count]) => {
        for (let i = 0; i < count; i++) foes.spawn(id, foe.position.x + Math.cos(i * 2.4) * 4, foe.position.z + Math.sin(i * 2.4) * 4, foe.encounter, '')
      })
    },
    isActive: (id) => questJournal.hasActiveQuest(id) && !questJournal.hasCompletedQuest(id),
  }, layout.encounters)

  // --- Rivals and friends
  /** What people in a fight say, over their heads and aloud. */
  const calls: Array<{ who: { position: THREE.Vector3 }; text: string; left: number }> = []
  const callOut = (id: string, text: string, who: { position: THREE.Vector3 } | null) => {
    if (who) {
      const old = calls.findIndex((call) => call.who === who)
      if (old >= 0) calls.splice(old, 1)
      calls.push({ who, text, left: 2.5 + text.length * 0.06 })
    } else hud.showNotification(text, 'info')
    if (!hud.isTalking()) voice.speak(id, text)
  }
  const rivalry = new Rivalry({
    foes, terrain, looks: layout.foes, say: callOut,
    getEnemy: (id) => { const enemy = enemies.getEnemy(id); return enemy && harden(enemy, gameData.hardships.find((step) => step.id === hardship)) },
    beaten: (foe) => state.addExperience(Math.round(foe.data.stats.maxHealth * EXPERIENCE_PER_HEALTH)),
    take: () => {
      const loose = state.getInventory().filter(({ type }) => type !== 'quest' && type !== 'mount')
      const item = loose[Math.floor(Math.random() * loose.length)]
      if (item) hud.showNotification(`${item.name} was taken from you.`, 'warning')
      return item ? state.removeFromInventory(item.id) : null
    },
    giveBack: (itemId, name) => {
      const item = items.getItem(itemId)
      if (!item) return
      state.addToInventory(item)
      hud.showNotification(`You took ${item.name} back from ${name}.`, 'success')
    },
    heard: (id) => regionProgression.hasWorldStateTag(`heard_${id}`),
    forget: (id) => regionProgression.clearWorldStateTag(`heard_${id}`),
  }, rivalData.rivals as unknown as ConstructorParameters<typeof Rivalry>[1], rivalData)
  /** Whoever is walking with the player. `until` says when a visitor has done what they came for. */
  let ally: { body: Ally; data: AllyData | null; until: (() => boolean) | null; quiet: number } | null = null
  const partWith = () => {
    if (!ally) return
    ally.body.dispose()
    ally = null
  }
  const join = (id: string, look: Look, line: string, power: number, data: AllyData | null, until: (() => boolean) | null) => {
    partWith()
    const beside = player.position.clone().add(new THREE.Vector3(Math.cos(player.yaw) * 2.2, 0, -Math.sin(player.yaw) * 2.2))
    const body = new Ally({ scene, assets, physics, terrain }, id, look, beside, (foe, from) => {
      const damage = Math.max(1, Math.round(state.getDerivedStats().attack * power * (0.85 + Math.random() * 0.3)))
      foe.takeHit(damage, from, false)
      effects.sparks(chest.copy(foe.position).setY(foe.position.y + foe.character.height * 0.6), lean.copy(foe.position).sub(from).setY(0).normalize(), 0.7)
      sound.blow(foe.position, foe.look.struck ?? (foe.look.beast ? 'hide' : 'mail'), !foe.isAlive())
      number(chest.setY(foe.position.y + foe.character.height), String(damage), '')
      if (!foe.isAlive()) fell(foe)
    })
    ally = { body, data, until, quiet: 6 }
    if (line) callOut(id, line, body)
  }
  /** Who should be beside the player, and who should not. */
  function company(delta: number, open: boolean): void {
    const hunted = foes.all.some((foe) => foe.hunting && foe.isAlive())
    rivalry.update(delta, player.position, region.dangerLevel, open && !hunted && !layout.landmarks.some(({ at }) => flat(at, player.position) < 60))
    for (const [id, data] of Object.entries(layout.allies)) {
      const walks = regionProgression.hasWorldStateTag(data.tag)
      const quest = data.beside.find((one) => questJournal.hasActiveQuest(one) && !questJournal.hasCompletedQuest(one) && flat(data.at[one], player.position) < 45)
      if (ally?.data === data ? false : walks || (quest && questJournal.hasCompletedQuest(data.needs))) join(id, data.look, walks && !quest ? '' : data.arrive, data.power, data, walks ? null : () => !quest || flat(data.at[quest], player.position) > 80)
    }
    if (!ally && hunted && !delve && !room && state.getHealth() < state.getMaxHealth() * 0.35 && !state.isDead()) {
      const friend = rivalry.help()
      if (friend) {
        join(friend.id, friend.look, friend.line, 0.8, null, () => !foes.all.some((foe) => foe.hunting && foe.isAlive()))
        state.heal(state.getMaxHealth() * 0.35)
        effects.heal(player.position.clone().setY(player.position.y + 1))
      }
    }
    // Handed over, or gone home: nobody follows on after that.
    if (ally?.data && !ally.until && !regionProgression.hasWorldStateTag(ally.data.tag)) partWith()
    if (ally) {
      // Somebody with no power to strike keeps out of it.
      ally.body.update(delta, player.position, player.yaw, ally.data?.power === 0 ? [] : foes.all)
      ally.quiet -= delta
      const { barks } = ally.data ?? { barks: [] }
      if (hunted && barks.length && ally.quiet < 0) {
        ally.quiet = 14 + Math.random() * 10
        callOut(ally.body.id, barks[Math.floor(Math.random() * barks.length)], ally.body)
      }
      if (ally.until?.() && ally.quiet < 0) partWith()
    }
    for (let i = calls.length - 1; i >= 0; i--) if ((calls[i].left -= delta) < 0) calls.splice(i, 1)
  }

  stage.downpour.ground = (x, z) => Math.max(terrain.height(x, z), terrain.waterLevel(x, z))

  // --- Combat outcomes
  let hitStop = 0
  let fallenFor = 0
  const chest = new THREE.Vector3()
  const lean = new THREE.Vector3()
  /** What the hero is looking at. */
  const sight = new THREE.Vector3()
  Character.viewer = camera.position
  const rig = new CameraRig(camera, physics, terrain, player.yaw)
  rig.snap(player.position)
  const toScreen = (at: THREE.Vector3): [number, number] | null => {
    const p = at.clone().project(camera)
    return p.z > 1 ? null : [((p.x + 1) / 2) * window.innerWidth, ((1 - p.y) / 2) * window.innerHeight]
  }
  const number = (at: THREE.Vector3, text: string, kind: '' | 'big' | 'hurt' | 'heal') => {
    const screen = toScreen(at)
    if (screen) hud.popNumber(...screen, text, kind)
  }

  const moteColor = new THREE.Color()
  const bags: Array<{ mesh: THREE.Mesh; beam: THREE.Object3D | null; item: ItemData }> = []
  const bagShape = new THREE.IcosahedronGeometry(0.2, 1).scale(1, 0.85, 1)
  const bagCloth = Object.fromEntries(Object.entries(RARITY).map(([rarity, { color }]) => [rarity, new THREE.MeshStandardMaterial({ color: 0x9a7440, emissive: color, emissiveIntensity: 0.55, roughness: 1 })]))
  /** Leave something on the ground. The rarer it is, the further off it can be seen. */
  const drop = (item: ItemData, at: THREE.Vector3) => {
    const mesh = new THREE.Mesh(bagShape, bagCloth[item.rarity])
    mesh.castShadow = true
    mesh.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.2, (Math.random() - 0.5) * 1.6))
    scene.add(mesh)
    const { color, beam } = RARITY[item.rarity]
    bags.push({ mesh, beam: beam ? effects.beam(mesh.position, color, beam) : null, item })
    if (beam >= RARITY.epic.beam) {
      sound.play('treasure', at)
      effects.ring(mesh.position, new THREE.Color(color), beam * 0.45, 1.3)
    }
  }
  const strikeFoe = (foe: Foe, swing: { damage: number }) => {
    const finisher = swing.damage > 1.5
    const lucky = Math.random() < state.getSkillBonus('crit')
    const bonus = 1 + (finisher ? state.getSkillBonus('finisher') : 0) + (player.justRolled > 0 ? state.getSkillBonus('counter') : 0)
    const met = foe.meet(player.position, finisher)
    if (met === 'blocked') {
      sound.play('clang', foe.position)
      chest.copy(foe.position).lerp(player.position, 0.3).setY(foe.position.y + foe.character.height * 0.72)
      effects.sparks(chest, lean.copy(player.position).sub(foe.position).setY(0.4).normalize(), 0.9)
      number(chest.setY(foe.position.y + foe.character.height), 'blocked', '')
      hitStop = 0.04
      return
    }
    if (met === 'broken') sound.play('clang', foe.position)
    const damage = rivalry.through(foe, Math.round((foe.open > 0 ? OPEN_BONUS : 1) * state.getDerivedStats().attack * swing.damage * bonus * (lucky ? CRITICAL : 1) * (0.9 + Math.random() * 0.2)), 'blade')
    const power = state.getEquipment().weapon?.power
    if (power?.kind === 'burn') foe.ignite(power.amount, 3)
    else if (power?.kind === 'chill') foe.chilled = power.amount
    else if (power?.kind === 'leech') state.heal(damage * power.amount)
    foe.takeHit(damage, player.position, finisher)
    chest.copy(foe.position).setY(foe.position.y + foe.character.height * 0.6)
    lean.copy(foe.position).sub(player.position).setY(0).normalize()
    effects.sparks(chest.addScaledVector(lean, -0.25), lean, finisher || lucky ? 1.5 : 1)
    number(chest.setY(foe.position.y + foe.character.height), lucky ? `${damage}!` : String(damage), finisher || lucky ? 'big' : '')
    sound.blow(foe.position, foe.look.struck ?? (foe.look.beast ? 'hide' : 'mail'), finisher || !foe.isAlive())
    hitStop = finisher || !foe.isAlive() ? 0.085 : 0.055
    rig.shake(finisher ? 0.5 : 0.28)
    if (!foe.isAlive()) fell(foe)
  }
  /** A foe is down: what that gives you. */
  const fell = (foe: Foe) => {
    const breath = state.getSkillBonus('onKill')
    if (breath) state.heal(breath)
    const drops = session.defeatEnemy(foe.data, foe.key, state, () => Math.random() * (1 - state.getSkillBonus('luck')))
    const find = rollFind(foe.look.heavy && foe.data.isElite ? 'boss' : 'foe', region.dangerLevel, items.getItems(), Math.random, state.getSkillBonus('luck'))
    for (const item of find ? [...drops, find] : drops) drop(item, foe.position)
  }
  const magic = new Magic({
    effects, physics, terrain, state, player,
    foes: () => foes.all,
    noise: (noise, at) => sound.play(noise, at),
    shake: (amount) => rig.shake(amount),
    hurt: (foe, damage, from, heavy, means) => {
      if (!foe.isAlive()) return
      const dealt = rivalry.through(foe, Math.max(1, Math.round(damage)), means)
      foe.takeHit(dealt, from, heavy, from === foe.position)
      number(chest.copy(foe.position).setY(foe.position.y + foe.character.height), String(dealt), heavy ? 'big' : '')
      if (heavy) hitStop = 0.06
      if (!foe.isAlive()) fell(foe)
    },
  })
  const prey = {
    position: player.position,
    alive: true,
    swinging: false,
    turns: (from: THREE.Vector3) => player.turns(from),
    hit: (attack: number, from: THREE.Vector3, force: number) => {
      const damage = state.takeDamage(attack * FOE_DAMAGE)
      chest.copy(player.position).setY(player.position.y + 1.9)
      if (!damage) {
        sound.play(state.isInvulnerable() ? 'pass' : 'clang', player.position)
        return number(chest, state.isInvulnerable() ? 'dodged' : 'warded', '')
      }
      player.stagger(from, force)
      number(chest, String(damage), 'hurt')
      sound.play('hit', player.position)
      sound.play('hurt', player.position)
      if (force > 6) sound.play('slam', player.position)
      effects.sparks(chest.setY(player.position.y + 1.1), lean.copy(player.position).sub(from).setY(0).normalize(), 0.7)
      rig.shake(force > 6 ? 0.8 : 0.45)
      hud.flashHurt()
      hitStop = 0.05
      if (state.isDead()) {
        player.die()
        rivalry.end('won')
        magic.clear()
        book.close()
        hud.hideDialogue()
        fallenFor = FALLEN_SECONDS
        hud.setFallen(true)
        sound.cue('fallen')
      }
    },
  }
  events.on('PlayerLeveledUp', ({ level }) => {
    sound.play('level')
    hud.announcePlace(`Level ${level}`)
    hud.showNotification(`You are now level ${level}, with a skill point to spend.`, 'success')
    effects.heal(player.position.clone().setY(player.position.y + 1))
  })
  events.on('QuestStarted', ({ questId, title }) => {
    hud.announcePlace(title, undefined, 'New quest')
    sound.play('quest')
    const following = questJournal.getViewState().find((quest) => quest.id === tracked)
    if (!following || following.complete) tracked = questId
  })
  events.on('QuestCompleted', ({ questId, title }) => {
    if (questId === layout.horse.quest) {
      steed.loyal = true
      hud.showNotification(layout.horse.yours, 'success')
    }
    hud.announcePlace(title, undefined, 'Quest complete')
    // The war's own quests get the whole band.
    if (music.triumphs.includes(questId)) sound.cue('triumph')
    else sound.play('complete')
    if (questId === tracked) tracked = questJournal.getViewState().find((quest) => !quest.complete && quest.id !== questId)?.id ?? null
    world.follow(finished)
    people.follow(finished)
    arrivals()
    const tidings = layout.tidings[questId]
    if (tidings) hud.showNotification(tidings, 'info')
  })

  // --- Where a quest wants you
  const whereIs = (type: string | undefined, target: string | undefined): Point | null => {
    if (!target) return null
    const { x, z } = player.position
    if (type === 'visit') {
      if (layout.pois[target]) return layout.pois[target].at
      const home = dungeons.getDungeons().find((data) => data.interactables.some((entry) => entry.questVisitId === target))
      if (!home) return null
      const inside = home.interactables.find((entry) => entry.questVisitId === target)!
      return delve?.data.id === home.id ? delve.toWorld(inside.position) : layout.dungeons[home.entryPoiId].at
    }
    if (type === 'kill') {
      const live = foes.all.filter((foe) => foe.data.id === target && foe.isAlive()).map((foe): Point => [foe.position.x, foe.position.z])
      const camps = layout.encounters.filter((camp) => camp.foes[target]).map((camp) => camp.at)
      const lairs = dungeons.getDungeons().filter((data) => data.encounters.some((entry) => entry.enemyIds.includes(target))).map((data) => layout.dungeons[data.entryPoiId].at)
      const special = regions.getRegions().flatMap((entry) => (entry.specialEncounters ?? []).filter((one) => one.enemyId === target).map((one) => layout.pois[one.poiId].at))
      const options = live.length ? live : [...camps, ...special, ...lairs]
      return options.sort((a, b) => Math.hypot(a[0] - x, a[1] - z) - Math.hypot(b[0] - x, b[1] - z))[0] ?? null
    }
    const someone = people.all.find((person) => person.data && (person.data.id === target || Object.values(person.data.dialogueTree).some((node) => node.options?.some((option) => option.actions?.includes(`talk:${target}`)))))
    return someone ? [someone.position.x, someone.position.z] : null
  }
  const goal = (): Point | null => {
    const quest = questJournal.getViewState().find((entry) => entry.id === tracked && !entry.complete)
    const next = quest?.objectives.find((objective) => !objective.complete && objective.open)
    return next ? whereIs(next.type, next.targetId) : null
  }
  const marksFor = new Map<Person, 'offer' | 'return' | null>()
  const refreshMarks = () => people.all.forEach((person) => person.data && marksFor.set(person, dialogue.getQuestMark(person.data)))

  // --- Conversation
  let partner: Person | null = null
  /** Seconds the partner's lips keep moving. */
  let speech = 0
  hud.onSpeech = (text, npcId) => {
    speech = 0.5 + text.length * 0.045
    if (partner) people.voice(partner, text)
    // Whoever listens feels some of it too.
    const tone = toneOf(text)
    if (tone) player.character.face?.show(tone === 'afraid' ? 'grim' : tone, 1 + text.length * 0.04)
    voice.speak(npcId, text)
  }
  hud.onSilence = () => voice.hush()
  // Lips stop when the voice does, not when the guess runs out.
  voice.onTalk = (talking) => {
    sound.duck(talking)
    speech = talking ? 60 : 0
  }
  const converse = (data: NpcData, person: Person | null) => {
    partner = person
    player.interact()
    if (person) people.attend(person)
    dialogue.startDialogue({
      getData: () => data, getName: () => data.name, getRole: () => data.role, getDialogueTree: () => data.dialogueTree,
      endConversation: () => {
        if (person) people.release(person)
        partner = null
        refreshMarks()
      },
    })
  }
  const talkTo = (person: Person) => {
    if (person.data) dialogue.applyQuestResult(questJournal.onTalk(person.data.id, state))
    converse(person.data ?? smallTalk(person, layout, player.position, rivalry.gossip()), person)
  }

  // --- Things to use
  const things: Thing[] = []
  for (const entry of lore) {
    const at = (layout.lore as Record<string, Point>)[entry.id]
    if (at) things.push({
      at, range: TOUCH_RANGE,
      prompt: () => `Read ${entry.title}`,
      use: () => {
        const tag = `lore:${entry.id}`
        if (!regionProgression.hasWorldStateTag(tag)) {
          regionProgression.setWorldStateTag(tag)
          state.addExperience(LORE_EXPERIENCE)
        }
        sound.play('page')
        book.showLore(entry.id)
      },
    })
  }
  layout.chests.forEach(({ at, items: inside }, i) => things.push({
    at, range: TOUCH_RANGE,
    prompt: () => (regionProgression.hasWorldStateTag(`chest:${i}`) ? null : 'Open the chest'),
    use: () => {
      regionProgression.setWorldStateTag(`chest:${i}`)
      sound.play('chest', player.position)
      player.interact()
      const find = rollFind('chest', region.dangerLevel, items.getItems(), Math.random, state.getSkillBonus('luck'))
      for (const item of [...inside.map((id) => items.getItem(id)), find]) {
        if (!item) continue
        state.addToInventory(item)
        hud.showNotification(`Found ${item.name}`, 'success')
      }
    },
  }))
  for (const board of layout.boards) things.push({
    at: board.at, range: TOUCH_RANGE,
    prompt: () => 'Read the notice board',
    use: () => converse(boardTalk(questJournal.offered(board.bounties).map((id) => quests.getQuest(id)!)), null),
  })
  for (const [poiId, { at }] of Object.entries(layout.dungeons)) things.push({
    at, range: 6,
    prompt: () => `Enter ${dungeons.getDungeons().find((data) => data.entryPoiId === poiId)?.name}`,
    use: () => descend(dungeons.getDungeons().find((data) => data.entryPoiId === poiId)!),
  })

  // Every house can be entered. The room is put up when you go in and taken down when you leave.
  const doors: Array<{ at: Point; house: number }> = []
  for (const [house, place] of layout.places.entries()) {
    const data = (interiors.houses as unknown as Record<string, RoomData>)[place.asset]
    const front = Math.max(...(assets.colliders[place.asset] ?? []).map(([, , z, , , depth]) => z + depth))
    if (!data || !Number.isFinite(front)) continue
    const turn = THREE.MathUtils.degToRad(place.yaw ?? 0)
    const step = (out: number): Point => [place.at[0] + Math.sin(turn) * (front + out), place.at[1] + Math.cos(turn) * (front + out)]
    doors.push({ at: step(1.1), house })
    things.push({ at: step(0.3), range: 2, prompt: () => (delve || room ? null : interiors.prompt), use: () => visit(data, step(1.1), turn, house) })
  }
  function visit(data: RoomData, back: Point, yaw: number, house: number): void {
    const plan = planRoom(data)
    const hoard = `house:${house}`
    const nook = isHidden(seed, house) ? plan.toWorld(plan.nook) : null
    if (nook) plan.pieces.push({ asset: 'chest', at: nook, yaw: 0 })
    const lower = world.raise(plan.pieces, [])
    const shade = roomShade(data, plan, assets.colliders)
    stage.scene.add(shade)
    const lights = (data.lights ?? data.goods.filter(({ asset }) => asset === 'candle_stand' || asset === 'hearth').map(({ asset, at: [x, z] }) => (asset === 'hearth' ? [x, 1.3, z + 1.3, 7] : [x, 1.9, z + 0.2, 5])))
      .map(([x, y, z, power]) => ({ at: new THREE.Vector3(plan.toWorld([x, z])[0], y, plan.toWorld([x, z])[1]), power, reach: 14, nightOnly: false }))
    const dim = world.kindle(lights)
    const stands = plan.toWorld(data.stand)
    // Whoever lives nearest is at home, if they have no story of their own.
    const owner = people.all.filter((person) => !person.data && typeof person.look !== 'string').sort((a, b) => Math.hypot(a.position.x - back[0], a.position.z - back[1]) - Math.hypot(b.position.x - back[0], b.position.z - back[1]))[0]
    const host = owner && new Character(assets, { ...(owner.look as Look), wear: (owner.look as Look).wear.filter((part) => !/^(held|off)_/.test(part)) })
    if (host) {
      host.guarded = false
      host.root.position.set(stands[0], 0, stands[1])
      stage.scene.add(host.root)
    }
    const bed = data.goods.find(({ asset }) => asset === 'bed')
    const inside: Thing[] = [{ at: plan.door, range: 1.3, prompt: () => interiors.leave, use: () => leaveRoom() }]
    if (host) inside.push({ at: stands, range: 2.2, prompt: () => `Talk to ${owner.name}`, use: () => converse(smallTalk(owner, layout, { x: back[0], z: back[1] }), null) })
    if (nook) inside.push({
      at: nook, range: 1.7, prompt: () => (regionProgression.hasWorldStateTag(hoard) ? null : fortune.words.chest),
      use: () => {
        regionProgression.setWorldStateTag(hoard)
        sound.play('chest', player.position)
        player.interact()
        const find = rollFind('hidden', region.dangerLevel, items.getItems())
        if (!find) return
        state.addToInventory(find)
        hud.showNotification(`Found ${find.name}`, 'success')
        save()
      },
    })
    if (bed) inside.push({
      at: plan.toWorld(bed.at), range: 2, prompt: () => interiors.sleep,
      use: () => {
        hour = 7
        state.heal(state.getMaxHealth())
        hud.showNotification(interiors.slept, 'success')
        save()
      },
    })
    things.push(...inside)
    room = {
      name: data.name, back,
      update: (delta) => {
        if (!host) return
        const gap = Math.atan2(player.position.x - stands[0], player.position.z - stands[1]) - host.root.rotation.y
        host.root.rotation.y += Math.atan2(Math.sin(gap), Math.cos(gap)) * Math.min(1, delta * 3)
        if (host.face) {
          host.face.talking = hud.isTalking() && speech > 0
          host.face.voice = voice.mouth()
        }
        host.update(delta, 0)
      },
      close: () => {
        lower()
        dim()
        shade.removeFromParent()
        shade.geometry.dispose()
        shade.material.dispose()
        host?.root.removeFromParent()
        host?.dispose()
        inside.forEach((thing) => things.splice(things.indexOf(thing), 1))
        player.place(...back, yaw)
      },
    }
    sound.play('door')
    stage.indoors = rig.indoors = true
    rig.zoom(9)
    player.place(...plan.door, Math.PI)
    rig.yaw = Math.PI
    rig.snap(player.position)
    hud.announcePlace(data.name)
  }
  function leaveRoom(): void {
    if (!room) return
    room.close()
    room = null
    stage.indoors = rig.indoors = false
    sound.play('door')
    world.settle(player.position)
    rig.yaw = player.yaw
    rig.snap(player.position)
  }

  function descend(data: DungeonData): void {
    const plan = planDungeon(data)
    const props = data.interactables.filter(({ kind }) => kind !== 'exit').map(({ position }) => ({ asset: 'chest', at: plan.toWorld(position), yaw: -90 }))
    const lower = world.raise([
      ...plan.floors.map((at) => ({ asset: 'delve_floor', at, yaw: 0 })),
      ...plan.walls.map((wall) => ({ ...wall, asset: 'delve_wall' })),
      ...props,
      ...plan.stands.map((at) => ({ asset: 'candle_stand', at, yaw: 0 })),
    ], plan.torches)
    const dim = world.kindle(plan.stands.map(([x, z]) => ({ at: new THREE.Vector3(x, 2.4, z), power: 95, reach: 24, nightOnly: false })))
    const inside: Thing[] = data.interactables.filter(({ activation }) => activation === 'interact').map((entry) => ({
      at: plan.toWorld(entry.position), range: TOUCH_RANGE,
      prompt: () => (session.isInteractableResolved(entry.id) ? null : entry.kind === 'exit' ? 'Climb out' : `Search the ${entry.label}`),
      use: () => useInside(entry),
    }))
    things.push(...inside)
    const spawns = session.enterDungeon(data, state)
    delve = {
      data, toWorld: plan.toWorld,
      close: () => {
        lower()
        dim()
        foes.dismiss((foe) => foe.encounter === -2 || foe.encounter === RIVAL)
        inside.forEach((thing) => things.splice(things.indexOf(thing), 1))
      },
    }
    for (const { key, enemyId, position } of spawns) foes.spawn(enemyId, ...plan.toWorld(position), -2, key)
    player.place(...plan.toWorld(data.startPosition), Math.PI / 2)
    rig.yaw = player.yaw
    rig.snap(player.position)
    hud.announcePlace(data.name)
  }
  function surface(at?: Point): void {
    if (!delve) return
    const back = at ?? layout.dungeons[delve.data.entryPoiId].back
    delve.close()
    delve = null
    session.enterRegion(region)
    player.place(...back, 0)
    world.settle(player.position)
    rig.yaw = 0
    rig.snap(player.position)
  }
  function useInside(entry: DungeonInteractableData): void {
    player.interact()
    if (session.useInteractable(entry, state) === 'exit') surface()
  }

  // --- Interface
  const reload = (slot: SlotId | null) => {
    saving = false
    if (slot) sessionStorage.setItem(LOAD_KEY, slot)
    location.reload()
  }
  const book = new Book(hudRoot, {
    player: state, heroName: () => heroName, portrait: () => { const look = composeHero(hero, Object.values(state.getEquipment())); return portraits.of(`hero:${JSON.stringify(look)}`, look, true) }, quests: () => questJournal.getViewState(), tracked: () => tracked, track: (id) => (tracked = id), goal,
    rivals: () => rivalry.known().map(({ look, ...rival }) => ({ ...rival, portrait: portraits.of(`rival:${rival.id}:${rival.lost}:${rival.scars}`, look) })),
    itemName: (id) => items.getItem(id)?.name ?? id,
    haunts: () => rivalry.known().flatMap(({ rests }) => (rests ? [rests.at] : [])),
    lore, hasRead: (id) => regionProgression.hasWorldStateTag(`lore:${id}`), skills,
    map: hud.map, terrain, marks: layout.landmarks,
    people: () => people.all.flatMap((person) => (person.data ? [{ at: [person.position.x, person.position.z] as Point, mark: marksFor.get(person) ?? null }] : [])),
    where: () => (delve ? { x: layout.dungeons[delve.data.entryPoiId].at[0], z: layout.dungeons[delve.data.entryPoiId].at[1], yaw: player.yaw } : { x: player.position.x, z: player.position.z, yaw: player.yaw }),
    hardships: gameData.hardships, hardship: () => hardship, setHardship: (id) => (hardship = id),
    saves, save, load: reload, quit: () => { save(); reload(null) },
    notify: (message, type) => hud.showNotification(message, type),
  })
  const lessons = new Lessons(lessonData, (id) => regionProgression.hasWorldStateTag(`lesson:${id}`), (id) => regionProgression.setWorldStateTag(`lesson:${id}`))
  /** Notice what the player has just done, and show the next thing to try. */
  function teach(busy: boolean): void {
    const speed = Math.hypot(player.velocity.x, player.velocity.z)
    if (hud.isTalking()) lessons.did('talk')
    else if (input.wasPressed('KeyJ', 'Mouse0')) lessons.did('strike')
    if (speed > 2) lessons.did('move')
    if (speed > 6 && input.isHeld('ShiftLeft', 'ShiftRight')) lessons.did('sprint')
    if (input.wasPressed('Space')) lessons.did('roll')
    if (input.wasPressed('KeyL')) lessons.did('journal')
    if (input.wasPressed('KeyI', 'Tab')) lessons.did('pack')
    if (input.wasPressed('KeyM')) lessons.did('map')
    hud.setLesson(lessons.current(), !busy)
  }
  const begin = () => {
    phase = 'play'
    world.follow(finished, true)
    people.follow(finished)
    arrivals()
    // A horse you already own waits beside you.
    steed.loyal = questJournal.hasCompletedQuest(layout.horse.quest)
    if (steed.loyal) steed.place([player.position.x + Math.cos(player.yaw) * 2.6, player.position.z - Math.sin(player.yaw) * 2.6], player.yaw)
    // Somebody who has already been given work knows how to walk.
    if (questJournal.getViewState().length && lessons.current()?.id === 'move') for (const { done } of lessonData) lessons.did(done)
    stage.setShadowReach(SHADOW_REACH)
    region = regions.getRegionById(terrain.zoneAt(player.position.x, player.position.z).region) ?? region
    session.enterRegion(region)
    redress()
    refreshMarks()
    world.settle(player.position)
    rig.yaw = player.yaw
    rig.snap(player.position)
    hud.setVisible(true)
    canvas.focus()
  }
  const story = new Story(document.body)
  const cast = new Cast(scene, assets, terrain, (who, turn) => {
    if (who === 'hero') return { look: composeHero(hero, Object.values(state.getEquipment())) }
    const foe = layout.foes[who]
    return foe ? { look: foe.looks?.[turn % foe.looks.length] ?? foe.look!, scale: foe.scale } : { look: layout.looks[who] }
  })
  story.narrate = (text) => voice.narrate(text)
  story.hush = () => voice.hush()
  /** Show a tale: the camera goes where it says, and comes back when it is over. */
  function tell(id: string, then: () => void): void {
    const now = hour
    phase = 'story'
    hud.setVisible(false)
    story.play((tales as unknown as Tale[]).find((tale) => tale.id === id)!, () => {
      hour = now
      cast.dismiss()
      weather.set('clear', 1, true)
      then()
    })
  }
  const title = new Title(document.body, saves, {
    load: (slot) => {
      if (!restore(slot)) hud.showNotification('That save could not be read, so this is a new game.', 'warning')
      begin()
    },
    begin: (name, look, origin) => {
      ;[hero, heroName] = [look, name]
      for (const id of gameData.origins.find((entry) => entry.id === origin)?.items ?? []) {
        const item = items.getItem(id)
        if (item) state.addToInventory(item)
      }
      player.place(...(gameData.start.at as Point), THREE.MathUtils.degToRad(gameData.start.yaw))
      tell('prologue', () => {
        begin()
        save()
      })
    },
    tell: (id) => tell(id, () => title.show()),
    preview: (look, close = false) => {
      closeUp = close
      if (look) player.place(...(gameData.start.at as Point), THREE.MathUtils.degToRad(gameData.start.yaw))
      world.settle(player.position)
      phase = look ? 'create' : 'title'
      if (!look) return
      hero = look
      redress()
    },
  })
  document.addEventListener('click', (event) => (event.target as HTMLElement).closest?.('button') && sound.play('tap'))
  onSettings((settings) => {
    sound.setVolumes(settings.volume, settings.music)
    voice.setVolume(settings.volume * settings.voice)
    stage.setQuality(settings.quality)
    world.reach = { low: 0.5, medium: 0.75, high: 1, ultra: 1.35 }[settings.quality]
    rig.speed = settings.cameraSpeed
    rig.steady = !settings.shake
    document.documentElement.style.setProperty('--text', String(settings.textSize))
  })

  // --- Loop
  const input = new Input(canvas, hudRoot)
  const caster = new THREE.Raycaster()
  const aimPlane = new THREE.Plane()
  const aimPoint = new THREE.Vector3()
  const debug = new URLSearchParams(location.search).has('debug')
  let here = ''
  /** Seconds the sword stays up after a swing. */
  let readied = 0
  let autosave = AUTOSAVE_SECONDS
  let marksDue = 0
  let frames = 0
  let framesSince = performance.now()

  /** 0 with nobody hunting you, a little for one wolf, 1 for a crowd or for somebody with a name. */
  const danger = (at: THREE.Vector3): number => Math.min(1, foes.all.reduce((sum, foe) => sum + (foe.hunting && foe.isAlive() && foe.position.distanceTo(at) < 30 ? (foe.look.heavy ? 0.75 : 0.18) : 0), 0))
  let around: Surroundings | null = null
  let listenIn = 0
  /** Work out, a few times a second, what can be heard from a place. */
  function listen(real: number, at: THREE.Vector3): void {
    if (!around || (listenIn -= real) < 0) {
      listenIn = 0.3
      const underground = delve !== null || room !== null
      const zone = terrain.zoneAt(at.x, at.z)
      const nearest = <T extends { x: number; z: number }>(spots: T[]): T | null => spots.reduce<T | null>((best, spot) => (!best || Math.hypot(spot.x - at.x, spot.z - at.z) < Math.hypot(best.x - at.x, best.z - at.z) ? spot : best), null)
      const water: Array<{ x: number; z: number }> = []
      for (const reach of underground ? [] : [0, 7, 15, 25]) {
        for (let i = 0; i < (reach ? 8 : 1); i++) {
          const [x, z] = [at.x + Math.cos(i * 0.785) * reach, at.z + Math.sin(i * 0.785) * reach]
          if (terrain.waterLevel(x, z, true) > terrain.height(x, z)) water.push({ x, z })
        }
      }
      const folk = underground ? [] : people.all.filter((person) => person.character && !person.indoors && person.position.distanceTo(at) < 30)
      const middle = folk.reduce((sum, { position }) => ({ x: sum.x + position.x / folk.length, z: sum.z + position.z / folk.length }), { x: 0, z: 0 })
      const shore = terrain.coastX(at.z)
      around = {
        underground, indoors: room !== null, hour, biome: zone.biome, night: stage.night,
        wind: THREE.MathUtils.clamp(0.3 + at.y / 70 + (['moor', 'high', 'snow'].includes(zone.biome) ? 0.3 : 0), 0, 1),
        rain: weather.air.rain, hail: weather.air.hail, grit: weather.air.dust, wet: weather.wet, gale: THREE.MathUtils.clamp(weather.air.wind * 1.7 - 0.7, 0, 1),
        leaves: underground ? 0 : terrain.coverAt(at.x, at.z).forest,
        sea: underground || at.x - shore > 130 ? null : { x: Math.min(at.x, shore), z: at.z },
        stream: nearest(water),
        fire: nearest(world.fires.filter((fire) => fire.distanceTo(at) < 16)),
        rift: underground ? null : nearest(torn(at, 60).map((rift) => rift.at)), riftOpen: torn(at, 60)[0]?.open.value ?? 0,
        crowd: folk.length > 1 ? middle : null, crowdSize: folk.length,
        anvil: underground ? null : people.all.find((person) => person.character && person.doing === 'Hammer' && !person.path.length && person.position.distanceTo(at) < 75)?.position ?? null,
        animal: underground ? null : fauna.within(at, 55),
        threat: phase === 'play' && !state.isDead() ? danger(at) : 0,
        war: !underground && layout.landmarks.some((mark) => music.war.includes(mark.name) && flat(mark.at, at) < WAR_REACH),
      }
    }
    sound.update(real, { x: at.x, z: at.z, yaw: phase === 'play' ? rig.yaw : 0 }, around!)
  }

  /** Before play: a slow turn over a town, a tale, or a close look at the hero. */
  function showcase(delta: number, time: number): void {
    const creating = phase === 'create'
    const told = phase === 'story' ? story.advance(delta) : null
    if (phase === 'play') return
    stage.setShadowReach(creating ? SHADOW_REACH : 95)
    player.character.guarded = false
    const at = player.position
    if (told) {
      const { eye: [from, to], aim, sky } = told.shot
      if (told.spent <= delta) world.settle(chest.set(aim[0], 0, aim[1]))
      cast.update(delta, told.shot.cast ?? NOBODY, told.next?.cast ?? NOBODY, told.spent)
      const t = THREE.MathUtils.smootherstep(told.t, 0, 1)
      const point = (out: THREE.Vector3, [x, z, up]: number[]) => out.set(x, Math.max(terrain.height(x, z), terrain.waterLevel(x, z)) + up, z)
      if (weather.kind !== sky) weather.set(sky, 5, true)
      weather.update(delta, 0, 'farm')
      rig.hold(point(chest, from).lerp(point(lean, to), t), point(lean, aim))
    } else if (creating) {
      player.yaw += input.takeCamera(0).turn
      player.character.update(delta, 0)
      player.character.root.rotation.y = player.yaw + Math.sin(time * 0.35) * (closeUp ? 0.25 : 0.5)
      const [sin, cos] = [Math.sin(player.yaw), Math.cos(player.yaw)]
      const [gap, side, eye, aim] = closeUp ? [1.15, innerWidth > 760 ? 0.2 : 0, 1.68, 1.6] : [3.3, innerWidth > 760 ? 0.55 : 0, 1.5, 1.02]
      rig.hold(chest.set(at.x + sin * gap - cos * side, at.y + eye, at.z + cos * gap + sin * side), lean.set(at.x - cos * side, at.y + aim, at.z + sin * side))
    } else {
      const angle = time * 0.03 + 2.6
      const { at: [x, z], reach, height } = gameData.titleScene
      const ground = terrain.height(x, z)
      rig.hold(chest.set(x + Math.sin(angle) * reach, ground + height, z + Math.cos(angle) * reach), lean.set(x, ground + 5, z))
    }
    const focus = creating ? at : lean
    fauna.update(delta, time, focus)
    people.update(delta, focus, stage.night, () => {})
    for (const fire of world.fires) if (fire.distanceTo(focus) < 90) effects.fire(fire, delta)
    for (const rift of torn(focus, 90)) effects.rift(rift.at, delta * rift.open.value)
    world.update(time, focus, stage.night)
    listen(delta, focus)
    effects.update(delta, stage.lines, camera.fov)
    stage.setHour(told ? told.shot.hour : creating ? 10 : gameData.titleScene.hour, false, told ? weather : null)
    input.takeCamera(delta)
    input.endFrame()
  }

  /** What shows in the hero's face and breath: the fight, the wounds, the run just finished, and whoever is near. */
  function bear(talking: boolean): void {
    const { character } = player
    const { face } = character
    const hurt = state.getHealth() / state.getMaxHealth()
    const spent = 1 - state.getMana() / Math.max(1, state.getMaxMana())
    character.winded = state.isDead() ? 0 : THREE.MathUtils.clamp(Math.max((0.35 - hurt) * 2.4, (spent - 0.45) * 1.6), 0, 1)
    if (!face || face.mood === 'dead') return
    const foe = foes.all.filter((foe) => foe.hunting && foe.isAlive()).sort((a, b) => a.position.distanceToSquared(player.position) - b.position.distanceToSquared(player.position))[0]
    const friend = talking ? partner : foe ? null : people.nearest(player.position, 5)
    face.mood = foe ? 'fierce' : character.winded > 0.25 ? 'weary' : talking ? 'warm' : 'plain'
    face.polite = talking
    face.gaze = foe ? sight.copy(foe.position).setY(foe.position.y + foe.character.height * 0.85) : friend ? sight.copy(friend.position).setY(friend.position.y + 1.62) : null
  }

  function step(real: number, time: number): void {
    input.poll(real)
    if (phase !== 'play') return showcase(real, time)
    const paused = book.isOpen()
    const talking = hud.isTalking()
    hitStop = Math.max(0, hitStop - real)
    const delta = paused ? 0 : hitStop > 0 ? real * 0.06 : real
    playSeconds += delta
    hour = (hour + delta / HOUR_SECONDS) % 24

    if (talking) hud.dialogueKey((code) => input.wasPressed(code))
    else if (!state.isDead()) {
      if (input.wasPressed('KeyI', 'Tab', 'KeyK', 'KeyL', 'KeyM')) sound.play('page')
      if (input.wasPressed('KeyI', 'Tab')) book.toggle('pack')
      if (input.wasPressed('KeyK')) book.toggle('skills')
      if (input.wasPressed('KeyL')) book.toggle('journal')
      if (input.wasPressed('KeyM')) book.toggle('map')
      if (input.wasPressed('Escape')) paused ? book.close() : book.show('menu')
    }

    teach(paused || talking || state.isDead())
    speech -= delta
    if (partner) partner.speaking = speech > 0
    if (partner?.character?.face) partner.character.face.voice = voice.mouth()
    bear(talking)
    state.tick(delta)
    prey.alive = !state.isDead()
    prey.swinging = player.swinging
    if (input.wasPressed('KeyJ', 'Mouse0')) readied = 4
    const asked = talking || paused ? undefined : spells.find((_, i) => input.wasPressed(`Digit${i + 1}`))
    readied -= delta
    player.character.guarded = readied > 0 || foes.all.some((foe) => foe.hunting && foe.isAlive())
    redress()
    aimPlane.set(THREE.Object3D.DEFAULT_UP, -player.position.y - 0.8)
    caster.setFromCamera(input.mouse as THREE.Vector2, camera)
    const aim = input.points() ? caster.ray.intersectPlane(aimPlane, aimPoint) : null
    const hunted = foes.all.some((foe) => foe.hunting && foe.isAlive())
    if (delta > 0) {
      if (asked) player.dismount()
      player.update(delta, talking || state.isDead() ? null : input, rig.yaw, aim, foes.all, (target, swing) => strikeFoe(target as Foe, swing))
      foes.update(delta, prey)
      if (asked) {
        const answer = magic.cast(asked, aim)
        if (answer === 'cast') {
          readied = 4
          if (!hunted) people.stir('spell', player.position, 14)
        }
        else if (answer === 'tired') hud.showNotification('You have not the focus for that yet.', 'warning')
        else if (answer === 'unknown') hud.showNotification(`You have not learned ${asked.name}. Press K to see The Quiet Art.`, 'info')
      }
      magic.update(delta)
      company(delta, !delve && !room && !talking && !state.isDead())
      room?.update(delta)
      if (!steed.ridden) {
        steed.update(delta, time, player.position, player.yaw, !delve && !room && !hunted)
        // Nobody walks through a horse.
        const gap = flat([steed.position.x, steed.position.z], player.position)
        if (!delve && !room && gap < 0.8 && gap > 0.01) player.nudge(((player.position.x - steed.position.x) / gap) * (0.8 - gap), ((player.position.z - steed.position.z) / gap) * (0.8 - gap))
      }
      if (steed.loyal && !steed.ridden && !delve && !room && !talking && input.wasPressed('KeyH')) {
        sound.play('whistle')
        steed.call()
      }
      if (!delve && !room) {
        people.rain = Math.max(weather.air.rain, weather.air.snow * 0.5, weather.air.hail, weather.air.dust * 0.6)
        fauna.update(delta, time, player.position)
        // A blade out for no reason, or somebody running through the crowd.
        if (readied > 3.5 && !foes.all.some((foe) => foe.hunting && foe.isAlive())) people.stir('blade', player.position, 9)
        if (Math.hypot(player.velocity.x, player.velocity.z) > 5.5) people.stir('rush', player.position, steed.ridden ? 3.2 : 1.7)
        people.threats = foes.all.filter((foe) => foe.hunting && foe.isAlive() && !foe.yielded && foe.flight <= 0)
        people.update(delta, player.position, stage.night, (x, z) => player.nudge(x, z))
      }
    }

    if (fallenFor > 0 && (fallenFor -= real) <= 0) {
      state.revive()
      player.revive()
      leaveRoom()
      // You are carried to the nearer of the two places that will have you.
      const [castle, village] = [layout.spawn.at, gameData.start.at as Point]
      const near = flat(village, player.position) < flat(castle, player.position)
      surface([...castle])
      player.place(...(near ? village : castle), spawnYaw)
      world.settle(player.position)
      rig.yaw = spawnYaw
      rig.snap(player.position)
      hud.setFallen(false)
      hud.showNotification(near ? gameData.woke : 'The garrison carried you back to the castle.', 'info')
    }

    // The nearest person or thing answers to E.
    const free = !talking && !paused && !state.isDead()
    const person = free && !delve && !room ? people.nearest(player.position, TALK_RANGE) : null
    let thing: Thing | null = null
    let prompt: string | null = person ? `Talk to ${person.name}` : null
    if (free) {
      let range = person ? person.position.distanceTo(player.position) : Infinity
      for (const candidate of things) {
        const gap = flat(candidate.at, player.position)
        if (gap > candidate.range || gap >= range) continue
        const text = candidate.prompt()
        if (text) [thing, range, prompt] = [candidate, gap, text]
      }
    }
    const spare = free && rivalry.canSpare(player.position)
    const walking = ally?.data && regionProgression.hasWorldStateTag(ally.data.tag) ? ally : null
    const part = free && !prompt && walking !== null && Math.hypot(player.velocity.x, player.velocity.z) < 0.2 && walking.body.position.distanceTo(player.position) < 2.6 && !foes.all.some((foe) => foe.hunting && foe.isAlive())
    if (spare) prompt = `Let ${rivalry.name()} go`
    else if (part) prompt = `Part with ${npcs.getNpc(walking.body.id)?.name}`
    // On horseback, E is for getting down. Then it is for everything else again.
    const saddle = free && !spare && !delve && !room && !hunted && steed.loyal && (steed.ridden || (!prompt && flat([steed.position.x, steed.position.z], player.position) < 2.2))
    if (saddle) prompt = steed.ridden ? layout.horse.down : layout.horse.up
    hud.setPrompt(prompt)
    if (free && input.wasPressed('KeyE')) {
      if (saddle) steed.ridden ? player.dismount() : player.mount(steed)
      else if (spare) rivalry.spare()
      else if (part) {
        callOut(walking.body.id, walking.data!.part, null)
        partWith()
        regionProgression.clearWorldStateTag(walking.data!.tag)
      } else if (thing) thing.use()
      else if (person) talkTo(person)
    }

    for (let i = bags.length - 1; i >= 0; i--) {
      const { mesh, beam, item } = bags[i]
      mesh.position.y = terrain.height(mesh.position.x, mesh.position.z) + 0.24 + Math.sin(time * 3 + i) * 0.05
      if (beam) effects.motes(mesh.position, moteColor.setHex(RARITY[item.rarity].color), delta * 0.35)
      if (mesh.position.distanceTo(player.position) > PICKUP_RANGE || state.isDead()) continue
      state.addToInventory(item)
      hud.showNotification(`Picked up ${item.name}`, 'success')
      if (beam) hud.announcePlace(item.name, undefined, `${item.rarity[0].toUpperCase()}${item.rarity.slice(1)} find`)
      sound.play('pickup')
      mesh.removeFromParent()
      if (beam instanceof THREE.Mesh) {
        beam.removeFromParent()
        beam.geometry.dispose()
        beam.material.dispose()
      }
      bags.splice(i, 1)
    }

    if (delve) {
      for (const entry of delve.data.interactables) {
        if (entry.activation === 'auto' && flat(delve.toWorld(entry.position), player.position) < 5) session.approachInteractable(entry, state)
      }
    } else if (!room) explore()

    for (const fire of world.fires) {
      const gap = fire.distanceTo(player.position)
      if (gap < 60) effects.fire(fire, delta)
      if (gap > REST_RANGE || state.isDead() || state.getHealth() >= state.getMaxHealth() || foes.all.some((foe) => foe.hunting && foe.isAlive())) continue
      state.heal(REST_HEALING * (1 + state.getSkillBonus('healing')) * delta)
      if (Math.random() < delta * 1.5) effects.heal(chest.copy(player.position).setY(player.position.y + 0.8))
    }
    const struck = weather.update(delta, delta / HOUR_SECONDS, terrain.zoneAt(player.position.x, player.position.z).biome)
    if (struck !== null) {
      if (!delve && !room) stage.strike(struck)
      claps.push({ in: struck / 340, near: 1 - struck / 2700 })
    }
    for (let i = claps.length - 1; i >= 0; i--) {
      if ((claps[i].in -= delta) > 0) continue
      const [{ near }] = claps.splice(i, 1)
      if (!delve) sound.play(room || near < 0.8 ? 'rumble' : 'thunder', undefined, (room ? 0.5 : 1) * (0.35 + near * 0.65)) // through walls, only the low part carries
    }
    const carried = weatherData.carried as Record<string, { color: string; size: number; loose: number }>
    const { color, size, loose } = carried[terrain.zoneAt(player.position.x, player.position.z).biome] ?? carried.default
    stage.downpour.loose.color.set(color)
    Object.assign(stage.downpour.loose, { size, amount: loose })
    stage.setHour(hour, delve !== null || room !== null, weather)
    stage.settleMist(valley(player.position), real)
    strain(real)
    listen(real, player.position)
    if (!delve && !room) for (const rift of torn(player.position, 90)) effects.rift(rift.at, delta * rift.open.value)
    world.update(time, player.position, stage.night)
    if (steed.ridden) lean.copy(player.position).setY(player.position.y + 0.75)
    rig.update(real, steed.ridden ? lean : player.position, player.velocity, input.takeCamera(real), time, talking && partner ? partner.position : null)
    effects.update(delta, stage.lines, camera.fov)
    overlay(real)
    input.endFrame()
    if ((autosave -= real) < 0) {
      autosave = AUTOSAVE_SECONDS
      save()
    }
  }

  /** The low ground hereabouts, where mist would lie. */
  const valley = ({ x, z }: { x: number; z: number }): number => {
    let floor = Infinity
    for (let i = 0; i < 12; i++) for (const reach of [28, 60]) {
      const [px, pz] = [x + Math.cos(i * 0.524) * reach, z + Math.sin(i * 0.524) * reach]
      floor = Math.min(floor, Math.max(terrain.height(px, pz), terrain.waterLevel(px, pz)))
    }
    return floor
  }

  let windIn = 0
  let beatIn = 0
  /** What the body says: hard breath after a long run, and the heart when there is little left. */
  function strain(real: number): void {
    const spent = 1 - state.getMana() / state.getMaxMana()
    if ((windIn -= real) < 0 && !state.isDead()) {
      windIn = spent > 0.55 ? 1.5 - spent * 0.6 : 0.3
      if (spent > 0.55) sound.play('pant', undefined, spent)
    }
    const life = state.getHealth() / state.getMaxHealth()
    if ((beatIn -= real) < 0) {
      beatIn = 0.65 + life
      if (life < 0.3 && !state.isDead()) sound.play('heart', undefined, 1 - life * 2)
    }
  }

  /** New regions, new places, and whatever waits in them. */
  function explore(): void {
    const { x, z } = player.position
    const zone = terrain.zoneAt(x, z)
    if (zone.region !== region.id) {
      region = regions.getRegionById(zone.region)!
      session.enterRegion(region)
      regionProgression.setCurrentRegion(region.id)
      hud.announcePlace(zone.name)
      here = zone.name
    }
    for (const poi of region.pointsOfInterest) {
      const place = layout.pois[poi.id]
      if (!place || flat(place.at, player.position) > place.radius) continue
      const encounter = session.visitPoi(poi, state)
      if (encounter?.enemyId) foes.spawn(encounter.enemyId, ...place.at)
    }
    const mark = layout.landmarks.reduce((best, next) => (flat(next.at, player.position) < flat(best.at, player.position) ? next : best))
    if (flat(mark.at, player.position) < LANDMARK_RANGE && mark.name !== here) {
      const quote = (quotes.places as Record<string, { text: string; by: string }>)[mark.name]
      hud.announcePlace((here = mark.name), quote)
      if (quote && !danger(player.position)) sound.cue('arrive')
    }
  }

  /** Everything the HUD shows over the world this frame. */
  function overlay(real: number): void {
    if ((marksDue -= real) < 0) {
      marksDue = 1
      refreshMarks()
    }
    const target = goal()
    const away = target && Math.round(flat(target, player.position))
    const quest = target && questJournal.getViewState().find((entry) => entry.id === tracked)
    hud.drawSpells(state)
    hud.update(state, questJournal.getViewState(), tracked, (level) => PLAYER_SETTINGS.baseExperiencePerLevel * level)
    hud.setClock(hour, room ? room.name : delve ? delve.data.name : terrain.zoneAt(player.position.x, player.position.z).name, quest && away !== null && !room ? (away < 12 ? 'Here' : delve && away > 500 ? 'Outside' : `${away} m`) : null)
    const close = foes.all.filter((foe) => foe.isAlive() && foe.position.distanceTo(player.position) < 55)
    hud.showFoes(
      close.filter((foe) => foe.hunting && foe.position.distanceTo(player.position) < 22).flatMap((foe) => {
        const screen = toScreen(chest.copy(foe.position).setY(foe.position.y + foe.character.height + 0.35))
        return screen ? [{ key: foe, name: foe.data.name, boss: !!foe.look.heavy, health: foe.state.getHealth() / foe.data.stats.maxHealth, x: screen[0], y: screen[1] }] : []
      }),
    )
    const above = (person: Person, lift: number) => toScreen(chest.copy(person.position).setY(person.position.y + lift))
    const visible = people.all.filter((person) => person.character && person.position.distanceTo(player.position) < 45)
    hud.showBubbles(hud.isTalking() || delve || room ? [] : [
      ...calls.flatMap((call) => {
        const screen = toScreen(chest.copy(call.who.position).setY(call.who.position.y + 2.3))
        return screen ? [{ key: call, text: call.text, kind: 'speech' as const, x: screen[0], y: screen[1] }] : []
      }),
      ...people.speeches.filter(({ person }) => person.position.distanceTo(player.position) < 20).flatMap((speech) => {
        const screen = above(speech.person, 2.15)
        return screen ? [{ key: speech, text: speech.text, kind: 'speech' as const, x: screen[0], y: screen[1] }] : []
      }),
      ...visible.flatMap((person) => {
        const mark = marksFor.get(person)
        const screen = mark && !people.speeches.some((speech) => speech.person === person) ? above(person, 2.35) : null
        return screen ? [{ key: person, text: mark === 'offer' ? '!' : '?', kind: 'mark' as const, x: screen[0], y: screen[1] }] : []
      }),
    ])
    hud.drawMinimap(
      player.position.x, player.position.z, player.yaw, close.map((foe): Point => [foe.position.x, foe.position.z]),
      people.all.filter((person) => !person.indoors && person.position.distanceTo(player.position) < 70).map((person) => ({ at: [person.position.x, person.position.z], mark: marksFor.get(person) ?? null })),
      target,
    )
  }

  const timer = new THREE.Timer()
  timer.connect(document)
  stage.renderer.setAnimationLoop((now) => {
    timer.update(now)
    const delta = Math.min(0.05, timer.getDelta())
    step(delta, timer.getElapsed())
    if (!stage.keepUp(timer.getDelta()) && settings.auto && settings.quality !== 'low') changeSettings({ quality: QUALITIES[QUALITIES.indexOf(settings.quality) - 1] })
    stage.render(phase === 'title' ? lean : player.position, delta)
    frames++
    if (debug && now - framesSince > 500) {
      const { render, memory } = stage.renderer.info
      hud.setDebug(`${Math.round((frames * 1000) / (now - framesSince))} fps  ${render.calls} calls  ${(render.triangles / 1e6).toFixed(2)}M tris  ${memory.geometries} geometries  ${player.position.x.toFixed()},${player.position.z.toFixed()}`)
      frames = 0
      framesSince = now
    }
  })
  window.addEventListener('pagehide', () => save())
  // `vite build --mode playtest` makes a built site that the playtest can drive. The real one has no such handle.
  if (import.meta.env.DEV || import.meta.env.MODE === 'playtest') {
    Object.assign(window, { game: {
      steed,
      player, foes, rig, stage, state, things, terrain, layout, questJournal, events, session, step, input, people, book, world, items, dialogue, sound, voice, weather, magic, effects, spells, drop, UNDERGROUND_X,
      setHour: (value: number) => (hour = value), getHour: () => hour, settle: () => world.settle(player.position), house: () => room?.name ?? null, surface: () => surface(), hidden: () => doors.filter(({ house }) => isHidden(seed, house)), descend: (id: string) => descend(dungeons.getDungeon(id)!), goal, rivalry, regionProgression, ally: () => ally?.body ?? null, callsNow: () => calls.map(({ text }) => text),
    } })
  }

  hud.setVisible(false)
  const wanted = sessionStorage.getItem(LOAD_KEY) as SlotId | null
  sessionStorage.removeItem(LOAD_KEY)
  if (wanted && restore(wanted)) begin()
  else title.show()
  document.getElementById('loading')!.classList.add('done')
}

start().catch((error: unknown) => {
  console.error(error)
  const note = document.getElementById('load-note')
  if (note) note.textContent = `Could not start the game: ${error instanceof Error ? error.message : String(error)}`
})
