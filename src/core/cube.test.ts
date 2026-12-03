import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  referenceClockwise,
  referenceNoncommuting,
} from '../../tests/fixtures/outer-turns'
import {
  applyAlgorithm,
  applyMove,
  compose,
  serializeCube,
  solvedCube,
  toFacelets,
  validateFacelets,
  whiteProgress,
  type CenterScheme,
} from './cube'
import {
  HOME_POSE,
  PROPER_POSES,
  canonicalFaceAt,
  clockwiseFacelets,
  turnPose,
} from './geometry'
import {
  FACES,
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Face,
  type Move,
} from './notation'
import { seededScramble } from './scramble'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'
const sample = referenceNoncommuting
const sampleCube = applyAlgorithm(solvedCube(), parseAlgorithm(sample.setup))
const options = { seed: 20261202, numRuns: 250 }
const move = fc.record({
  face: fc.constantFrom(...FACES),
  amount: fc.constantFrom(1 as const, 2 as const, 3 as const),
})
const word = fc.array(move, { maxLength: 65 })

function referenceMove(input: string, { face, amount }: Move) {
  for (let turn = 0; turn < amount; turn++) {
    input = referenceClockwise[face].map((source) => input[source]).join('')
  }
  return input
}

describe('independent outer-turn evidence', () => {
  it.each(FACES)('matches all 54 uniquely labeled facelets for %s', (face) => {
    expect(clockwiseFacelets(face)).toEqual(referenceClockwise[face])
    for (const amount of [1, 2, 3] as const) {
      const move = { face, amount }
      expect(serializeCube(applyMove(sampleCube, move))).toBe(
        referenceMove(sample.before, move),
      )
    }
  })

  it('carries F1 to F3 and U7, U8, U9 to R1, R4, R7', () => {
    const f = clockwiseFacelets('F')
    expect(f[20]).toBe(18)
    expect([f[9], f[12], f[15]]).toEqual([6, 7, 8])
  })

  it('matches Kociemba’s F corner permutation and orientation convention', () => {
    const { corners, edges } = applyMove(solvedCube(), { face: 'F', amount: 1 })
    expect(corners.map(({ piece }) => piece)).toEqual([1, 5, 2, 3, 0, 4, 6, 7])
    expect(corners.map(({ orientation }) => orientation)).toEqual([
      1, 2, 0, 0, 2, 1, 0, 0,
    ])
    expect(edges.map(({ orientation }) => orientation)).toEqual([
      0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0,
    ])
  })

  it('agrees with the fixed noncommuting trace and composition order', () => {
    expect(serializeCube(sampleCube)).toBe(sample.before)
    const r = applyAlgorithm(solvedCube(), parseAlgorithm('R'))
    const u = applyAlgorithm(solvedCube(), parseAlgorithm('U'))
    expect(serializeCube(compose(sampleCube, compose(r, u)))).toBe(
      sample.afterRU,
    )
    expect(
      serializeCube(applyAlgorithm(sampleCube, parseAlgorithm('U R'))),
    ).toBe(sample.afterUR)
    expect(sample.afterRU).not.toBe(sample.afterUR)
  })
})

describe('cubie engine properties', () => {
  it('has canonical solved serialization and round-trips it', () => {
    expect(serializeCube(solvedCube())).toBe(home)
    expect(validateFacelets(home)).toEqual({
      kind: 'valid',
      cube: solvedCube(),
    })
  })

  it.each(FACES)(
    'has fourth power identity for %s on a nonsymmetric state',
    (face) => {
      const four = parseAlgorithm(Array(4).fill(face).join(' '))
      expect(applyAlgorithm(sampleCube, four)).toEqual(sampleCube)
    },
  )

  it('matches the independent move permutation at every legal generated prefix', () => {
    fc.assert(
      fc.property(word, (moves) => {
        let cube = solvedCube()
        let reference = home
        for (const move of moves) {
          cube = applyMove(cube, move)
          reference = referenceMove(reference, move)
          expect(serializeCube(cube)).toBe(reference)
          expect(validateFacelets(toFacelets(cube))).toEqual({
            kind: 'valid',
            cube,
          })
        }
      }),
      options,
    )
  })

  it('inverts and composes arbitrary words without mutating inputs', () => {
    fc.assert(
      fc.property(word, word, (first, second) => {
        const before = structuredClone(sampleCube)
        const beforeWord = structuredClone(first)
        const moved = applyAlgorithm(sampleCube, first)
        const transformed = applyAlgorithm(solvedCube(), second)
        const beforeTransform = structuredClone(transformed)
        expect(applyAlgorithm(moved, invertAlgorithm(first))).toEqual(
          sampleCube,
        )
        expect(compose(moved, transformed)).toEqual(
          applyAlgorithm(sampleCube, [...first, ...second]),
        )
        expect(sampleCube).toEqual(before)
        expect(first).toEqual(beforeWord)
        expect(transformed).toEqual(beforeTransform)
      }),
      options,
    )
  })

  it('distinguishes a white face from its aligned layer', () => {
    const cube = solvedCube()
    const turned = applyAlgorithm(cube, parseAlgorithm('U'))
    expect(whiteProgress(toFacelets(cube))).toEqual({ face: true, layer: true })
    expect(whiteProgress(toFacelets(turned))).toEqual({
      face: true,
      layer: false,
    })
    expect(
      whiteProgress(toFacelets(applyAlgorithm(turned, parseAlgorithm("U'")))),
    ).toEqual({ face: true, layer: true })
  })

  it('reproduces a legal 25-move scramble for generated uint32 seeds', () => {
    fc.assert(
      fc.property(fc.nat(0xffffffff), (seed) => {
        const moves = seededScramble(seed)
        expect(formatAlgorithm(seededScramble(seed))).toBe(
          formatAlgorithm(moves),
        )
        expect(moves).toHaveLength(25)
        expect(
          moves.every(({ face }, index) => face !== moves[index - 1]?.face),
        ).toBe(true)
        const scrambled = applyAlgorithm(solvedCube(), moves)
        expect(serializeCube(scrambled)).toBe(moves.reduce(referenceMove, home))
        expect(validateFacelets(toFacelets(scrambled))).toEqual({
          kind: 'valid',
          cube: scrambled,
        })
      }),
      options,
    )
    expect(seededScramble(0)).not.toEqual(seededScramble(0xffffffff))
  })
})

function cycle(...positions: number[]): string {
  const result = [...home]
  positions.forEach((position, index) => {
    result[position] = home[positions[(index + 1) % positions.length]!]!
  })
  return result.join('')
}

function replace(at: number, value: string): string {
  return home.slice(0, at) + value + home.slice(at + 1)
}

describe('legality diagnostics', () => {
  it.each([
    ['single UR edge flip', cycle(5, 10), ['edge-flip']],
    ['single URF corner twist', cycle(8, 9, 20), ['corner-twist']],
    ['UR and UF edge-only swap', cycle(10, 19), ['permutation-parity']],
    [
      'duplicate UF with missing UR',
      replace(10, 'F'),
      ['duplicate-piece', 'missing-piece', 'color-count'],
    ],
    ['impossible UR opposite pair', replace(10, 'D'), ['piece-identity']],
    ['mirrored URF corner', cycle(9, 20), ['corner-chirality']],
    ['swapped U and D centers', cycle(4, 31), ['center']],
    ['empty input', '', ['length']],
    ['bad domain', replace(0, 'X'), ['domain']],
  ] as const)('diagnoses %s', (_, input, expected) => {
    const result = validateFacelets(input)
    expect(result.kind).toBe('invalid')
    if (result.kind === 'valid') return
    expect(result.diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining([...expected]),
    )
  })

  it('identifies the involved sticker positions and preserves unknowns', () => {
    expect(validateFacelets(replace(0, '?'))).toMatchObject({
      kind: 'incomplete',
      diagnostics: [{ code: 'incomplete', facelets: [0] }],
    })
    expect(validateFacelets(cycle(5, 10))).toMatchObject({
      diagnostics: [{ code: 'edge-flip', facelets: [5, 10] }],
    })
    const contradiction = [...replace(10, 'D')]
    contradiction[0] = '?'
    expect(validateFacelets(contradiction)).toMatchObject({
      kind: 'invalid',
      diagnostics: expect.arrayContaining([
        expect.objectContaining({ code: 'incomplete' }),
        expect.objectContaining({ code: 'piece-identity', facelets: [5, 10] }),
      ]),
    })
  })

  it('accepts each of the 24 proper center frames and rejects reflections', () => {
    const cycles = PROPER_POSES.map((pose) =>
      FACES.map((face) => canonicalFaceAt(pose, face)).join(''),
    )
    expect(new Set(cycles).size).toBe(24)
    for (const colors of cycles) {
      const scheme = Object.fromEntries(
        FACES.map((face, index) => [face, colors[index]]),
      ) as CenterScheme
      const facelets = FACES.map((face) => scheme[face].repeat(9)).join('')
      expect(validateFacelets(facelets, scheme)).toEqual({
        kind: 'valid',
        cube: solvedCube(),
      })
    }
    expect(
      validateFacelets(home, {
        U: 'U',
        R: 'L',
        F: 'F',
        D: 'D',
        L: 'R',
        B: 'B',
      }),
    ).toMatchObject({
      diagnostics: [{ code: 'center-scheme' }],
    })
    expect(
      validateFacelets(home, {
        U: 'White',
        R: 'Orange',
        F: 'Green',
        D: 'Yellow',
        L: 'Red',
        B: 'Blue',
      }),
    ).toMatchObject({
      diagnostics: [{ code: 'center-scheme' }],
    })
    expect(
      validateFacelets(home, {
        U: 'U',
        R: 'U',
        F: 'F',
        D: 'D',
        L: 'L',
        B: 'B',
      }),
    ).toMatchObject({
      diagnostics: [{ code: 'center-scheme' }],
    })
  })

  it('requires an explicit scheme for alternate physical color names', () => {
    const scheme = {
      U: 'cream',
      R: 'vermilion',
      F: 'jade',
      D: 'gold',
      L: 'pink',
      B: 'teal',
    }
    const stickers = [...home].map((face) => scheme[face as Face])
    expect(validateFacelets(stickers, scheme)).toEqual({
      kind: 'valid',
      cube: solvedCube(),
    })
    expect(validateFacelets(stickers)).toMatchObject({
      kind: 'invalid',
      diagnostics: [{ code: 'domain' }],
    })
  })

  it('maps external pose positions back to canonical face IDs', () => {
    const yaw = turnPose(HOME_POSE, 'U')
    expect(canonicalFaceAt(yaw, 'F')).toBe('R')
    expect(canonicalFaceAt(yaw, 'R')).toBe('B')
    expect(canonicalFaceAt(yaw, 'U')).toBe('U')
    expect(turnPose(turnPose(turnPose(yaw, 'U'), 'U'), 'U')).toEqual(HOME_POSE)
  })
})
