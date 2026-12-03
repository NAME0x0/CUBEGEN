import { useCallback, useEffect, useReducer } from 'react'
import type { DraftFacelet } from '../../core/cube'
import { PlanningLab } from '../planning/PlanningLab'
import type { TutorReport } from '../planning/types'
import { ObservationPanel } from './ObservationPanel'
import { startInferenceSession, updateInferenceSession } from './session'
import {
  INFERENCE_DEADLINE_MS,
  type InferenceMessage,
  type InferenceOutcome,
} from './types'

export function InferenceLab({
  draft,
  proofEpoch,
  reports,
  hint,
}: {
  draft: readonly DraftFacelet[] | null
  proofEpoch: number
  reports: readonly TutorReport[]
  hint: number
}) {
  const [session, dispatch] = useReducer(
    updateInferenceSession,
    undefined,
    startInferenceSession,
  )
  const { request } = session
  const ensureAnalysis = useCallback(
    () => dispatch({ type: 'ensure-analysis' }),
    [],
  )
  useEffect(() => {
    if (!request) return
    let worker: Worker | undefined
    let closed = false
    const timer = window.setTimeout(
      () =>
        complete({
          kind: 'deadline',
          message: 'Time limit reached. The number of completions is unknown.',
        }),
      INFERENCE_DEADLINE_MS,
    )
    function release() {
      closed = true
      window.clearTimeout(timer)
      worker?.terminate()
    }
    function complete(outcome: InferenceOutcome) {
      if (closed || !request) return
      release()
      dispatch({
        type: 'receive',
        message: { id: request.id, type: 'outcome', outcome },
      })
    }
    try {
      worker = new Worker(
        new URL('../../workers/inference.worker.ts', import.meta.url),
        { type: 'module' },
      )
      worker.onmessage = ({ data }: MessageEvent<InferenceMessage>) => {
        if (closed || data?.id !== request.id) return
        if (data.type === 'outcome') complete(data.outcome)
        else if (data.type === 'progress')
          dispatch({ type: 'receive', message: data })
      }
      worker.onerror = () =>
        complete({
          kind: 'error',
          message: 'The inference worker could not complete the analysis.',
        })
      worker.onmessageerror = () =>
        complete({
          kind: 'error',
          message: 'Could not read the inference result.',
        })
      worker.postMessage(request)
    } catch {
      queueMicrotask(() =>
        complete({
          kind: 'error',
          message: 'Could not start the inference worker.',
        }),
      )
    }
    return release
  }, [request])

  return (
    <>
      <ObservationPanel
        input={session.input}
        settings={session.settings}
        outcome={session.outcome}
        running={request !== null}
        progress={session.progress}
        draft={draft}
        onInput={(input, analyze = false) =>
          dispatch({ type: 'input', input, analyze })
        }
        onSettings={(settings, analyze = false) =>
          dispatch({ type: 'settings', settings, analyze })
        }
        onAnalyze={() => dispatch({ type: 'analyze' })}
        onCancel={() => dispatch({ type: 'cancel' })}
      />
      <PlanningLab
        revision={`${session.revision}.${proofEpoch}`}
        input={session.input}
        inference={session.outcome}
        skipPoseQuestion={session.settings.skipPoseQuestion}
        reports={reports}
        hint={hint}
        onQuestionNeeded={ensureAnalysis}
        onAsk={() => {
          ensureAnalysis()
          document.getElementById('inference-title')?.focus()
        }}
      />
    </>
  )
}
