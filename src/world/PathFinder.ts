import type { Point } from './terrain'

const MAX_NODES = 6000

/** A* over a one-metre grid. `blocked` says whether a person can stand at a point. */
export class PathFinder {
  private readonly cache = new Map<number, boolean>()

  constructor(private readonly blocked: (x: number, z: number) => boolean) {}

  /** Points to walk through, ending at the goal, or null if there is no way. */
  find(from: Point, to: Point): Point[] | null {
    const [sx, sz, gx, gz] = [Math.round(from[0]), Math.round(from[1]), Math.round(to[0]), Math.round(to[1])]
    const key = (x: number, z: number) => (x + 4096) * 8192 + z + 4096
    const guess = (x: number, z: number) => Math.hypot(gx - x, gz - z)
    const open = [{ x: sx, z: sz, cost: 0, rank: guess(sx, sz) }]
    const best = new Map([[key(sx, sz), 0]])
    const came = new Map<number, Point>()
    // Work spots touch benches and stalls, so the ends themselves are always allowed.
    const free = (x: number, z: number) => Math.hypot(x - gx, z - gz) < 1.6 || Math.hypot(x - sx, z - sz) < 1.6 || !this.isBlocked(x, z)
    for (let visited = 0; open.length && visited < MAX_NODES; visited++) {
      const here = pop(open)
      if (here.x === gx && here.z === gz) return this.trace(came, key, [gx, gz], [sx, sz], to)
      if (here.cost > best.get(key(here.x, here.z))!) continue
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue
          const [x, z] = [here.x + dx, here.z + dz]
          if (!free(x, z) || (dx && dz && (!free(here.x + dx, here.z) || !free(here.x, here.z + dz)))) continue
          const cost = here.cost + (dx && dz ? 1.414 : 1)
          const id = key(x, z)
          if (cost >= (best.get(id) ?? Infinity)) continue
          best.set(id, cost)
          came.set(id, [here.x, here.z])
          push(open, { x, z, cost, rank: cost + guess(x, z) })
        }
      }
    }
    return null
  }

  private isBlocked(x: number, z: number): boolean {
    const id = (x + 4096) * 8192 + z + 4096
    let known = this.cache.get(id)
    if (known === undefined) this.cache.set(id, (known = this.blocked(x, z)))
    return known
  }

  private trace(came: Map<number, Point>, key: (x: number, z: number) => number, goal: Point, start: Point, to: Point): Point[] {
    const cells: Point[] = []
    for (let at: Point | undefined = goal; at && (at[0] !== start[0] || at[1] !== start[1]); at = came.get(key(...at))) cells.unshift(at)
    // Keep corners only, so that people walk straight lines.
    const path = cells.filter(([x, z], i) => {
      const [before, after] = [cells[i - 1], cells[i + 1]]
      return !before || !after || after[0] - x !== x - before[0] || after[1] - z !== z - before[1]
    })
    path.pop()
    return [...path, to]
  }
}

interface Node {
  x: number
  z: number
  cost: number
  rank: number
}

function push(heap: Node[], node: Node): void {
  let i = heap.push(node) - 1
  while (i > 0) {
    const up = (i - 1) >> 1
    if (heap[up].rank <= node.rank) break
    heap[i] = heap[up]
    i = up
  }
  heap[i] = node
}

function pop(heap: Node[]): Node {
  const top = heap[0]
  const last = heap.pop()!
  if (heap.length) {
    let i = 0
    for (;;) {
      let child = i * 2 + 1
      if (child >= heap.length) break
      if (child + 1 < heap.length && heap[child + 1].rank < heap[child].rank) child++
      if (heap[child].rank >= last.rank) break
      heap[i] = heap[child]
      i = child
    }
    heap[i] = last
  }
  return top
}
