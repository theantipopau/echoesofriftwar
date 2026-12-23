export interface Lesson {
  id: string
  /** What the player does to finish it. Doing it early counts. */
  done: string
  /** Held back until this lesson is finished. */
  after?: string
  keys: string
  text: string
  /** The same for a controller and for a touch screen. The words are only given where they differ. */
  pad: { keys: string; text?: string }
  touch: { keys: string; text?: string }
}

/** Teaches the controls one at a time, by waiting for each to be used. What is learned is kept with the save. */
export class Lessons {
  constructor(private readonly lessons: readonly Lesson[], private readonly learned: (id: string) => boolean, private readonly learn: (id: string) => void) {}

  current(): Lesson | null {
    return this.lessons.find(({ id, after }) => !this.learned(id) && (!after || this.learned(after))) ?? null
  }

  did(what: string): void {
    for (const { id, done } of this.lessons) if (done === what && !this.learned(id)) this.learn(id)
  }
}
