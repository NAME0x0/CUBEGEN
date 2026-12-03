import { useId, useMemo, useRef, useState } from 'react'
import {
  applyAlgorithm,
  applyMove,
  cornerSlots,
  edgeSlots,
  serializeCube,
  solvedCube,
  validateFacelets,
} from '../../core/cube'
import { faceletIndex, faceletLabel } from '../../core/geometry'
import {
  FACES,
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Face,
  type Move,
} from '../../core/notation'
import { PALETTE } from '../sandbox/palette'
import { SOLVED_FACELETS } from '../solver/verified'
import {
  commutator,
  compressWord,
  conjugate,
  DEFAULT_PLGM_TOP,
  goalStatus,
  inspectWord,
  LAB_GOALS,
  MACRO_GOALS,
  PLGM_SEEDS,
  PLGM_TOPS,
  preservesSlots,
  resolveSeed,
  type MacroInspection,
} from './effects'
import { LabJobs } from './LabJobs'
import './lab.css'

function wordOrError(
  source: string,
  limit = 64,
): { moves: readonly Move[] | null; error: string } {
  try {
    const moves = parseAlgorithm(source)
    if (moves.length > limit)
      return { moves: null, error: `Use up to ${limit} outer turns.` }
    return { moves, error: '' }
  } catch (cause) {
    return {
      moves: null,
      error: cause instanceof Error ? cause.message : 'Invalid move notation.',
    }
  }
}

function Preview({
  label,
  facelets,
  changed,
}: {
  label: string
  facelets: string
  changed: ReadonlySet<number>
}) {
  return (
    <figure className="lab-preview">
      <figcaption>{label}</figcaption>
      <div className="lab-net">
        {FACES.map((face) => (
          <div key={face}>
            <p>
              {face} · {PALETTE[face].name}
            </p>
            <div className="lab-mini-face">
              {Array.from({ length: 9 }, (_, offset) => {
                const index = faceletIndex(face, offset + 1)
                const color = facelets[index] as Face
                return (
                  <span
                    key={index}
                    role="img"
                    aria-label={`${faceletLabel(index)}, ${PALETTE[color].name}${changed.has(index) ? ', changed' : ''}`}
                    data-changed={changed.has(index)}
                    style={{
                      background: PALETTE[color].paint,
                      color: PALETTE[color].ink,
                    }}
                  >
                    {color}
                  </span>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </figure>
  )
}

function SeedList({ onSelect }: { onSelect: (id: string) => void }) {
  return (
    <ul className="lab-results">
      {PLGM_SEEDS.map((seed) => (
        <li key={seed.id}>
          <div>
            <strong>{seed.name}</strong>
            <code>{seed.originalWord}</code>
          </div>
          {seed.enabled ? (
            <button
              type="button"
              aria-label={`Inspect seed ${seed.name} · ${seed.originalWord}`}
              onClick={() => onSelect(seed.id)}
            >
              Inspect seed
            </button>
          ) : (
            <span className="muted">Slices disabled</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function SeedDetails({
  resolved,
  onLoad,
}: {
  resolved: ReturnType<typeof resolveSeed>
  onLoad: (moves: readonly Move[], origin: string) => void
}) {
  if (!resolved?.word || !resolved.inspection || !resolved.enabled) {
    return (
      <p className="muted">
        {resolved?.reason ?? 'This seed could not be resolved.'}
      </p>
    )
  }
  const { seed, word, inspection } = resolved
  return (
    <div className="lab-seed-detail lab-stack">
      <h4>{seed.name}</h4>
      <p>
        Canonical word <code>{formatAlgorithm(word)}</code>
      </p>
      <p>
        Verified effect · {inspection.transformation.changed.length} changed
        cubies · {inspection.transformation.fixed.length} fixed oriented slots
      </p>
      <div>
        <button
          type="button"
          onClick={() => onLoad(word, `Verified PLGM seed · ${seed.name}`)}
        >
          Load normalized seed
        </button>
      </div>
    </div>
  )
}

function cycles(sets: readonly (readonly string[])[]): string {
  return sets.length
    ? sets.map((cycle) => [...cycle, cycle[0]!].join(' → ')).join(' · ')
    : 'None'
}

function EffectDetails({
  inspection,
  start,
}: {
  inspection: MacroInspection
  start: string
}) {
  const [slot, setSlot] = useState('UF')
  const state = validateFacelets(start)
  if (state.kind !== 'valid') return null
  const initial = state.cube
  const states = [initial]
  for (const move of inspection.word)
    states.push(applyMove(states.at(-1)!, move))
  const statuses = states.map(goalStatus)
  const end = states.at(-1)!
  const effect = inspection.transformation
  const changed = new Set(inspection.stickerDiff.map(({ index }) => index))
  const qtm = inspection.word.reduce(
    (total, { amount }) => total + (amount === 2 ? 2 : 1),
    0,
  )
  return (
    <div className="lab-stack">
      <p className="lab-status">
        <strong>Verified effect</strong> · {inspection.word.length} HTM · {qtm}{' '}
        QTM · {effect.changed.length} changed cubies
      </p>
      <details className="lab-block" open>
        <summary>Cycles and orientations</summary>
        <p className="muted">
          Cycle arrows follow cubies from source to destination. Orientations
          and fixed slots describe the exact transformation on the solved cube.
        </p>
        <dl className="lab-effects">
          <div>
            <dt>Corner cycles</dt>
            <dd>{cycles(effect.cornerCycles)}</dd>
          </div>
          <div>
            <dt>Edge cycles</dt>
            <dd>{cycles(effect.edgeCycles)}</dd>
          </div>
          <div>
            <dt>Corner twists by destination</dt>
            <dd>
              {effect.cornerTwists
                .map(({ slot, twist }) => `${slot} +${twist}`)
                .join(', ') || 'None'}
            </dd>
          </div>
          <div>
            <dt>Edge flips by destination</dt>
            <dd>{effect.edgeFlips.join(', ') || 'None'}</dd>
          </div>
          <div>
            <dt>Displaced</dt>
            <dd>{effect.displaced.join(', ') || 'None'}</dd>
          </div>
          <div>
            <dt>Changed, including orientation</dt>
            <dd>{effect.changed.join(', ') || 'None'}</dd>
          </div>
          <div>
            <dt>Fixed oriented slots</dt>
            <dd>{effect.fixed.join(', ') || 'None'}</dd>
          </div>
        </dl>
      </details>
      <details className="lab-block">
        <summary>Goal and piece preservation</summary>
        <p className="muted">
          These checks apply to the captured start. Every boundary includes the
          start and the exact state after each turn.
        </p>
        <div
          className="lab-table"
          role="region"
          aria-label="Scroll goal and piece preservation"
          tabIndex={0}
        >
          <table aria-label="Goal and piece preservation">
            <thead>
              <tr>
                <th scope="col">Goal</th>
                <th scope="col">Start</th>
                <th scope="col">End</th>
                <th scope="col">Every boundary</th>
              </tr>
            </thead>
            <tbody>
              {MACRO_GOALS.map((goal) => (
                <tr key={goal}>
                  <th scope="row">{LAB_GOALS[goal]}</th>
                  <td>{inspection.goalsBefore[goal] ? 'Yes' : 'No'}</td>
                  <td>{inspection.goalsAfter[goal] ? 'Yes' : 'No'}</td>
                  <td>
                    {statuses.every((status) => status[goal]) ? 'Yes' : 'No'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <label>
          Inspect preservation of an oriented slot
          <select
            value={slot}
            onChange={(event) => setSlot(event.currentTarget.value)}
          >
            {[...cornerSlots, ...edgeSlots].map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <p>
          {slot} at end ·{' '}
          {preservesSlots(initial, end, [slot]) ? 'Preserved' : 'Changed'} ·
          every boundary ·{' '}
          {states.every((checkpoint) =>
            preservesSlots(initial, checkpoint, [slot]),
          )
            ? 'Preserved'
            : 'Changed'}
        </p>
      </details>
      <details className="lab-block">
        <summary>Before and after sticker preview</summary>
        <p className="muted">
          {changed.size} sticker positions change color for this start.
        </p>
        <div className="lab-pair">
          <Preview label="Before the word" facelets={start} changed={changed} />
          <Preview
            label="After the word"
            facelets={serializeCube(inspection.after)}
            changed={changed}
          />
        </div>
      </details>
    </div>
  )
}

export function StrategyLab({ playable }: { playable: string }) {
  const wordErrorId = useId()
  const inspectorHeading = useRef<HTMLHeadingElement>(null)
  const wordInput = useRef<HTMLInputElement>(null)
  const [top, setTop] = useState<Face>(DEFAULT_PLGM_TOP)
  const [selectedSeed, setSelectedSeed] = useState<string | null>(null)
  const [a, setA] = useState('R')
  const [b, setB] = useState("U L U'")
  const [word, setWord] = useState("R U R' U'")
  const [start, setStart] = useState(SOLVED_FACELETS)
  const [source, setSource] = useState('')
  const [generatorError, setGeneratorError] = useState('')
  const parsed = wordOrError(word)
  const inspection = useMemo(() => {
    const validated = validateFacelets(start)
    const { moves } = wordOrError(word)
    return validated.kind === 'valid' && moves
      ? inspectWord(moves, validated.cube)
      : null
  }, [start, word])
  const resolved = selectedSeed ? resolveSeed(selectedSeed, top) : null

  function selectWord(moves: readonly Move[], origin: string) {
    setWord(formatAlgorithm(moves))
    setSource(origin)
  }

  function loadWord(moves: readonly Move[], origin: string) {
    selectWord(moves, origin)
    wordInput.current?.focus()
  }

  function generate(kind: 'commutator' | 'conjugate') {
    const left = wordOrError(a, 16)
    const right = wordOrError(b, 16)
    if (!left.moves?.length || !right.moves?.length) {
      setGeneratorError(
        left.error || right.error || 'Enter at least one turn in A and B.',
      )
      return
    }
    setGeneratorError('')
    loadWord(
      kind === 'commutator'
        ? commutator(left.moves, right.moves)
        : conjugate(left.moves, right.moves),
      `Generated candidate · ${kind}`,
    )
  }

  function compress() {
    if (!parsed.moves) return
    const shortened = compressWord(parsed.moves)
    const solved = solvedCube()
    if (
      serializeCube(applyAlgorithm(solved, parsed.moves)) !==
      serializeCube(applyAlgorithm(solved, shortened))
    ) {
      setSource('Compression failed the exact effect check.')
      return
    }
    selectWord(
      shortened,
      'Equivalent word · adjacent-face compression verified',
    )
  }

  return (
    <section className="lab-panel" aria-labelledby="lab-title">
      <header className="lab-heading">
        <h2 id="lab-title">Strategy lab</h2>
      </header>
      <section className="panel lab-stage" aria-labelledby="word-title">
        <h3 id="word-title">Inspect a word</h3>
        <div className="lab-inspection-grid">
          <div className="lab-stack">
            <label>
              Word to inspect
              <input
                ref={wordInput}
                value={word}
                spellCheck={false}
                maxLength={512}
                aria-invalid={Boolean(parsed.error)}
                aria-describedby={parsed.error ? wordErrorId : undefined}
                onChange={(event) => {
                  setWord(event.currentTarget.value)
                  setSource('')
                }}
              />
            </label>
            {parsed.error && (
              <p className="error" id={wordErrorId} role="alert">
                {parsed.error}
              </p>
            )}
            <div className="button-row">
              <button
                type="button"
                disabled={!parsed.moves?.length}
                onClick={() =>
                  parsed.moves &&
                  selectWord(invertAlgorithm(parsed.moves), 'Inverse word')
                }
              >
                Invert word
              </button>
              <button
                type="button"
                disabled={!parsed.moves?.length}
                onClick={compress}
              >
                Compress adjacent turns
              </button>
            </div>
            <p className="lab-status" role="status">
              {source}
            </p>
            <div className="lab-context lab-stack">
              <p role="status">
                <strong>Starting cube</strong>
                {' · '}
                {start === SOLVED_FACELETS ? 'Solved cube' : 'Sandbox snapshot'}
              </p>
              <div className="button-row">
                <button type="button" onClick={() => setStart(playable)}>
                  Capture sandbox start
                </button>
                <button
                  type="button"
                  disabled={start === SOLVED_FACELETS}
                  onClick={() => setStart(SOLVED_FACELETS)}
                >
                  Use solved start
                </button>
              </div>
            </div>
            <details className="lab-block">
              <summary>Choose a PLGM seed</summary>
              <div className="lab-stack">
                <p className="muted">
                  The guide places yellow in front and white at the back. Choose
                  a top center to define the roll for inspection.
                </p>
                <label>
                  Original top center
                  <select
                    value={top}
                    onChange={(event) =>
                      setTop(event.currentTarget.value as Face)
                    }
                  >
                    {PLGM_TOPS.map((color) => (
                      <option key={color} value={color}>
                        {PALETTE[color].name}
                      </option>
                    ))}
                  </select>
                </label>
                <SeedList onSelect={setSelectedSeed} />
                {resolved && (
                  <SeedDetails resolved={resolved} onLoad={loadWord} />
                )}
              </div>
            </details>
            <details className="lab-block">
              <summary>Generate a macro</summary>
              <div className="lab-stack">
                <div className="lab-fields">
                  <label>
                    Sequence A
                    <input
                      value={a}
                      maxLength={160}
                      spellCheck={false}
                      onChange={(event) => setA(event.currentTarget.value)}
                    />
                  </label>
                  <label>
                    Sequence B
                    <input
                      value={b}
                      maxLength={160}
                      spellCheck={false}
                      onChange={(event) => setB(event.currentTarget.value)}
                    />
                  </label>
                </div>
                <div className="button-row">
                  <button type="button" onClick={() => generate('commutator')}>
                    Generate commutator
                  </button>
                  <button type="button" onClick={() => generate('conjugate')}>
                    Generate conjugate
                  </button>
                </div>
                {generatorError && (
                  <p className="error" role="alert">
                    {generatorError}
                  </p>
                )}
                <p className="muted">
                  A commutator expands to A B A⁻¹ B⁻¹. A conjugate expands to A
                  B A⁻¹.
                </p>
              </div>
            </details>
            <details className="lab-block">
              <summary>Why adjacent-face compression works</summary>
              <p className="muted">
                Each outer quarter turn has order four. Adjacent turns of one
                face combine by adding their exponents modulo four, which
                preserves the exact transformation for every legal starting
                cube.
              </p>
            </details>
          </div>
          <section
            className="lab-inspection lab-stack"
            aria-labelledby="effect-title"
          >
            <h4 id="effect-title" ref={inspectorHeading} tabIndex={-1}>
              Exact effect inspector
            </h4>
            {inspection ? (
              <EffectDetails inspection={inspection} start={start} />
            ) : (
              <p className="muted">Enter a valid word to check its effect.</p>
            )}
          </section>
        </div>
      </section>
      <LabJobs
        start={start}
        word={parsed.moves?.length ? formatAlgorithm(parsed.moves) : null}
        onInspect={(candidate, captured) => {
          setWord(candidate)
          setStart(captured)
          setSource('Generated candidate · discovered exact effect')
          inspectorHeading.current?.focus()
        }}
      />
    </section>
  )
}
