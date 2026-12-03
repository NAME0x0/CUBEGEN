import { useEffect, useState } from 'react'
import {
  UNKNOWN,
  toFacelets,
  validateFacelets,
  type DraftFacelet,
} from '../../core/cube'
import { defaultObservations } from '../../core/inference/observations'
import { FACES, type Face } from '../../core/notation'
import {
  DEFAULT_INFERENCE_SETTINGS,
  type InferenceOutcome,
} from '../inference/types'
import { startInferenceWorker } from '../inference/worker'

export type DraftAssistance =
  | Readonly<{ kind: 'idle' }>
  | Readonly<{ kind: 'checking' }>
  | Readonly<{ kind: 'unavailable'; message: string }>
  | Readonly<{
      kind: 'impossible'
      message: string
      conflicts: readonly string[]
      repairs: readonly string[]
    }>
  | Readonly<{
      kind: 'ready'
      count: bigint
      confirmed: readonly Readonly<{ index: number; color: Face }>[]
      question: Readonly<{ index: number; colors: readonly Face[] }> | null
      completed: readonly Face[] | null
    }>

export function readDraftAssistance(
  draft: readonly DraftFacelet[],
  outcome: InferenceOutcome,
): DraftAssistance {
  if (outcome.kind !== 'complete')
    return { kind: 'unavailable', message: outcome.message }

  const canonical = outcome.hypotheses.find(({ id }) => id === 'canonical')
  if (canonical?.count === 0n) {
    return {
      kind: 'impossible',
      message: 'No legal cube matches these sticker colors.',
      conflicts: outcome.conflicts,
      repairs: outcome.repairs.map(({ label }) => label),
    }
  }

  const { focus } = outcome
  if (
    !canonical ||
    focus?.id !== canonical.id ||
    focus.count !== canonical.count
  )
    return {
      kind: 'unavailable',
      message: 'Exact results for this draft are unavailable.',
    }

  const { count, partitions } = focus
  function possibleColors(index: number): readonly Face[] {
    const row = partitions[index]
    if (
      row?.length !== FACES.length ||
      row.reduce((sum, n) => sum + n, 0n) !== count
    )
      return []
    return FACES.filter((_, colorIndex) => row[colorIndex]! > 0n)
  }

  const confirmed = draft.flatMap((color, index) => {
    if (color !== UNKNOWN) return []
    const options = possibleColors(index)
    return options.length === 1 ? [{ index, color: options[0]! }] : []
  })
  const questionIndex = focus.question?.index
  const questionColors =
    questionIndex !== undefined && draft[questionIndex] === UNKNOWN
      ? possibleColors(questionIndex)
      : []
  let completed: readonly Face[] | null = null
  if (count === 1n) {
    const filled = [...draft]
    for (const { index, color } of confirmed) filled[index] = color
    const validation = validateFacelets(filled)
    if (validation.kind === 'valid') completed = toFacelets(validation.cube)
  }
  return {
    kind: 'ready',
    count,
    confirmed,
    question:
      questionIndex !== undefined && questionColors.length > 1
        ? { index: questionIndex, colors: questionColors }
        : null,
    completed,
  }
}

export function useDraftAssistance(
  draft: readonly DraftFacelet[] | null,
  attempt: number,
): DraftAssistance {
  const pending = draft?.includes(UNKNOWN) ? draft : null
  const [settled, setSettled] = useState<{
    draft: readonly DraftFacelet[]
    attempt: number
    assistance: DraftAssistance
  } | null>(null)

  useEffect(() => {
    if (!pending) return
    let cancel: (() => void) | undefined
    const debounce = window.setTimeout(() => {
      cancel = startInferenceWorker(
        {
          id: 1,
          input: { ...defaultObservations(), stickers: pending },
          settings: DEFAULT_INFERENCE_SETTINGS,
        },
        (message) => {
          if (message.type === 'outcome')
            setSettled({
              draft: pending,
              attempt,
              assistance: readDraftAssistance(pending, message.outcome),
            })
        },
      )
    }, 200)
    return () => {
      window.clearTimeout(debounce)
      cancel?.()
    }
  }, [pending, attempt])

  if (!pending) return { kind: 'idle' }
  return settled?.draft === pending && settled.attempt === attempt
    ? settled.assistance
    : { kind: 'checking' }
}
