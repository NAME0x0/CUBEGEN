import { describe, expect, it } from 'vitest'
import { referenceClockwise } from '../../../tests/fixtures/outer-turns'
import type { DraftFacelet } from '../../core/cube'
import { faceletIndex } from '../../core/geometry'
import { defaultObservations } from '../../core/inference/observations'
import { formatAlgorithm } from '../../core/notation'
import { DEFAULT_PLANNING_CONFIG, proofInput } from './predicates'
import { defaultPreferences, rankCertified } from './preferences'
import { runPlanning } from './search'
import {
  PLANNING_CANDIDATE_LIMIT,
  type PlanningRequest,
  type ProofInput,
} from './types'
import { prepareVerifier } from './verifier'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'
const blank = defaultObservations()
const at = (index: number) => ({
  ...DEFAULT_PLANNING_CONFIG,
  goal: 'sticker' as const,
  stickerIndex: index,
})
const ask = (
  input: ProofInput,
  mode: PlanningRequest['mode'] = 'search',
  word = '',
) =>
  ({ id: 1, input, mode, knownAlgorithms: '', word }) satisfies PlanningRequest

describe('bounded belief planning', () => {
  it('finds only verified words and reorders them with a preference that leaves proof untouched', () => {
    const stickers = [...blank.stickers]
    stickers[0] = 'U'
    stickers[2] = 'B'
    stickers[8] = 'U'
    const observations = { ...blank, stickers }
    const outcome = runPlanning(ask(proofInput('4.2', observations, at(2))))
    expect(outcome.kind).toBe('complete')
    expect(outcome.tested).toBe(PLANNING_CANDIDATE_LIMIT)
    const words = outcome.certificates.map(({ sequence }) =>
      formatAlgorithm(sequence),
    )
    expect(words).toEqual(expect.arrayContaining(['U', "U'"]))
    const source = structuredClone(outcome.certificates)
    const preferred = rankCertified(outcome.certificates, {
      ...defaultPreferences(),
      knownAlgorithms: "U'",
    })
    expect(formatAlgorithm(preferred[0]!.certificate.sequence)).toBe("U'")
    expect(outcome.certificates).toEqual(source)
    for (const certificate of outcome.certificates) {
      expect(certificate.input.revision).toBe('4.2')
      expect(certificate.input.observations).toEqual(observations)
      expect(
        certificate.cases.every(
          ({ compatible, goalAfter }) =>
            compatible > 0n && compatible === goalAfter,
        ),
      ).toBe(true)
    }
  })

  it('reports an already-held goal, bounded failure, and unknown interruption distinctly', () => {
    const noClues = proofInput('0.0', blank, at(2))
    const noPlan = runPlanning(ask(noClues))
    expect(noPlan).toMatchObject({
      kind: 'no-plan',
      tested: PLANNING_CANDIDATE_LIMIT,
      certificates: [],
    })
    expect(noPlan.exploration.length).toBeGreaterThan(0)
    const already = runPlanning(
      ask(
        proofInput(
          '1.0',
          { ...blank, whiteLayer: true },
          {
            ...DEFAULT_PLANNING_CONFIG,
            goal: 'white-layer',
          },
        ),
      ),
    )
    expect(already).toMatchObject({
      kind: 'already',
      tested: 0,
      certificates: [],
    })
    const alreadyWithoutProtection = proofInput(
      '1.1',
      { ...blank, whiteFace: true },
      {
        ...DEFAULT_PLANNING_CONFIG,
        goal: 'white-face',
        protect: 'white-layer',
      },
    )
    expect(runPlanning(ask(alreadyWithoutProtection))).toMatchObject({
      kind: 'no-plan',
      tested: 0,
      certificates: [],
      message: expect.stringMatching(/fails at step 0/),
    })
    expect(
      runPlanning(ask(noClues), undefined, { ms: 0, work: 0 }, () => 0),
    ).toMatchObject({
      kind: 'unknown',
      certificates: [],
      exploration: [],
      message: expect.stringMatching(/deadline/),
    })
    expect(runPlanning(ask(noClues, 'verify', 'M'))).toMatchObject({
      kind: 'unknown',
      certificates: [],
    })
    expect(
      runPlanning(ask({ ...noClues, frame: 'physical' }, 'verify', 'R')),
    ).toMatchObject({
      kind: 'unknown',
      message: expect.stringMatching(/held front face/),
      certificates: [],
    })
  })

  it('rejects a word that succeeds on two distinct samples from a larger compatible belief', () => {
    const slots = [
      [32, 16],
      [28, 25],
      [34, 52],
    ] as const // DR, DF, DB
    const evenPermutations = [
      [0, 1, 2],
      [1, 2, 0],
      [2, 0, 1],
    ] as const
    const evenFlips = [
      [0, 0, 0],
      [1, 1, 0],
      [1, 0, 1],
      [0, 1, 1],
    ] as const
    const completions = evenPermutations.flatMap((permutation) =>
      evenFlips.map((flips) => {
        const state = [...home] as DraftFacelet[]
        slots.forEach((positions, i) =>
          positions.forEach((position, offset) => {
            const source = slots[permutation[i]!]![(offset + flips[i]!) % 2]!
            state[position] = home[source] as DraftFacelet
          }),
        )
        return state
      }),
    )
    expect(new Set(completions.map((state) => state.join(''))).size).toBe(12)
    const goal = faceletIndex('B', 8)
    const favourable = completions.filter(
      (state) => state[referenceClockwise.D[goal]!] === 'R',
    )
    expect(favourable).toHaveLength(2)
    const config = { ...at(goal), stickerColor: 'R' as const }
    for (const [i, stickers] of favourable.entries()) {
      const singleton = runPlanning(
        ask(
          proofInput(String(i), { ...blank, stickers }, config),
          'verify',
          'D',
        ),
      )
      expect(singleton.kind).toBe('complete')
    }
    const partial = [...home] as DraftFacelet[]
    for (const position of slots.flat()) partial[position] = '?'
    const belief = proofInput('all', { ...blank, stickers: partial }, config)
    expect(runPlanning(ask(belief, 'verify', 'D'))).toMatchObject({
      kind: 'no-plan',
      certificates: [],
    })
    expect(
      prepareVerifier({ ...belief, goal: { ...belief.goal, stickers: [] } })
        .kind,
    ).toBe('unsupported')
  })
})
