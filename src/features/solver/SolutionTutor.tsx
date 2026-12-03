import { useCallback, useEffect, useRef, useState, type Dispatch } from 'react'
import { faceletLabel } from '../../core/geometry'
import { serializeCube, type DraftFacelet } from '../../core/cube'
import { FACES, formatAlgorithm, parseAlgorithm } from '../../core/notation'
import { PALETTE } from '../sandbox/palette'
import { currentSnapshot } from '../sandbox/session'
import {
  checkpoint,
  guidedStep,
  inSync,
  recoveryMove,
  type Lab,
  type LabAction,
  type PlaybackSpeed,
} from './controller'
import { buildLesson, compareFacelets, physicalTurn } from './tutor'
import { MAX_SOLVE_DEPTH, SOLVER_NAME } from './verified'
import './tutor.css'

type Props = {
  lab: Lab
  act: Dispatch<LabAction>
  instant: boolean
  hint: number
  hintOverride: number | null
  setHint: (hint: number | null) => void
  notation: boolean
  setNotation: (visible: boolean) => void
  speed: PlaybackSpeed
  setSpeed: (speed: PlaybackSpeed) => void
  onEnterCube: () => void
}

const words = FACES.flatMap((face) => [face, face + "'", face + '2'])
const arrows = { 1: '↻', 2: '180°', 3: '↺' } as const

export function SolutionTutor({
  lab,
  act,
  instant,
  hint,
  hintOverride,
  setHint,
  notation,
  setNotation,
  speed,
  setSpeed,
  onEnterCube,
}: Props) {
  const [reported, setReported] = useState('U')
  const title = useRef<HTMLHeadingElement>(null)
  const solveButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const trackCancel = useCallback((button: HTMLButtonElement | null) => {
    if (!button && document.activeElement === cancelButton.current)
      solveButton.current?.focus()
    cancelButton.current = button
  }, [])
  const { plan, target } = lab
  const result = plan?.result
  useEffect(() => {
    if (result && document.activeElement === solveButton.current)
      (result.htm > 0 ? nextButton.current : title.current)?.focus()
  }, [result])
  const { cube, command } = currentSnapshot(lab.session)
  const hasDraft = lab.session.draft !== null
  const locked = hasDraft || lab.session.queue.length > 0
  const solveBlocked = locked || lab.job !== null
  const matches = inSync(lab)
  const step = guidedStep(lab)
  const stepBlocked = locked || !matches || lab.job !== null
  const previousBlocked = stepBlocked || target !== null || plan?.cursor === 0
  const nextBlocked = stepBlocked || target !== null || !step
  const inverse = recoveryMove(lab)
  const physicalReport =
    command.kind === 'turn' && command.source === 'reported'
  const differences =
    plan && !matches
      ? compareFacelets(checkpoint(plan), serializeCube(cube))
      : []
  const goal = lab.session.draft
    ? 'Finish the sticker draft to resume the lesson.'
    : lab.job
      ? 'Waiting for a verified solution.'
      : !matches
        ? 'Restore the checkpoint or find a solution from the current cube.'
        : plan && plan.cursor === plan.steps.length
          ? 'Goal reached · All six faces match their centers.'
          : 'Match all six faces to their centers.'
  const announcement =
    plan && matches && !lab.session.draft && !lab.job
      ? [
          `Checkpoint ${plan.cursor} of ${plan.steps.length}.`,
          step && hint >= 1
            ? `Target layer: ${PALETTE[step.move.face].name} center.`
            : '',
          step && hint >= 2 ? step.direction : '',
          step && hint >= 2 && notation ? formatAlgorithm([step.move]) : '',
          step ? '' : goal,
        ]
          .filter(Boolean)
          .join(' ')
      : ''

  return (
    <section className="panel tutor-panel" aria-labelledby="tutor-title">
      <div className="panel-heading tutor-heading">
        <h2 id="tutor-title" tabIndex={-1} ref={title}>
          Solver &amp; visual tutor
        </h2>
      </div>
      <div className="tutor-body">
        {plan && !hasDraft && (
          <div className="tutor-lesson">
            <div className="tutor-progress">
              <span>
                Checkpoint <strong>{plan.cursor}</strong> of {plan.steps.length}
              </span>
              <progress
                aria-label="Solution progress"
                value={plan.steps.length ? plan.cursor : 1}
                max={plan.steps.length || 1}
              />
            </div>
            <div className="tutor-step">
              {step && hint >= 1 ? (
                <div className="turn-guidance">
                  {hint >= 2 && (
                    <span
                      aria-hidden="true"
                      className="turn-arrow"
                      data-half-turn={step.move.amount === 2}
                      style={{
                        background: PALETTE[step.move.face].paint,
                        color: PALETTE[step.move.face].ink,
                      }}
                    >
                      {arrows[step.move.amount]}
                    </span>
                  )}
                  <div>
                    <p className="tutor-step-title">
                      {PALETTE[step.move.face].name} center
                      {hint >= 2 && notation && (
                        <code>{formatAlgorithm([step.move])}</code>
                      )}
                    </p>
                    {hint >= 2 && (
                      <p>
                        Face that center and turn{' '}
                        {physicalTurn[step.move.amount]}.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="tutor-step-title">{goal}</p>
              )}
            </div>
            <div className="button-row tutor-actions">
              <button
                type="button"
                aria-disabled={previousBlocked}
                onClick={() => {
                  if (!previousBlocked)
                    act({ type: 'step', direction: -1, instant })
                }}
              >
                Previous step
              </button>
              <button
                type="button"
                className={matches ? 'primary' : undefined}
                ref={nextButton}
                aria-disabled={nextBlocked}
                onClick={() => {
                  if (!nextBlocked) act({ type: 'step', direction: 1, instant })
                }}
              >
                Next step
              </button>
              <button
                type="button"
                className="tutor-playback"
                aria-disabled={target === null && (stepBlocked || !step)}
                onClick={() => {
                  if (target !== null) act({ type: 'target', cursor: null })
                  else if (!stepBlocked && step)
                    act({ type: 'target', cursor: plan.steps.length })
                }}
              >
                {target !== null ? 'Pause playback' : 'Play solution'}
              </button>
            </div>
          </div>
        )}
        <div className="button-row tutor-search">
          <button
            type="button"
            className={hasDraft ? 'primary' : undefined}
            onClick={onEnterCube}
          >
            {hasDraft ? 'Continue cube entry' : 'Enter my cube'}
          </button>
          {!hasDraft && (
            <button
              type="button"
              className={!plan || !matches ? 'primary' : undefined}
              ref={solveButton}
              onClick={() => {
                if (!solveBlocked) act({ type: 'solve' })
              }}
              aria-disabled={solveBlocked}
            >
              {plan && !matches
                ? 'Replan from current cube'
                : 'Find a solution'}
            </button>
          )}
          {lab.job && (
            <button
              type="button"
              ref={trackCancel}
              onClick={() => act({ type: 'cancel-job' })}
            >
              Cancel search
            </button>
          )}
        </div>
        {hasDraft ? (
          <p className="muted">
            Continue entering your physical cube. Once its state is confirmed,
            choose <strong>Solve my cube</strong>.
          </p>
        ) : (
          (!plan || command.kind === 'draft') && (
            <p className="muted">
              {command.kind === 'draft'
                ? plan?.steps.length && matches
                  ? 'Make the shown turn on your physical cube, then select Next step.'
                  : 'The solver is using the cube you entered.'
                : 'Find a solution uses the practice cube shown here.'}
            </p>
          )
        )}
        <p className="solver-status" role="status">
          {lab.notice}
        </p>
        <p className="sr-only" role="status">
          {announcement}
        </p>
        {plan && !matches && !hasDraft && (
          <div className="tutor-recovery" role="status">
            <strong>Cube differs from checkpoint {plan.cursor}</strong>
            <p>
              {differences.length} sticker positions differ from the expected
              state.
              {command.kind === 'turn' &&
                (physicalReport
                  ? ` Recorded physical turn ${formatAlgorithm([command.move])}.`
                  : ` Latest sandbox turn ${formatAlgorithm([command.move])}.`)}
              {command.kind === 'draft' &&
                ' Current state came from the sticker draft you applied.'}
            </p>
            {physicalReport && inverse && (
              <p>
                {buildLesson(cube, [inverse])[0]!.direction} Confirm after
                applying the correction to your cube.
              </p>
            )}
            {physicalReport &&
              lab.reports.at(-1) === 'deviated' &&
              hint >= 3 && (
                <p>
                  Before the next turn, match the center color and read the
                  direction while facing that center.
                </p>
              )}
            {inverse && (
              <button
                type="button"
                onClick={() => act({ type: 'recover', instant })}
                disabled={locked || lab.job !== null}
              >
                {physicalReport
                  ? 'Confirm physical correction'
                  : 'Undo deviation'}
                {notation && ` (${formatAlgorithm([inverse])})`} · verified
              </button>
            )}
          </div>
        )}
        {plan && (
          <>
            <label className="checkpoint-control">
              Checkpoint
              <select
                aria-label="Checkpoint"
                value={target ?? plan.cursor}
                aria-disabled={stepBlocked}
                onChange={(event) => {
                  if (!stepBlocked)
                    act({
                      type: 'target',
                      cursor: Number(event.currentTarget.value),
                    })
                }}
              >
                {Array.from({ length: plan.steps.length + 1 }, (_, cursor) => (
                  <option key={cursor} value={cursor}>
                    {cursor === 0
                      ? '0 · Original cube'
                      : cursor === plan.steps.length
                        ? `${cursor} · Solved`
                        : `${cursor} · After move ${cursor}`}
                  </option>
                ))}
              </select>
            </label>
            {step && hint >= 3 && (
              <div className="tutor-stickers">
                <p className="muted">
                  {step.changed.length} sticker colors change in this turn.{' '}
                  {step.beforeWhite.layer && !step.afterWhite.layer
                    ? 'This turn breaks the aligned white layer.'
                    : step.afterWhite.layer
                      ? 'The aligned white layer is solved after this turn.'
                      : 'The aligned white layer is unsolved after this turn.'}
                </p>
                {step.changed.length > 0 && (
                  <details>
                    <summary>Before and after stickers</summary>
                    <ul className="sticker-differences">
                      {step.changed.map((index) => (
                        <li key={index}>
                          <strong>{faceletLabel(index)}</strong>{' '}
                          {PALETTE[step.before[index] as DraftFacelet].name} →{' '}
                          {PALETTE[step.after[index] as DraftFacelet].name}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
            <details className="tutor-disclosure">
              <summary>Report a physical turn</summary>
              <div className="tutor-disclosure-body">
                <p className="muted">
                  Record the turn you performed on your cube. The report updates
                  the sandbox and checks it against the current checkpoint.
                </p>
                <div className="button-row">
                  <select
                    aria-label="Reported turn"
                    value={reported}
                    onChange={(event) => setReported(event.currentTarget.value)}
                  >
                    {words.map((move) => (
                      <option key={move}>{move}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-disabled={solveBlocked}
                    onClick={() => {
                      if (!solveBlocked)
                        act({
                          type: 'report',
                          move: parseAlgorithm(reported)[0]!,
                          instant,
                        })
                    }}
                  >
                    Record reported turn
                  </button>
                </div>
              </div>
            </details>
          </>
        )}
        <details className="tutor-disclosure">
          <summary>
            {plan ? 'Lesson settings and solution details' : 'Solver details'}
          </summary>
          <div className="tutor-disclosure-body">
            {plan && (
              <div className="tutor-settings">
                <label>
                  Hint detail
                  <select
                    aria-label="Hint detail"
                    value={hintOverride ?? 'auto'}
                    onChange={(event) =>
                      setHint(
                        event.currentTarget.value === 'auto'
                          ? null
                          : Number(event.currentTarget.value),
                      )
                    }
                  >
                    <option value="auto">Auto from recent reports</option>
                    <option value="0">Goal</option>
                    <option value="1">Highlight layer</option>
                    <option value="2">Visual turn</option>
                    <option value="3">Exact sticker changes</option>
                  </select>
                </label>
                <label>
                  Playback speed
                  <select
                    aria-label="Playback speed"
                    value={speed}
                    disabled={locked}
                    onChange={(event) =>
                      setSpeed(event.currentTarget.value as PlaybackSpeed)
                    }
                  >
                    <option value="slow">Slow</option>
                    <option value="normal">Normal</option>
                    <option value="fast">Fast</option>
                  </select>
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={notation}
                    onChange={(event) =>
                      setNotation(event.currentTarget.checked)
                    }
                  />
                  Show notation
                </label>
              </div>
            )}
            <p className="muted">
              {SOLVER_NAME} · fixed centers · {MAX_SOLVE_DEPTH}-move depth limit
              · 15 s deadline
            </p>
            {plan && (
              <p className="muted">
                {plan.result.htm} HTM · {plan.result.qtm} QTM · Tables{' '}
                {plan.initMs.toFixed(0)} ms · Solve {plan.solveMs.toFixed(0)} ms
              </p>
            )}
            {notation &&
              matches &&
              !lab.session.draft &&
              !lab.job &&
              plan?.result.algorithm && (
                <output className="solver-word" aria-label="Verified solution">
                  {plan.result.algorithm}
                </output>
              )}
          </div>
        </details>
      </div>
    </section>
  )
}
