#!/usr/bin/env node
/**
 * Resolves the Blender executable and forwards every argument to it.
 *
 * Blender is a per-machine install, so this looks it up in the usual
 * locations instead of hardcoding a version-specific path in package.json.
 * Set BLENDER_PATH to override.
 *
 *   node scripts/blender.mjs --background --python scripts/optimize_textures.py --
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

function fromEnvironment() {
  return process.env.BLENDER_PATH
}

function fromWindowsRegistry() {
  if (process.platform !== 'win32') return undefined
  const roots = [
    process.env['PROGRAMFILES'],
    process.env['PROGRAMFILES(X86)'],
    process.env['LOCALAPPDATA'],
  ].filter(Boolean)
  for (const root of roots) {
    const base = join(root, 'Blender Foundation')
    if (!existsSync(base)) continue
    // Version folders sort oddly ("4.2" before "10.0"), so pick the last one.
    const versions = readdirSync(base)
      .filter((entry) => existsSync(join(base, entry, 'blender.exe')))
      .sort()
    const latest = versions[versions.length - 1]
    if (latest) return join(base, latest, 'blender.exe')
  }
  return undefined
}

function fromPath() {
  return 'blender'
}

const resolved = fromEnvironment() ?? fromWindowsRegistry() ?? fromPath()
const args = process.argv.slice(2)

// Only the bare `blender` PATH fallback needs a shell. Running an absolute path
// to blender.exe directly avoids cmd.exe, which misparses the malformed quoted
// Node entry some Windows shells carry in PATH.
const isBareCommand = !resolved.includes('/') && !resolved.includes('\\')
const result = spawnSync(resolved, args, {
  stdio: 'inherit',
  shell: isBareCommand,
})

if (result.error) {
  console.error(`Could not launch Blender using "${resolved}".`)
  console.error('Install Blender, or set BLENDER_PATH to the full path of blender.exe.')
  process.exit(1)
}

process.exit(result.status ?? 1)
