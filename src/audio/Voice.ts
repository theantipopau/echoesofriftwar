import spoken from '../data/content/spoken.json'
import data from '../data/content/voices.json'
import { assetUrl } from '../render/assets'
import { breaths, cast, keyOf, lengthOf, mannerOf, type Manner } from './speech'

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
    const sound = (this.playing = new Audio(assetUrl(`voice/${key}.ogg`)))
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
