import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const contentDir = join(root, 'src', 'data', 'content')

function readJson(file) {
  return JSON.parse(readFileSync(join(contentDir, file), 'utf8'))
}

const regions = readJson('regions.json')
const npcs = readJson('npcs.json')
const enemies = readJson('enemies.json')
const items = readJson('items.json')
const quests = readJson('quests.json')
const dungeons = readJson('dungeons.json')

const errors = []
const warnings = []

function indexById(records, label) {
  const map = new Map()
  for (const record of records) {
    if (!record.id) {
      errors.push(`${label} is missing an id`)
      continue
    }
    if (map.has(record.id)) {
      errors.push(`Duplicate ${label} id: ${record.id}`)
    }
    map.set(record.id, record)
  }
  return map
}

const regionById = indexById(regions, 'region')
const npcById = indexById(npcs, 'npc')
const enemyById = indexById(enemies, 'enemy')
const itemById = indexById(items, 'item')
const questById = indexById(quests, 'quest')
const dungeonById = indexById(dungeons, 'dungeon')

const poiIds = new Set()
for (const region of regions) {
  for (const poi of region.pointsOfInterest ?? []) {
    if (poiIds.has(poi.id)) {
      warnings.push(`POI id appears in more than one place: ${poi.id}`)
    }
    poiIds.add(poi.id)
  }
}

const dungeonVisitIds = new Set()
for (const dungeon of dungeons) {
  for (const interactable of dungeon.interactables ?? []) {
    if (interactable.questVisitId) {
      dungeonVisitIds.add(interactable.questVisitId)
    }
  }
}

const talkTargets = new Set()
const startQuestActions = new Set()
for (const npc of npcs) {
  for (const node of Object.values(npc.dialogueTree ?? {})) {
    for (const option of node.options ?? []) {
      for (const action of option.actions ?? []) {
        if (action.startsWith('talk:')) {
          talkTargets.add(action.slice('talk:'.length))
        }
        if (action.startsWith('startQuest:')) {
          startQuestActions.add(action.slice('startQuest:'.length))
        }
      }
    }
  }
}

for (const region of regions) {
  for (const npcId of region.npcPool ?? []) {
    if (!npcById.has(npcId)) {
      errors.push(`Region ${region.id} references missing NPC ${npcId}`)
    }
  }

  for (const enemyId of region.enemyPool ?? []) {
    if (!enemyById.has(enemyId)) {
      errors.push(`Region ${region.id} references missing enemy ${enemyId}`)
    }
  }

  for (const connectedRegionId of region.connectedRegionIds ?? []) {
    if (!regionById.has(connectedRegionId)) {
      errors.push(`Region ${region.id} connects to missing region ${connectedRegionId}`)
    }
  }

  for (const transition of region.transitionPoints ?? []) {
    if (!regionById.has(transition.toRegionId)) {
      errors.push(`Region ${region.id} transition ${transition.label} targets missing region ${transition.toRegionId}`)
    }
    if (!region.pointsOfInterest?.some((poi) => poi.id === transition.poiId)) {
      errors.push(`Region ${region.id} transition ${transition.label} references missing POI ${transition.poiId}`)
    }
  }

  for (const spawnPoint of region.spawnPoints ?? []) {
    for (const enemyId of spawnPoint.enemyIds ?? []) {
      if (!enemyById.has(enemyId)) {
        errors.push(`Region ${region.id} spawn ${spawnPoint.id} references missing enemy ${enemyId}`)
      }
    }
  }

  for (const variant of region.stateVariants ?? []) {
    for (const npcId of variant.additionalNpcIds ?? []) {
      if (!npcById.has(npcId)) {
        errors.push(`Region ${region.id} variant ${variant.id} references missing NPC ${npcId}`)
      }
    }
    for (const transition of variant.additionalTransitionPoints ?? []) {
      if (!regionById.has(transition.toRegionId)) {
        errors.push(`Region ${region.id} variant ${variant.id} targets missing region ${transition.toRegionId}`)
      }
      if (!region.pointsOfInterest?.some((poi) => poi.id === transition.poiId)) {
        errors.push(`Region ${region.id} variant ${variant.id} references missing POI ${transition.poiId}`)
      }
    }
  }
}

for (const npc of npcs) {
  if (!regionById.has(npc.regionId)) {
    errors.push(`NPC ${npc.id} references missing region ${npc.regionId}`)
  }
  for (const questId of startQuestActions) {
    if (!questById.has(questId)) {
      errors.push(`Dialogue action starts missing quest ${questId}`)
    }
  }
}

for (const enemy of enemies) {
  for (const loot of enemy.lootTable ?? []) {
    if (!itemById.has(loot.itemId)) {
      errors.push(`Enemy ${enemy.id} loot references missing item ${loot.itemId}`)
    }
  }
}

for (const quest of quests) {
  for (const linkedNpc of quest.linkedNpcs ?? []) {
    if (!npcById.has(linkedNpc)) {
      errors.push(`Quest ${quest.id} links missing NPC ${linkedNpc}`)
    }
  }

  for (const reward of quest.rewards ?? []) {
    if (reward.itemId && !itemById.has(reward.itemId)) {
      errors.push(`Quest ${quest.id} reward references missing item ${reward.itemId}`)
    }
  }

  for (const objective of quest.objectives ?? []) {
    if (objective.type === 'kill' && !enemyById.has(objective.targetId)) {
      errors.push(`Quest ${quest.id} kill objective references missing enemy ${objective.targetId}`)
    }
    if (objective.type === 'visit' && !poiIds.has(objective.targetId) && !dungeonVisitIds.has(objective.targetId)) {
      errors.push(`Quest ${quest.id} visit objective references missing POI/interactable visit id ${objective.targetId}`)
    }
    if (objective.type === 'talk' && !talkTargets.has(objective.targetId) && !npcById.has(objective.targetId)) {
      warnings.push(`Quest ${quest.id} talk objective ${objective.targetId} has no matching dialogue talk action`)
    }
  }
}

for (const dungeon of dungeons) {
  if (!regionById.has(dungeon.entryRegionId)) {
    errors.push(`Dungeon ${dungeon.id} references missing entry region ${dungeon.entryRegionId}`)
  }

  const entryRegion = regionById.get(dungeon.entryRegionId)
  if (entryRegion && !entryRegion.pointsOfInterest?.some((poi) => poi.id === dungeon.entryPoiId)) {
    errors.push(`Dungeon ${dungeon.id} references missing entry POI ${dungeon.entryPoiId}`)
  }

  if (dungeon.questId && !questById.has(dungeon.questId)) {
    errors.push(`Dungeon ${dungeon.id} references missing quest ${dungeon.questId}`)
  }
  if (dungeon.rewardItemId && !itemById.has(dungeon.rewardItemId)) {
    errors.push(`Dungeon ${dungeon.id} reward references missing item ${dungeon.rewardItemId}`)
  }

  const roomIds = new Set((dungeon.rooms ?? []).map((room) => room.id))
  for (const corridor of dungeon.corridors ?? []) {
    if (!roomIds.has(corridor.fromRoomId)) {
      errors.push(`Dungeon ${dungeon.id} corridor ${corridor.id} references missing fromRoomId ${corridor.fromRoomId}`)
    }
    if (!roomIds.has(corridor.toRoomId)) {
      errors.push(`Dungeon ${dungeon.id} corridor ${corridor.id} references missing toRoomId ${corridor.toRoomId}`)
    }
  }

  for (const encounter of dungeon.encounters ?? []) {
    for (const enemyId of encounter.enemyIds ?? []) {
      if (!enemyById.has(enemyId)) {
        errors.push(`Dungeon ${dungeon.id} encounter ${encounter.id} references missing enemy ${enemyId}`)
      }
    }
  }

  for (const interactable of dungeon.interactables ?? []) {
    if (interactable.grantsItemId && !itemById.has(interactable.grantsItemId)) {
      errors.push(`Dungeon ${dungeon.id} interactable ${interactable.id} grants missing item ${interactable.grantsItemId}`)
    }
  }
}

const layouts = ['crydee', 'country'].map((name) => readJson(join('worlds', `${name}.json`)))
const spells = indexById(readJson('spells.json'), 'spell')
const { skills, branches } = readJson('skills.json')
const skillById = indexById(skills, 'skill')
for (const skill of skills) {
  if (!branches.some((branch) => branch.id === skill.branch)) errors.push(`Skill ${skill.id} is on missing branch ${skill.branch}`)
  if (skill.requires && !skillById.has(skill.requires)) errors.push(`Skill ${skill.id} requires missing skill ${skill.requires}`)
  if (skill.spell && !spells.has(skill.spell)) errors.push(`Skill ${skill.id} teaches missing spell ${skill.spell}`)
}
for (const id of spells.keys()) if (!skills.some((skill) => skill.spell === id)) errors.push(`No skill teaches spell ${id}`)

// Everything in a set, and every one of a kind, can be come by somewhere.
const found = new Set([
  ...enemies.filter(({ id }) => layouts.some((layout) => layout.foes?.[id])).flatMap(({ lootTable }) => (lootTable ?? []).map(({ itemId }) => itemId)),
  ...quests.flatMap(({ rewards }) => (rewards ?? []).map(({ itemId }) => itemId)),
  ...dungeons.flatMap(({ rewardItemId, interactables }) => [rewardItemId, ...(interactables ?? []).map(({ grantsItemId }) => grantsItemId)]),
  ...layouts.flatMap(({ chests }) => (chests ?? []).flatMap((chest) => chest.items)),
])
for (const id of layouts.flatMap(({ chests }) => (chests ?? []).flatMap((chest) => chest.items))) if (!itemById.has(id)) errors.push(`A chest holds missing item ${id}`)
for (const set of readJson('sets.json')) {
  for (const id of set.pieces) {
    if (!itemById.has(id)) errors.push(`Set ${set.id} has missing item ${id}`)
    else if (!found.has(id)) errors.push(`Set ${set.id}: ${id} cannot be found anywhere`)
  }
  const slots = set.pieces.map((id) => itemById.get(id)?.slot)
  if (new Set(slots).size !== slots.length) errors.push(`Set ${set.id} has two pieces for one slot`)
}
for (const item of items) if (item.rarity === 'legendary' && !found.has(item.id)) errors.push(`${item.id} cannot be found anywhere`)

const buildingDir = join(root, 'public', 'models', 'buildings')
for (const regionModulePath of ['src/systems/world/RegionEnvironments.ts']) {
  const text = readFileSync(join(root, regionModulePath), 'utf8')
  const modelNames = [...text.matchAll(/model:\s*'([^']+\.gltf)'/g)].map((match) => match[1])
  for (const modelName of modelNames) {
    if (!existsSync(join(buildingDir, modelName))) {
      errors.push(`Region environment references missing building model ${modelName}`)
    }
  }
}

if (warnings.length) {
  console.warn(`Content validation warnings (${warnings.length}):`)
  for (const warning of warnings) {
    console.warn(`- ${warning}`)
  }
}

if (errors.length) {
  console.error(`Content validation failed (${errors.length}):`)
  for (const error of errors) {
    console.error(`- ${error}`)
  }
  process.exit(1)
}

console.log(`Content validation passed: ${regions.length} regions, ${npcs.length} NPCs, ${enemies.length} enemies, ${items.length} items, ${quests.length} quests, ${dungeons.length} dungeons.`)
