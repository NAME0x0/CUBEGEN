import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import {
  UNKNOWN,
  toFacelets,
  validateFacelets,
  whiteProgress,
  type DraftFacelet,
} from './core/cube'
import {
  FACELETS,
  HOME_POSE,
  canonicalFaceAt,
  faceletLabel,
  turnPose,
} from './core/geometry'
import {
  FACES,
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Move,
} from './core/notation'
import { PALETTE } from './features/sandbox/palette'
import { CubeViewBoundary } from './features/sandbox/CubeViewBoundary'
import {
  MAX_QUEUE,
  TURN_MS,
  currentSnapshot,
  updateSession,
  type PendingTurn,
} from './features/sandbox/session'
import { SolutionTutor } from './features/solver/SolutionTutor'
import {
  PLAYBACK,
  guidedStep,
  startLab,
  updateLab,
  type PlaybackSpeed,
} from './features/solver/controller'
import { SolverClient } from './features/solver/workerClient'
import { InferenceLab } from './features/inference/InferenceLab'
import { automaticHint } from './features/planning/preferences'
import { StrategyLab } from './features/lab/StrategyLab'

const CubeView = lazy(() => import('./features/sandbox/CubeView'))
const startingAlgorithm = "R U R' U'"
const startingSeed = '20261202'
const motionQuery = '(prefers-reduced-motion: reduce)'
const amounts = [1, 3, 2] as const
const colors = [...FACES, UNKNOWN] as const
const loadingView = <p className="view-message">Loading 3D view…</p>

function subscribeToMotion(change: () => void) {
  const query = window.matchMedia(motionQuery)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

function getReducedMotion() {
  return window.matchMedia(motionQuery).matches
}

function stickerStyle(color: DraftFacelet): CSSProperties {
  return { backgroundColor: PALETTE[color].paint, color: PALETTE[color].ink }
}

function commandLabel(command: ReturnType<typeof currentSnapshot>['command']) {
  switch (command.kind) {
    case 'start':
      return 'Solved start'
    case 'reset':
      return 'Reset cube'
    case 'draft':
      return 'Applied sticker draft'
    case 'turn':
      return formatAlgorithm([command.move])
    case 'scramble':
      return 'Scramble · seed ' + command.seed
  }
}

export function App() {
  const [lab, act] = useReducer(updateLab, undefined, startLab)
  const { session } = lab
  const dispatch = useCallback(
    (action: Parameters<typeof updateSession>[1]) =>
      act({ type: 'sandbox', action }),
    [],
  )
  const [solver] = useState(() => new SolverClient())
  const [hintOverride, setHint] = useState<number | null>(null)
  const hint = hintOverride ?? automaticHint(lab.reports)
  const [notation, setNotation] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>('normal')
  const [sessionVersion, setSessionVersion] = useState(0)
  const [algorithm, setAlgorithm] = useState(startingAlgorithm)
  const [seed, setSeed] = useState(startingSeed)
  const [pose, setPose] = useState(HOME_POSE)
  const [cameraVersion, setCameraVersion] = useState(0)
  const [viewReady, setViewReady] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [pasted, setPasted] = useState('')
  const [pasteError, setPasteError] = useState('')
  const editButton = useRef<HTMLButtonElement>(null)
  const reduced = useSyncExternalStore(subscribeToMotion, getReducedMotion)
  const instant = reduced || unavailable || !viewReady
  const active = session.queue[0]
  const turnDuration =
    active?.source === 'tutor' || active?.source === 'recovery'
      ? PLAYBACK[speed].duration
      : TURN_MS
  const finish = useCallback(
    (id: number) => dispatch({ type: 'finish', id }),
    [dispatch],
  )
  const viewFailed = useCallback(() => setUnavailable(true), [])
  const viewCreated = useCallback(() => setViewReady(true), [])

  // The renderer normally finishes at its final frame. This clock also lets
  // turns finish while the view is loading, unavailable, or backgrounded.
  useEffect(() => {
    if (!active) return
    const timer = window.setTimeout(
      () =>
        instant
          ? dispatch({ type: 'flush', id: active.id })
          : finish(active.id),
      instant ? 0 : turnDuration + 600,
    )
    return () => window.clearTimeout(timer)
  }, [active, dispatch, finish, instant, turnDuration])

  useEffect(() => () => solver.dispose(), [solver])
  const job = lab.job
  useEffect(() => {
    if (!job) return
    solver.start(job.revision, job.facelets, (event) =>
      act({ type: 'solver-event', token: job.token, event }),
    )
    return () => solver.cancel()
  }, [job, solver])

  const playbackCursor = lab.plan?.cursor
  const target = lab.target
  useEffect(() => {
    if (
      active ||
      target === null ||
      playbackCursor === undefined ||
      target === playbackCursor
    )
      return
    const timer = window.setTimeout(
      () =>
        act({
          type: 'advance-target',
          target,
          cursor: playbackCursor,
          instant,
        }),
      PLAYBACK[speed].gap,
    )
    return () => window.clearTimeout(timer)
  }, [active, instant, playbackCursor, speed, target])

  const { cube, revision } = currentSnapshot(session)
  const playable = toFacelets(cube)
  const facelets = session.draft ?? playable
  const editing = session.draft !== null
  const guidance = hint >= 1 ? guidedStep(lab) : undefined
  const layer = new Set(guidance?.layer)
  const changes = new Set(hint >= 3 ? guidance?.changed : undefined)
  const validation = session.draft && validateFacelets(session.draft)
  const progress = whiteProgress(playable)
  const errors =
    validation && validation.kind !== 'valid' ? validation.diagnostics : []
  const flagged = new Set(
    errors
      .filter(({ code }) => code !== 'incomplete')
      .flatMap(({ facelets }) => facelets),
  )

  let moves: readonly Move[] = []
  let notationError = ''
  try {
    moves = parseAlgorithm(algorithm)
  } catch (cause) {
    notationError =
      cause instanceof Error ? cause.message : 'Invalid move notation.'
  }
  const inverse = invertAlgorithm(moves)
  const seedNumber = Number(seed)
  const validSeed = /^\d+$/u.test(seed) && seedNumber <= 0xffffffff
  const queueFull = session.queue.length >= MAX_QUEUE
  const canRun =
    !editing &&
    moves.length > 0 &&
    session.queue.length + moves.length <= MAX_QUEUE

  function enqueue(word: readonly Move[], source: PendingTurn['source']) {
    dispatch({ type: 'enqueue', moves: word, source, instant })
  }

  function selectSticker(index: number) {
    if (!editing) dispatch({ type: 'start-draft' })
    setSelected(index)
  }

  function paint(index: number, color: DraftFacelet) {
    selectSticker(index)
    dispatch({ type: 'edit', index, color })
  }

  function loadDraft() {
    const normalized = Array.from(pasted.toUpperCase().replace(/\s+/gu, ''))
    if (
      normalized.length !== 54 ||
      normalized.some((sticker) => !colors.includes(sticker as DraftFacelet))
    ) {
      setPasteError('Enter 54 facelets in URFDLB order using U R F D L B or ?.')
      return
    }
    dispatch({ type: 'load-draft', facelets: normalized as DraftFacelet[] })
    setPasteError('')
  }

  function endDraft(apply: boolean) {
    dispatch({ type: apply ? 'commit-draft' : 'discard-draft' })
    setSelected(null)
    setPasted('')
    setPasteError('')
    editButton.current?.focus()
  }

  function restart() {
    dispatch({ type: 'restart' })
    setAlgorithm(startingAlgorithm)
    setSeed(startingSeed)
    setPose(HOME_POSE)
    setCameraVersion((version) => version + 1)
    setSelected(null)
    setPasted('')
    setPasteError('')
    setHint(null)
    setNotation(false)
    setSpeed('normal')
    setSessionVersion((version) => version + 1)
  }

  return (
    <main>
      <header className="topbar">
        <a className="brand" href="#main">
          <span className="brand-mark" aria-hidden="true">
            ◈
          </span>
          CUBEGEN
        </a>
        <span className="session-badge">
          <span aria-hidden="true">●</span> Session only
        </span>
      </header>

      <div className="page-heading" id="main" tabIndex={-1}>
        <div>
          <h1>Cube sandbox</h1>
        </div>
        <p>
          Turn the cube, replay sequences, or enter stickers from a physical
          cube.{' '}
          <a className="tutor-link" href="#tutor-title">
            Open solver and tutor
          </a>{' '}
          ·{' '}
          <a className="tutor-link" href="#inference-title">
            Analyze sticker clues
          </a>{' '}
          ·{' '}
          <a className="tutor-link" href="#planning-title">
            Check a plan
          </a>{' '}
          ·{' '}
          <a className="tutor-link" href="#lab-title">
            Explore strategies
          </a>
        </p>
      </div>

      <div className={unavailable ? 'workspace without-3d' : 'workspace'}>
        <section className="panel view-panel" aria-labelledby="view-title">
          <div className="panel-heading">
            <h2 id="view-title">Cube view</h2>
            <span className="pill">
              {editing ? 'Sticker draft' : 'Playable cube'}
            </span>
          </div>
          <div className={unavailable ? 'viewport unavailable' : 'viewport'}>
            {unavailable ? (
              <p className="view-message" role="status">
                3D unavailable. Use the 2D facelets below.
              </p>
            ) : (
              <CubeViewBoundary onUnavailable={viewFailed}>
                <Suspense fallback={loadingView}>
                  <CubeView
                    facelets={facelets}
                    pose={pose}
                    turn={instant ? undefined : active}
                    selected={editing ? selected : null}
                    layer={layer}
                    changed={changes}
                    turnDuration={turnDuration}
                    cameraVersion={cameraVersion}
                    onSelect={selectSticker}
                    onFinish={finish}
                    onUnavailable={viewFailed}
                    onReady={viewCreated}
                  />
                </Suspense>
              </CubeViewBoundary>
            )}
          </div>
          {!unavailable && (
            <p className="stage-hint">
              Drag to orbit · Scroll or pinch to zoom · Select a sticker to edit
            </p>
          )}
          {!unavailable && (
            <div className="view-tools">
              <div className="button-row">
                <button
                  type="button"
                  onClick={() => setPose(turnPose(pose, 'U'))}
                >
                  Yaw cube
                </button>
                <button
                  type="button"
                  onClick={() => setPose(turnPose(pose, 'R'))}
                >
                  Pitch cube
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPose(HOME_POSE)
                    setCameraVersion((version) => version + 1)
                  }}
                >
                  Reset view
                </button>
              </div>
              <output className="muted" aria-label="Inspection pose">
                Up {canonicalFaceAt(pose, 'U')} · Front{' '}
                {canonicalFaceAt(pose, 'F')} · Right{' '}
                {canonicalFaceAt(pose, 'R')}
              </output>
            </div>
          )}
          <div className="cube-status" aria-label="Playable cube status">
            <span>
              White face{' '}
              <strong data-solved={progress.face}>
                {progress.face ? 'Solved' : 'Unsolved'}
              </strong>
            </span>
            <span>
              Whole white layer{' '}
              <strong data-solved={progress.layer}>
                {progress.layer ? 'Solved' : 'Unsolved'}
              </strong>
            </span>
            <span>
              Revision <strong>{revision}</strong>
            </span>
          </div>
        </section>

        <section
          className="panel controls-panel"
          aria-labelledby="control-title"
        >
          <div className="panel-heading">
            <h2 id="control-title">Turn controls</h2>
            <span className="pill" role="status">
              {active ? `${session.queue.length} queued` : 'Ready'}
            </span>
          </div>
          <div className="controls-body">
            <p className="muted">
              Turns use the fixed face labels, independent of the view.
            </p>
            <div className="turn-grid">
              {FACES.map((face) => (
                <div className="turn-face" key={face}>
                  {amounts.map((amount) => {
                    const move = { face, amount }
                    const label = formatAlgorithm([move])
                    return (
                      <button
                        key={amount}
                        aria-label={`Turn ${label}`}
                        type="button"
                        disabled={editing || queueFull}
                        onClick={() => enqueue([move], 'face')}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            <div className="control-section">
              <label htmlFor="algorithm">Outer-turn sequence</label>
              <p className="muted" id="notation-help">
                Space-separated U R F D L B with an optional prime (') or 2.
              </p>
              <input
                id="algorithm"
                value={algorithm}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setAlgorithm(event.currentTarget.value)}
                aria-describedby={
                  notationError
                    ? 'notation-help notation-error'
                    : 'notation-help'
                }
                aria-invalid={Boolean(notationError)}
              />
              {notationError ? (
                <p className="error" role="alert" id="notation-error">
                  {notationError}
                </p>
              ) : (
                <div className="inverse">
                  <span className="muted">Inverse</span>
                  <output htmlFor="algorithm" aria-label="Inverse sequence">
                    {formatAlgorithm(inverse) || '—'}
                  </output>
                </div>
              )}
              {session.queue.length + moves.length > MAX_QUEUE && (
                <p className="error">
                  The turn queue holds up to {MAX_QUEUE} moves.
                </p>
              )}
              <div className="button-row">
                <button
                  type="button"
                  className="primary"
                  disabled={!canRun}
                  onClick={() => enqueue(moves, 'sequence')}
                >
                  Apply sequence
                </button>
                <button
                  type="button"
                  disabled={!canRun}
                  onClick={() => enqueue(inverse, 'inverse')}
                >
                  Apply inverse
                </button>
              </div>
            </div>

            <div className="control-section">
              <label htmlFor="seed">Scramble seed</label>
              <div className="seed-row">
                <input
                  id="seed"
                  inputMode="numeric"
                  value={seed}
                  onChange={(event) => setSeed(event.currentTarget.value)}
                  aria-invalid={!validSeed}
                  aria-describedby="seed-help"
                />
                <button
                  type="button"
                  disabled={editing || !validSeed}
                  onClick={() =>
                    dispatch({ type: 'scramble', seed: seedNumber })
                  }
                >
                  Scramble
                </button>
              </div>
              <p className={validSeed ? 'muted' : 'error'} id="seed-help">
                Use a whole number from 0 to 4,294,967,295. Scrambles apply 25
                legal turns from solved.
              </p>
            </div>

            <div className="button-row control-section">
              <button
                type="button"
                disabled={editing || session.cursor === 0}
                onClick={() => dispatch({ type: 'undo' })}
              >
                Undo
              </button>
              <button
                type="button"
                disabled={
                  editing || session.cursor === session.history.length - 1
                }
                onClick={() => dispatch({ type: 'redo' })}
              >
                Redo
              </button>
              <button
                type="button"
                disabled={!active}
                onClick={() => dispatch({ type: 'cancel' })}
              >
                Cancel turns
              </button>
              <button
                type="button"
                disabled={editing}
                onClick={() => dispatch({ type: 'reset' })}
              >
                Reset cube
              </button>
            </div>
          </div>
        </section>

        <section className="panel net-panel" aria-labelledby="net-title">
          <div className="panel-heading">
            <h2 id="net-title">2D facelets</h2>
            <button
              ref={editButton}
              type="button"
              onClick={() =>
                editing ? endDraft(false) : dispatch({ type: 'start-draft' })
              }
            >
              {editing ? 'Discard draft' : 'Edit stickers'}
            </button>
          </div>
          <div className="net-body">
            <p className="muted" id="facelet-help">
              Select a sticker and choose a color, or focus a sticker and type U
              R F D L B or ?. Each face is shown from outside.
            </p>
            {editing && (
              <div className="editor">
                <div className="button-row">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: 'blank-draft' })
                      setSelected(null)
                    }}
                  >
                    Start with unknowns
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={validation?.kind !== 'valid'}
                    onClick={() => endDraft(true)}
                  >
                    Apply draft
                  </button>
                </div>
                <div className="paint-panel">
                  <p>
                    {selected === null
                      ? 'Select a sticker to color.'
                      : `Selected ${faceletLabel(selected)} · ${PALETTE[facelets[selected]!].name}`}
                  </p>
                  <div
                    className="swatches"
                    role="group"
                    aria-label="Sticker colors"
                  >
                    {colors.map((color) => (
                      <button
                        key={color}
                        type="button"
                        style={stickerStyle(color)}
                        disabled={selected === null}
                        onClick={() => {
                          if (selected !== null) paint(selected, color)
                        }}
                      >
                        {PALETTE[color].name}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="draft-status" role="status">
                  {validation?.kind === 'valid' ? (
                    <p>Complete legal cube. Apply the draft to play.</p>
                  ) : (
                    <ul>
                      {errors.map((diagnostic) => (
                        <li key={diagnostic.message}>{diagnostic.message}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <details>
                  <summary>Load facelet text</summary>
                  <label htmlFor="facelet-paste">
                    54 stickers in URFDLB order, with ? for unknown
                  </label>
                  <textarea
                    id="facelet-paste"
                    value={pasted}
                    rows={2}
                    spellCheck={false}
                    aria-invalid={Boolean(pasteError)}
                    aria-describedby={
                      pasteError ? 'facelet-paste-error' : undefined
                    }
                    onChange={(event) => {
                      setPasted(event.currentTarget.value)
                      setPasteError('')
                    }}
                  />
                  {pasteError && (
                    <p className="error" role="alert" id="facelet-paste-error">
                      {pasteError}
                    </p>
                  )}
                  <button type="button" onClick={loadDraft}>
                    Load into draft
                  </button>
                </details>
              </div>
            )}
            <div className="face-net" aria-describedby="facelet-help">
              {FACES.map((face) => (
                <div
                  key={face}
                  className={`face face-${face}`}
                  role="group"
                  aria-label={`${face} · ${PALETTE[face].name} center`}
                >
                  <div className="face-label">
                    <strong>{face}</strong> {PALETTE[face].name}
                  </div>
                  <div className="sticker-grid">
                    {FACELETS.flatMap(({ face: stickerFace, number }, index) =>
                      stickerFace !== face ? (
                        []
                      ) : (
                        <button
                          key={index}
                          type="button"
                          className="sticker"
                          style={stickerStyle(facelets[index]!)}
                          aria-label={`${face}${number}, ${PALETTE[facelets[index]!].name}`}
                          aria-pressed={editing && selected === index}
                          data-invalid={flagged.has(index)}
                          data-guidance={
                            changes.has(index)
                              ? 'change'
                              : layer.has(index)
                                ? 'layer'
                                : undefined
                          }
                          onClick={() => selectSticker(index)}
                          onKeyDown={(event) => {
                            if (event.altKey || event.ctrlKey || event.metaKey)
                              return
                            const key = event.key.toUpperCase() as DraftFacelet
                            if (!colors.includes(key)) return
                            event.preventDefault()
                            paint(index, key)
                          }}
                        >
                          {facelets[index]}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          className="panel history-panel"
          aria-labelledby="history-title"
        >
          <div className="panel-heading">
            <h2 id="history-title">State history</h2>
            <span className="pill">
              {session.cursor + 1} / {session.history.length}
            </span>
          </div>
          <div className="history-body">
            <ol
              className="history-list"
              reversed
              tabIndex={0}
              aria-labelledby="history-title"
            >
              {[...session.history]
                .reverse()
                .map(({ revision: step, command }) => (
                  <li
                    key={step}
                    aria-current={step === revision ? 'step' : undefined}
                  >
                    <span className="revision">{step}</span>
                    <span>
                      {commandLabel(command)}
                      {command.kind === 'scramble' && (
                        <small>{formatAlgorithm(command.moves)}</small>
                      )}
                    </span>
                    {command.kind === 'turn' && <small>{command.source}</small>}
                  </li>
                ))}
            </ol>
            <details className="serialization">
              <summary>Playable facelet string</summary>
              <output aria-label="Playable state">{playable.join('')}</output>
            </details>
            <button type="button" onClick={restart}>
              Reset session
            </button>
          </div>
        </section>
      </div>
      <SolutionTutor
        key={`tutor-${sessionVersion}`}
        lab={lab}
        act={act}
        instant={instant}
        hint={hint}
        hintOverride={hintOverride}
        setHint={setHint}
        notation={notation}
        setNotation={setNotation}
        speed={speed}
        setSpeed={setSpeed}
      />
      <InferenceLab
        key={`inference-${sessionVersion}`}
        draft={session.draft}
        proofEpoch={lab.proofEpoch}
        reports={lab.reports}
        hint={hint}
      />
      <StrategyLab
        key={`strategy-${sessionVersion}`}
        playable={playable.join('')}
      />
      <footer>
        Cube state and edits live in this tab. Reload or reset the session to
        clear them.
      </footer>
    </main>
  )
}
