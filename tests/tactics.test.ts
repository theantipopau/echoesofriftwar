import { expect, it } from 'vitest'
import { lipsOf } from '../src/audio/speech'
import { toneOf } from '../src/core/moods'
import { Guard, losesHeart, spread, suspicion } from '../src/core/Tactics'

it('a guard goes up after two quick blows, turns light ones, and falls to a heavy one', () => {
  const guard = new Guard()
  expect([guard.meet(false, true), guard.meet(false, true), guard.up]).toEqual(['open', 'open', true])
  expect(guard.meet(false, true)).toBe('blocked')
  expect(guard.meet(false, false)).toBe('open')
  expect(guard.meet(true, true)).toBe('broken')
  expect(guard.up).toBe(false)
  // It cannot be raised again at once, so nobody can hide behind it.
  guard.meet(false, true)
  guard.meet(false, true)
  expect(guard.up).toBe(false)
  guard.tick(8)
  expect([guard.meet(false, true), guard.up]).toEqual(['open', false])
  guard.tick(3)
  expect([guard.meet(false, true), guard.up]).toEqual(['open', false])
})

it('blows taken in the middle of a swing still count, and the guard goes up when the swing is over', () => {
  const guard = new Guard()
  guard.meet(false, true, true)
  guard.meet(false, true, true)
  guard.tick(0.3, true)
  expect(guard.up).toBe(false)
  guard.tick(0.1)
  expect(guard.up).toBe(true)
})

it('nobody sees behind them, but beasts smell you', () => {
  expect(suspicion(10, 0, false)).toBeGreaterThan(0)
  expect(suspicion(10, 3, false)).toBe(0)
  expect(suspicion(10, 3, true)).toBeGreaterThan(0)
  expect(suspicion(4, 3, false)).toBeGreaterThan(5)
  expect(suspicion(14, 0, true)).toBe(0)
})

it('foes edge apart until they are all round you', () => {
  const at = [0, 0.1, 0.25]
  for (let i = 0; i < 400; i++) at.forEach((mine, n) => (at[n] = mine + 0.02 * spread(mine, at.filter((_, other) => other !== n))))
  const turns = at.map((a) => ((a % 6.283) + 6.283) % 6.283).sort((a, b) => a - b)
  const gaps = [turns[1] - turns[0], turns[2] - turns[1], turns[0] + 6.283 - turns[2]]
  expect(Math.min(...gaps)).toBeGreaterThan(1)
})

it('a band breaks when its leader or most of it is down', () => {
  expect([losesHeart(4, 3, false), losesHeart(4, 1, false), losesHeart(2, 1, false), losesHeart(2, 1, true), losesHeart(3, 0, true)]).toEqual([false, true, false, true, false])
})

it('words are said the way they are meant', () => {
  expect(toneOf('She died in the spring. We buried her by the mill.')).toBe('sad')
  expect(toneOf('Thank you. You are welcome at this table.')).toBe('warm')
  expect(toneOf('It is Tuesday.')).toBeNull()
})

it('lips part for a vowel and close for silence', () => {
  const rate = 6000
  const sound = Float32Array.from({ length: rate * 2 }, (_, i) => (i < rate ? 0 : Math.sin((i / rate) * 2 * Math.PI * 200) * 0.5))
  const lips = lipsOf(sound, rate)
  expect(lips[2 * 30]).toBe(0)
  expect(lips[2 * 90]).toBeGreaterThan(0.6)
})
