import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from 'react'
import { UNKNOWN, type DraftFacelet, type Validation } from '../../core/cube'
import { FACELETS, faceletIndex, faceletLabel } from '../../core/geometry'
import { FACES, type Face } from '../../core/notation'
import type { DraftAssistance } from './draftAssistance'
import { PALETTE, stickerStyle } from './palette'
import './draftEditor.css'

const entryOrder: readonly Face[] = ['F', 'R', 'B', 'L', 'U', 'D']
const above: Record<Face, Face> = {
  F: 'U',
  R: 'U',
  B: 'U',
  L: 'U',
  U: 'B',
  D: 'F',
}
const colors: readonly DraftFacelet[] = [...FACES, UNKNOWN]
const squarePositions = [
  'top left',
  'top middle',
  'top right',
  'middle left',
  'center',
  'middle right',
  'bottom left',
  'bottom middle',
  'bottom right',
]

export type DraftEditorHandle = { focusSticker: (index: number) => void }

type Props = {
  ref?: Ref<DraftEditorHandle>
  draft: readonly DraftFacelet[]
  selected: number | null
  validation: Validation
  assistance: DraftAssistance
  checkPaused?: boolean
  onCancelCheck?: () => void
  onCheckAgain?: () => void
  onSelect: (index: number) => void
  onPaint: (index: number, color: DraftFacelet) => void
  onBlank: () => void
  onDiscard: () => void
  onLoad: (facelets: readonly DraftFacelet[]) => void
  onApply: () => void
  onSolve: () => void
  onUseConfirmed: () => void
}

function swatchName(color: DraftFacelet) {
  return color === UNKNOWN ? 'Clear' : PALETTE[color].name
}

export function DraftEditor({
  ref,
  draft,
  selected,
  validation,
  assistance,
  checkPaused = false,
  onCancelCheck,
  onCheckAgain,
  onSelect,
  onPaint,
  onBlank,
  onDiscard,
  onLoad,
  onApply,
  onSolve,
  onUseConfirmed,
}: Props) {
  const [face, setFace] = useState<Face>(
    selected === null ? 'F' : (FACELETS[selected]?.face ?? 'F'),
  )
  const [brush, setBrush] = useState<DraftFacelet | null>(null)
  const [awaitingColor, setAwaitingColor] = useState(selected !== null)
  const [pasted, setPasted] = useState('')
  const [pasteError, setPasteError] = useState('')
  const focusTarget = useRef<number | null>(null)
  const faceStart = faceletIndex(face, 1)
  const faceProgress = Object.fromEntries(
    entryOrder.map((side) => {
      const start = faceletIndex(side, 1)
      return [
        side,
        draft
          .slice(start, start + 9)
          .filter((color, offset) => offset !== 4 && color !== UNKNOWN).length,
      ]
    }),
  ) as Record<Face, number>
  const entered = Object.values(faceProgress).reduce(
    (sum, count) => sum + count,
    0,
  )
  const diagnostics =
    validation.kind === 'invalid'
      ? validation.diagnostics.filter(({ code }) => code !== 'incomplete')
      : []
  const flagged = new Set(diagnostics.flatMap(({ facelets }) => facelets))
  const ready = assistance.kind === 'ready' ? assistance : null
  const confirmed = new Map(
    ready?.confirmed.map(({ index, color }) => [index, color]),
  )
  const complete = validation.kind === 'valid'
  const paused = !complete && checkPaused
  const checking = !complete && !paused && assistance.kind === 'checking'
  const retry = paused || assistance.kind === 'unavailable'
  const onToggleCheck = retry
    ? onCheckAgain
    : checking
      ? onCancelCheck
      : undefined
  const canSolve = complete || Boolean(ready?.completed)
  const question = ready?.question
  const questionSticker = question ? FACELETS[question.index] : null
  const step = entryOrder.indexOf(face)
  const nextFace = entryOrder
    .slice(step + 1)
    .concat(entryOrder.slice(0, step))
    .find((side) => faceProgress[side] < 8)

  useLayoutEffect(() => {
    if (focusTarget.current === null) return
    document.getElementById(`editor-sticker-${focusTarget.current}`)?.focus()
    focusTarget.current = null
  }, [face])

  function showFace(side: Face) {
    setAwaitingColor(false)
    setFace(side)
  }

  function focusSticker(index: number) {
    const { face: side, number } = FACELETS[index]!
    onSelect(index)
    setAwaitingColor(number !== 5)
    if (side === face)
      document.getElementById(`editor-sticker-${index}`)?.focus()
    else {
      focusTarget.current = index
      setFace(side)
    }
  }

  useImperativeHandle(ref, () => ({ focusSticker }))

  function focusNextFace(side: Face) {
    const first = faceletIndex(side, 1)
    const unknown = draft
      .slice(first, first + 9)
      .findIndex((color, offset) => offset !== 4 && color === UNKNOWN)
    focusSticker(first + unknown)
  }

  function paint(index: number, color: DraftFacelet) {
    setAwaitingColor(false)
    onPaint(index, color)
  }

  function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = pasted.toUpperCase().replace(/\s+/gu, '')
    if (!/^[URFDLB?]{54}$/u.test(normalized)) {
      setPasteError('Enter 54 stickers using U R F D L B or ?.')
      return
    }
    setPasteError('')
    setAwaitingColor(false)
    onLoad(Array.from(normalized) as DraftFacelet[])
  }

  return (
    <section className="panel draft-editor" aria-labelledby="net-title">
      <div className="panel-heading">
        <div>
          <h2 id="net-title" tabIndex={-1}>
            Sticker editor
          </h2>
          <p className="muted">
            {entered} of 48 stickers entered · 6 centers fixed
          </p>
        </div>
        <button type="button" onClick={onDiscard}>
          Discard draft
        </button>
      </div>

      <div className="draft-editor-status">
        <div className="draft-editor-check">
          <div role="status">
            {complete && <p>Complete legal cube.</p>}
            {!complete && ready?.completed && (
              <p>One legal cube matches. Ready to solve.</p>
            )}
            {checking && (
              <p className="muted">Checking possible cube states…</p>
            )}
            {paused && (
              <p className="muted">
                Check paused. You can keep entering stickers.
              </p>
            )}
            {assistance.kind === 'unavailable' && (
              <p className="muted">{assistance.message}</p>
            )}
            {!canSolve && assistance.kind === 'impossible' && (
              <p className="error">{assistance.message}</p>
            )}
            {!canSolve && ready && ready.count > 1n && (
              <p className="muted">
                {ready.count.toLocaleString()} legal cubes match so far.
              </p>
            )}
          </div>
          {onToggleCheck && (
            <button type="button" onClick={onToggleCheck}>
              {retry ? 'Check again' : 'Cancel check'}
            </button>
          )}
        </div>
        {diagnostics.length > 0 && (
          <ul
            className="draft-editor-diagnostics error"
            aria-label="Sticker checks"
          >
            {diagnostics.slice(0, 3).map(({ message, facelets }) => (
              <li key={message}>
                {message}{' '}
                {facelets.length > 0 && (
                  <button
                    type="button"
                    className="draft-editor-text-button"
                    onClick={() => focusSticker(facelets[0]!)}
                  >
                    Check {faceletLabel(facelets[0]!)}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {assistance.kind === 'impossible' &&
          (assistance.conflicts.length > 0 ||
            assistance.repairs.length > 0) && (
            <details>
              <summary>What to recheck</summary>
              <ul className="draft-editor-diagnostics muted">
                {[
                  ...new Set([...assistance.conflicts, ...assistance.repairs]),
                ].map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </details>
          )}
        {question && questionSticker && !canSolve && (
          <div className="draft-editor-question">
            <p className="muted">
              Check the{' '}
              <strong>{squarePositions[questionSticker.number - 1]}</strong>{' '}
              sticker on the{' '}
              <strong>
                {PALETTE[questionSticker.face].name.toLowerCase()}-center face
              </strong>{' '}
              to narrow it down.
              {questionSticker.face === face &&
                ` It could be ${question.colors.map((color) => PALETTE[color].name.toLowerCase()).join(', ')}.`}
            </p>
            <button type="button" onClick={() => focusSticker(question.index)}>
              Go to {faceletLabel(question.index)}
            </button>
          </div>
        )}
        {(canSolve || confirmed.size > 0) && (
          <div className="button-row">
            {canSolve && (
              <button type="button" className="primary" onClick={onSolve}>
                Solve my cube
              </button>
            )}
            {complete && (
              <button type="button" onClick={onApply}>
                Use in Practice
              </button>
            )}
            {confirmed.size > 0 && (
              <button type="button" onClick={onUseConfirmed}>
                Use {confirmed.size} proven{' '}
                {confirmed.size === 1 ? 'color' : 'colors'}
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className="draft-editor-faces"
        role="group"
        aria-label="Choose a face"
      >
        {entryOrder.map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={side === face}
            onClick={() => showFace(side)}
          >
            <span className="draft-editor-dot" style={stickerStyle(side)} />
            <span>{PALETTE[side].name}</span>
            <span className="draft-editor-face-count">
              {faceProgress[side]}/8
            </span>
          </button>
        ))}
      </div>

      <div className="draft-editor-workbench">
        <div className="draft-editor-face">
          <h3>{PALETTE[face].name} face</h3>
          <p className="muted" id="draft-editor-orientation">
            Face the <strong>{PALETTE[face].name.toLowerCase()} center</strong>{' '}
            toward you, with the{' '}
            <strong>
              {PALETTE[above[face]].name.toLowerCase()} center above it.
            </strong>
          </p>
          <div
            className="draft-editor-grid"
            role="group"
            aria-label={`${PALETTE[face].name} stickers`}
            aria-describedby="draft-editor-orientation"
          >
            {draft.slice(faceStart, faceStart + 9).map((color, offset) => {
              const index = faceStart + offset
              const inferred =
                color === UNKNOWN ? confirmed.get(index) : undefined
              const displayed = inferred ?? color
              const fixed = offset === 4 && color === face
              const position = `${faceletLabel(index)}, ${squarePositions[offset]}`
              if (fixed) {
                return (
                  <span
                    key={index}
                    className="draft-editor-square"
                    id={`editor-sticker-${index}`}
                    role="img"
                    tabIndex={-1}
                    aria-label={`${position}, fixed ${PALETTE[face].name.toLowerCase()} center`}
                    style={stickerStyle(face)}
                  >
                    {face}
                  </span>
                )
              }
              return (
                <button
                  key={index}
                  id={`editor-sticker-${index}`}
                  className="draft-editor-square"
                  type="button"
                  style={stickerStyle(displayed)}
                  aria-label={
                    offset === 4
                      ? `${position}, set the ${PALETTE[face].name.toLowerCase()} center`
                      : `${position}, ${inferred ? 'proven ' : ''}${PALETTE[displayed].name.toLowerCase()}${question?.index === index ? ', suggested sticker to check' : ''}${flagged.has(index) ? ', recheck color' : ''}`
                  }
                  aria-pressed={selected === index}
                  data-inferred={Boolean(inferred)}
                  data-question={question?.index === index}
                  data-invalid={flagged.has(index)}
                  onClick={() => {
                    if (offset === 4) paint(index, face)
                    else if (brush === null) {
                      onSelect(index)
                      setAwaitingColor(true)
                    } else paint(index, brush)
                  }}
                  onKeyDown={(event) => {
                    if (event.altKey || event.ctrlKey || event.metaKey) return
                    const key = event.key.toUpperCase() as DraftFacelet
                    if (!colors.includes(key)) return
                    event.preventDefault()
                    if (offset !== 4 || key === face) paint(index, key)
                  }}
                >
                  {displayed}
                  {inferred && (
                    <span
                      className="draft-editor-square-mark"
                      aria-hidden="true"
                    >
                      ✓
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {confirmed.size > 0 && (
            <p className="muted">
              Dashed stickers with a checkmark show proven colors. They count as
              entered after you accept or paint them.
            </p>
          )}
        </div>
        <div className="draft-editor-paint">
          <h3>Paint color</h3>
          <p className="muted">
            Choose a color and tap stickers, or focus a sticker and type its
            letter.
          </p>
          <div
            className="draft-editor-swatches"
            role="group"
            aria-label="Paint color"
          >
            {colors.map((color) => (
              <button
                key={color}
                type="button"
                style={stickerStyle(color)}
                title={`${swatchName(color)} (${color})`}
                aria-pressed={brush === color}
                onClick={() => {
                  setBrush(color)
                  if (
                    awaitingColor &&
                    selected !== null &&
                    FACELETS[selected]?.face === face &&
                    FACELETS[selected]?.number !== 5
                  ) {
                    paint(selected, color)
                  }
                }}
              >
                <span>{swatchName(color)}</span>{' '}
                <span className="draft-editor-swatch-key">{color}</span>
              </button>
            ))}
          </div>
          {nextFace && (
            <button
              type="button"
              className="draft-editor-next"
              onClick={() => focusNextFace(nextFace)}
            >
              Next face · {PALETTE[nextFace].name}
            </button>
          )}
        </div>
      </div>

      <div className="draft-editor-tools">
        <button
          type="button"
          onClick={() => {
            setBrush(null)
            showFace('F')
            onBlank()
          }}
        >
          Start with unknowns
        </button>
        <details>
          <summary>Load facelet text</summary>
          <form onSubmit={load}>
            <label htmlFor="facelet-paste">
              54 stickers in URFDLB order, with ? for unknown
            </label>
            <textarea
              id="facelet-paste"
              value={pasted}
              rows={2}
              spellCheck={false}
              aria-invalid={Boolean(pasteError)}
              aria-describedby={pasteError ? 'facelet-paste-error' : undefined}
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
            <button type="submit">Load into draft</button>
          </form>
        </details>
      </div>
    </section>
  )
}
