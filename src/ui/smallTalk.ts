import type { NpcData, QuestData } from '../data/types'
import type { Person } from '../actors/People'
import type { GameLayout } from '../world/layout'

const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]
const someone = (id: string, name: string, dialogueTree: NpcData['dialogueTree']): NpcData => ({ id, name, role: 'neutral', regionId: '', position: { x: 0, y: 0 }, portraitKey: '', shortBio: '', dialogueTree })

/** What anyone will tell a stranger: gossip, and the way to the next place. */
export function smallTalk(person: Person, layout: GameLayout, from: { x: number; z: number }, gossip: { ask: string; id: string; tale: string } | null = null): NpcData {
  const { smallTalk: say, chatter, landmarks } = layout
  const lines = person.folk?.says ?? chatter[person.region]
  const places = landmarks
    .map((mark) => ({ ...mark, dx: mark.at[0] - from.x, dz: mark.at[1] - from.z, gap: Math.hypot(mark.at[0] - from.x, mark.at[1] - from.z) }))
    .filter((mark) => mark.gap > 45)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, 5)
  const leave = { id: 'leave', text: say.leave }
  const more = [{ id: 'news', text: say.news, next: 'news' }, { id: 'where', text: say.directions, next: 'where' }, ...(gossip ? [{ id: 'after', text: gossip.ask, next: 'after', actions: [`setWorldState:heard_${gossip.id}`] }] : []), leave]
  const tree: NpcData['dialogueTree'] = {
    start: { id: 'start', text: any(lines.greet), options: more },
    news: { id: 'news', text: any(lines.talk), options: more.slice(1) },
    where: { id: 'where', text: say.directions, options: [...places.map(({ name }, i) => ({ id: `to${i}`, text: name, next: `to${i}` })), { id: 'back', text: say.back, next: 'start' }] },
  }
  if (gossip) tree.after = { id: 'after', text: gossip.tale, options: more.filter(({ id }) => id !== 'after') }
  places.forEach(({ name, dx, dz, gap }, i) => {
    const direction = say.directions8[(Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) + 8) % 8]
    const distance = say.distances[gap < 90 ? 0 : gap < 260 ? 1 : gap < 600 ? 2 : 3]
    tree[`to${i}`] = { id: `to${i}`, text: say.way.replace('{name}', name).replace('{distance}', distance).replace('{direction}', direction).replace('{note}', any(say.notes)), options: more }
  })
  return someone('', person.name, tree)
}

/** A notice board, read as if it could talk. */
export function boardTalk(bounties: QuestData[]): NpcData {
  const tree: NpcData['dialogueTree'] = {
    start: {
      id: 'start',
      text: bounties.length ? 'Work, with pay. Take a notice down if you mean to do it.' : 'Every notice has been taken down. New ones go up when the last of the work is done.',
      options: [...bounties.map((quest) => ({ id: quest.id, text: quest.title, next: quest.id })), { id: 'leave', text: 'Leave it.' }],
    },
  }
  for (const quest of bounties) {
    const { count, description } = quest.objectives[0]
    tree[quest.id] = {
      id: quest.id,
      text: `${quest.description} (${description} ${count ?? 1} wanted.)`,
      options: [{ id: 'take', text: 'Take it down.', actions: [`startQuest:${quest.id}:again`] }, { id: 'back', text: 'Put it back.', next: 'start' }],
    }
  }
  return someone('', 'Notice board', tree)
}
