import * as THREE from 'three'
import { expect, it } from 'vitest'
import { People, type Person } from '../src/actors/People'

it('a drawn blade is noticed from the nearest outwards, once', () => {
  const person = (x: number, extra = {}) => ({ character: {}, data: null, indoors: false, talkingTo: null, noticed: null, position: new THREE.Vector3(x, 0, 0), ...extra }) as unknown as Person
  const crowd = [person(8), person(2), person(3, { data: {} }), person(40)]
  const people = Object.assign(Object.create(People.prototype), { all: crowd, rested: { blade: 0, rush: 0, cheer: 0 } }) as People
  people.stir('blade', new THREE.Vector3(), 9)
  expect(crowd.map(({ noticed }) => noticed?.speaks ?? null)).toEqual([false, true, null, null])
  crowd[1].noticed = null
  people.stir('blade', new THREE.Vector3(), 9)
  expect(crowd[1].noticed).toBeNull()
})
