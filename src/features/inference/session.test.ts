import { describe, expect, it } from 'vitest'
import { defaultObservations } from '../../core/inference/observations'
import { startInferenceSession, updateInferenceSession } from './session'

describe('inference request lifecycle', () => {
  it('drops stale outcomes after new observations replace a captured revision', () => {
    const first = updateInferenceSession(startInferenceSession(), {
      type: 'analyze',
    })
    const whiteLayer = { ...defaultObservations(), whiteLayer: true }
    const second = updateInferenceSession(first, {
      type: 'input',
      input: whiteLayer,
      analyze: true,
    })
    expect(second.request?.input.whiteLayer).toBe(true)
    expect(second.revision).toBe(first.revision + 1)
    expect(second.request?.id).not.toBe(first.request?.id)
    const stale = updateInferenceSession(second, {
      type: 'receive',
      message: {
        id: first.request!.id,
        type: 'outcome',
        outcome: { kind: 'deadline', message: 'Stale' },
      },
    })
    expect(stale).toBe(second)
  })

  it('keeps cancel unknown and rejects a queued progress update after cancellation', () => {
    const started = updateInferenceSession(startInferenceSession(), {
      type: 'analyze',
    })
    const cancelled = updateInferenceSession(started, { type: 'cancel' })
    expect(cancelled.request).toBeNull()
    expect(cancelled.outcome).toMatchObject({
      kind: 'cancelled',
      message: expect.stringMatching(/unknown/i),
    })
    expect(
      updateInferenceSession(cancelled, {
        type: 'receive',
        message: {
          id: started.request!.id,
          type: 'progress',
          message: 'Old worker',
        },
      }),
    ).toBe(cancelled)
  })
})
