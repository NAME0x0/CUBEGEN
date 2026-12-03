import { version as appVersion } from '../../../package.json'
import {
  applyAlgorithm,
  applyMove,
  serializeCube,
  solvedCube,
  validateFacelets,
  type Cube,
} from '../../core/cube'
import { formatAlgorithm, parseAlgorithm, type Move } from '../../core/notation'
import { seededScramble } from '../../core/scramble'
import { solveFacelets } from '../solver/adapter'
import {
  MAX_SOLVE_DEPTH,
  SOLVED_FACELETS,
  SOLVER_NAME,
  verifySolution,
} from '../solver/verified'
import { MACRO_GOALS, goalStatus } from './effects'

export const BENCHMARK_LIMITS = {
  maxCases: 24,
  probeCases: 4,
  maxPrefixHTM: 64,
  maxWordLength: 512,
  maxMoveBudget: 64 + MAX_SOLVE_DEPTH,
  minDeadlineMs: 1,
  maxDeadlineMs: 120_000,
} as const

const SCRAMBLE_LENGTH = 25
const PROBE_OFFSET = 0x80000000

export type BenchmarkConfig = Readonly<{
  seed: number
  count: number
  word: string
  moveBudget: number
  deadlineMs: number
}>

export type BenchmarkEnvironment = Readonly<{
  userAgent: string
  hardwareConcurrency?: number
  deviceMemoryGiB?: number
}>

type Goals = ReturnType<typeof goalStatus>

export type BenchmarkAttempt = Readonly<{
  status: 'pending' | 'verified' | 'failed' | 'excluded'
  reason?: string
  algorithm?: string
  htm?: number
  qtm?: number
  cost?: number
  rotations?: number
  overBudget?: boolean
  warmMs?: number
  solverMs?: number
  checkpointHtm?: number
  checkpoint?: Goals
  end?: Goals
}>

export type BenchmarkProbeRow = Readonly<{
  seed: number
  scramble: string
  facelets: string
  initial: Goals
  conventional: BenchmarkAttempt
}>

export type BenchmarkRow = BenchmarkProbeRow &
  Readonly<{ macro: BenchmarkAttempt }>

type Distribution = Readonly<{
  n: number
  p50: number | null
  p95: number | null
  variance: number | null
}>

type GoalCounts = Readonly<{
  n: number
  hits: Readonly<Partial<Record<keyof Goals, number>>>
}>

export type BenchmarkSummary = Readonly<{
  scheduled: number
  pending: number
  verified: number
  failed: number
  excluded: number
  overBudget: number
  withinBudget: number
  ruleCount: number
  warmMs: Distribution
  solverMs: Distribution
  htm: Distribution
  qtm: Distribution
  cost: Distribution
  rotations: Distribution
  goals: Readonly<{
    initial: GoalCounts
    checkpoint: GoalCounts
    end: GoalCounts
  }>
}>

type MatchedSummary = Readonly<{
  scheduledPairs: number
  decidedPairs: number
  verifiedPairs: number
  bothWithinBudget: number
  conventionalOnlyWithinBudget: number
  macroOnlyWithinBudget: number
  neitherWithinBudget: number
  htmDelta: Distribution
}>

const method = {
  solver: `${SOLVER_NAME} upright two-phase full solve`,
  engine: 'CUBEGEN exact cubie engine, canonical URFDLB (Phase 5)',
  engineVersion: 'cubegen-cubie-v1',
  appVersion,
  scrambleLength: SCRAMBLE_LENGTH,
  solverDepth: MAX_SOLVE_DEPTH,
  cost: 'One per outer face turn token, including half turns. Whole-cube rotations are zero in the canonical frame.',
  sample:
    'Seeded legal move words. Probe seeds start at seed + 2³¹ and held-out seeds at seed, with unsigned 32-bit wrap. Up to two verified probe cases are ranked by highest baseline HTM, then probe order. Each held-out case schedules both methods. Branch order alternates by case. The conventional checkpoint follows as many turns as the macro prefix, or the full solution if shorter. Quantiles use nearest rank and variance is population variance. Warm strategy time includes exact replay and excludes solver table initialization. These are empirical sample measurements.',
  nodes: 'Expanded-node counts are unavailable from the solver adapter.',
  memory: 'Per-attempt peak memory is unavailable.',
} as const

export type BenchmarkReport = Readonly<{
  phase: 'running' | 'complete' | 'deadline'
  config: BenchmarkConfig
  environment: BenchmarkEnvironment
  method: typeof method
  timing: Readonly<{
    setupMs: number
    initMs: number | null
    elapsedMs: number
  }>
  rows: readonly BenchmarkRow[]
  probe: Readonly<{
    rows: readonly BenchmarkProbeRow[]
    conventional: BenchmarkSummary
    highCostSeeds: readonly number[]
  }>
  conventional: BenchmarkSummary
  macro: BenchmarkSummary
  matched: MatchedSummary
}>

const pending: BenchmarkAttempt = { status: 'pending' }

function integerInRange(
  value: number,
  min: number,
  max: number,
  label: string,
) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${label} must be an integer from ${min} to ${max}.`)
  }
}

function distribution(samples: readonly (number | undefined)[]): Distribution {
  const values = samples
    .filter((value) => value !== undefined)
    .sort((a, b) => a - b)
  const n = values.length
  if (!n) return { n, p50: null, p95: null, variance: null }
  const mean = values.reduce((sum, value) => sum + value, 0) / n
  return {
    n,
    p50: values[Math.ceil(n * 0.5) - 1]!,
    p95: values[Math.ceil(n * 0.95) - 1]!,
    variance: values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / n,
  }
}

function goalCounts(samples: readonly (Goals | undefined)[]): GoalCounts {
  const hits: Partial<Record<keyof Goals, number>> = {}
  let n = 0
  for (const sample of samples) {
    if (!sample) continue
    n++
    for (const goal of MACRO_GOALS) {
      hits[goal] = (hits[goal] ?? 0) + Number(sample[goal])
    }
  }
  return { n, hits }
}

function summarize(
  rows: readonly BenchmarkProbeRow[],
  attempts: readonly BenchmarkAttempt[],
  ruleCount: number,
): BenchmarkSummary {
  const verified = attempts.filter(({ status }) => status === 'verified')
  const overBudget = verified.filter((attempt) => attempt.overBudget).length
  return {
    scheduled: attempts.length,
    pending: attempts.filter(({ status }) => status === 'pending').length,
    verified: verified.length,
    failed: attempts.filter(({ status }) => status === 'failed').length,
    excluded: attempts.filter(({ status }) => status === 'excluded').length,
    overBudget,
    withinBudget: verified.length - overBudget,
    ruleCount,
    warmMs: distribution(attempts.map((attempt) => attempt.warmMs)),
    solverMs: distribution(attempts.map((attempt) => attempt.solverMs)),
    htm: distribution(verified.map((attempt) => attempt.htm)),
    qtm: distribution(verified.map((attempt) => attempt.qtm)),
    cost: distribution(verified.map((attempt) => attempt.cost)),
    rotations: distribution(verified.map((attempt) => attempt.rotations)),
    goals: {
      initial: goalCounts(rows.map((row) => row.initial)),
      checkpoint: goalCounts(attempts.map((attempt) => attempt.checkpoint)),
      end: goalCounts(attempts.map((attempt) => attempt.end)),
    },
  }
}

function summarizeMatched(rows: readonly BenchmarkRow[]): MatchedSummary {
  let decidedPairs = 0
  let bothWithinBudget = 0
  let conventionalOnlyWithinBudget = 0
  let macroOnlyWithinBudget = 0
  let neitherWithinBudget = 0
  const deltas: number[] = []
  for (const { conventional, macro } of rows) {
    const pair = [conventional, macro]
    if (
      pair.some(({ status }) => status === 'pending' || status === 'excluded')
    )
      continue
    decidedPairs++
    const [baselineHit, macroHit] = pair.map(
      (attempt) => attempt.status === 'verified' && !attempt.overBudget,
    )
    if (baselineHit && macroHit) bothWithinBudget++
    else if (baselineHit) conventionalOnlyWithinBudget++
    else if (macroHit) macroOnlyWithinBudget++
    else neitherWithinBudget++
    if (conventional.htm !== undefined && macro.htm !== undefined)
      deltas.push(macro.htm - conventional.htm)
  }
  return {
    scheduledPairs: rows.length,
    decidedPairs,
    verifiedPairs: deltas.length,
    bothWithinBudget,
    conventionalOnlyWithinBudget,
    macroOnlyWithinBudget,
    neitherWithinBudget,
    htmDelta: distribution(deltas),
  }
}

function makeRow(seed: number): BenchmarkProbeRow {
  const moves = seededScramble(seed, SCRAMBLE_LENGTH)
  const cube = applyAlgorithm(solvedCube(), moves)
  const facelets = serializeCube(cube)
  const validation = validateFacelets(facelets)
  if (validation.kind !== 'valid')
    throw new Error('Seeded scramble failed legal validation.')
  return {
    seed,
    scramble: formatAlgorithm(moves),
    facelets,
    initial: goalStatus(validation.cube),
    conventional: pending,
  }
}

export function runBenchmark(
  config: BenchmarkConfig,
  environment: BenchmarkEnvironment,
  progress?: (report: BenchmarkReport, message: string) => void,
  now: () => number = () => performance.now(),
  solver: typeof solveFacelets = solveFacelets,
): BenchmarkReport {
  const started = now()
  integerInRange(config.seed, 0, 0xffffffff, 'Seed')
  integerInRange(
    config.count,
    1,
    BENCHMARK_LIMITS.maxCases,
    'Held-out case count',
  )
  integerInRange(
    config.moveBudget,
    0,
    BENCHMARK_LIMITS.maxMoveBudget,
    'HTM budget',
  )
  integerInRange(
    config.deadlineMs,
    BENCHMARK_LIMITS.minDeadlineMs,
    BENCHMARK_LIMITS.maxDeadlineMs,
    'Deadline in milliseconds',
  )
  if (config.word.length > BENCHMARK_LIMITS.maxWordLength)
    throw new Error('The macro word exceeds the text limit.')
  const prefix = parseAlgorithm(config.word)
  integerInRange(
    prefix.length,
    1,
    BENCHMARK_LIMITS.maxPrefixHTM,
    'Macro word length in HTM',
  )
  const rows = Array.from({ length: config.count }, (_, i): BenchmarkRow => ({
    ...makeRow((config.seed + i) >>> 0),
    macro: pending,
  }))
  const probe = Array.from({ length: BENCHMARK_LIMITS.probeCases }, (_, i) =>
    makeRow((config.seed + PROBE_OFFSET + i) >>> 0),
  )
  const deadline = started + config.deadlineMs
  const setupMs = now() - started
  let initMs: number | null = null

  function snapshot(phase: BenchmarkReport['phase']): BenchmarkReport {
    const elapsedMs = now() - started
    return {
      phase,
      config: { ...config },
      environment: { ...environment },
      method,
      timing: { setupMs, initMs, elapsedMs },
      rows: [...rows],
      probe: {
        rows: [...probe],
        conventional: summarize(
          probe,
          probe.map((row) => row.conventional),
          0,
        ),
        highCostSeeds: probe
          .filter((row) => row.conventional.status === 'verified')
          .sort((a, b) => b.conventional.htm! - a.conventional.htm!)
          .slice(0, 2)
          .map((row) => row.seed),
      },
      conventional: summarize(
        rows,
        rows.map((row) => row.conventional),
        0,
      ),
      macro: summarize(
        rows,
        rows.map((row) => row.macro),
        1,
      ),
      matched: summarizeMatched(rows),
    }
  }

  function publish(message: string) {
    progress?.(snapshot('running'), message)
  }

  function runAttempt(
    row: BenchmarkProbeRow,
    moves: readonly Move[],
    label: string,
  ): BenchmarkAttempt {
    const began = now()
    let coldStart: number | undefined
    let coldMs = 0
    let solverMs: number | undefined
    let checkpoint: Goals | undefined
    let checkpointHtm: number | undefined
    let result: BenchmarkAttempt

    try {
      const original = validateFacelets(row.facelets)
      if (original.kind !== 'valid') throw new Error('Illegal benchmark input.')
      const afterPrefix = applyAlgorithm(original.cube, moves)
      const solverInput = serializeCube(afterPrefix)
      if (moves.length) {
        if (validateFacelets(solverInput).kind !== 'valid')
          throw new Error('Illegal macro checkpoint.')
        checkpoint = goalStatus(afterPrefix)
        checkpointHtm = moves.length
      }
      const answer = solver(solverInput, (status) => {
        if (status === 'initializing') {
          publish(`${label} · initializing solver tables`)
          coldStart = now()
        } else if (coldStart !== undefined) {
          coldMs = now() - coldStart
          initMs = coldMs
          coldStart = undefined
          publish(`${label} · solver tables initialized`)
        }
      })
      if (answer.status !== 'completed') throw new Error(answer.message)
      solverMs = answer.solveMs
      if (answer.initMs > 0) {
        coldMs = answer.initMs
        initMs = coldMs
      }
      const suffix = verifySolution(solverInput, answer.algorithm)
      const combined = [...moves, ...suffix.moves]
      let replay: Cube = original.cube
      checkpointHtm ??= Math.min(prefix.length, combined.length)
      if (checkpointHtm === 0) checkpoint = goalStatus(replay)
      for (const [index, move] of combined.entries()) {
        replay = applyMove(replay, move)
        if (index + 1 === checkpointHtm) {
          if (moves.length && serializeCube(replay) !== solverInput) {
            throw new Error(
              'Independent replay diverged at the macro checkpoint.',
            )
          }
          checkpoint = goalStatus(replay)
        }
      }
      if (serializeCube(replay) !== SOLVED_FACELETS)
        throw new Error('The strategy failed independent replay.')

      const htm = combined.length
      result = {
        status: 'verified',
        algorithm: formatAlgorithm(combined),
        htm,
        qtm: combined.reduce(
          (total, move) => total + (move.amount === 2 ? 2 : 1),
          0,
        ),
        cost: htm,
        rotations: 0,
        overBudget: htm > config.moveBudget,
        end: goalStatus(replay),
      }
    } catch (cause) {
      result = {
        status: 'failed',
        reason: cause instanceof Error ? cause.message : 'The strategy failed.',
      }
    }

    const finished = now()
    if (finished >= deadline)
      return {
        status: 'excluded',
        reason: 'The strategy reached the wall-clock deadline.',
      }
    return {
      ...result,
      ...(checkpoint === undefined ? {} : { checkpoint }),
      ...(checkpointHtm === undefined ? {} : { checkpointHtm }),
      ...(solverMs === undefined ? {} : { solverMs }),
      ...(coldStart === undefined
        ? { warmMs: Math.max(0, finished - began - coldMs) }
        : {}),
    }
  }

  publish('Seeded probe and held-out cases scheduled')
  for (const [index, row] of probe.entries()) {
    if (now() >= deadline) return snapshot('deadline')
    const label = `Probe ${index + 1}/${probe.length}`
    probe[index] = { ...row, conventional: runAttempt(row, [], label) }
    publish(`${label} processed`)
  }
  for (const [index, row] of rows.entries()) {
    const branches =
      index % 2 === 0
        ? (['conventional', 'macro'] as const)
        : (['macro', 'conventional'] as const)
    for (const branch of branches) {
      if (now() >= deadline) return snapshot('deadline')
      const label = `Held-out ${index + 1}/${rows.length} ${branch}`
      rows[index] = {
        ...rows[index]!,
        [branch]: runAttempt(row, branch === 'macro' ? prefix : [], label),
      }
      publish(`${label} processed`)
    }
  }

  return snapshot(now() >= deadline ? 'deadline' : 'complete')
}
