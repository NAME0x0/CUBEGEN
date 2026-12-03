import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  UNKNOWN,
  solvedCube,
  toFacelets,
  type DraftFacelet,
} from '../../core/cube'
import { faceletIndex } from '../../core/geometry'
import { defaultObservations } from '../../core/inference/observations'
import { FACES } from '../../core/notation'
import { runInference } from '../inference/analyze'
import {
  DEFAULT_INFERENCE_SETTINGS,
  type InferenceMessage,
} from '../inference/types'
import { startInferenceWorker } from '../inference/worker'
import { readDraftAssistance } from './draftAssistance'

const solved = toFacelets(solvedCube())
const settings = DEFAULT_INFERENCE_SETTINGS
const inputFor = (stickers: readonly DraftFacelet[]) => ({
  ...defaultObservations(),
  stickers,
})
const assist = (draft: readonly DraftFacelet[]) =>
  readDraftAssistance(draft, runInference(inputFor(draft), settings))

function erase(indices: readonly number[]): DraftFacelet[] {
  return solved.map((color, index) =>
    indices.includes(index) ? UNKNOWN : color,
  )
}

describe('exact assistance for a sandbox draft', () => {
  it('confirms a single missing sticker and returns the validated unique cube', () => {
    const draft = erase([0])
    expect(assist(draft)).toEqual({
      kind: 'ready',
      count: 1n,
      confirmed: [{ index: 0, color: 'U' }],
      question: null,
      completed: solved,
    })
    expect(draft[0]).toBe(UNKNOWN)
  })

  it('confirms only forced colors and asks about a split between legal completions', () => {
    // The side stickers of URF, UFL, UR and UF are unknown. Those pairs
    // can either both swap or both stay in place. D9 remains forced.
    const split = [
      faceletIndex('R', 1),
      faceletIndex('F', 3),
      faceletIndex('F', 1),
      faceletIndex('L', 3),
      faceletIndex('R', 2),
      faceletIndex('F', 2),
    ]
    const forced = faceletIndex('D', 9)
    const draft = erase([...split, forced])
    const result = assist(draft)
    expect(result).toMatchObject({
      kind: 'ready',
      count: 2n,
      confirmed: [{ index: forced, color: 'D' }],
      completed: null,
    })
    if (result.kind !== 'ready' || !result.question)
      throw new Error('Expected a sticker question.')
    const { index, colors } = result.question
    expect(split).toContain(index)
    expect(colors).toHaveLength(2)
    for (const color of FACES) {
      const answered = [...draft]
      answered[index] = color
      const narrowed = assist(answered)
      expect(narrowed).toMatchObject(
        colors.includes(color)
          ? { kind: 'ready', count: 1n }
          : { kind: 'impossible' },
      )
    }
  })

  it('preserves the exact BigInt count for a blank draft', () => {
    const draft = solved.map((color, index) =>
      index % 9 === 4 ? color : UNKNOWN,
    )
    expect(assist(draft)).toMatchObject({
      kind: 'ready',
      count: 43_252_003_274_489_856_000n,
      confirmed: [],
      question: { colors: FACES },
      completed: null,
    })
  })

  it('shows a proven contradiction and correction', () => {
    const draft = erase([0])
    draft[4] = 'R'
    expect(assist(draft)).toMatchObject({
      kind: 'impossible',
      conflicts: expect.arrayContaining([expect.stringContaining('U5')]),
      repairs: ['Recheck U5: White is feasible.'],
    })
  })

  it.each([
    [{ ms: 0, work: 1 }, 'Time limit'],
    [{ ms: 10, work: 0 }, 'Work limit'],
  ] as const)('offers no deductions after hitting %o', (limits, message) => {
    const draft = erase([0])
    const outcome = runInference(
      inputFor(draft),
      settings,
      undefined,
      limits,
      () => 0,
    )
    expect(readDraftAssistance(draft, outcome)).toEqual({
      kind: 'unavailable',
      message: expect.stringContaining(message),
    })
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('terminates a canceled request and ignores late worker replies', () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const workers: TestWorker[] = []
  class TestWorker {
    constructor() {
      workers.push(this)
    }
    onmessage?: (event: { data: InferenceMessage }) => void
    postMessage = vi.fn()
    terminate = vi.fn()
  }
  vi.stubGlobal('Worker', TestWorker)

  const receive = vi.fn()
  const input = inputFor(erase([0]))
  const abort = startInferenceWorker({ id: 1, input, settings }, receive)
  abort()
  expect(workers[0]!.terminate).toHaveBeenCalledOnce()
  startInferenceWorker({ id: 1, input, settings }, receive)

  const outcome = runInference(input, settings)
  const data = { id: 1, type: 'outcome', outcome } as const
  workers[0]!.onmessage?.({ data })
  workers[1]!.onmessage?.({ data: { ...data, id: 2 } })
  expect(receive).not.toHaveBeenCalled()
  workers[1]!.onmessage?.({ data })
  expect(receive).toHaveBeenCalledExactlyOnceWith(data)
  expect(workers[1]!.terminate).toHaveBeenCalledOnce()
})
