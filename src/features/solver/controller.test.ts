import { describe, expect, it } from 'vitest'
import { serializeCube } from '../../core/cube'
import { parseAlgorithm } from '../../core/notation'
import { currentSnapshot } from '../sandbox/session'
import {
  checkpoint,
  inSync,
  recoveryMove,
  startLab,
  updateLab,
  type Lab,
} from './controller'
import { SOLVED_FACELETS } from './verified'

const cubeString = (lab: Lab) =>
  serializeCube(currentSnapshot(lab.session).cube)
const apply = (lab: Lab, input: string) =>
  updateLab(lab, {
    type: 'sandbox',
    action: {
      type: 'enqueue',
      moves: parseAlgorithm(input),
      source: 'sequence',
      instant: true,
    },
  })

function complete(lab: Lab, request = lab.job!, algorithm = "U' R'") {
  return updateLab(lab, {
    type: 'solver-event',
    token: request.token,
    event: {
      id: 1,
      revision: request.revision,
      status: 'completed',
      algorithm,
      initMs: 2,
      solveMs: 1,
    },
  })
}
const searching = () => updateLab(apply(startLab(), 'R U'), { type: 'solve' })
const ready = () => complete(searching())

describe('solver and tutor transactions', () => {
  it('accepts only independent solutions for an active capture', () => {
    const lab = searching()
    expect(complete(lab, lab.job!, "R' U'").notice).toMatch(
      /failed independent replay/,
    )
    expect(complete(lab).plan?.steps).toHaveLength(2)
    const reset = updateLab(lab, {
      type: 'sandbox',
      action: { type: 'restart' },
    })
    expect(complete(reset, lab.job!)).toBe(reset)
    const editing = updateLab(lab, {
      type: 'sandbox',
      action: { type: 'start-draft' },
    })
    expect(complete(editing, lab.job!)).toBe(editing)
    expect(updateLab(editing, { type: 'solve' })).toBe(editing)
  })

  it('ties forward and inverse steps to the matching animation commit', () => {
    const lab = ready()
    const next = updateLab(lab, { type: 'step', direction: 1, instant: false })
    expect(next.plan?.cursor).toBe(0)
    const done = updateLab(next, {
      type: 'sandbox',
      action: { type: 'finish', id: next.session.queue[0]!.id },
    })
    expect(done.plan?.cursor).toBe(1)
    expect(cubeString(done)).toBe(checkpoint(lab.plan!, 1))
    const back = updateLab(done, { type: 'step', direction: -1, instant: true })
    expect(back.plan?.cursor).toBe(0)
    expect(cubeString(back)).toBe(cubeString(lab))
    const undone = updateLab(next, {
      type: 'sandbox',
      action: { type: 'cancel' },
    })
    expect(undone.plan?.cursor).toBe(0)
    expect(cubeString(undone)).toBe(cubeString(lab))
  })

  it('pauses without committing a second step and seeks to a solved checkpoint', () => {
    const lab = ready()
    const playing = updateLab(lab, { type: 'target', cursor: 2 })
    expect(playing.target).toBe(2)
    const paused = updateLab(playing, { type: 'target', cursor: null })
    expect(paused.target).toBeNull()
    expect(
      updateLab(paused, {
        type: 'advance-target',
        target: 2,
        cursor: 0,
        instant: true,
      }),
    ).toBe(paused)
    const first = updateLab(playing, {
      type: 'step',
      direction: 1,
      instant: true,
    })
    const final = updateLab(first, {
      type: 'step',
      direction: 1,
      instant: true,
    })
    expect(final.target).toBeNull()
    expect(final.plan?.cursor).toBe(2)
    expect(cubeString(final)).toBe(SOLVED_FACELETS)
  })

  it('advances for a correct report and verifies rollback for a different report', () => {
    const lab = ready()
    const correct = updateLab(lab, {
      type: 'report',
      move: parseAlgorithm("U'")[0]!,
      instant: true,
    })
    expect(correct.plan?.cursor).toBe(1)
    expect(inSync(correct)).toBe(true)
    expect(correct.reports).toEqual(['matched'])
    const deviation = updateLab(correct, {
      type: 'report',
      move: parseAlgorithm('F')[0]!,
      instant: true,
    })
    expect(inSync(deviation)).toBe(false)
    expect(deviation.reports).toEqual(['matched', 'deviated'])
    expect(recoveryMove(deviation)).toEqual(parseAlgorithm("F'")[0])
    const recovered = updateLab(deviation, { type: 'recover', instant: true })
    expect(cubeString(recovered)).toBe(cubeString(correct))
    expect(inSync(recovered)).toBe(true)
    expect(recovered.reports).toEqual(['matched', 'deviated'])
    const multiple = apply(deviation, 'B')
    expect(recoveryMove(multiple)).toBeUndefined()
    expect(updateLab(multiple, { type: 'solve' }).job?.facelets).toBe(
      cubeString(multiple),
    )
  })

  it('records only committed comparable reports and invalidates proofs across undo and reset', () => {
    const lab = ready()
    const queued = updateLab(lab, {
      type: 'report',
      move: parseAlgorithm("U'")[0]!,
      instant: false,
    })
    expect(queued.reports).toEqual([])
    const cancelled = updateLab(queued, {
      type: 'sandbox',
      action: { type: 'cancel' },
    })
    expect(cancelled.reports).toEqual([])
    const committed = updateLab(queued, {
      type: 'sandbox',
      action: { type: 'finish', id: queued.session.queue[0]!.id },
    })
    expect(committed.reports).toEqual(['matched'])
    expect(committed.proofEpoch).toBeGreaterThan(lab.proofEpoch)
    const undone = updateLab(committed, {
      type: 'sandbox',
      action: { type: 'undo' },
    })
    expect(cubeString(undone)).toBe(cubeString(lab))
    expect(undone.proofEpoch).toBeGreaterThan(committed.proofEpoch)
    const reset = updateLab(undone, {
      type: 'sandbox',
      action: { type: 'restart' },
    })
    expect(reset.reports).toEqual([])
    expect(reset.proofEpoch).toBeGreaterThan(undone.proofEpoch)
  })
})
