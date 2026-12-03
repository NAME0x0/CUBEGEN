import { describe, expect, it } from 'vitest'
import {
  referenceClockwise,
  referenceNoncommuting,
} from '../../../tests/fixtures/outer-turns'
import { UNKNOWN, validateFacelets, type DraftFacelet } from '../../core/cube'
import { faceletIndex } from '../../core/geometry'
import { analyzeDomains } from '../../core/inference/exact'
import {
  buildHypotheses,
  defaultObservations,
} from '../../core/inference/observations'
import {
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Face,
} from '../../core/notation'
import type { Predicate, ProofInput, WordProof } from './types'
import { PROOF_VERSION, prepareVerifier } from './verifier'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'

function sticker(face: Face, number: number, color: Face): Predicate {
  const id = `${face}${number}-${color}`
  return {
    id,
    label: id,
    stickers: [{ index: faceletIndex(face, number), color }],
  }
}

function wholeCube(state: string): Predicate {
  return {
    id: 'whole-cube',
    label: 'Whole cube',
    stickers: ([...state] as Face[]).map((color, index) => ({ index, color })),
  }
}

function request(state: string, goal: Predicate): ProofInput {
  return {
    revision: 'test-revision',
    observations: {
      ...defaultObservations(),
      stickers: [...state] as DraftFacelet[],
    },
    goal,
    protected: [],
    protectEveryStep: false,
    frame: 'canonical',
  }
}

function ready(input: ProofInput, check?: () => void) {
  const verifier = prepareVerifier(input, check)
  if (verifier.kind !== 'ready') throw new Error(verifier.reason)
  return verifier
}

function certificate(proof: WordProof) {
  if (proof.kind !== 'certified') throw new Error(proof.reason)
  return proof.certificate
}

describe('exact planning verifier', () => {
  it('reads a noncommuting sequence left to right', () => {
    // In R U, U3 takes old U1 after R leaves U1 untouched. In U R,
    // U3 takes F3 after U has replaced it with old R3.
    const { before, afterRU, afterUR } = referenceNoncommuting
    expect([before[0], afterRU[2], afterUR[2]]).toEqual(['B', 'B', 'R'])
    const input = request(before, sticker('U', 3, 'B'))
    const verifier = ready(input)
    const word = parseAlgorithm('R U')
    expect(verifier.goalAlreadySatisfied).toBe(false)
    expect(certificate(verifier.verify(word))).toEqual({
      version: PROOF_VERSION,
      method: 'exact-domain-count',
      result: 'certified',
      input,
      sequence: word,
      cases: [
        {
          id: 'canonical',
          label: 'Canonical orientation',
          compatible: 1n,
          goalBefore: 0n,
          goalAfter: 1n,
          canonicalWord: word,
          protections: [],
        },
      ],
    })
    expect(verifier.verify(parseAlgorithm('U R')).kind).toBe('rejected')
  })

  it('includes step zero and the end, and checks all protections at intermediate prefixes', () => {
    const center = sticker('U', 5, 'U')
    const corner = sticker('U', 3, 'U')
    const input = {
      ...request(home, wholeCube(home)),
      protected: [center, corner],
    }
    const word = parseAlgorithm("R R'")
    expect(
      certificate(ready(input).verify(word)).cases[0]?.protections,
    ).toEqual(
      [center, corner].map(({ id }) => ({
        id,
        checks: [
          { step: 0, count: 1n },
          { step: 2, count: 1n },
        ],
      })),
    )
    const prefix = ready({ ...input, protectEveryStep: true })
    expect(prefix.verify(word)).toEqual({
      kind: 'rejected',
      reason: expect.stringContaining('U3-U” fails at step 1'),
    })
    expect(
      certificate(prefix.verify(parseAlgorithm("D D'"))).cases[0]?.protections,
    ).toEqual(
      [center, corner].map(({ id }) => ({
        id,
        checks: [0, 1, 2].map((step) => ({ step, count: 1n })),
      })),
    )
    const moved = referenceClockwise.R.map((source) => home[source]).join('')
    expect(
      ready({
        ...input,
        observations: request(moved, input.goal).observations,
      }).verify(parseAlgorithm("R'")),
    ).toEqual({
      kind: 'rejected',
      reason: expect.stringContaining('U3-U” fails at step 0'),
    })
    expect(certificate(prefix.verify([])).cases[0]?.protections).toEqual(
      [center, corner].map(({ id }) => ({
        id,
        checks: [{ step: 0, count: 1n }],
      })),
    )
  })

  it('certifies the inverse of a fully observed legal setup to the solved state', () => {
    const { before, setup } = referenceNoncommuting
    const solution = invertAlgorithm(parseAlgorithm(setup))
    expect(
      certificate(ready(request(before, wholeCube(home))).verify(solution))
        .cases[0],
    ).toMatchObject({
      compatible: 1n,
      goalBefore: 0n,
      goalAfter: 1n,
    })
    expect(
      ready(request(home, wholeCube(before))).verify(parseAlgorithm(setup))
        .kind,
    ).toBe('certified')
  })

  it('rejects a sample-fitting word when an unseen compatible cube violates the goal', () => {
    // DR and DF can both flip while the other 50 stickers stay fixed.
    const hidden = [32, 16, 28, 25]
    const partial = [...home]
      .map((color, i) => (hidden.includes(i) ? UNKNOWN : color))
      .join('')
    const alternate = [...home]
    for (const [a, b] of [
      [32, 16],
      [28, 25],
    ] as const) {
      alternate[a] = home[b]!
      alternate[b] = home[a]!
    }
    expect(validateFacelets(alternate.join('')).kind).toBe('valid')
    const observations = request(partial, wholeCube(home)).observations
    const [hypothesis] = buildHypotheses(observations)
    const analysis = analyzeDomains(hypothesis!.domains)
    expect(analysis.count).toBe(2n)
    const [sample] = analysis.sample(1, 42)
    expect([home, alternate.join('')]).toContain(sample)
    const after = referenceClockwise.R.map((source) => sample![source]).join('')
    const word = parseAlgorithm('R')
    expect(ready(request(sample!, wholeCube(after))).verify(word).kind).toBe(
      'certified',
    )
    expect(ready(request(partial, wholeCube(after))).verify(word).kind).toBe(
      'rejected',
    )
    const all = ready(request(partial, sticker('U', 5, 'U')))
    expect(all.goalAlreadySatisfied).toBe(true)
    expect(certificate(all.verify(word)).cases[0]).toMatchObject({
      compatible: 2n,
      goalBefore: 2n,
      goalAfter: 2n,
    })
  })

  it('maps a physical turn in both viable poses of the same complete cube', () => {
    const state = referenceClockwise.D.map(
      (source) => referenceNoncommuting.before[source],
    ).join('')
    // The observed cell is B on F and L, and L and F on R and B respectively.
    expect([state[25], state[43], state[16], state[52]]).toEqual([
      'B',
      'B',
      'L',
      'F',
    ])
    const heldStickers = Array<DraftFacelet>(9).fill(UNKNOWN)
    heldStickers[7] = 'B'
    const base = request(state, sticker('R', 1, 'D'))
    const input: ProofInput = {
      ...base,
      frame: 'physical',
      observations: {
        ...base.observations,
        heldFace: { stickers: heldStickers, top: 'U' },
      },
    }
    const physical = parseAlgorithm('R')
    // External R reads old R7 in front F, and old U7 in front L.
    expect([state[15], state[6]]).toEqual(['D', 'D'])
    const cases = certificate(ready(input).verify(physical)).cases
    expect(
      cases.map(({ id, compatible, goalBefore, goalAfter, canonicalWord }) => ({
        id,
        compatible,
        goalBefore,
        goalAfter,
        word: formatAlgorithm(canonicalWord),
      })),
    ).toEqual([
      { id: 'F-U', compatible: 1n, goalBefore: 0n, goalAfter: 1n, word: 'R' },
      { id: 'L-U', compatible: 1n, goalBefore: 0n, goalAfter: 1n, word: 'F' },
    ])
    // Only canonical R places old F3 at U3. The other pose uses F.
    const differing = { ...input, goal: sticker('U', 3, 'F') }
    expect(ready(differing).verify(physical)).toEqual({
      kind: 'rejected',
      reason: expect.stringContaining('Front L, top U'),
    })
    expect(
      certificate(
        ready({ ...differing, frame: 'canonical' }).verify(physical),
      ).cases.map(({ canonicalWord }) => formatAlgorithm(canonicalWord)),
    ).toEqual(['R', 'R'])
  })

  it('distinguishes an impossible cube from a missing physical frame', () => {
    const flipped = [...home]
    flipped[5] = 'R'
    flipped[10] = 'U'
    expect(
      prepareVerifier(request(flipped.join(''), wholeCube(home))).kind,
    ).toBe('empty')
    const physical: ProofInput = {
      ...request(home, wholeCube(home)),
      frame: 'physical',
    }
    expect(prepareVerifier(physical)).toEqual({
      kind: 'unsupported',
      reason: expect.stringContaining('Capture the held front face'),
    })
    const stickers = Array<DraftFacelet>(9).fill(UNKNOWN)
    stickers[4] = 'U'
    expect(
      prepareVerifier({
        ...physical,
        observations: {
          ...physical.observations,
          heldFace: { stickers, top: 'D' },
        },
      }).kind,
    ).toBe('empty')
  })

  it('honors interruption after preparation even for a cached identity check', () => {
    let interrupted = false
    const stop = new Error('Work limit reached')
    const verifier = ready(request(home, wholeCube(home)), () => {
      if (interrupted) throw stop
    })
    expect(verifier.goalAlreadySatisfied).toBe(true)
    expect(verifier.verify([]).kind).toBe('certified')
    interrupted = true
    expect(() => verifier.verify([])).toThrow(stop)
  })
})
