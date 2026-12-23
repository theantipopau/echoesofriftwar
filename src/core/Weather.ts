/** What the air is doing, each from 0 to 1. */
export interface Air {
  cover: number
  rain: number
  snow: number
  fog: number
  wind: number
  storm: number
  hail: number
  /** Dust, or ash, on the wind. */
  dust: number
}
export interface WeatherData {
  kinds: Record<string, Air & { hours: number[] }>
  /** How often each kind comes, by the sort of country. */
  biomes: Record<string, Record<string, number>>
  /** What the wind picks up in each country: its colour, its size in metres, and how much of it is lying loose. */
  carried: Record<string, { color: string; size: number; loose: number }>
  /** What people say about it. */
  remarks: Record<string, string[]>
}

export interface WeatherSnapshot {
  kind: string
  /** Hours until it changes. */
  left: number
  wet: number
}

const PARTS = ['cover', 'rain', 'snow', 'fog', 'wind', 'storm', 'hail', 'dust'] as const
/** Seconds for the sky to go two thirds of the way to what is coming. */
const TURN = 14
const SOAK = 25
const DRY = 90

/** Picks weather to suit the country, and moves the air towards it a little at a time. */
export class Weather {
  kind = 'clear'
  readonly air: Air
  /** How wet the ground is. It dries slower than it soaks. */
  wet = 0
  private left = 3
  private biome: string | null = null
  private boltIn = 6

  constructor(private readonly data: WeatherData, private readonly roll: () => number = Math.random) {
    const { hours: _, ...air } = data.kinds.clear
    this.air = air
  }

  /** Change to a kind now, for so many hours. `hard` skips the turning of the sky. */
  set(kind: string, hours?: number, hard = false): void {
    const next = this.data.kinds[kind]
    if (!next) return
    this.kind = kind
    this.left = hours ?? next.hours[0] + this.roll() * (next.hours[1] - next.hours[0])
    if (!hard) return
    for (const part of PARTS) this.air[part] = next[part]
    this.wet = Math.max(next.rain, next.snow * 0.3)
  }

  /** Returns how far off lightning struck, in metres, on the frames when it does. */
  update(seconds: number, hours: number, biome: string): number | null {
    const odds = this.data.biomes[biome] ?? { clear: 1 }
    // Weather that never comes to this country is left behind at its border.
    if (biome !== this.biome && !odds[this.kind]) this.left = 0
    this.biome = biome
    if ((this.left -= hours) <= 0) this.set(this.pick(odds))
    const target = this.data.kinds[this.kind]
    const share = 1 - Math.exp(-seconds / TURN)
    for (const part of PARTS) this.air[part] += (target[part] - this.air[part]) * share
    const soaked = Math.max(this.air.rain, this.air.snow * 0.3)
    this.wet += (soaked - this.wet) * (1 - Math.exp(-seconds / (soaked > this.wet ? SOAK : DRY)))
    if (this.air.storm < 0.5 || (this.boltIn -= seconds) > 0) return null
    this.boltIn = 4 + this.roll() * 11
    return 120 + this.roll() ** 2 * 2400
  }

  getSnapshot(): WeatherSnapshot {
    return { kind: this.kind, left: this.left, wet: this.wet }
  }

  /** The sky as it was left. Weather this version does not know is passed over. */
  restore({ kind, left, wet }: WeatherSnapshot): void {
    if (!this.data.kinds[kind]) return
    this.set(kind, left, true)
    this.wet = wet
  }

  remark(): string | null {
    const lines = this.data.remarks[this.kind]
    return lines ? lines[Math.floor(this.roll() * lines.length)] : null
  }

  private pick(odds: Record<string, number>): string {
    const others = Object.entries(odds).filter(([kind]) => kind !== this.kind)
    let at = this.roll() * others.reduce((sum, [, weight]) => sum + weight, 0)
    return (others.find(([, weight]) => (at -= weight) < 0) ?? others[0] ?? ['clear'])[0]
  }
}
