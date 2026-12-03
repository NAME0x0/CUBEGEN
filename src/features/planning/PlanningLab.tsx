import { useEffect, useRef, useState } from 'react'
import { faceletLabel } from '../../core/geometry'
import type { ObservationInput } from '../../core/inference/observations'
import type { InferenceOutcome } from '../inference/types'
import { PlanningPanel } from './PlanningPanel'
import { DEFAULT_PLANNING_CONFIG, proofInput } from './predicates'
import { defaultPreferences } from './preferences'
import {
  PLANNING_DEADLINE_MS,
  stoppedPlanning,
  type PlanningFallback,
  type PlanningMessage,
  type PlanningOutcome,
  type PlanningRequest,
  type TutorReport,
} from './types'

type Job = Readonly<{
  revision: string
  request: PlanningRequest | null
  outcome: PlanningOutcome | null
  progress: string
}>

function fallbackQuestion(
  inference: InferenceOutcome | null,
  input: ObservationInput,
  physical: boolean,
  skipPoseQuestion: boolean,
): PlanningFallback {
  if (physical && !input.heldFace) {
    return {
      prompt:
        'Which center faces you, and which adjacent center is above it? Record the held face to establish the physical frame.',
      available: true,
    }
  }
  if (inference?.kind !== 'complete') {
    return {
      prompt:
        'Check the exact sticker answer partitions to choose an observation that can narrow the belief.',
      available: true,
    }
  }
  if (inference.poseQuestion)
    return { prompt: inference.poseQuestion.prompt, available: true }
  const multiplePoses =
    inference.hypotheses.filter(({ count }) => count > 0n).length > 1
  if (inference.focus?.question) {
    return {
      prompt: multiplePoses
        ? `Under the inspected pose (${inference.focus.label}), what color is ${faceletLabel(inference.focus.question.index)}? Answer counts in the inference panel apply to that pose.`
        : `What color is ${faceletLabel(inference.focus.question.index)}? The inference panel shows the exact remaining count for each answer.`,
      available: true,
    }
  }
  if (inference.conflicts.length) {
    return {
      prompt:
        'Which of the conflicting sticker or orientation clues can you check again?',
      available: true,
    }
  }
  if (multiplePoses) {
    return {
      prompt: skipPoseQuestion
        ? 'Can you inspect a sticker in one of the listed poses? Select a pose to see its conditional questions. The other poses remain compatible.'
        : 'Can you confirm the front center and the adjacent top center for the held face?',
      available: true,
    }
  }
  if (inference.focus?.count === 1n) {
    return {
      prompt:
        'The clues identify a single cube. Try another supported goal or enter a sequence to check.',
      available: false,
    }
  }
  return {
    prompt:
      'Can you make another face available to check? No unskipped sticker on the current faces distinguishes these completions.',
    available: true,
  }
}

type Props = {
  revision: string
  input: ObservationInput
  inference: InferenceOutcome | null
  skipPoseQuestion: boolean
  reports: readonly TutorReport[]
  hint: number
  onQuestionNeeded: () => void
  onAsk: (needsHeldFace: boolean) => void
}

export function PlanningLab({
  revision,
  input,
  inference,
  skipPoseQuestion,
  reports,
  hint,
  onQuestionNeeded,
  onAsk,
}: Props) {
  const [config, setConfig] = useState(DEFAULT_PLANNING_CONFIG)
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [job, setJob] = useState<Job | null>(null)
  const nextId = useRef(1)
  const current = job?.revision === revision ? job : null
  const request = current?.request ?? null

  useEffect(() => {
    if (!request) return
    let worker: Worker | undefined
    let closed = false
    const timer = window.setTimeout(
      () =>
        complete(
          stoppedPlanning('Proof deadline reached. The result is unknown.'),
        ),
      PLANNING_DEADLINE_MS,
    )
    function release() {
      closed = true
      window.clearTimeout(timer)
      worker?.terminate()
    }
    function complete(outcome: PlanningOutcome) {
      if (closed || !request) return
      release()
      setJob((latest) =>
        latest?.request?.id === request.id
          ? { ...latest, request: null, outcome, progress: '' }
          : latest,
      )
      if (
        outcome.kind !== 'complete' &&
        outcome.kind !== 'already' &&
        (request.input.frame !== 'physical' ||
          request.input.observations.heldFace)
      ) {
        onQuestionNeeded()
      }
    }
    try {
      worker = new Worker(
        new URL('../../workers/planning.worker.ts', import.meta.url),
        { type: 'module' },
      )
      worker.onmessage = ({ data }: MessageEvent<PlanningMessage>) => {
        if (closed || data?.id !== request.id) return
        if (data.type === 'outcome') complete(data.outcome)
        else if (data.type === 'progress') {
          setJob((latest) =>
            latest?.request?.id === request.id
              ? { ...latest, progress: data.message }
              : latest,
          )
        }
      }
      worker.onerror = () =>
        complete(
          stoppedPlanning('The planning worker failed. The result is unknown.'),
        )
      worker.onmessageerror = () =>
        complete(
          stoppedPlanning('Could not read the proof. The result is unknown.'),
        )
      worker.postMessage(request)
    } catch {
      queueMicrotask(() =>
        complete(
          stoppedPlanning(
            'Could not start the planning worker. The result is unknown.',
          ),
        ),
      )
    }
    return release
  }, [onQuestionNeeded, request])

  function start(mode: PlanningRequest['mode']) {
    setJob({
      revision,
      request: {
        id: nextId.current++,
        input: proofInput(revision, input, config),
        mode,
        knownAlgorithms: preferences.knownAlgorithms,
        word: config.word,
      },
      progress: 'Starting the planning worker…',
      outcome: null,
    })
  }
  return (
    <PlanningPanel
      config={config}
      preferences={preferences}
      outcome={current?.outcome ?? null}
      progress={current?.progress ?? ''}
      running={request !== null}
      fallback={fallbackQuestion(
        inference,
        input,
        config.frame === 'physical',
        skipPoseQuestion,
      )}
      reports={reports}
      hint={hint}
      onConfig={(next) => {
        setConfig(next)
        setJob(null)
      }}
      onPreferences={setPreferences}
      onSearch={() => start('search')}
      onVerify={() => start('verify')}
      onCancel={() =>
        setJob({
          revision,
          request: null,
          progress: '',
          outcome: stoppedPlanning('Proof cancelled. The result is unknown.'),
        })
      }
      onAsk={() => onAsk(config.frame === 'physical' && !input.heldFace)}
    />
  )
}
