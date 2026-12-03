import { useCallback, useEffect, useReducer } from 'react'
import type { DraftFacelet } from '../../core/cube'
import { PlanningLab } from '../planning/PlanningLab'
import type { TutorReport } from '../planning/types'
import { ObservationPanel } from './ObservationPanel'
import { startInferenceSession, updateInferenceSession } from './session'
import { startInferenceWorker } from './worker'

export function InferenceLab({
  draft,
  proofEpoch,
  reports,
  hint,
  onSolveIdentified,
}: {
  draft: readonly DraftFacelet[] | null
  proofEpoch: number
  reports: readonly TutorReport[]
  hint: number
  onSolveIdentified: (facelets: readonly DraftFacelet[]) => void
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
    return startInferenceWorker(request, (message) =>
      dispatch({ type: 'receive', message }),
    )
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
        onPlan={() => document.getElementById('planning-title')?.focus()}
        onSolveIdentified={onSolveIdentified}
      />
      <PlanningLab
        revision={`${session.revision}.${proofEpoch}`}
        input={session.input}
        inference={session.outcome}
        skipPoseQuestion={session.settings.skipPoseQuestion}
        reports={reports}
        hint={hint}
        onQuestionNeeded={ensureAnalysis}
        onAsk={(needsHeldFace) => {
          if (needsHeldFace) {
            const details = document.querySelector<HTMLDetailsElement>(
              '#inference-held-face',
            )
            if (details) details.open = true
            details?.querySelector('input')?.focus()
          } else {
            ensureAnalysis()
            document.getElementById('inference-results')?.focus()
          }
        }}
      />
    </>
  )
}
