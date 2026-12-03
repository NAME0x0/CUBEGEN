import {
  UNKNOWN,
  applyAlgorithm,
  applyMove,
  solvedCube,
  toFacelets,
  validateFacelets,
  type Cube,
  type DraftFacelet,
} from '../../core/cube'
import { FACELETS } from '../../core/geometry'
import { type Move } from '../../core/notation'
import { seededScramble } from '../../core/scramble'

type Command =
  | { kind: 'start' | 'reset' | 'draft' }
  | { kind: 'turn'; move: Move; source: PendingTurn['source'] }
  | { kind: 'scramble'; seed: number; moves: readonly Move[] }

type Snapshot = Readonly<{ revision: number; cube: Cube; command: Command }>
export type PendingTurn = Readonly<{
  id: number
  move: Move
  source: 'face' | 'sequence' | 'inverse' | 'tutor' | 'reported' | 'recovery'
}>

export type Session = Readonly<{
  history: readonly Snapshot[]
  cursor: number
  queue: readonly PendingTurn[]
  nextId: number
  draft: readonly DraftFacelet[] | null
}>

type Action =
  | {
      type: 'enqueue'
      moves: readonly Move[]
      source: PendingTurn['source']
      instant: boolean
    }
  | { type: 'finish'; id: number }
  | { type: 'cancel' | 'undo' | 'redo' | 'reset' | 'restart' }
  | { type: 'flush'; id: number }
  | { type: 'scramble'; seed: number }
  | { type: 'start-draft' | 'blank-draft' | 'discard-draft' | 'commit-draft' }
  | { type: 'load-draft'; facelets: readonly DraftFacelet[] }
  | { type: 'edit'; index: number; color: DraftFacelet }

export function startSession(): Session {
  return {
    history: [{ revision: 0, cube: solvedCube(), command: { kind: 'start' } }],
    cursor: 0,
    queue: [],
    nextId: 1,
    draft: null,
  }
}

export const MAX_QUEUE = 250
export const TURN_MS = 190

export function currentSnapshot(session: Session): Snapshot {
  return session.history[session.cursor]!
}

function record(
  session: Session,
  cube: Cube,
  command: Command,
  revision = session.nextId,
): Session {
  return {
    ...session,
    history: [
      ...session.history.slice(0, session.cursor + 1),
      { revision, cube, command },
    ],
    cursor: session.cursor + 1,
    nextId: Math.max(session.nextId, revision + 1),
  }
}

function finishTurn(session: Session, id: number): Session {
  const next = session.queue[0]
  if (next?.id !== id) return session
  const { move, source } = next
  return record(
    { ...session, queue: session.queue.slice(1) },
    applyMove(currentSnapshot(session).cube, move),
    { kind: 'turn', move, source },
    next.id,
  )
}

function flush(session: Session): Session {
  return session.queue.reduce(
    (result, turn) => finishTurn(result, turn.id),
    session,
  )
}

export function updateSession(session: Session, action: Action): Session {
  switch (action.type) {
    case 'enqueue': {
      if (
        session.draft ||
        session.queue.length + action.moves.length > MAX_QUEUE
      )
        return session
      const additions = action.moves.map((move, index): PendingTurn => ({
        id: session.nextId + index,
        move,
        source: action.source,
      }))
      const queued = {
        ...session,
        queue: [...session.queue, ...additions],
        nextId: session.nextId + additions.length,
      }
      return action.instant ? flush(queued) : queued
    }
    case 'finish':
      return finishTurn(session, action.id)
    case 'flush':
      return session.queue[0]?.id === action.id ? flush(session) : session
    case 'cancel':
      return { ...session, queue: [] }
    case 'undo':
      return { ...session, queue: [], cursor: Math.max(0, session.cursor - 1) }
    case 'redo':
      return {
        ...session,
        queue: [],
        cursor: Math.min(session.history.length - 1, session.cursor + 1),
      }
    case 'reset':
      return record({ ...session, queue: [] }, solvedCube(), { kind: 'reset' })
    case 'restart':
      return { ...startSession(), nextId: session.nextId }
    case 'scramble': {
      const moves = seededScramble(action.seed)
      return record(
        { ...session, queue: [] },
        applyAlgorithm(solvedCube(), moves),
        {
          kind: 'scramble',
          seed: action.seed,
          moves,
        },
      )
    }
    case 'start-draft':
      return {
        ...session,
        queue: [],
        draft: toFacelets(currentSnapshot(session).cube),
      }
    case 'blank-draft':
      return {
        ...session,
        queue: [],
        draft: FACELETS.map(({ number, face }) =>
          number === 5 ? face : UNKNOWN,
        ),
      }
    case 'load-draft':
      return { ...session, queue: [], draft: action.facelets }
    case 'discard-draft':
      return { ...session, draft: null }
    case 'edit':
      return {
        ...session,
        draft:
          session.draft?.map((color, index) =>
            index === action.index ? action.color : color,
          ) ?? null,
      }
    case 'commit-draft': {
      if (!session.draft) return session
      const result = validateFacelets(session.draft)
      return result.kind === 'valid'
        ? record({ ...session, queue: [], draft: null }, result.cube, {
            kind: 'draft',
          })
        : session
    }
  }
}
