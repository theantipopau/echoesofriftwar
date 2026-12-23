import { baseOf } from './Fortune'
import { PLAYER_SETTINGS } from '../config/gameBalance'
import type { EquipmentSlot, ItemData, ItemStats, SetData, SkillData, SkillEffect, SpellData } from '../data/types'
import { EventBus } from './events'

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface PlayerSnapshot {
  level: number
  experience: number
  health: number
  mana: number
  position: Vec3
  inventoryItemIds: string[]
  equipmentItemIds: Partial<Record<EquipmentSlot, string>>
  /** Ranks bought, by skill. Missing from older saves. */
  skills?: Record<string, number>
}

/** Seconds a hit interrupts the player for. */
const HIT_STAGGER_SECONDS = 0.16

/**
 * The player's rules: stats, levelling, inventory, equipment, and the combat
 * timers. Has no position or mesh; the renderer's player owns those and asks
 * this class what is allowed.
 */
export class PlayerState {
  private health = PLAYER_SETTINGS.baseHealth
  private maxHealth = PLAYER_SETTINGS.baseHealth
  private mana = PLAYER_SETTINGS.baseMana
  private maxMana = PLAYER_SETTINGS.baseMana
  private level = 1
  private experience = 0
  private speed = PLAYER_SETTINGS.baseSpeed
  private attackDamage = PLAYER_SETTINGS.baseAttack
  private defense = PLAYER_SETTINGS.baseDefense
  private inventory: ItemData[] = []
  private equipment: Partial<Record<EquipmentSlot, ItemData>> = {}

  private focus = PLAYER_SETTINGS.baseFocus
  private maxFocus = PLAYER_SETTINGS.baseFocus
  private ward = 0
  private wardSeconds = 0
  private readonly spellCooldowns: Record<string, number> = {}

  private attackCooldown = 0
  private attackWindup = 0
  private pendingAttackHit = false
  private dodgeCooldown = 0
  private dodgeDuration = 0
  private dodgeInvulnerability = 0
  private stagger = 0

  private skills: Record<string, number> = {}

  constructor(private readonly events: EventBus = new EventBus(), private readonly skillData: readonly SkillData[] = [], readonly sets: readonly SetData[] = []) {}

  /** One point a level after the first, less those already spent. */
  getSkillPoints(): number {
    return this.level - 1 - Object.values(this.skills).reduce((spent, ranks) => spent + ranks, 0)
  }

  getSkillRank(skillId: string): number {
    return this.skills[skillId] ?? 0
  }

  canLearn(skill: SkillData): boolean {
    return this.getSkillPoints() > 0 && this.getSkillRank(skill.id) < skill.ranks && (!skill.requires || this.getSkillRank(skill.requires) > 0)
  }

  learn(skill: SkillData): boolean {
    if (!this.canLearn(skill)) {
      return false
    }

    this.skills[skill.id] = this.getSkillRank(skill.id) + 1
    this.recalculateStats()
    return true
  }

  /** The sum of an effect over every rank bought. */
  getSkillBonus(effect: SkillEffect): number {
    return this.skillData.reduce((total, skill) => total + (skill.effects[effect] ?? 0) * this.getSkillRank(skill.id), 0)
  }

  /** Advance cooldowns, the attack windup and mana regeneration. */
  tick(deltaTime: number): void {
    this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime)
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - deltaTime)
    this.dodgeDuration = Math.max(0, this.dodgeDuration - deltaTime)
    this.dodgeInvulnerability = Math.max(0, this.dodgeInvulnerability - deltaTime)
    this.stagger = Math.max(0, this.stagger - deltaTime)

    if (this.attackWindup > 0) {
      this.attackWindup = Math.max(0, this.attackWindup - deltaTime)
      if (this.attackWindup === 0) {
        this.pendingAttackHit = true
      }
    }

    this.mana = Math.min(this.maxMana, this.mana + PLAYER_SETTINGS.manaRegenPerSecond * deltaTime)
    this.focus = Math.min(this.maxFocus, this.focus + PLAYER_SETTINGS.focusRegenPerSecond * deltaTime)
    for (const id of Object.keys(this.spellCooldowns)) this.spellCooldowns[id] = Math.max(0, this.spellCooldowns[id] - deltaTime)
    this.wardSeconds = Math.max(0, this.wardSeconds - deltaTime)
    if (this.wardSeconds === 0) this.ward = 0
  }

  // --- Spells ----------------------------------------------------------------

  /** 0 when it has not been learned. */
  getSpellRank(spellId: string): number {
    const skill = this.skillData.find((entry) => entry.spell === spellId)
    return skill ? this.getSkillRank(skill.id) : 0
  }

  /** What to multiply a spell's own strength by. */
  getSpellStrength(spellId: string): number {
    const { spellRankGain, spellLevelGain } = PLAYER_SETTINGS
    return (1 + spellRankGain * (this.getSpellRank(spellId) - 1)) * (1 + spellLevelGain * (this.level - 1)) * (1 + this.getSkillBonus('spellPower') + this.gear('spellPower'))
  }

  /** Pay for a spell. Says why not when it cannot be cast. */
  tryCast(spell: SpellData): 'cast' | 'unknown' | 'waiting' | 'tired' {
    if (this.getSpellRank(spell.id) < 1) return 'unknown'
    if (this.isDead() || this.stagger > 0 || this.getSpellCooldown(spell.id) > 0) return 'waiting'
    if (this.focus < spell.cost) return 'tired'
    this.focus -= spell.cost
    this.spellCooldowns[spell.id] = spell.cooldown
    return 'cast'
  }

  getSpellCooldown(spellId: string): number {
    return this.spellCooldowns[spellId] ?? 0
  }

  getFocus(): number {
    return this.focus
  }

  getMaxFocus(): number {
    return this.maxFocus
  }

  /** Harm that will be turned aside before any is felt. */
  raiseWard(strength: number, seconds: number): void {
    this.ward = strength
    this.wardSeconds = seconds
  }

  getWard(): number {
    return this.ward
  }

  // --- Sets --------------------------------------------------------------------

  /** Every set with a piece worn, and how many. */
  getWornSets(): Array<{ set: SetData; count: number }> {
    const worn = new Set(Object.values(this.equipment).map((item) => item && baseOf(item.id)))
    return this.sets.map((set) => ({ set, count: set.pieces.filter((id) => worn.has(id)).length })).filter(({ count }) => count > 0)
  }

  /** A stat from everything worn, with what the sets add. */
  private gear(stat: keyof ItemStats): number {
    const items = Object.values(this.equipment).reduce((total, item) => total + (item?.stats[stat] ?? 0), 0)
    return this.getWornSets().reduce((total, { set, count }) => total + set.bonuses.reduce((sum, bonus) => sum + (count >= bonus.count ? bonus.stats[stat] ?? 0 : 0), 0), items)
  }

  tryAttack(): boolean {
    if (this.attackCooldown > 0 || this.attackWindup > 0 || this.stagger > 0 || this.dodgeDuration > 0) {
      return false
    }

    this.attackCooldown = PLAYER_SETTINGS.attackDelaySeconds
    this.attackWindup = PLAYER_SETTINGS.attackWindupSeconds
    this.pendingAttackHit = false
    return true
  }

  /** True once per swing, on the frame the windup ends. */
  consumeAttackHit(): boolean {
    const hit = this.pendingAttackHit
    this.pendingAttackHit = false
    return hit
  }

  tryDodge(): boolean {
    const cost = PLAYER_SETTINGS.dodgeManaCost * (1 - this.getSkillBonus('effort'))
    if (this.dodgeCooldown > 0 || this.dodgeDuration > 0 || this.mana < cost) {
      return false
    }

    this.mana -= cost
    this.dodgeCooldown = PLAYER_SETTINGS.dodgeCooldownSeconds
    this.dodgeDuration = PLAYER_SETTINGS.dodgeDurationSeconds
    this.dodgeInvulnerability = PLAYER_SETTINGS.dodgeInvulnerabilitySeconds
    return true
  }

  /** Spend a frame's sprint mana. False means too tired to sprint. */
  trySprint(deltaTime: number): boolean {
    if (this.mana <= 1) {
      return false
    }

    this.mana = Math.max(0, this.mana - PLAYER_SETTINGS.sprintManaCostPerSecond * (1 - this.getSkillBonus('effort')) * deltaTime)
    return true
  }

  /** Apply a hit after defence. Returns the damage dealt, 0 when dodged. */
  takeDamage(amount: number): number {
    if (this.isInvulnerable()) {
      return 0
    }

    const wasAlive = !this.isDead()
    let reduced = Math.max(1, Math.round(amount - this.defense))
    const turned = Math.min(this.ward, reduced)
    this.ward -= turned
    reduced -= turned
    if (reduced === 0) return 0
    this.health = Math.max(0, this.health - reduced)
    this.applyStagger()
    this.events.emit('EntityDamaged', { kind: 'player', id: 'player', amount: reduced, health: this.health })
    if (wasAlive && this.isDead()) {
      this.events.emit('EntityDefeated', { kind: 'player', id: 'player' })
    }
    return reduced
  }

  applyStagger(): void {
    this.stagger = Math.max(this.stagger, HIT_STAGGER_SECONDS)
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount)
  }

  /** Stand back up after a defeat with every timer cleared. */
  revive(): void {
    this.health = this.maxHealth
    this.mana = Math.max(this.mana, Math.ceil(this.maxMana * 0.5))
    this.focus = this.maxFocus
    this.ward = 0
    this.attackCooldown = 0
    this.attackWindup = 0
    this.pendingAttackHit = false
    this.dodgeCooldown = 0
    this.dodgeDuration = 0
    this.dodgeInvulnerability = 0
    this.stagger = 0
  }

  addExperience(amount: number): void {
    this.experience += Math.round(amount * (1 + this.getSkillBonus('experience')))
    while (this.experience >= PLAYER_SETTINGS.baseExperiencePerLevel * this.level) {
      this.experience -= PLAYER_SETTINGS.baseExperiencePerLevel * this.level
      this.level++
      this.recalculateStats()
      this.health = this.maxHealth
      this.mana = this.maxMana
      this.focus = this.maxFocus
      this.events.emit('PlayerLeveledUp', { level: this.level })
    }
  }

  addToInventory(item: ItemData): void {
    this.inventory.push(item)
  }

  hasItem(itemId: string): boolean {
    return this.inventory.some((item) => item.id === itemId)
  }

  removeFromInventory(itemId: string): ItemData | null {
    const index = this.inventory.findIndex((item) => item.id === itemId)
    return index === -1 ? null : this.inventory.splice(index, 1)[0]
  }

  equipFromInventory(itemId: string): string {
    const item = this.inventory.find((entry) => entry.id === itemId)
    if (!item) {
      return 'Item not found in inventory.'
    }

    const slot = resolveEquipmentSlot(item)
    if (!slot) {
      return `${item.name} cannot be equipped.`
    }

    this.removeFromInventory(itemId)
    const current = this.equipment[slot]
    if (current) {
      this.inventory.push(current)
    }
    this.equipment[slot] = item
    this.recalculateStats()
    return `${item.name} equipped.`
  }

  unequipToInventory(slot: string): string {
    const item = this.equipment[slot as EquipmentSlot]
    if (!item) {
      return 'Nothing equipped in that slot.'
    }

    this.inventory.push(item)
    delete this.equipment[slot as EquipmentSlot]
    this.recalculateStats()
    return `${item.name} returned to inventory.`
  }

  consumeItem(itemId: string): string {
    const item = this.inventory.find((entry) => entry.id === itemId)
    if (!item) {
      return 'Item not found in inventory.'
    }

    if (item.type !== 'consumable') {
      return `${item.name} cannot be consumed.`
    }

    this.removeFromInventory(itemId)
    const healAmount = Math.round((item.stats.maxHealth ?? 10) * (1 + this.getSkillBonus('healing')))
    this.heal(healAmount)
    return `${item.name} restored ${healAmount} health.`
  }

  getInventory(): ItemData[] {
    return [...this.inventory]
  }

  getEquipment(): Partial<Record<EquipmentSlot, ItemData>> {
    return { ...this.equipment }
  }

  getHealth(): number {
    return this.health
  }

  getMaxHealth(): number {
    return this.maxHealth
  }

  getMana(): number {
    return this.mana
  }

  getMaxMana(): number {
    return this.maxMana
  }

  getLevel(): number {
    return this.level
  }

  getExperience(): number {
    return this.experience
  }

  getDerivedStats(): { attack: number; defense: number; maxHealth: number; maxMana: number; speed: number } {
    return {
      attack: this.attackDamage,
      defense: this.defense,
      maxHealth: this.maxHealth,
      maxMana: this.maxMana,
      speed: this.speed,
    }
  }

  isDead(): boolean {
    return this.health <= 0
  }

  isInvulnerable(): boolean {
    return this.dodgeInvulnerability > 0
  }

  isDodging(): boolean {
    return this.dodgeDuration > 0
  }

  getStaggerRemaining(): number {
    return this.stagger
  }

  getAttackWindupRemaining(): number {
    return this.attackWindup
  }

  getSnapshot(position: Vec3): PlayerSnapshot {
    const equipmentItemIds: Partial<Record<EquipmentSlot, string>> = {}
    Object.entries(this.equipment).forEach(([slot, item]) => {
      if (item) {
        equipmentItemIds[slot as EquipmentSlot] = item.id
      }
    })

    return {
      level: this.level,
      experience: this.experience,
      health: this.health,
      mana: this.mana,
      position: { x: position.x, y: position.y, z: position.z },
      inventoryItemIds: this.inventory.map((item) => item.id),
      equipmentItemIds,
      skills: { ...this.skills },
    }
  }

  /** Restore everything but the position, which belongs to the renderer. */
  restoreFromSnapshot(snapshot: PlayerSnapshot, itemResolver: (itemId: string) => ItemData | undefined): void {
    this.level = Math.max(1, Math.floor(snapshot.level || 1))
    this.experience = Math.max(0, Math.floor(snapshot.experience || 0))
    this.skills = {}
    for (const skill of this.skillData) {
      const ranks = Math.min(skill.ranks, Math.max(0, Math.floor(snapshot.skills?.[skill.id] ?? 0)), this.getSkillPoints())
      if (ranks > 0) this.skills[skill.id] = ranks
    }
    this.inventory = (snapshot.inventoryItemIds ?? [])
      .map((itemId) => itemResolver(itemId))
      .filter((item): item is ItemData => Boolean(item))
    this.equipment = {}
    Object.entries(snapshot.equipmentItemIds ?? {}).forEach(([slot, itemId]) => {
      const item = itemId ? itemResolver(itemId) : undefined
      if (item) {
        this.equipment[slot as EquipmentSlot] = item
      }
    })

    this.recalculateStats()
    this.health = Math.max(1, Math.min(this.maxHealth, snapshot.health || this.maxHealth))
    this.mana = Math.max(0, Math.min(this.maxMana, snapshot.mana || this.maxMana))
    this.focus = this.maxFocus
  }

  private recalculateStats(): void {
    const bonus = (stat: keyof ItemStats): number => this.gear(stat)
    const levelsGained = Math.max(0, this.level - 1)

    this.attackDamage = Math.round((PLAYER_SETTINGS.baseAttack + bonus('attack')) * (1 + this.getSkillBonus('attackPercent')))
    this.defense = PLAYER_SETTINGS.baseDefense + bonus('defense') + this.getSkillBonus('defense')
    this.speed = PLAYER_SETTINGS.baseSpeed + bonus('speed')
    this.maxHealth = PLAYER_SETTINGS.baseHealth + levelsGained * PLAYER_SETTINGS.levelHealthGain + bonus('maxHealth') + this.getSkillBonus('maxHealth')
    this.maxMana = PLAYER_SETTINGS.baseMana + levelsGained * PLAYER_SETTINGS.levelManaGain + bonus('maxMana') + this.getSkillBonus('maxMana')
    this.maxFocus = PLAYER_SETTINGS.baseFocus + levelsGained * PLAYER_SETTINGS.levelFocusGain + bonus('focus') + this.getSkillBonus('focus')
    this.health = Math.min(this.health, this.maxHealth)
    this.mana = Math.min(this.mana, this.maxMana)
    this.focus = Math.min(this.focus, this.maxFocus)
  }
}

export function resolveEquipmentSlot(item: ItemData): EquipmentSlot | null {
  if (item.slot) return item.slot
  if (item.type === 'weapon') return 'weapon'
  if (item.type === 'armor') return 'chest'
  if (item.type === 'relic') return 'accessory'
  return null
}
