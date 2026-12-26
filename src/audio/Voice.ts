import spoken from '../data/content/spoken.json'
import data from '../data/content/voices.json'
import { assetUrl } from '../render/assets'
import { breaths, cast, keyOf, lengthOf, lipsOf, mannerOf, type Manner } from './speech'

const recorded = spoken as Record<string, number>

/** Lets people be heard: from a recording, or failing that with whatever voices the player's machine keeps. Neither, no harm: the words are on the screen. */
export class Voice {
  /** Who has spoken and what they said, newest last, for tests. */
  readonly said: Array<{ who: string; text: string }> = []
  /** Told when somebody starts, and when they have done. */
  onTalk: (talking: boolean) => void = () => {}
  private readonly synth = window.speechSynthesis as SpeechSynthesis | undefined
  private volume = 0
  /** Goes up with every speech, so that the end of an old one is not taken for the end of this. */
  private turn = 0
  private talking = false
  private playing: HTMLAudioElement | null = null
  /** The mouth of whoever is speaking, a pair for every sixtieth of a second: how open, and how round. */
  private lips: Float32Array | null = null

  constructor() {
    // Voices are fetched late. Asking early means they are there when somebody speaks.
    this.synth?.getVoices()
    this.synth?.cancel()
    document.addEventListener('visibilitychange', () => document.hidden && this.hush())
    window.addEventListener('pagehide', () => this.hush())
  }

  get speaking(): boolean {
    return this.talking
  }

  /** How the mouth stands at this moment of the recording. Null if there is none to go by. */
  mouth(): readonly [number, number] | null {
    if (!this.lips || !this.playing) return null
    const at = Math.floor(this.playing.currentTime * 60) * 2
    return [this.lips[at] ?? 0, this.lips[at + 1] ?? 0]
  }

  private async readLips(url: string, turn: number): Promise<void> {
    this.lips = null
    try {
      const heard = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await (await fetch(url)).arrayBuffer())
      if (turn === this.turn) this.lips = lipsOf(heard.getChannelData(0), heard.sampleRate)
    } catch { /* The guess will do. */ }
  }

  setVolume(volume: number): void {
    this.volume = volume
    if (volume < 0.02) this.hush()
    if (this.playing) this.playing.volume = volume
  }

  /** Say a line as one of the cast. Anyone else keeps quiet, which also stops whoever was talking. */
  speak(id: string | undefined, text: string): void {
    this.hush()
    if (id) this.play(id, mannerOf(id), text)
  }

  /** Tell part of a tale. Returns the seconds it wants, or 0 if it will not be heard. */
  narrate(text: string): number {
    this.hush()
    return this.play('narrator', data.narrator, text) ? recorded[keyOf('narrator', text)] ?? lengthOf(text, data.narrator.rate) : 0
  }

  hush(): void {
    this.turn++
    this.playing?.pause()
    this.playing = null
    if (!this.talking) return
    this.synth?.cancel()
    this.tell(false)
  }

  private tell(talking: boolean): void {
    if (this.talking === talking) return
    this.talking = talking
    this.onTalk(talking)
  }

  private note(who: string, text: string): void {
    this.said.push({ who, text })
    if (this.said.length > 50) this.said.shift()
  }

  /** The recording, or the machine's own voice if there is none or it will not play. */
  private play(who: string, manner: Manner | null, text: string): boolean {
    const key = keyOf(who, text)
    if (this.volume < 0.02) return false
    if (!(key in recorded)) return !!manner && this.say(who, manner, text)
    const turn = this.turn
    const url = assetUrl(`voice/${key}.ogg`)
    const sound = (this.playing = new Audio(url))
    void this.readLips(url, turn)
    sound.volume = this.volume
    let failed = false
    const instead = () => {
      if (failed || turn !== this.turn) return
      failed = true
      this.playing = null
      this.said.pop()
      if (!manner || !this.say(who, manner, text)) this.tell(false)
    }
    sound.onended = () => turn === this.turn && this.tell(false)
    sound.onerror = instead
    this.note(who, text)
    this.tell(true)
    void sound.play().catch(instead)
    return true
  }

  private say(who: string, { timbre, pitch, rate }: Manner, text: string): boolean {
    const voice = this.synth && this.volume >= 0.02 ? cast(this.synth.getVoices(), timbre) : null
    if (!this.synth || !voice) return false
    this.note(who, text)
    const turn = this.turn
    const parts = breaths(text)
    parts.forEach((part, i) => {
      const line = new SpeechSynthesisUtterance(part)
      Object.assign(line, { voice, lang: voice.lang, pitch, rate, volume: this.volume })
      const over = () => turn === this.turn && this.tell(false)
      if (i === parts.length - 1) line.onend = over
      line.onerror = over
      this.synth!.speak(line)
    })
    this.tell(true)
    return true
  }
}
