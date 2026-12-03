import { useEffect, useRef, useState, type FormEvent } from 'react'
import { cornerSlots, edgeSlots } from '../../core/cube'
import { FACES, type Face } from '../../core/notation'
import type {
  BenchmarkEnvironment,
  BenchmarkReport,
  BenchmarkSummary,
  BenchmarkRow,
} from './benchmark'
import {
  DEFAULT_DISCOVERY_LIMITS,
  DISCOVERY_CAPS,
  type DiscoveryConfig,
  type DiscoveryResult,
} from './discovery'
import { LAB_GOALS, type MacroGoal } from './effects'
import { labWorkerDeadline, type LabMessage, type LabRequest } from './protocol'

const goalNames = Object.keys(LAB_GOALS) as MacroGoal[]
const pieceNames = [...cornerSlots, ...edgeSlots].map(({ name }) => name)
const limits = [
  { key: 'maxDepth', label: 'Search depth' },
  { key: 'maxMoves', label: 'Expanded turns' },
  { key: 'maxNodes', label: 'Word budget' },
  { key: 'deadlineMs', label: 'Compute deadline (ms)' },
  { key: 'maxResults', label: 'Result cap' },
] as const
const initialLimits = Object.fromEntries(
  limits.map(({ key }) => [key, String(DEFAULT_DISCOVERY_LIMITS[key])]),
) as Record<keyof typeof DISCOVERY_CAPS, string>

function environment(): BenchmarkEnvironment {
  const memory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory
  return {
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    ...(memory === undefined ? {} : { deviceMemoryGiB: memory }),
  }
}

function exportReport(report: BenchmarkReport, status: string) {
  const content = JSON.stringify({ status, report }, null, 2)
  const url = URL.createObjectURL(
    new Blob([content], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `cubegen-benchmark-${report.config.seed}.json`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const metric = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
function Summary({ name, data }: { name: string; data: BenchmarkSummary }) {
  return (
    <section className="lab-block lab-stack" aria-label={name}>
      <h5>{name}</h5>
      <p>
        {data.verified} / {data.scheduled} solved and replay-verified ·{' '}
        {data.withinBudget} within HTM budget
      </p>
      <p className="muted">
        {data.pending} pending · {data.failed} failed · {data.excluded} excluded
        · {data.overBudget} replay-verified over budget · {data.ruleCount} added
        macro rules
      </p>
      <div
        className="lab-table"
        role="region"
        aria-label={`Scroll ${name} metrics`}
        tabIndex={0}
      >
        <table aria-label={`${name} metrics`}>
          <thead>
            <tr>
              <th scope="col">Metric</th>
              <th scope="col">n</th>
              <th scope="col">p50</th>
              <th scope="col">p95</th>
              <th scope="col">Variance</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ['HTM', data.htm],
                ['QTM', data.qtm],
                ['Warm ms', data.warmMs],
                ['Solver ms', data.solverMs],
                ['Heuristic cost', data.cost],
                ['Rotations', data.rotations],
              ] as const
            ).map(([label, { n, p50, p95, variance }]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{n}</td>
                <td>{p50 === null ? '—' : metric.format(p50)}</td>
                <td>{p95 === null ? '—' : metric.format(p95)}</td>
                <td>{variance === null ? '—' : metric.format(variance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details>
        <summary>Named subgoal hits at checkpoints</summary>
        <div
          className="lab-table"
          role="region"
          aria-label={`Scroll ${name} checkpoint results`}
          tabIndex={0}
        >
          <table aria-label={`${name} subgoal hits at checkpoints`}>
            <thead>
              <tr>
                <th scope="col">Goal</th>
                <th scope="col">Start</th>
                <th scope="col">Intermediate</th>
                <th scope="col">End</th>
              </tr>
            </thead>
            <tbody>
              {goalNames.map((goal) => (
                <tr key={goal}>
                  <th scope="row">{LAB_GOALS[goal]}</th>
                  <td>
                    {data.goals.initial.hits[goal] ?? 0} /{' '}
                    {data.goals.initial.n}
                  </td>
                  <td>
                    {data.goals.checkpoint.hits[goal] ?? 0} /{' '}
                    {data.goals.checkpoint.n}
                  </td>
                  <td>
                    {data.goals.end.hits[goal] ?? 0} / {data.goals.end.n}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}

function branchLabel(branch: BenchmarkRow['conventional']): string {
  return branch.status === 'verified'
    ? `${branch.htm} HTM · ${branch.qtm} QTM${branch.overBudget ? ' · Over budget' : ''}`
    : (branch.reason ?? branch.status)
}

function BenchmarkResults({
  report,
  notice,
}: {
  report: BenchmarkReport
  notice: string
}) {
  return (
    <div className="lab-stack">
      {report.phase === 'complete' && (
        <p className="lab-status">
          <strong>Tested on corpus</strong> · {report.matched.verifiedPairs} of{' '}
          {report.matched.scheduledPairs} pairs replay-verified
        </p>
      )}
      <div className="button-row">
        <button type="button" onClick={() => exportReport(report, notice)}>
          Export benchmark JSON
        </button>
      </div>
      <p>
        Benchmarked macro <code>{report.config.word}</code>
      </p>
      <p className="muted">
        Held-out seed {report.config.seed} · {report.method.solver} ·{' '}
        {report.method.scrambleLength} turns per scramble ·{' '}
        {report.config.moveBudget} HTM target
      </p>
      <p className="muted">
        Setup {metric.format(report.timing.setupMs)} ms · table initialization{' '}
        {report.timing.initMs === null
          ? 'not measured'
          : `${metric.format(report.timing.initMs)} ms`}{' '}
        · elapsed {metric.format(report.timing.elapsedMs)} ms · browser reported{' '}
        {report.environment.hardwareConcurrency ?? 'unknown'} logical cores
      </p>
      <div className="lab-pair">
        <Summary name="Conventional solve" data={report.conventional} />
        <Summary name="Macro then solve" data={report.macro} />
      </div>
      <p className="muted">
        Within target on matched cases · {report.matched.decidedPairs} of{' '}
        {report.matched.scheduledPairs} decided · Both{' '}
        {report.matched.bothWithinBudget} · Conventional only{' '}
        {report.matched.conventionalOnlyWithinBudget} · Macro only{' '}
        {report.matched.macroOnlyWithinBudget} · Neither{' '}
        {report.matched.neitherWithinBudget}.
        {report.matched.htmDelta.p50 !== null &&
          ` Median HTM difference (macro minus conventional) ${metric.format(report.matched.htmDelta.p50)}.`}
      </p>
      <details className="lab-block">
        <summary>Held-out cases and separate hard-case probe</summary>
        <div className="lab-stack">
          <p>
            Probe seeds with highest observed conventional HTM:{' '}
            {report.probe.highCostSeeds.join(', ') || 'none observed yet'}.
          </p>
          <p>
            {report.probe.conventional.withinBudget} /{' '}
            {report.probe.conventional.scheduled} probe cases within budget.
            Held-out seeds are assigned separately.
          </p>
          {report.rows.map((row) => (
            <details key={row.seed}>
              <summary>
                Seed {row.seed} · {branchLabel(row.conventional)} /{' '}
                {branchLabel(row.macro)}
              </summary>
              <div className="lab-stack">
                <p>
                  Scramble <code>{row.scramble}</code>
                </p>
                <p>
                  Input <code>{row.facelets}</code>
                </p>
                {row.conventional.algorithm !== undefined && (
                  <p>
                    Conventional{' '}
                    <code>
                      {row.conventional.algorithm || 'Already solved'}
                    </code>
                  </p>
                )}
                {row.macro.algorithm !== undefined && (
                  <p>
                    Macro route{' '}
                    <code>{row.macro.algorithm || 'Already solved'}</code>
                  </p>
                )}
              </div>
            </details>
          ))}
          <p className="muted">
            {report.method.engine} · {report.method.cost} {report.method.nodes}{' '}
            {report.method.memory}
          </p>
        </div>
      </details>
    </div>
  )
}

type Props = {
  start: string
  word: string | null
  onInspect: (word: string, start: string) => void
}

export function LabJobs({ start, word, onInspect }: Props) {
  const [request, setRequest] = useState<LabRequest | null>(null)
  const [notice, setNotice] = useState<{
    kind: LabRequest['kind']
    label: string
  } | null>(null)
  const [discovery, setDiscovery] = useState<{
    result: DiscoveryResult
    config: DiscoveryConfig
  } | null>(null)
  const [benchmark, setBenchmark] = useState<BenchmarkReport | null>(null)
  const [benchmarkNotice, setBenchmarkNotice] = useState('')
  const nextId = useRef(1)
  const liveRequest = useRef<number | null>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const discoveryHeading = useRef<HTMLHeadingElement>(null)
  const discoverySubmit = useRef<HTMLButtonElement>(null)
  const benchmarkSubmit = useRef<HTMLButtonElement>(null)
  const benchmarkHeading = useRef<HTMLHeadingElement>(null)
  const [alphabet, setAlphabet] = useState<readonly Face[]>(FACES)
  const [bounds, setBounds] = useState(initialLimits)
  const [goals, setGoals] = useState<readonly MacroGoal[]>(['white-layer'])
  const [protect, setProtect] = useState<MacroGoal | null>(null)
  const [piece, setPiece] = useState('')
  const [throughout, setThroughout] = useState(false)
  const [alternate, setAlternate] = useState(false)
  const [seed, setSeed] = useState('20261202')
  const [count, setCount] = useState('6')
  const [moveBudget, setMoveBudget] = useState('18')

  useEffect(() => {
    if (!request) return
    let worker: Worker | undefined
    let closed = false
    const timer = window.setTimeout(
      () =>
        complete('Worker deadline reached. Pending work remains unverified.'),
      labWorkerDeadline(request) + 250,
    )
    function release() {
      closed = true
      window.clearTimeout(timer)
      worker?.terminate()
    }
    function complete(label: string) {
      if (closed || !request || liveRequest.current !== request.id) return
      liveRequest.current = null
      release()
      setNotice({ kind: request.kind, label })
      if (request.kind === 'benchmark') setBenchmarkNotice(label)
      restoreJobFocus(request.kind)
      setRequest(null)
    }
    try {
      worker = new Worker(
        new URL('../../workers/lab.worker.ts', import.meta.url),
        { type: 'module' },
      )
      worker.onmessage = ({ data }: MessageEvent<LabMessage>) => {
        if (
          closed ||
          liveRequest.current !== request.id ||
          data?.id !== request.id
        )
          return
        if (data.type === 'progress') {
          setNotice({ kind: request.kind, label: data.label })
          if (data.benchmark) setBenchmark(data.benchmark)
        } else if (data.type === 'discovery' && request.kind === 'discovery') {
          setDiscovery({ result: data.result, config: request.config })
          complete(data.result.message)
        } else if (data.type === 'benchmark' && request.kind === 'benchmark') {
          setBenchmark(data.result)
          complete(
            data.result.phase === 'complete'
              ? 'Benchmark finished.'
              : 'Benchmark deadline reached. Pending cases remain in the denominator.',
          )
        } else if (data.type === 'error') complete(data.message)
      }
      worker.onerror = () =>
        complete('The strategy worker failed. Pending work remains unverified.')
      worker.onmessageerror = () =>
        complete('The strategy result could not be read.')
      worker.postMessage(request)
    } catch {
      queueMicrotask(() => complete('The strategy worker could not start.'))
    }
    return release
  }, [request])

  function run(next: LabRequest) {
    liveRequest.current = next.id
    setNotice({ kind: next.kind, label: 'Starting strategy worker…' })
    setRequest(next)
  }

  function restoreJobFocus(kind: LabRequest['kind']) {
    if (document.activeElement !== cancelButton.current) return
    const submit =
      kind === 'discovery' ? discoverySubmit.current : benchmarkSubmit.current
    const heading =
      kind === 'discovery' ? discoveryHeading.current : benchmarkHeading.current
    if (submit?.disabled) heading?.focus()
    else submit?.focus()
  }

  function cancel() {
    if (!request) return
    liveRequest.current = null
    restoreJobFocus(request.kind)
    setRequest(null)
    setNotice({
      kind: request.kind,
      label: 'Experiment cancelled. Pending work remains unverified.',
    })
    if (request.kind === 'benchmark') setBenchmarkNotice('Benchmark cancelled.')
  }

  const canDiscover =
    alphabet.length > 0 && (alternate ? Boolean(word) : goals.length > 0)

  function discover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (liveRequest.current !== null || !canDiscover) return
    const config: DiscoveryConfig = {
      alphabet,
      goals,
      protect,
      throughout,
      start,
      protectedSlots: piece ? [piece] : [],
      targetWord: alternate ? word : null,
      maxDepth: Number(bounds.maxDepth),
      maxMoves: Number(bounds.maxMoves),
      maxNodes: Number(bounds.maxNodes),
      deadlineMs: Number(bounds.deadlineMs),
      maxResults: Number(bounds.maxResults),
    }
    setDiscovery(null)
    run({ id: nextId.current++, kind: 'discovery', config })
  }

  function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (liveRequest.current !== null || !word) return
    setBenchmark(null)
    run({
      id: nextId.current++,
      kind: 'benchmark',
      environment: environment(),
      config: {
        seed: Number(seed),
        count: Number(count),
        word,
        moveBudget: Number(moveBudget),
        deadlineMs: 15_000,
      },
    })
  }

  return (
    <>
      <section className="panel lab-stage" aria-labelledby="discovery-title">
        <header className="lab-stack">
          <h3 id="discovery-title" ref={discoveryHeading} tabIndex={-1}>
            Discover alternatives
          </h3>
          <p className="muted">
            Search for new effects from the starting cube, or find other words
            with the exact same effect as the inspected word.
          </p>
        </header>
        <form className="lab-stack" onSubmit={discover}>
          <p className="lab-context">
            {alternate ? (
              <>
                <strong>Match exact effect</strong> ·{' '}
                {word ? <code>{word}</code> : 'Enter a valid word to match.'}
              </>
            ) : (
              <>
                <strong>End goals</strong> ·{' '}
                {goals.map((goal) => LAB_GOALS[goal]).join(' + ') ||
                  'Select at least one goal.'}
              </>
            )}
          </p>
          {alphabet.length === 0 && (
            <p className="muted">Select at least one allowed outer face.</p>
          )}
          <details
            className="lab-block"
            onInvalid={(event) => {
              event.currentTarget.open = true
            }}
          >
            <summary>Search options</summary>
            <fieldset
              className="lab-stack"
              aria-label="Discovery search options"
              disabled={request !== null}
            >
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={alternate}
                  onChange={(event) =>
                    setAlternate(event.currentTarget.checked)
                  }
                />
                Find alternate words with the inspected effect
              </label>
              <p>
                <strong>Allowed outer faces</strong>
              </p>
              <div
                className="lab-inline"
                aria-label="Allowed outer faces"
                role="group"
              >
                {FACES.map((face) => (
                  <label key={face} className="check-label">
                    <input
                      type="checkbox"
                      checked={alphabet.includes(face)}
                      onChange={(event) =>
                        setAlphabet(
                          event.currentTarget.checked
                            ? [...alphabet, face]
                            : alphabet.filter((option) => option !== face),
                        )
                      }
                    />
                    {face}
                  </label>
                ))}
              </div>
              <div className="lab-fields lab-field-row">
                {limits.map(({ key, label }) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min="1"
                      max={DISCOVERY_CAPS[key]}
                      step="1"
                      required
                      value={bounds[key]}
                      onChange={(event) =>
                        setBounds({
                          ...bounds,
                          [key]: event.currentTarget.value,
                        })
                      }
                    />
                  </label>
                ))}
              </div>
              <p className="muted">
                Each plain outer turn adds one depth level and one expanded
                turn. The smaller bound limits expansion.
              </p>
              <p>
                <strong>Joint end goals</strong>
              </p>
              <div
                className="lab-inline"
                aria-label="Joint end goals"
                role="group"
              >
                {goalNames.map((goal) => (
                  <label key={goal} className="check-label">
                    <input
                      type="checkbox"
                      checked={goals.includes(goal)}
                      onChange={(event) =>
                        setGoals(
                          event.currentTarget.checked
                            ? [...goals, goal]
                            : goals.filter((value) => value !== goal),
                        )
                      }
                    />
                    {LAB_GOALS[goal]}
                  </label>
                ))}
              </div>
              <div className="lab-fields">
                <label>
                  Protect a goal
                  <select
                    value={protect ?? ''}
                    onChange={(event) =>
                      setProtect(
                        (event.currentTarget.value || null) as MacroGoal | null,
                      )
                    }
                  >
                    <option value="">None</option>
                    {goalNames.map((goal) => (
                      <option key={goal} value={goal}>
                        {LAB_GOALS[goal]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Protect an oriented slot
                  <select
                    value={piece}
                    onChange={(event) => setPiece(event.currentTarget.value)}
                  >
                    <option value="">None</option>
                    {pieceNames.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={throughout}
                  onChange={(event) =>
                    setThroughout(event.currentTarget.checked)
                  }
                />
                Check protection after every turn
              </label>
            </fieldset>
          </details>
          <div className="lab-job-actions">
            <div className="button-row">
              <button
                ref={discoverySubmit}
                type="submit"
                disabled={!canDiscover}
                aria-disabled={request !== null || undefined}
              >
                {request?.kind === 'discovery'
                  ? 'Discovering…'
                  : 'Run discovery'}
              </button>
              {request?.kind === 'discovery' && (
                <button ref={cancelButton} type="button" onClick={cancel}>
                  Cancel discovery
                </button>
              )}
            </div>
            <p className="lab-job-status" role="status">
              {notice?.kind === 'discovery' && notice.label}
            </p>
          </div>
        </form>
        {discovery && (
          <section
            className="lab-result-panel lab-stack"
            aria-labelledby="discovery-results-title"
          >
            <h4 id="discovery-results-title">Discovery results</h4>
            <p>
              <strong>
                {discovery.result.options.length} verified{' '}
                {discovery.config.targetWord ? 'alternate words' : 'effects'}
              </strong>{' '}
              · {discovery.result.visited} words checked ·{' '}
              {metric.format(discovery.result.elapsedMs)} ms
            </p>
            {(notice?.kind !== 'discovery' ||
              discovery.result.message !== notice.label) && (
              <p className="muted">{discovery.result.message}</p>
            )}
            <p className="muted">
              Run alphabet {discovery.config.alphabet.join(' ')} · depth{' '}
              {discovery.config.maxDepth} · expanded turns{' '}
              {discovery.config.maxMoves} · word budget{' '}
              {discovery.config.maxNodes} · result cap{' '}
              {discovery.config.maxResults}
            </p>
            {discovery.result.options.length > 0 && (
              <ul className="lab-results">
                {discovery.result.options.map((option) => (
                  <li key={option.word}>
                    <code>{option.word}</code>
                    <button
                      type="button"
                      onClick={() =>
                        onInspect(option.word, discovery.config.start)
                      }
                    >
                      Inspect {option.word}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </section>
      <section className="panel lab-stage" aria-labelledby="benchmark-title">
        <header className="lab-stack">
          <h3 id="benchmark-title" ref={benchmarkHeading} tabIndex={-1}>
            Benchmark a macro
          </h3>
          <p className="muted">
            Compare conventional solving with the inspected macro followed by
            the same solver. Both routes use the same held-out scrambles.
          </p>
        </header>
        <form className="lab-stack" onSubmit={compare}>
          <fieldset
            className="lab-stack"
            aria-label="Benchmark options"
            disabled={request !== null}
          >
            <p className="lab-context">
              <strong>Macro prefix</strong> ·{' '}
              {word ? <code>{word}</code> : 'Enter a valid word to benchmark.'}
            </p>
            <div className="lab-fields lab-field-row">
              <label>
                Corpus seed
                <input
                  type="number"
                  min="0"
                  max="4294967295"
                  step="1"
                  required
                  value={seed}
                  onChange={(event) => setSeed(event.currentTarget.value)}
                />
              </label>
              <label>
                Held-out cases
                <input
                  type="number"
                  min="1"
                  max="24"
                  step="1"
                  required
                  value={count}
                  onChange={(event) => setCount(event.currentTarget.value)}
                />
              </label>
              <label>
                Target HTM budget
                <input
                  type="number"
                  min="1"
                  max="86"
                  step="1"
                  required
                  value={moveBudget}
                  onChange={(event) => setMoveBudget(event.currentTarget.value)}
                />
              </label>
            </div>
          </fieldset>
          <div className="lab-job-actions">
            <div className="button-row">
              <button
                ref={benchmarkSubmit}
                className="primary"
                type="submit"
                disabled={!word}
                aria-disabled={request !== null || undefined}
              >
                {request?.kind === 'benchmark'
                  ? 'Benchmarking…'
                  : 'Run benchmark'}
              </button>
              {request?.kind === 'benchmark' && (
                <button ref={cancelButton} type="button" onClick={cancel}>
                  Cancel benchmark
                </button>
              )}
            </div>
            <p className="lab-job-status" role="status">
              {notice?.kind === 'benchmark' && notice.label}
            </p>
          </div>
        </form>
        {benchmark && (
          <section
            className="lab-result-panel lab-stack"
            aria-labelledby="benchmark-results-title"
          >
            <h4 id="benchmark-results-title">Benchmark results</h4>
            <BenchmarkResults
              report={benchmark}
              notice={
                request?.kind === 'benchmark'
                  ? (notice?.label ?? '')
                  : benchmarkNotice
              }
            />
          </section>
        )}
      </section>
    </>
  )
}
