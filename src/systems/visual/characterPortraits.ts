import { assetPath } from '../../utils/assetPaths'

const LEGACY_PORTRAIT_MAP: Record<string, string> = {
  portraits_guard: 'art/portraits/warriorknight_npc.PNG',
  portraits_generic: 'art/portraits/female_npc.PNG',
  portraits_mage: 'art/portraits/elf_mage_npc.PNG',
  portraits_thief: 'art/portraits/hoodedthief_npc.PNG',
  portraits_elder: 'art/portraits/oldman_reading_npc.PNG',
  portraits_goblin: 'art/portraits/golbin_npc.PNG',
}

const ROLE_PALETTES: Record<string, { cloak: string; trim: string; light: string }> = {
  story: { cloak: '#2e5f6f', trim: '#d6b86a', light: '#7ed2f0' },
  quest: { cloak: '#6a3d62', trim: '#d8c173', light: '#e6a7ff' },
  merchant: { cloak: '#765329', trim: '#e4bb62', light: '#ffd28a' },
  trainer: { cloak: '#3d5f38', trim: '#bccf7a', light: '#a8f0b0' },
}

const SKIN = ['#a66f47', '#c08a5c', '#d2a172', '#8f5a3b', '#b77d56', '#e0b78b']
const HAIR = ['#2a1a14', '#4a2b18', '#71532b', '#b0a07a', '#733f2f', '#1f2430']
const BACKDROPS = ['#182331', '#1d2f2a', '#302338', '#352719', '#22243a', '#26301f']

function hashText(value: string): number {
  return value.split('').reduce((hash, char) => ((hash << 5) - hash + char.charCodeAt(0)) | 0, 0)
}

function pick<T>(items: T[], hash: number, offset: number): T {
  return items[Math.abs(hash + offset) % items.length]
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function buildGeneratedPortrait(npcId: string, name: string, role = 'story'): string {
  const hash = hashText(npcId)
  const palette = ROLE_PALETTES[role] ?? ROLE_PALETTES.story
  const skin = pick(SKIN, hash, 3)
  const hair = pick(HAIR, hash, 7)
  const backdrop = pick(BACKDROPS, hash, 11)
  const faceWidth = 54 + Math.abs(hash % 12)
  const hairShape = Math.abs(hash) % 3
  const mark = Math.abs(hash) % 4
  const eyeOffset = Math.abs(hash % 4)
  const sigil = role === 'merchant' ? 'M' : role === 'trainer' ? 'T' : role === 'quest' ? '!' : '*'

  const hairPath = hairShape === 0
    ? `M70 86 C73 48 112 28 151 48 C174 60 186 85 179 119 C169 99 153 84 126 82 C100 80 85 90 70 108 Z`
    : hairShape === 1
      ? `M72 118 C62 80 82 42 123 39 C160 36 185 66 181 112 C170 96 158 76 126 75 C98 74 83 93 72 118 Z`
      : `M76 94 C80 56 105 38 132 42 C163 48 180 78 172 118 C157 95 142 90 121 90 C101 90 88 96 76 118 Z`

  const faceMark = mark === 0
    ? `<path d="M148 106 L160 118" stroke="${palette.light}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`
    : mark === 1
      ? `<circle cx="103" cy="111" r="4" fill="${palette.trim}" opacity="0.75"/>`
      : mark === 2
        ? `<path d="M118 83 C125 78 133 78 140 83" stroke="${palette.trim}" stroke-width="3" fill="none" opacity="0.78"/>`
        : ''

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <defs>
    <radialGradient id="bg" cx="50%" cy="32%" r="75%">
      <stop offset="0" stop-color="${palette.light}" stop-opacity="0.34"/>
      <stop offset="0.42" stop-color="${backdrop}"/>
      <stop offset="1" stop-color="#05070d"/>
    </radialGradient>
    <linearGradient id="cloak" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0" stop-color="${palette.cloak}"/>
      <stop offset="1" stop-color="#10131b"/>
    </linearGradient>
  </defs>
  <rect width="256" height="256" rx="22" fill="url(#bg)"/>
  <path d="M24 218 C51 169 84 149 128 149 C172 149 205 169 232 218 L232 256 L24 256 Z" fill="url(#cloak)"/>
  <path d="M64 214 C94 196 162 196 192 214" stroke="${palette.trim}" stroke-width="7" stroke-linecap="round" opacity="0.9"/>
  <ellipse cx="128" cy="111" rx="${faceWidth}" ry="63" fill="${skin}"/>
  <path d="${hairPath}" fill="${hair}"/>
  <circle cx="${107 - eyeOffset}" cy="112" r="5" fill="#11151b"/>
  <circle cx="${149 + eyeOffset}" cy="112" r="5" fill="#11151b"/>
  <path d="M118 139 C126 145 137 145 146 139" stroke="#42281d" stroke-width="4" stroke-linecap="round" fill="none" opacity="0.72"/>
  ${faceMark}
  <circle cx="205" cy="52" r="24" fill="#060910" stroke="${palette.trim}" stroke-width="4"/>
  <text x="205" y="62" text-anchor="middle" font-family="Georgia, serif" font-size="25" font-weight="700" fill="${palette.trim}">${sigil}</text>
  <text x="128" y="239" text-anchor="middle" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#f2ddb0">${initials(name)}</text>
</svg>`

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`
}

export function resolveCharacterPortrait(npcId: string | undefined, name: string, role?: string, portraitKey?: string): string {
  if (npcId) {
    return buildGeneratedPortrait(npcId, name, role)
  }

  const file = portraitKey ? (LEGACY_PORTRAIT_MAP[portraitKey] ?? LEGACY_PORTRAIT_MAP.portraits_generic) : LEGACY_PORTRAIT_MAP.portraits_generic
  return assetPath(file)
}
