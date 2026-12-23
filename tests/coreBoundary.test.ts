import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '..')
const core = join(root, 'src/core')
const allowed = ['src/core', 'src/data', 'src/config']

/** Every static import reachable from src/core, as `file -> specifier`. */
function collectImports(): Array<{ file: string; specifier: string }> {
  const found: Array<{ file: string; specifier: string }> = []
  const queue = readdirSync(core, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join(core, name))
  const seen = new Set(queue)

  for (const file of queue) {
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(/from\s+'([^']+)'/g)) {
      found.push({ file: relative(root, file).replace(/\\/g, '/'), specifier })
      const target = `${resolve(dirname(file), specifier)}.ts`
      if (specifier.startsWith('.') && !specifier.endsWith('.json') && !seen.has(target)) {
        seen.add(target)
        queue.push(target)
      }
    }
  }
  return found
}

describe('src/core boundary', () => {
  const imports = collectImports()

  it('finds the imports it is meant to police', () => {
    expect(imports.length).toBeGreaterThan(20)
  })

  it('uses no packages at all, so never three or babylon', () => {
    expect(imports.filter(({ specifier }) => !specifier.startsWith('.'))).toEqual([])
  })

  it('reaches only core, content and balance files', () => {
    const outside = imports.filter(({ file, specifier }) => {
      const target = relative(root, resolve(root, dirname(file), specifier)).replace(/\\/g, '/')
      return !allowed.some((prefix) => target.startsWith(`${prefix}/`))
    })
    expect(outside).toEqual([])
  })
})
