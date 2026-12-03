import { useId, useRef } from 'react'
import { FACELETS, faceletLabel } from '../../core/geometry'
import { FACES, formatAlgorithm, type Face } from '../../core/notation'
import { PALETTE } from '../sandbox/palette'
import {
  defaultPreferences,
  rankCertified,
  readKnownAlgorithms,
  type RankedOption,
} from './preferences'
import {
  PLANNING_CANDIDATE_LIMIT,
  PLANNING_DEADLINE_MS,
  PLANNING_WORD_LIMIT,
  type PlanningConfig,
  type PlanningFallback,
  type PlanningOutcome,
  type PlanningPreferences,
  type TutorReport,
} from './types'
import './planning.css'

type PlanningPanelProps = {
  config: PlanningConfig
  preferences: PlanningPreferences
  outcome: PlanningOutcome | null
  progress: string
  running: boolean
  fallback: PlanningFallback
  reports: readonly TutorReport[]
  hint: number
  onConfig: (config: PlanningConfig) => void
  onPreferences: (preferences: PlanningPreferences) => void
  onSearch: () => void
  onVerify: () => void
  onCancel: () => void
  onAsk: () => void
}

const number = new Intl.NumberFormat()
const hintLabels = [
  'Goal',
  'Highlight layer',
  'Visual turn',
  'Exact sticker changes',
]
const outcomeLabels = {
  complete: 'Verification complete',
  unknown: 'Verification unknown',
  empty: 'No compatible cube states',
  already: 'Goal already satisfied',
  'no-plan': 'No verified plan within the limits',
}

function faceName(face: Face) {
  return `${face} · ${PALETTE[face].name}`
}

function CertificateOption({ option }: { option: RankedOption }) {
  const { certificate, score, components } = option
  const { input, sequence, cases, version, method } = certificate
  return (
    <li className="planning-card planning-stack">
      <div className="planning-option-heading">
        <code>{formatAlgorithm(sequence) || 'No turns'}</code>
        <span className="planning-verified">Verified</span>
      </div>
      <p className="muted">
        {sequence.length} {sequence.length === 1 ? 'turn' : 'turns'} ·{' '}
        {input.frame === 'canonical' ? 'Canonical' : 'Held cube'} frame
      </p>
      <details className="planning-details">
        <summary>Inspect certificate</summary>
        <div className="planning-stack">
          <dl className="planning-facts">
            <div>
              <dt>Goal</dt>
              <dd>{input.goal.label}</dd>
            </div>
            <div>
              <dt>Protection</dt>
              <dd>
                {input.protected.map(({ label }) => label).join(', ') || 'None'}
              </dd>
            </div>
            {input.protected.length > 0 && (
              <div>
                <dt>Protection checks</dt>
                <dd>
                  {input.protectEveryStep
                    ? 'Before the sequence and after each turn'
                    : 'Before and after the sequence'}
                </dd>
              </div>
            )}
            <div>
              <dt>Proof version</dt>
              <dd>
                {version} · {method}
              </dd>
            </div>
          </dl>
          {cases.map((pose) => (
            <div key={pose.id} className="planning-pose planning-stack">
              <h4>{pose.label}</h4>
              <dl className="planning-facts">
                <div>
                  <dt>Compatible states</dt>
                  <dd>{number.format(pose.compatible)}</dd>
                </div>
                <div>
                  <dt>Meet goal before</dt>
                  <dd>{number.format(pose.goalBefore)}</dd>
                </div>
                <div>
                  <dt>Meet goal after</dt>
                  <dd>{number.format(pose.goalAfter)}</dd>
                </div>
                <div>
                  <dt>Canonical sequence</dt>
                  <dd>
                    <code>
                      {formatAlgorithm(pose.canonicalWord) || 'No turns'}
                    </code>
                  </dd>
                </div>
              </dl>
              {pose.protections.map(({ id, checks }) => (
                <details key={id} className="planning-details">
                  <summary>
                    {input.protected.find((predicate) => predicate.id === id)
                      ?.label ?? id}{' '}
                    protection counts
                  </summary>
                  <dl className="planning-facts">
                    {checks.map(({ step, count }) => (
                      <div key={step}>
                        <dt>
                          {step === 0
                            ? 'Before the first turn'
                            : `After turn ${step}`}
                        </dt>
                        <dd>{number.format(count)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ))}
            </div>
          ))}
          <details className="planning-details">
            <summary>Captured constraints</summary>
            <pre>{JSON.stringify(input, null, 2)}</pre>
          </details>
        </div>
      </details>
      <details className="planning-details">
        <summary>Ranking factors · {number.format(score)} points</summary>
        <dl className="planning-facts">
          {components.map(({ label, points }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{number.format(points)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  )
}

function PreferencesForm({
  preferences,
  reports,
  hint,
  onPreferences,
}: Pick<
  PlanningPanelProps,
  'preferences' | 'reports' | 'hint' | 'onPreferences'
>) {
  const id = useId()
  const { words, errors } = readKnownAlgorithms(preferences.knownAlgorithms)
  const recentCount = Math.min(reports.length, 3)

  function toggleFace(key: 'knownFaces' | 'avoidFaces', face: Face) {
    const faces = preferences[key]
    onPreferences({
      ...preferences,
      [key]: faces.includes(face)
        ? faces.filter((current) => current !== face)
        : [...faces, face],
    })
  }

  return (
    <details className="planning-card planning-details">
      <summary>Session preferences</summary>
      <div className="planning-stack">
        <p className="muted">
          Preferences sort verified options. Each certificate keeps its original
          proof.
        </p>
        <div className="planning-fields">
          <label>
            Rank verified options by
            <select
              value={preferences.priority}
              onChange={(event) =>
                onPreferences({
                  ...preferences,
                  priority: event.currentTarget
                    .value as PlanningPreferences['priority'],
                })
              }
            >
              <option value="simplicity">Simplicity</option>
              <option value="length">
                Fewest turns among verified options
              </option>
              <option value="speed">Estimated ease of turning</option>
              <option value="rules">Known algorithms</option>
            </select>
          </label>
          <label>
            Grip for turn estimates
            <select
              value={preferences.grip}
              onChange={(event) =>
                onPreferences({
                  ...preferences,
                  grip: event.currentTarget
                    .value as PlanningPreferences['grip'],
                })
              }
            >
              <option value="neutral">Neutral</option>
              <option value="right">Right-handed</option>
              <option value="left">Left-handed</option>
            </select>
          </label>
        </div>
        <p className="muted">
          Turn estimates use face reach and changes in turn direction as
          heuristics.
        </p>
        <div className="planning-fields">
          <fieldset className="planning-face-options">
            <legend>Known face turns</legend>
            {FACES.map((face) => (
              <label className="planning-check" key={face}>
                <input
                  type="checkbox"
                  checked={preferences.knownFaces.includes(face)}
                  onChange={() => toggleFace('knownFaces', face)}
                />
                {faceName(face)}
              </label>
            ))}
          </fieldset>
          <fieldset className="planning-face-options">
            <legend>Faces to avoid when possible</legend>
            {FACES.map((face) => (
              <label className="planning-check" key={face}>
                <input
                  type="checkbox"
                  checked={preferences.avoidFaces.includes(face)}
                  onChange={() => toggleFace('avoidFaces', face)}
                />
                {faceName(face)}
              </label>
            ))}
          </fieldset>
        </div>
        <label>
          Known algorithms
          <textarea
            rows={3}
            value={preferences.knownAlgorithms}
            spellCheck={false}
            aria-invalid={errors.length > 0}
            aria-describedby={`${id}-known-help ${id}-known-result`}
            placeholder="R U R' U'"
            onChange={(event) =>
              onPreferences({
                ...preferences,
                knownAlgorithms: event.currentTarget.value,
              })
            }
          />
        </label>
        <p className="muted" id={`${id}-known-help`}>
          Enter one algorithm per line with space-separated face turns. Search
          verifies any resulting candidate against the current goal and
          protection.
        </p>
        <div
          className="planning-stack"
          id={`${id}-known-result`}
          aria-live="polite"
        >
          <p className="muted">
            {words.length}{' '}
            {words.length === 1
              ? 'algorithm recognized'
              : 'algorithms recognized'}
            .
          </p>
          {errors.length > 0 && (
            <ul className="error">
              {errors.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="button-row">
          <button
            type="button"
            onClick={() => onPreferences(defaultPreferences())}
          >
            Reset preferences
          </button>
        </div>
        <p className="muted">
          {recentCount} recent committed tutor{' '}
          {recentCount === 1 ? 'report' : 'reports'} · Current hint detail ·{' '}
          {hintLabels[hint] ?? hint}
        </p>
      </div>
    </details>
  )
}

export function PlanningPanel({
  config,
  preferences,
  outcome,
  progress,
  running,
  fallback,
  reports,
  hint,
  onConfig,
  onPreferences,
  onSearch,
  onVerify,
  onCancel,
  onAsk,
}: PlanningPanelProps) {
  const id = useId()
  const results = useRef<HTMLHeadingElement>(null)
  const visibleOutcome = running ? null : outcome
  const options = rankCertified(visibleOutcome?.certificates ?? [], preferences)
  const showFallback =
    visibleOutcome && options.length === 0 && visibleOutcome.kind !== 'already'

  function start(action: () => void) {
    results.current?.focus()
    action()
  }

  return (
    <section className="panel planning-panel" aria-labelledby="planning-title">
      <div className="panel-heading">
        <h2 id="planning-title" tabIndex={-1}>
          Verified planning
        </h2>
        <p className="muted">Find moves that work in every compatible cube.</p>
      </div>
      <div className="planning-body planning-stack">
        <div className="planning-columns">
          <div className="planning-stack">
            <fieldset
              className="planning-card planning-stack"
              disabled={running}
            >
              <legend>Goal and protection</legend>
              <label>
                Goal
                <select
                  value={config.goal}
                  onChange={(event) =>
                    onConfig({
                      ...config,
                      goal: event.currentTarget.value as PlanningConfig['goal'],
                    })
                  }
                >
                  <option value="white-face">Solid white face</option>
                  <option value="white-cross">Aligned white cross</option>
                  <option value="white-layer">
                    Solved white layer including side rows
                  </option>
                  <option value="solved">Solved cube</option>
                  <option value="sticker">
                    One sticker has a specific color
                  </option>
                </select>
              </label>
              {config.goal === 'sticker' && (
                <div className="planning-fields">
                  <label>
                    Canonical sticker
                    <select
                      value={config.stickerIndex}
                      onChange={(event) =>
                        onConfig({
                          ...config,
                          stickerIndex: Number(event.currentTarget.value),
                        })
                      }
                    >
                      {FACES.map((face) => (
                        <optgroup key={face} label={faceName(face)}>
                          {FACELETS.flatMap((sticker, index) =>
                            sticker.face === face
                              ? [
                                  <option key={index} value={index}>
                                    {faceletLabel(index)}
                                  </option>,
                                ]
                              : [],
                          )}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label>
                    Target color
                    <select
                      value={config.stickerColor}
                      onChange={(event) =>
                        onConfig({
                          ...config,
                          stickerColor: event.currentTarget.value as Face,
                        })
                      }
                    >
                      {FACES.map((face) => (
                        <option key={face} value={face}>
                          {PALETTE[face].name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              <label>
                Protect
                <select
                  value={config.protect}
                  onChange={(event) =>
                    onConfig({
                      ...config,
                      protect: event.currentTarget
                        .value as PlanningConfig['protect'],
                    })
                  }
                >
                  <option value="none">Nothing selected</option>
                  <option value="white-face">Solid white face</option>
                  <option value="white-cross">Aligned white cross</option>
                  <option value="white-layer">
                    Solved white layer including side rows
                  </option>
                </select>
              </label>
              {config.protect !== 'none' && (
                <label>
                  When to check protection
                  <select
                    value={config.protectEveryStep ? 'every' : 'end'}
                    onChange={(event) =>
                      onConfig({
                        ...config,
                        protectEveryStep: event.currentTarget.value === 'every',
                      })
                    }
                  >
                    <option value="every">
                      Before the sequence and after each turn
                    </option>
                    <option value="end">Before and after the sequence</option>
                  </select>
                </label>
              )}
            </fieldset>
            <div className="button-row">
              <button
                type="button"
                className="primary"
                disabled={running}
                onClick={() => start(onSearch)}
              >
                Search for plans
              </button>
              {running && (
                <button type="button" onClick={() => start(onCancel)}>
                  Cancel
                </button>
              )}
            </div>
            <p className="muted planning-limit">
              Search checks up to {PLANNING_CANDIDATE_LIMIT} sequences in{' '}
              {PLANNING_DEADLINE_MS / 1000} seconds, subject to a computation
              limit.
            </p>
            <details className="planning-card planning-details">
              <summary>
                Move frame and sequence
                {config.frame === 'physical' && (
                  <span className="muted"> · Physical frame</span>
                )}
              </summary>
              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!running) start(onVerify)
                }}
              >
                <fieldset
                  className="planning-stack planning-sequence"
                  aria-label="Move sequence"
                  disabled={running}
                >
                  <label>
                    Move frame
                    <select
                      value={config.frame}
                      aria-describedby={`${id}-frame-help`}
                      onChange={(event) =>
                        onConfig({
                          ...config,
                          frame: event.currentTarget
                            .value as PlanningConfig['frame'],
                        })
                      }
                    >
                      <option value="canonical">
                        Canonical · center colors
                      </option>
                      <option value="physical">Physical · cube as held</option>
                    </select>
                  </label>
                  <p className="muted" id={`${id}-frame-help`}>
                    {config.frame === 'canonical'
                      ? 'Canonical notation puts the white center up (U) and the green center in front (F).'
                      : 'Keep the same front and top as the held-face observation. The proof checks every compatible pose and shows its canonical remapping.'}
                  </p>
                  <label>
                    Sequence to verify
                    <input
                      type="text"
                      value={config.word}
                      spellCheck={false}
                      placeholder="R U R' U'"
                      aria-describedby={`${id}-notation-help`}
                      onChange={(event) =>
                        onConfig({ ...config, word: event.currentTarget.value })
                      }
                    />
                  </label>
                  <p className="muted" id={`${id}-notation-help`}>
                    Enter up to {PLANNING_WORD_LIMIT} space-separated U R F D L
                    B turns with an optional prime or 2.
                  </p>
                  <div className="button-row">
                    <button type="submit">Verify sequence</button>
                  </div>
                </fieldset>
              </form>
            </details>
            <PreferencesForm
              preferences={preferences}
              reports={reports}
              hint={hint}
              onPreferences={onPreferences}
            />
          </div>
          <div className="planning-stack planning-results">
            <h3 ref={results} tabIndex={-1}>
              Results
            </h3>
            <div
              className="planning-card planning-stack planning-status"
              data-state={
                running ? 'working' : (visibleOutcome?.kind ?? 'idle')
              }
              role="status"
            >
              {running ? (
                <p>{progress || 'Checking compatible cube states…'}</p>
              ) : visibleOutcome ? (
                <>
                  <p>
                    <strong>
                      {options.length
                        ? `${options.length} verified ${options.length === 1 ? 'option' : 'options'}`
                        : outcomeLabels[visibleOutcome.kind]}
                    </strong>
                  </p>
                  <p>{visibleOutcome.message}</p>
                  {visibleOutcome.tested !== null && (
                    <p className="muted">
                      {visibleOutcome.tested}{' '}
                      {visibleOutcome.tested === 1
                        ? 'sequence checked'
                        : 'sequences checked'}
                      .
                    </p>
                  )}
                </>
              ) : (
                <p className="muted">
                  Verify a sequence or search for one that reaches the goal in
                  every compatible state.
                </p>
              )}
            </div>
            {options.length > 0 && (
              <ol
                className="planning-options planning-stack"
                aria-label="Ranked verified options"
              >
                {options.map((option) => (
                  <CertificateOption
                    key={formatAlgorithm(option.certificate.sequence)}
                    option={option}
                  />
                ))}
              </ol>
            )}
            {showFallback && (
              <div className="planning-card planning-stack">
                <h4>Next observation</h4>
                <p>{fallback.prompt}</p>
                {fallback.available && (
                  <div className="button-row">
                    <button type="button" onClick={onAsk}>
                      Open observations
                    </button>
                  </div>
                )}
              </div>
            )}
            {visibleOutcome && visibleOutcome.exploration.length > 0 && (
              <details className="planning-card planning-details planning-exploration">
                <summary>Show unverified exploration</summary>
                <div className="planning-stack">
                  <p>
                    These sequences lack a proof for the current goal and
                    observations. Use them only to explore in the sandbox.
                  </p>
                  <ul className="planning-stack">
                    {visibleOutcome.exploration.map(({ word, reason }) => (
                      <li key={word}>
                        <code>{word}</code>
                        <p className="muted">{reason}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
