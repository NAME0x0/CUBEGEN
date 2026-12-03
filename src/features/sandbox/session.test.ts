import { describe, expect, it } from 'vitest'
import {
  applyAlgorithm,
  serializeCube,
  solvedCube,
  toFacelets,
} from '../../core/cube'
import { parseAlgorithm } from '../../core/notation'
import {
  currentSnapshot,
  startSession,
  updateSession,
  type Session,
} from './session'

const home = serializeCube(solvedCube())
const state = (session: Session) => serializeCube(currentSnapshot(session).cube)
const expected = (word: string) =>
  serializeCube(applyAlgorithm(solvedCube(), parseAlgorithm(word)))
const enqueue = (session: Session, word: string, instant = false) =>
  updateSession(session, {
    type: 'enqueue',
    moves: parseAlgorithm(word),
    source: 'sequence',
    instant,
  })

describe('sandbox state transactions', () => {
  it('commits rapid inputs once, in order, only at their matching boundary', () => {
    const queued = enqueue(enqueue(startSession(), 'F R'), "U'")
    expect(state(queued)).toBe(home)
    const [f, r, u] = queued.queue
    expect(updateSession(queued, { type: 'finish', id: r!.id })).toBe(queued)
    const first = updateSession(queued, { type: 'finish', id: f!.id })
    expect(state(first)).toBe(expected('F'))
    expect(updateSession(first, { type: 'finish', id: f!.id })).toBe(first)
    const second = updateSession(first, { type: 'finish', id: r!.id })
    expect(state(second)).toBe(expected('F R'))
    const done = updateSession(second, { type: 'finish', id: u!.id })
    expect(state(done)).toBe(expected("F R U'"))
    expect(done.history.map(({ revision }) => revision)).toEqual([0, 1, 2, 3])
    expect(queued.history).toHaveLength(1)
  })

  it.each(['cancel', 'undo', 'reset', 'restart'] as const)(
    'makes late completions stale after %s',
    (type) => {
      const first = enqueue(startSession(), 'R', true)
      const queued = enqueue(first, 'F U')
      const interrupted = updateSession(queued, { type })
      expect(state(interrupted)).toBe(type === 'cancel' ? expected('R') : home)
      const after = enqueue(interrupted, 'D')
      expect(
        updateSession(after, { type: 'finish', id: queued.queue[0]!.id }),
      ).toBe(after)
      expect(
        updateSession(after, { type: 'flush', id: queued.queue[0]!.id }),
      ).toBe(after)
    },
  )

  it('redoes snapshots and drops redo only when another branch commits', () => {
    const done = enqueue(startSession(), 'R F', true)
    const undone = updateSession(done, { type: 'undo' })
    expect(state(undone)).toBe(expected('R'))
    const pending = enqueue(undone, 'U')
    expect(state(updateSession(pending, { type: 'redo' }))).toBe(
      expected('R F'),
    )
    const branch = enqueue(undone, 'U', true)
    expect(state(branch)).toBe(expected('R U'))
    expect(branch.history.map(({ revision }) => revision)).toEqual([0, 1, 3])
    expect(state(updateSession(branch, { type: 'redo' }))).toBe(expected('R U'))
  })

  it('flushes the active turn and remaining queue exactly once on reduced motion', () => {
    const queued = enqueue(startSession(), 'R U2 B')
    const id = queued.queue[0]!.id
    const done = updateSession(queued, { type: 'flush', id })
    expect(state(done)).toBe(expected('R U2 B'))
    expect(done.history).toHaveLength(4)
    expect(done.queue).toHaveLength(0)
    expect(updateSession(done, { type: 'finish', id })).toBe(done)
  })

  it('loads a seed from solved, cancels turns, and records replayable provenance', () => {
    const seed = 20261202
    const queued = enqueue(startSession(), 'U2')
    const fromPending = updateSession(queued, { type: 'scramble', seed })
    const fromOther = updateSession(enqueue(startSession(), 'F R B', true), {
      type: 'scramble',
      seed,
    })
    const { command } = currentSnapshot(fromPending)
    expect(command.kind).toBe('scramble')
    if (command.kind !== 'scramble') return
    expect(command.seed).toBe(seed)
    expect(state(fromPending)).toBe(
      serializeCube(applyAlgorithm(solvedCube(), command.moves)),
    )
    expect(state(fromPending)).toBe(state(fromOther))
    expect(fromPending.queue).toHaveLength(0)
  })

  it('rejects incomplete and illegal drafts without altering the playable cube', () => {
    const played = enqueue(startSession(), 'U', true)
    const blank = updateSession(played, { type: 'blank-draft' })
    expect(blank.draft?.filter((color) => color === '?')).toHaveLength(48)
    expect(updateSession(blank, { type: 'commit-draft' })).toBe(blank)
    const editing = updateSession(played, { type: 'start-draft' })
    const illegal = updateSession(editing, {
      type: 'edit',
      index: 4,
      color: 'D',
    })
    expect(updateSession(illegal, { type: 'commit-draft' })).toBe(illegal)
    expect(state(illegal)).toBe(expected('U'))
    const legal = updateSession(illegal, {
      type: 'load-draft',
      facelets: toFacelets(solvedCube()),
    })
    const committed = updateSession(legal, { type: 'commit-draft' })
    expect(state(committed)).toBe(home)
    expect(committed.draft).toBeNull()
    expect(currentSnapshot(committed).command).toEqual({ kind: 'draft' })
    expect(state(updateSession(committed, { type: 'undo' }))).toBe(
      expected('U'),
    )
  })
})
