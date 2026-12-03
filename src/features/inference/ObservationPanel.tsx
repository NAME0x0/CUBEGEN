import {
  Fragment,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { UNKNOWN, type DraftFacelet } from '../../core/cube'
import { FACELETS, faceletIndex, faceletLabel } from '../../core/geometry'
import {
  buildHypotheses,
  defaultObservations,
  type ObservationInput,
} from '../../core/inference/observations'
import { FACES, type Face } from '../../core/notation'
import { PALETTE } from '../sandbox/palette'
import {
  INFERENCE_DEADLINE_MS,
  type InferenceFocus,
  type InferenceOutcome,
  type InferenceSettings,
} from './types'
import './inference.css'

type ObservationPanelProps = {
  input: ObservationInput
  settings: InferenceSettings
  outcome: InferenceOutcome | null
  running: boolean
  progress: string
  draft: readonly DraftFacelet[] | null
  onInput: (input: ObservationInput, analyze?: boolean) => void
  onSettings: (settings: InferenceSettings, analyze?: boolean) => void
  onAnalyze: () => void
  onCancel: () => void
  onPlan: () => void
  onSolveIdentified: (facelets: readonly DraftFacelet[]) => void
}

const colors = [...FACES, UNKNOWN] as const
const countFormat = new Intl.NumberFormat()
const percentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
})
const netOrder: readonly Face[] = ['U', 'L', 'F', 'R', 'B', 'D']

function exactCount(count: bigint) {
  return countFormat.formatToParts(count).map(({ type, value }, index) => (
    <Fragment key={index}>
      {value}
      {type === 'group' && <wbr />}
    </Fragment>
  ))
}

function paint(color: DraftFacelet): CSSProperties {
  return {
    backgroundColor: PALETTE[color].paint,
    color: PALETTE[color].ink,
  }
}

function editWithKey(
  event: KeyboardEvent<HTMLButtonElement>,
  apply: (color: DraftFacelet) => void,
) {
  if (event.altKey || event.ctrlKey || event.metaKey) return
  const key = event.key.toUpperCase()
  const color = colors.find((candidate) => candidate === key)
  if (color === undefined) return
  event.preventDefault()
  apply(color)
}

function ColorButtons({
  options = colors,
  selected,
  onChoose,
  label,
}: {
  options?: readonly DraftFacelet[]
  selected?: DraftFacelet
  onChoose: (color: DraftFacelet) => void
  label: string
}) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {options.map((color) => (
        <button
          key={color}
          type="button"
          style={paint(color)}
          aria-pressed={selected === undefined ? undefined : selected === color}
          onClick={() => onChoose(color)}
        >
          {PALETTE[color].name}
        </button>
      ))}
    </div>
  )
}

function presetColor(
  { whiteFace, whiteLayer, yellowFace }: ObservationInput,
  index: number,
): DraftFacelet {
  const { face, position } = FACELETS[index]!
  if (whiteLayer && position[1] === 1) return face
  if (whiteFace && face === 'U') return 'U'
  if (yellowFace && face === 'D') return 'D'
  return UNKNOWN
}

function CandidatePreview({ focus }: { focus: InferenceFocus }) {
  const [index, setIndex] = useState(0)
  const candidate = focus.candidates[index]
  if (!candidate) return null
  const sample = focus.candidateKind === 'sample'

  return (
    <details className="inference-card">
      <summary>
        {sample ? 'Sample candidate cubes' : 'Preview candidate cubes'}
      </summary>
      <div className="inference-stack">
        {sample && <p className="muted">{focus.sampleMethod}</p>}
        <div className="inference-preview-toolbar">
          <div className="button-row">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              disabled={index + 1 === focus.candidates.length}
              onClick={() => setIndex(index + 1)}
            >
              Next
            </button>
          </div>
          <p className="muted" role="status">
            {sample ? 'Sample' : 'Candidate'} {index + 1} of{' '}
            {focus.candidates.length}
          </p>
        </div>
        <div
          className="face-net inference-preview"
          role="group"
          aria-label="Candidate cube"
        >
          {netOrder.map((face) => (
            <div key={face} className={`face face-${face}`}>
              <div className="face-label">
                <strong>{face}</strong> {PALETTE[face].name}
              </div>
              <div className="sticker-grid">
                {[
                  ...candidate.slice(
                    faceletIndex(face, 1),
                    faceletIndex(face, 9) + 1,
                  ),
                ].map((value, offset) => {
                  const color = value as Face
                  return (
                    <span
                      key={offset}
                      className="sticker"
                      style={paint(color)}
                      title={PALETTE[color].name}
                    >
                      {color}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </details>
  )
}

export function ObservationPanel({
  input,
  settings,
  outcome,
  running,
  progress,
  draft,
  onInput,
  onSettings,
  onAnalyze,
  onCancel,
  onPlan,
  onSolveIdentified,
}: ObservationPanelProps) {
  const id = useId()
  const resultsHeading = useRef<HTMLHeadingElement>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [selectedHeld, setSelectedHeld] = useState<number | null>(null)
  const complete = !running && outcome?.kind === 'complete' ? outcome : null
  const focus = complete?.focus ?? null
  const identified =
    focus?.count === 1n &&
    focus.candidateKind === 'enumeration' &&
    complete?.hypotheses.filter(({ count }) => count > 0n).length === 1
      ? (Array.from(focus.candidates[0] ?? '') as DraftFacelet[])
      : null
  const conflictsWithDraft =
    identified &&
    draft?.some(
      (color, index) => color !== UNKNOWN && color !== identified[index],
    )
  const question = focus?.question
  const poseQuestion = complete?.poseQuestion
  const held = input.heldFace
  const heldIndices =
    held && focus
      ? buildHypotheses(input).find((hypothesis) => hypothesis.id === focus.id)
          ?.heldIndices
      : undefined

  function restart(action: () => void) {
    resultsHeading.current?.focus()
    action()
  }

  function updateQuestionSettings(next: InferenceSettings) {
    restart(() => onSettings(next, true))
  }

  function observe(index: number, color: DraftFacelet, analyze = false) {
    const stickers = [...input.stickers]
    stickers[index] = color
    onInput({ ...input, stickers }, analyze)
  }

  function observeHeld(index: number, color: DraftFacelet, analyze = false) {
    if (!held) return
    const stickers = [...held.stickers]
    stickers[index] = color
    onInput({ ...input, heldFace: { ...held, stickers } }, analyze)
  }

  function observeTop(color: DraftFacelet, analyze = false) {
    if (!held) return
    onInput({ ...input, heldFace: { ...held, top: color } }, analyze)
  }

  return (
    <section
      className="panel inference-panel"
      aria-labelledby="inference-title"
    >
      <div className="inference-body">
        <div className="inference-stack inference-input">
          <div className="inference-stack inference-heading">
            <h2 id="inference-title">Cube inference</h2>
            <p className="muted">Record the parts of the cube you can see.</p>
          </div>
          <fieldset className="inference-card inference-presets">
            <legend>Known parts of the cube</legend>
            <label className="check-label">
              <input
                type="checkbox"
                checked={input.whiteFace}
                onChange={(event) =>
                  onInput({ ...input, whiteFace: event.currentTarget.checked })
                }
              />
              White face is solid · 9 stickers
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={input.whiteLayer}
                onChange={(event) =>
                  onInput({ ...input, whiteLayer: event.currentTarget.checked })
                }
              />
              White layer is solved · 21 stickers
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                checked={input.yellowFace}
                onChange={(event) =>
                  onInput({ ...input, yellowFace: event.currentTarget.checked })
                }
              />
              Yellow face is solid · 9 stickers
            </label>
            <p className="muted">
              The white layer includes the adjacent row on each side face.
            </p>
          </fieldset>
          <div className="inference-stack">
            <div className="inference-board-heading">
              <h3>Canonical stickers</h3>
              <div className="button-row">
                <button
                  type="button"
                  disabled={!draft}
                  onClick={() => {
                    if (draft) onInput({ ...input, stickers: [...draft] })
                  }}
                >
                  Copy current draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onInput(defaultObservations())
                    setSelected(null)
                    setSelectedHeld(null)
                  }}
                >
                  Clear observations
                </button>
              </div>
            </div>
            <p className="muted" id={`${id}-sticker-help`}>
              Select a sticker, then choose its observed color. With a sticker
              focused, use U, R, F, D, L, B, or ?.
            </p>
            <div
              className="face-net inference-net"
              aria-describedby={`${id}-sticker-help`}
            >
              {netOrder.map((face) => (
                <div
                  key={face}
                  className={`face face-${face}`}
                  role="group"
                  aria-label={`${face}, ${PALETTE[face].name} face`}
                >
                  <div className="face-label">
                    <strong>{face}</strong> {PALETTE[face].name}
                  </div>
                  <div className="sticker-grid">
                    {Array.from({ length: 9 }, (_, offset) => {
                      const number = offset + 1
                      const index = faceletIndex(face, number)
                      const label = faceletLabel(index)
                      const observed = input.stickers[index]!
                      const preset = presetColor(input, index)
                      const heldColor =
                        held?.stickers[heldIndices?.indexOf(index) ?? -1] ??
                        UNKNOWN
                      const explicit =
                        observed !== UNKNOWN
                          ? observed
                          : preset !== UNKNOWN
                            ? preset
                            : heldColor
                      const source =
                        observed !== UNKNOWN
                          ? 'observed'
                          : preset !== UNKNOWN
                            ? 'preset'
                            : 'held face observation in this pose'
                      const allowed = FACES.filter(
                        (_, option) =>
                          (focus?.partitions[index]?.[option] ?? 0n) > 0n,
                      )
                      const inferred =
                        explicit === UNKNOWN && allowed.length === 1
                      const possible =
                        explicit === UNKNOWN && allowed.length > 1
                      const color = inferred ? allowed[0]! : explicit
                      const detail = inferred
                        ? `inferred certain: ${PALETTE[color].name}`
                        : possible
                          ? `possible colors: ${allowed.map((option) => PALETTE[option].name).join(', ')}`
                          : explicit === UNKNOWN
                            ? 'unknown'
                            : `${source}: ${PALETTE[color].name}`
                      return (
                        <button
                          key={number}
                          id={`${id}-sticker-${index}`}
                          type="button"
                          className="sticker"
                          style={paint(color)}
                          title={`${label}, ${detail}`}
                          aria-label={`${label}, ${detail}`}
                          aria-pressed={selected === index}
                          data-question={question?.index === index}
                          onClick={() => setSelected(index)}
                          onKeyDown={(event) =>
                            editWithKey(event, (value) => {
                              setSelected(index)
                              observe(index, value)
                            })
                          }
                        >
                          {inferred ? (
                            '='
                          ) : possible ? (
                            <span
                              className="inference-color-dots"
                              aria-hidden="true"
                            >
                              {allowed.map((option) => (
                                <i key={option} style={paint(option)} />
                              ))}
                            </span>
                          ) : (
                            color
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
            {selected !== null && (
              <div className="inference-stack inference-palette">
                <p>
                  Observed color for <strong>{faceletLabel(selected)}</strong>
                </p>
                <ColorButtons
                  selected={input.stickers[selected] ?? UNKNOWN}
                  onChoose={(color) => observe(selected, color)}
                  label={`Observed color for ${faceletLabel(selected)}`}
                />
              </div>
            )}
            <div className="inference-legend">
              <span>
                <b aria-hidden="true">U</b> Observed or preset
              </span>
              <span>
                <b aria-hidden="true">=</b> Inferred certain
              </span>
              <span>
                <b aria-hidden="true">···</b> Inferred possible colors
              </span>
              <span>
                <b aria-hidden="true">?</b> Unknown
              </span>
            </div>
          </div>
          <details
            id="inference-held-face"
            className="inference-card inference-disclosure"
          >
            <summary>
              Face held toward you
              {held && <span className="muted"> · In use</span>}
            </summary>
            <div className="inference-stack">
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={held !== null}
                  onChange={(event) => {
                    onInput({
                      ...input,
                      heldFace: event.currentTarget.checked
                        ? {
                            stickers: Array<DraftFacelet>(9).fill(UNKNOWN),
                            top: UNKNOWN,
                          }
                        : null,
                    })
                    setSelectedHeld(null)
                  }}
                />
                Record a face with an uncertain orientation
              </label>
              {held && (
                <div className="inference-stack">
                  <p className="muted">
                    Enter the nine stickers as you see them, then identify the
                    center facing up.
                  </p>
                  <div
                    className="sticker-grid inference-held"
                    role="group"
                    aria-label="Held front face"
                  >
                    {held.stickers.map((color, index) => (
                      <button
                        key={index}
                        type="button"
                        className="sticker"
                        style={paint(color)}
                        aria-label={`Held front, row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}, ${PALETTE[color].name}`}
                        aria-pressed={selectedHeld === index}
                        onClick={() => setSelectedHeld(index)}
                        onKeyDown={(event) =>
                          editWithKey(event, (value) => {
                            setSelectedHeld(index)
                            observeHeld(index, value)
                          })
                        }
                      >
                        {color}
                      </button>
                    ))}
                  </div>
                  {selectedHeld !== null && (
                    <ColorButtons
                      label="Selected held front sticker color"
                      selected={held.stickers[selectedHeld] ?? UNKNOWN}
                      onChoose={(color) => observeHeld(selectedHeld, color)}
                    />
                  )}
                  <div className="inference-stack">
                    <p>Center facing up</p>
                    <ColorButtons
                      label="Center facing up"
                      selected={held.top}
                      onChoose={observeTop}
                    />
                  </div>
                </div>
              )}
            </div>
          </details>
          <div className="button-row inference-actions">
            <button
              type="button"
              className="primary"
              disabled={running}
              onClick={() => restart(onAnalyze)}
            >
              Analyze observations
            </button>
            {running && (
              <button type="button" onClick={() => restart(onCancel)}>
                Cancel
              </button>
            )}
          </div>
        </div>
        <div className="inference-stack inference-results">
          <div className="inference-stack inference-heading">
            <h3 id="inference-results" ref={resultsHeading} tabIndex={-1}>
              Analysis
            </h3>
            <div
              className="inference-stack inference-status"
              role="status"
              data-state={running ? 'working' : (outcome?.kind ?? 'idle')}
            >
              {running ? (
                <p>{progress || 'Analyzing observations…'}</p>
              ) : outcome && outcome.kind !== 'complete' ? (
                <>
                  <p>
                    <strong>Completion count unknown</strong>
                  </p>
                  <p className="muted">{outcome.message}</p>
                </>
              ) : complete ? (
                <p className="muted">
                  <span className="inference-sr-only">
                    {complete.conflicts.length
                      ? 'No compatible cube was found. '
                      : focus
                        ? `${countFormat.format(focus.count)} compatible states for ${focus.label}. `
                        : `${complete.hypotheses.length} pose hypotheses checked. `}
                  </span>
                  Exact analysis completed in{' '}
                  {countFormat.format(Math.round(complete.elapsedMs))} ms.
                </p>
              ) : (
                <>
                  <p>
                    Analyze your clues to count the legal completions and find
                    the next sticker to check.
                  </p>
                  <p className="muted">
                    {INFERENCE_DEADLINE_MS / 1000}-second time limit per
                    analysis.
                  </p>
                </>
              )}
            </div>
          </div>
          {complete && (
            <>
              {complete.conflicts.length > 0 && (
                <div className="inference-card inference-stack inference-conflicts">
                  <h4>Contradictory observations</h4>
                  <p>
                    <strong>0 legal completions</strong>
                  </p>
                  <ul className="error">
                    {complete.conflicts.map((conflict, index) => (
                      <li key={index}>{conflict}</li>
                    ))}
                  </ul>
                  {complete.repairs.length > 0 && (
                    <>
                      <p>
                        <strong>Possible repairs</strong>
                      </p>
                      <ul>
                        {complete.repairs.map(({ label, count }, index) => (
                          <li key={index}>
                            {label} · {countFormat.format(count)} completions
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
              {poseQuestion && (
                <div className="inference-card inference-stack">
                  <h4>Confirm how you held the cube</h4>
                  <p>{poseQuestion.prompt}</p>
                  <ColorButtons
                    label={
                      poseQuestion.kind === 'front'
                        ? 'Front center color'
                        : 'Top center color'
                    }
                    options={poseQuestion.options}
                    onChoose={(color) =>
                      restart(() => {
                        if (poseQuestion.kind === 'front')
                          observeHeld(4, color, true)
                        else observeTop(color, true)
                      })
                    }
                  />
                  <div className="button-row">
                    <button
                      type="button"
                      onClick={() =>
                        updateQuestionSettings({
                          ...settings,
                          skipPoseQuestion: true,
                        })
                      }
                    >
                      Can't see this center
                    </button>
                  </div>
                </div>
              )}
              {complete.hypotheses.length > 1 && (
                <details className="inference-card inference-disclosure">
                  <summary>
                    Pose hypotheses{' '}
                    <span className="muted">
                      · {complete.hypotheses.length}
                    </span>
                  </summary>
                  <div className="inference-stack">
                    <p className="muted">
                      Choose a pose to inspect its exact count and sticker
                      possibilities. A cube can appear under multiple poses.
                    </p>
                    <div
                      className="inference-poses"
                      role="group"
                      aria-label="Pose hypotheses"
                    >
                      {complete.hypotheses.map(({ id: pose, label, count }) => (
                        <button
                          key={pose}
                          type="button"
                          disabled={count === 0n}
                          aria-pressed={settings.selectedPose === pose}
                          onClick={() =>
                            updateQuestionSettings({
                              ...settings,
                              selectedPose: pose,
                              skipped: [],
                            })
                          }
                        >
                          <span>{label}</span>
                          <strong>{exactCount(count)}</strong>
                        </button>
                      ))}
                    </div>
                  </div>
                </details>
              )}
              {focus && (
                <div className="inference-card inference-stack inference-exact">
                  <h4>{focus.label}</h4>
                  <p className="inference-count">
                    <strong>{exactCount(focus.count)}</strong> legal{' '}
                    {focus.count === 1n ? 'completion' : 'completions'}
                  </p>
                  {identified &&
                    identified.length === 54 &&
                    (conflictsWithDraft ? (
                      <p className="muted">
                        This result differs from your open cube entry. Review
                        that draft before replacing it.
                      </p>
                    ) : (
                      <div className="button-row">
                        <button
                          type="button"
                          className="primary"
                          onClick={() => onSolveIdentified(identified)}
                        >
                          Solve this identified cube
                        </button>
                      </div>
                    ))}
                  {question && (
                    <div className="inference-stack inference-next">
                      <h5>Next sticker to check</h5>
                      <p>
                        What color is{' '}
                        <strong>{faceletLabel(question.index)}</strong>?
                      </p>
                      <p className="muted">
                        Uniform prior over the compatible states for this pose.
                        Expected information {question.entropy.toFixed(2)} bits
                        · Rotation cost {question.cost.toFixed(2)} bits · Score{' '}
                        {question.score.toFixed(2)} bits
                      </p>
                      <div
                        className="inference-partitions"
                        role="group"
                        aria-label="Answer and exact remaining completions"
                      >
                        {FACES.map((color, index) => {
                          const remaining = question.counts[index] ?? 0n
                          const share = Number(remaining) / Number(focus.count)
                          return (
                            <button
                              key={color}
                              type="button"
                              style={paint(color)}
                              onClick={() =>
                                restart(() =>
                                  observe(question.index, color, true),
                                )
                              }
                            >
                              <span>{PALETTE[color].name}</span>
                              <strong>{exactCount(remaining)}</strong>
                              <small>
                                {share > 0 && share < 0.001
                                  ? '<0.1%'
                                  : percentFormat.format(share)}
                              </small>
                            </button>
                          )
                        })}
                      </div>
                      <div className="button-row">
                        <button
                          type="button"
                          onClick={() =>
                            document
                              .getElementById(`${id}-sticker-${question.index}`)
                              ?.focus()
                          }
                        >
                          Locate {faceletLabel(question.index)}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateQuestionSettings({
                              ...settings,
                              skipped: [...settings.skipped, question.index],
                            })
                          }
                        >
                          Can't see this sticker
                        </button>
                      </div>
                    </div>
                  )}
                  {!question && focus.count > 1n && (
                    <p className="muted">
                      No unskipped sticker on the selected faces can distinguish
                      these completions.
                    </p>
                  )}
                  <CandidatePreview key={focus.id} focus={focus} />
                </div>
              )}
            </>
          )}
          <details className="inference-card inference-disclosure">
            <summary>Question settings</summary>
            <div className="inference-stack">
              <fieldset className="inference-visible">
                <legend>Faces I can check</legend>
                {FACES.map((face) => (
                  <label key={face} className="check-label">
                    <input
                      type="checkbox"
                      checked={settings.visibleFaces.includes(face)}
                      onChange={(event) =>
                        onSettings({
                          ...settings,
                          visibleFaces: event.currentTarget.checked
                            ? [...settings.visibleFaces, face]
                            : settings.visibleFaces.filter(
                                (value) => value !== face,
                              ),
                        })
                      }
                    />
                    {face} · {PALETTE[face].name}
                  </label>
                ))}
              </fieldset>
              <label className="inference-number">
                Penalty for rotating the cube (bits)
                <input
                  type="number"
                  min={0}
                  max={8}
                  step="any"
                  value={settings.rotationPenalty}
                  onChange={(event) => {
                    const value = event.currentTarget.valueAsNumber
                    if (Number.isFinite(value) && value >= 0 && value <= 8) {
                      onSettings({ ...settings, rotationPenalty: value })
                    }
                  }}
                />
              </label>
              {(settings.skipped.length > 0 || settings.skipPoseQuestion) && (
                <div className="button-row">
                  <button
                    type="button"
                    onClick={() =>
                      updateQuestionSettings({
                        ...settings,
                        skipped: [],
                        skipPoseQuestion: false,
                      })
                    }
                  >
                    Restore skipped questions
                  </button>
                </div>
              )}
            </div>
          </details>
          <div className="inference-stack inference-plan-link">
            <p className="muted">
              Check which moves reach your goal in every compatible cube.
            </p>
            <button type="button" onClick={onPlan}>
              Go to verified planning <span aria-hidden="true">↓</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  )
}
