import { describe, expect, it } from 'vitest'
import { referenceClockwise } from '../../../tests/fixtures/outer-turns'
import { validateFacelets } from '../../core/cube'
import { parseAlgorithm } from '../../core/notation'
import { solveFacelets } from '../solver/adapter'
import { SOLVED_FACELETS } from '../solver/verified'
import { runBenchmark, type BenchmarkReport } from './benchmark'
import { goalStatus } from './effects'

const config = {
  seed: 42,
  count: 1,
  word: "R2 U F'",
  moveBudget: 22,
  deadlineMs: 60_000,
}
const environment = { userAgent: 'Vitest', hardwareConcurrency: 1 }

function referenceReplay(facelets: string, algorithm: string): string {
  for (const { face, amount } of parseAlgorithm(algorithm)) {
    for (let turn = 0; turn < amount; turn++) {
      facelets = referenceClockwise[face]
        .map((source) => facelets[source])
        .join('')
    }
  }
  return facelets
}

describe('matched Cube.js benchmark', () => {
  it('feeds the matched original and the exact macro position to the full solver, then reports independently replayable full words', () => {
    const word = `${config.word}${' D'.repeat(24)}`
    const inputs: string[] = []
    const updates: BenchmarkReport[] = []
    const report = runBenchmark(
      { ...config, word },
      environment,
      (update) => updates.push(update),
      undefined,
      (facelets, progress) => {
        inputs.push(facelets)
        return solveFacelets(facelets, progress)
      },
    )
    const row = report.rows[0]!
    const [baselineInput, macroInput] = inputs.slice(-2)
    expect(report.phase).toBe('complete')
    expect(report.environment).toEqual(environment)
    expect(updates[0]?.rows[0]).toMatchObject({
      conventional: { status: 'pending' },
      macro: { status: 'pending' },
    })
    expect(report.probe.rows.map(({ seed }) => seed)).toEqual([
      0x8000002a, 0x8000002b, 0x8000002c, 0x8000002d,
    ])
    expect(row.seed).toBe(42)
    expect(referenceReplay(SOLVED_FACELETS, row.scramble)).toBe(row.facelets)
    expect(baselineInput).toBe(row.facelets)
    expect(macroInput).toBe(referenceReplay(row.facelets, word))
    expect(row.macro.algorithm?.startsWith(`${word} `)).toBe(true)
    const macroCube = validateFacelets(macroInput!)
    if (macroCube.kind !== 'valid')
      expect.fail('The macro checkpoint must be legal')
    expect(row.macro.checkpoint).toEqual(goalStatus(macroCube.cube))
    for (const attempt of [row.conventional, row.macro]) {
      expect(attempt.status).toBe('verified')
      expect(referenceReplay(row.facelets, attempt.algorithm!)).toBe(
        SOLVED_FACELETS,
      )
      const moves = parseAlgorithm(attempt.algorithm!)
      expect(attempt.htm).toBe(moves.length)
      expect(attempt.qtm).toBe(
        moves.filter(({ amount }) => amount === 2).length + moves.length,
      )
      expect(attempt.cost).toBe(attempt.htm)
      expect(attempt.rotations).toBe(0)
      expect(attempt.end).toMatchObject({
        'white-cross': true,
        'white-layer': true,
        solved: true,
      })
    }
    expect(report.macro).toMatchObject({
      scheduled: 1,
      verified: 1,
      overBudget: 1,
      ruleCount: 1,
    })
    expect(report.macro.htm).toMatchObject({
      n: 1,
      p50: row.macro.htm,
      p95: row.macro.htm,
      variance: 0,
    })
    expect(report.macro.goals.checkpoint.n).toBe(1)
    expect(report.matched).toMatchObject({
      scheduledPairs: 1,
      decidedPairs: 1,
      verifiedPairs: 1,
      conventionalOnlyWithinBudget: 1,
      htmDelta: { n: 1, p50: row.macro.htm! - row.conventional.htm! },
    })
    expect(report.probe.highCostSeeds).toEqual(
      [...report.probe.rows]
        .filter(({ conventional }) => conventional.status === 'verified')
        .sort((a, b) => b.conventional.htm! - a.conventional.htm!)
        .slice(0, 2)
        .map(({ seed }) => seed),
    )
  }, 60_000)

  it('retains an invalid solver answer, a deadline exclusion and untouched scheduled attempts', () => {
    let time = 0
    let solves = 0
    const report = runBenchmark(
      { ...config, seed: 0xffffffff, count: 2, deadlineMs: 100 },
      environment,
      undefined,
      () => time,
      () => {
        if (++solves === 6) time = 100
        return { status: 'completed', algorithm: 'Rw', initMs: 0, solveMs: 0 }
      },
    )
    expect(report.phase).toBe('deadline')
    expect(report.rows.map(({ seed }) => seed)).toEqual([0xffffffff, 0])
    expect(report.rows[0]?.conventional.reason).toMatch(/Unsupported move/)
    expect(report.conventional).toMatchObject({
      scheduled: 2,
      pending: 1,
      failed: 1,
      verified: 0,
    })
    expect(report.macro).toMatchObject({
      scheduled: 2,
      pending: 1,
      failed: 0,
      excluded: 1,
    })
    expect(report.macro.htm.n).toBe(0)
    expect(report.probe.conventional).toMatchObject({ scheduled: 4, failed: 4 })
    expect(report.matched).toMatchObject({ scheduledPairs: 2, decidedPairs: 0 })
  })

  it('validates limits and rejects non-outer notation before dispatching any solve', () => {
    expect(() => runBenchmark({ ...config, count: 25 }, environment)).toThrow(
      /case count/i,
    )
    expect(() => runBenchmark({ ...config, word: 'x' }, environment)).toThrow(
      /Unsupported move/,
    )
    expect(() => runBenchmark({ ...config, word: '' }, environment)).toThrow(
      /Macro word length/,
    )
  })
})
