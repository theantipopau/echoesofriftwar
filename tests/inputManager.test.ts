import { describe, it, expect, beforeEach } from 'vitest'
import { InputManager } from '../src/systems/input/InputManager'

/**
 * InputManager only needs addEventListener from window and document, so the
 * fakes are plain registries over the real handler closures. Dispatching calls
 * those same closures -- nothing here mocks the behaviour under test.
 */
type Handler = (event: { key?: string; button?: number; clientX?: number; clientY?: number }) => void

const windowHandlers = new Map<string, Handler[]>()
const documentHandlers = new Map<string, Handler[]>()

function makeTarget(registry: Map<string, Handler[]>) {
  return {
    addEventListener(type: string, handler: Handler) {
      const list = registry.get(type) ?? []
      list.push(handler)
      registry.set(type, list)
    },
  }
}

function fire(registry: Map<string, Handler[]>, type: string, event: object) {
  for (const handler of registry.get(type) ?? []) {
    handler(event as never)
  }
}

const down = (key: string) => fire(windowHandlers, 'keydown', { key })
const up = (key: string) => fire(windowHandlers, 'keyup', { key })

let input: InputManager

beforeEach(() => {
  windowHandlers.clear()
  documentHandlers.clear()
  ;(globalThis as { window?: unknown }).window = makeTarget(windowHandlers)
  ;(globalThis as { document?: unknown }).document = makeTarget(documentHandlers)
  input = new InputManager()
})

describe('InputManager baseline', () => {
  it('reports a held key until it is released', () => {
    expect(input.isKeyDown('w')).toBe(false)
    down('w')
    expect(input.isKeyDown('w')).toBe(true)
    up('w')
    expect(input.isKeyDown('w')).toBe(false)
  })

  it('normalises case, so Shift and shift are one key', () => {
    down('Shift')
    expect(input.isKeyDown('shift')).toBe(true)
    expect(input.isKeyDown('Shift')).toBe(true)
    up('Shift')
    expect(input.isKeyDown('shift')).toBe(false)
  })

  it('latches an edge once and consumes it once', () => {
    down('i')
    expect(input.wasKeyPressed('i')).toBe(true)
    expect(input.wasKeyPressed('i')).toBe(false)
    up('i')
  })
})

describe('InputManager suspension', () => {
  it('reports nothing held while suspended, even mid-hold', () => {
    down('w')
    expect(input.isKeyDown('w')).toBe(true)
    input.setSuspended(true)
    expect(input.isKeyDown('w')).toBe(false)
    input.setSuspended(false)
    expect(input.isKeyDown('w')).toBe(true)
  })

  it('resumes a key that is still physically held when the panel closes', () => {
    // The deliberate contract: closing a panel is something the player did on
    // purpose, so a key they are still holding takes effect again at once
    // rather than needing a release and a re-press.
    input.setSuspended(true)
    down('w')
    expect(input.isKeyDown('w')).toBe(false)
    input.setSuspended(false)
    expect(input.isKeyDown('w')).toBe(true)
    up('w')
    expect(input.isKeyDown('w')).toBe(false)
  })

  it('still latches the close edge, so a panel can be dismissed', () => {
    // The key that opened the panel must be readable while it is up; gating
    // the edge instead of isKeyDown would lock the player inside.
    input.setSuspended(true)
    down('i')
    expect(input.wasKeyPressed('i')).toBe(true)
    expect(input.wasKeyPressed('i')).toBe(false)
  })

  it('does not re-latch the edge on key auto-repeat', () => {
    // The regression that mattered, reproduced as the game actually runs it.
    //
    // Holding a panel toggle: the edge opens the panel, UIManager suspends the
    // keyboard, and the OS keeps sending keydown for the still-held key. If
    // suspending cleared `keys`, the next auto-repeat looks like a fresh press
    // and latches another edge, so the panel strobes open/closed/open. The
    // suspend on every consumed edge stands in for syncInputFocus, which is
    // what a real toggle does each time it flips.
    //
    // Asserted on the number of edges, not the end state: an even number of
    // spurious toggles lands back where it started and would hide the bug.
    let suspended = false
    let toggles = 0
    const frame = (): void => {
      if (input.wasKeyPressed('i')) {
        suspended = !suspended
        toggles += 1
        input.setSuspended(suspended)
      }
    }

    down('i')
    frame()
    expect(toggles).toBe(1)

    for (let repeat = 0; repeat < 8; repeat += 1) {
      down('i')
      frame()
    }

    expect(toggles).toBe(1)
    expect(suspended).toBe(true)
  })

  it('is idempotent, so a redundant call cannot change state', () => {
    down('w')
    input.setSuspended(true)
    input.setSuspended(true)
    expect(input.isKeyDown('w')).toBe(false)
    input.setSuspended(false)
    input.setSuspended(false)
    expect(input.isKeyDown('w')).toBe(true)
  })

  it('leaves an unrelated key unaffected when a panel closes', () => {
    down('w')
    input.setSuspended(true)
    up('w')
    input.setSuspended(false)
    expect(input.isKeyDown('w')).toBe(false)
    // A later press still works: closing a panel is not a dead keyboard.
    down('w')
    expect(input.isKeyDown('w')).toBe(true)
  })
})
