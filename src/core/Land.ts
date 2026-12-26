/** What the war has done to the land, and what the player has put right. All of it follows from which quests are finished. */

/** A value that holds once a quest is finished. The first of a list has no quest: it is how the war left things. */
export interface Stage {
  after?: string
  to: number
}

/** Something that comes with one finished quest and goes with another. */
export interface Span {
  after?: string
  until?: string
}

export type Finished = (questId: string) => boolean

/** The last stage that has been reached. */
export function reached(stages: readonly Stage[] | undefined, finished: Finished, otherwise: number): number {
  return (stages ?? []).reduce((now, { after, to }) => (!after || finished(after) ? to : now), otherwise)
}

export const present = ({ after, until }: Span, finished: Finished): boolean => (!after || finished(after)) && !(until && finished(until))
