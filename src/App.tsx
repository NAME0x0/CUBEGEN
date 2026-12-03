import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import {
  UNKNOWN,
  toFacelets,
  validateFacelets,
  whiteProgress,
  type DraftFacelet,
} from './core/cube'
import { HOME_POSE, canonicalFaceAt, turnPose } from './core/geometry'
import {
  FACES,
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Move,
} from './core/notation'
import { PALETTE, stickerStyle } from './features/sandbox/palette'
import { CubeViewBoundary } from './features/sandbox/CubeViewBoundary'
import {
  DraftEditor,
  type DraftEditorHandle,
} from './features/sandbox/DraftEditor'
import { FaceletNet } from './features/sandbox/FaceletNet'
import { useDraftAssistance } from './features/sandbox/draftAssistance'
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
  inSync,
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
const loadingView = <p className="view-message">Loading 3D view…</p>
const workspaces = {
  practice: 'Practice',
  solve: 'Solve',
  analyze: 'Analyze',
  strategy: 'Strategy',
}
type Workspace = keyof typeof workspaces
const workspaceNames = Object.keys(workspaces) as Workspace[]
const turnDirections = {
  1: 'clockwise',
  2: 'half turn',
  3: 'counterclockwise',
} as const

function subscribeToMotion(change: () => void) {
  const query = window.matchMedia(motionQuery)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

function getReducedMotion() {
  return window.matchMedia(motionQuery).matches
}

function commandLabel(command: ReturnType<typeof currentSnapshot>['command']) {
  switch (command.kind) {
    case 'start':
      return 'Solved start'
    case 'reset':
      return 'Reset cube'
    case 'draft':
      return 'Your entered cube'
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
  const [workspace, setWorkspace] = useState<Workspace>('practice')
  const [view, setView] = useState<'3d' | '2d'>('3d')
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
  const [checkAttempt, setCheckAttempt] = useState(0)
  const [cancelledCheck, setCancelledCheck] = useState<
    readonly DraftFacelet[] | null
  >(null)
  const focusTarget = useRef<string | null>(null)
  const stageRef = useRef<HTMLElement>(null)
  const draftEditorRef = useRef<DraftEditorHandle>(null)
  const reduced = useSyncExternalStore(subscribeToMotion, getReducedMotion)
  const inStudio = workspace === 'practice' || workspace === 'solve'
  const showNet = unavailable || view === '2d'
  const instant = reduced || showNet || !viewReady || !inStudio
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

  const { cube, revision, command } = currentSnapshot(session)
  const playable = toFacelets(cube)
  const facelets = session.draft ?? playable
  const editing = session.draft !== null
  const guidance =
    workspace === 'solve' && hint >= 1 ? guidedStep(lab) : undefined
  const layer = new Set(guidance?.layer)
  const changes = new Set(hint >= 3 ? guidance?.changed : undefined)
  const validation = session.draft && validateFacelets(session.draft)
  const checkPaused = session.draft !== null && session.draft === cancelledCheck
  const assistance = useDraftAssistance(
    checkPaused ? null : session.draft,
    checkAttempt,
  )
  const progress = whiteProgress(playable)
  const solved = playable.every(
    (color, index) => color === FACES[Math.floor(index / 9)],
  )
  const stageMove =
    active?.move ?? (command.kind === 'turn' ? command.move : null)
  const moveCue =
    !editing && stageMove && (workspace === 'practice' || hint >= 1)
      ? [
          PALETTE[stageMove.face].name,
          workspace === 'practice' || hint >= 2
            ? turnDirections[stageMove.amount]
            : '',
          workspace === 'practice' || (hint >= 2 && notation)
            ? formatAlgorithm([stageMove])
            : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : ''
  useLayoutEffect(() => {
    if (!focusTarget.current) return
    document.getElementById(focusTarget.current)?.focus()
    focusTarget.current = null
  }, [workspace, editing])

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

  function openWorkspace(next: Workspace) {
    if (next === workspace) return
    if (workspace === 'solve' && target !== null)
      act({ type: 'target', cursor: null })
    setWorkspace(next)
    window.scrollTo(0, 0)
  }

  function openSolve() {
    if (active) return
    focusTarget.current = 'tutor-title'
    openWorkspace('solve')
    if (!lab.plan || !inSync(lab)) act({ type: 'solve' })
  }

  function revealSolveControl(control: HTMLElement) {
    const stage = stageRef.current
    if (
      !stage ||
      workspace !== 'solve' ||
      !window.matchMedia('(max-width: 720px)').matches
    )
      return
    if (getComputedStyle(stage).position !== 'sticky') return
    requestAnimationFrame(() => {
      if (document.activeElement !== control) return
      const overlap =
        stage.getBoundingClientRect().bottom +
        8 -
        control.getBoundingClientRect().top
      if (overlap > 0) window.scrollBy(0, -overlap)
    })
  }

  function enterMyCube() {
    focusTarget.current = 'net-title'
    openWorkspace('practice')
    if (!editing) blankDraft()
  }

  function blankDraft() {
    dispatch({ type: 'blank-draft' })
    setSelected(null)
  }

  function editDraft(index: number) {
    focusTarget.current = `editor-sticker-${index}`
    dispatch({ type: 'start-draft' })
  }

  function selectSticker(index: number) {
    if (workspace !== 'practice') return
    if (!editing) editDraft(index)
    setSelected(index)
  }

  function pickPreviewSticker(index: number) {
    if (workspace !== 'practice') return
    if (editing) draftEditorRef.current?.focusSticker(index)
    else selectSticker(index)
  }

  function paint(index: number, color: DraftFacelet) {
    selectSticker(index)
    dispatch({ type: 'edit', index, color })
  }

  function useConfirmed() {
    if (
      !session.draft ||
      assistance.kind !== 'ready' ||
      !assistance.confirmed.length
    )
      return
    const next = [...session.draft]
    for (const { index, color } of assistance.confirmed) {
      if (next[index] === UNKNOWN) next[index] = color
    }
    dispatch({ type: 'load-draft', facelets: next })
  }

  function solveEntered(completed: readonly DraftFacelet[]) {
    focusTarget.current = 'tutor-title'
    openWorkspace('solve')
    act({ type: 'solve-entered', draft: session.draft, completed })
    setSelected(null)
    setCancelledCheck(null)
  }

  function solveDraft() {
    const completed =
      validation?.kind === 'valid'
        ? session.draft
        : assistance.kind === 'ready'
          ? assistance.completed
          : null
    if (session.draft && completed) solveEntered(completed)
  }

  function endDraft(apply: boolean) {
    focusTarget.current = 'enter-cube'
    dispatch({ type: apply ? 'commit-draft' : 'discard-draft' })
    setSelected(null)
    setCancelledCheck(null)
  }

  function restart() {
    if (!window.confirm('Reset the cube and clear all work in this session?'))
      return
    dispatch({ type: 'restart' })
    setWorkspace('practice')
    setView('3d')
    setAlgorithm(startingAlgorithm)
    setSeed(startingSeed)
    setPose(HOME_POSE)
    setCameraVersion((version) => version + 1)
    setSelected(null)
    setCancelledCheck(null)
    setHint(null)
    setNotation(false)
    setSpeed('normal')
    setSessionVersion((version) => version + 1)
    window.scrollTo(0, 0)
  }

  const stickerEditor = {
    onSelect: selectSticker,
    onPaint: paint,
  }
  const whiteStatus = (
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
    </div>
  )

  return (
    <main>
      <a className="skip-link" href="#workspace">
        Skip to workspace
      </a>
      <header className="topbar">
        <button
          className="brand"
          type="button"
          onClick={() => openWorkspace('practice')}
        >
          <span className="brand-mark" aria-hidden="true">
            ◈
          </span>
          CUBEGEN
        </button>
        <nav className="workspace-nav" aria-label="Workspace">
          {workspaceNames.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={workspace === name ? 'page' : undefined}
              aria-controls={`${name}-workspace`}
              onClick={() => openWorkspace(name)}
            >
              {workspaces[name]}
            </button>
          ))}
        </nav>
        <button className="reset-session" type="button" onClick={restart}>
          Reset session
        </button>
      </header>
      <div className="workspace-content" id="workspace" tabIndex={-1}>
        <h1 className="sr-only">{workspaces[workspace]} workspace</h1>
        <div
          className="studio"
          hidden={!inStudio}
          data-workspace={workspace}
          data-editing={editing}
          data-view={showNet ? '2d' : '3d'}
        >
          <section
            className="panel view-panel studio-stage"
            aria-labelledby="view-title"
            ref={stageRef}
            hidden={workspace === 'practice' && editing && showNet}
          >
            <div className="panel-heading">
              <div className="stage-heading">
                <h2 id="view-title">Live cube</h2>
                <span className="stage-state" data-solved={!editing && solved}>
                  {editing ? 'Sticker draft' : solved ? 'Solved' : 'Unsolved'}
                </span>
              </div>
              <div className="view-switch" role="group" aria-label="Cube view">
                <button
                  type="button"
                  aria-pressed={!showNet}
                  disabled={unavailable}
                  onClick={() => setView('3d')}
                >
                  3D
                </button>
                <button
                  type="button"
                  aria-pressed={showNet}
                  onClick={() => {
                    if (editing && workspace === 'practice')
                      document.getElementById('net-title')?.focus()
                    setView('2d')
                  }}
                >
                  2D
                </button>
              </div>
            </div>
            {!unavailable && (
              <div className="viewport" hidden={showNet}>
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
                      onSelect={pickPreviewSticker}
                      onFinish={finish}
                      onUnavailable={viewFailed}
                      onReady={viewCreated}
                    />
                  </Suspense>
                </CubeViewBoundary>
              </div>
            )}
            {showNet && (
              <div className="viewport net-viewport">
                <FaceletNet
                  facelets={facelets}
                  layer={layer}
                  changed={changes}
                  editor={
                    workspace === 'practice' && !editing
                      ? stickerEditor
                      : undefined
                  }
                />
                {unavailable && (
                  <p className="view-fallback" role="status">
                    3D unavailable · 2D cube view
                  </p>
                )}
              </div>
            )}
            <div className="move-cue" data-active={Boolean(active)}>
              <div>
                {moveCue ? (
                  <>
                    <span>{active ? 'Turning' : 'Last turn'}</span>
                    <strong>{moveCue}</strong>
                  </>
                ) : (
                  <span>
                    {active
                      ? 'Turning'
                      : editing
                        ? 'Playable state held'
                        : workspace === 'solve' && command.kind === 'turn'
                          ? 'Turn complete'
                          : commandLabel(command)}
                  </span>
                )}
              </div>
              {workspace === 'solve' && (
                <button
                  type="button"
                  aria-disabled={!active}
                  onClick={() => {
                    if (active) dispatch({ type: 'cancel' })
                  }}
                >
                  Cancel turns
                </button>
              )}
            </div>
            {(!showNet || workspace === 'solve') && (
              <details className="view-options">
                <summary>
                  {workspace === 'solve'
                    ? 'View and cube status'
                    : 'View controls'}
                </summary>
                {!showNet && (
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
                    <p className="muted">
                      Drag to orbit. Scroll or pinch to zoom.
                      {workspace === 'practice' && ' Select a sticker to edit.'}
                    </p>
                  </div>
                )}
                {workspace === 'solve' && whiteStatus}
              </details>
            )}
            {workspace === 'practice' && whiteStatus}
          </section>
          <div
            className="studio-tools"
            onFocus={(event) => {
              if (event.target instanceof HTMLElement)
                revealSolveControl(event.target)
            }}
          >
            <div id="practice-workspace" hidden={workspace !== 'practice'}>
              <section
                className="panel controls-panel"
                aria-labelledby="control-title"
                hidden={editing}
              >
                <div className="panel-heading">
                  <h2 id="control-title">Turn controls</h2>
                  <span className="pill" role="status">
                    {active ? `${session.queue.length} queued` : 'Ready'}
                  </span>
                </div>
                <div className="controls-body">
                  <div className="practice-actions">
                    <button
                      type="button"
                      disabled={!validSeed}
                      onClick={() =>
                        dispatch({ type: 'scramble', seed: seedNumber })
                      }
                    >
                      Scramble
                    </button>
                    <button
                      type="button"
                      className="primary"
                      aria-disabled={Boolean(active)}
                      onClick={openSolve}
                    >
                      Solve this cube
                    </button>
                    <button type="button" id="enter-cube" onClick={enterMyCube}>
                      Enter my cube
                    </button>
                  </div>
                  <p className="muted">
                    Turns always use the center colors shown on the buttons.
                  </p>
                  <div className="turn-grid">
                    {FACES.map((face) => (
                      <div
                        className="turn-face"
                        key={face}
                        role="group"
                        aria-label={`${PALETTE[face].name} face`}
                      >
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
                              {amount === 1 && (
                                <span
                                  className="face-dot"
                                  aria-hidden="true"
                                  style={stickerStyle(face)}
                                />
                              )}
                              {label}
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="button-row control-section">
                    <button
                      type="button"
                      disabled={session.cursor === 0}
                      onClick={() => dispatch({ type: 'undo' })}
                    >
                      Undo
                    </button>
                    <button
                      type="button"
                      disabled={session.cursor === session.history.length - 1}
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
                      onClick={() => dispatch({ type: 'reset' })}
                    >
                      Reset cube
                    </button>
                  </div>

                  <details className="control-disclosure">
                    <summary>Move sequence</summary>
                    <div className="control-detail">
                      <label htmlFor="algorithm">Outer-turn sequence</label>
                      <p className="muted" id="notation-help">
                        Space-separated U R F D L B with an optional prime (')
                        or 2.
                      </p>
                      <input
                        id="algorithm"
                        value={algorithm}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={(event) =>
                          setAlgorithm(event.currentTarget.value)
                        }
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
                          <output
                            htmlFor="algorithm"
                            aria-label="Inverse sequence"
                          >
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
                  </details>

                  <details className="control-disclosure">
                    <summary>Scramble settings</summary>
                    <div className="control-detail">
                      <label htmlFor="seed">Scramble seed</label>
                      <input
                        id="seed"
                        inputMode="numeric"
                        value={seed}
                        onChange={(event) => setSeed(event.currentTarget.value)}
                        aria-invalid={!validSeed}
                        aria-describedby="seed-help"
                      />
                      <p
                        className={validSeed ? 'muted' : 'error'}
                        id="seed-help"
                      >
                        Use a whole number from 0 to 4,294,967,295. Scrambles
                        apply 25 legal turns from solved.
                      </p>
                    </div>
                  </details>
                </div>
              </section>

              {session.draft && validation && (
                <DraftEditor
                  ref={draftEditorRef}
                  draft={session.draft}
                  selected={selected}
                  validation={validation}
                  assistance={assistance}
                  checkPaused={checkPaused}
                  onCancelCheck={() => setCancelledCheck(session.draft)}
                  onCheckAgain={() => {
                    setCancelledCheck(null)
                    setCheckAttempt((attempt) => attempt + 1)
                  }}
                  onSelect={selectSticker}
                  onPaint={paint}
                  onBlank={blankDraft}
                  onDiscard={() => endDraft(false)}
                  onLoad={(next) => {
                    dispatch({ type: 'load-draft', facelets: next })
                    setSelected(null)
                  }}
                  onApply={() => endDraft(true)}
                  onSolve={solveDraft}
                  onUseConfirmed={useConfirmed}
                />
              )}
            </div>
            <div id="solve-workspace" hidden={workspace !== 'solve'}>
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
                onEnterCube={enterMyCube}
              />
            </div>
            <details
              className="panel history-panel"
              aria-labelledby="history-title"
            >
              <summary className="history-summary">
                <span id="history-title">State history</span>
                <span className="pill">
                  {session.cursor + 1} / {session.history.length}
                </span>
              </summary>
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
                        {command.kind === 'turn' && (
                          <small>{command.source}</small>
                        )}
                      </li>
                    ))}
                </ol>
                <details className="serialization">
                  <summary>Playable facelet string</summary>
                  <output aria-label="Playable state">
                    {playable.join('')}
                  </output>
                </details>
              </div>
            </details>
          </div>
        </div>
        <div id="analyze-workspace" hidden={workspace !== 'analyze'}>
          <InferenceLab
            key={`inference-${sessionVersion}`}
            draft={session.draft}
            proofEpoch={lab.proofEpoch}
            reports={lab.reports}
            hint={hint}
            onSolveIdentified={solveEntered}
          />
        </div>
        <div id="strategy-workspace" hidden={workspace !== 'strategy'}>
          <StrategyLab
            key={`strategy-${sessionVersion}`}
            playable={playable.join('')}
          />
        </div>
      </div>
      <footer>
        Your work stays in this tab until you reload or reset the session.
      </footer>
    </main>
  )
}
