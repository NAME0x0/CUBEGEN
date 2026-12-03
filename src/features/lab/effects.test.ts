import { describe, expect, it } from 'vitest'
import {
  referenceClockwise,
  referenceNoncommuting,
} from '../../../tests/fixtures/outer-turns'
import {
  applyAlgorithm,
  cornerSlots,
  edgeSlots,
  serializeCube,
  solvedCube,
  validateFacelets,
  type Cube,
} from '../../core/cube'
import { formatAlgorithm, parseAlgorithm } from '../../core/notation'
import {
  DEFAULT_PLGM_TOP,
  PLGM_SEEDS,
  commutator,
  compressWord,
  conjugate,
  goalStatus,
  inspectWord,
  invertWord,
  preservationStatus,
  preservesSlots,
  resolveSeed,
} from './effects'

const home = solvedCube()
const labels = Array.from({ length: 54 }, (_, index) => index)
const sample = validateFacelets(referenceNoncommuting.before)
if (sample.kind !== 'valid') throw new Error('Invalid noncommuting fixture')

function trace<T>(state: readonly T[], notation: string): readonly T[] {
  for (const { face, amount } of parseAlgorithm(notation)) {
    for (let turn = 0; turn < amount; turn++) {
      state = referenceClockwise[face].map((source) => state[source]!)
    }
  }
  return state
}

function stickerSources(cube: Cube) {
  const sources = [...labels]
  for (const [pieces, slots] of [
    [cube.corners, cornerSlots],
    [cube.edges, edgeSlots],
  ] as const) {
    pieces.forEach(({ piece, orientation }, index) => {
      const source = slots[piece]!.indices
      slots[index]!.indices.forEach((target, offset) => {
        sources[target] =
          source[(offset + source.length - orientation) % source.length]!
      })
    })
  }
  return sources
}

describe('macro word effects', () => {
  it('expands commutators, conjugates, and inverses in execution order', () => {
    const a = parseAlgorithm('R U2')
    const b = parseAlgorithm("F' D")

    expect(formatAlgorithm(commutator(a, b))).toBe("R U2 F' D U2 R' D' F")
    expect(formatAlgorithm(conjugate(a, b))).toBe("R U2 F' D U2 R'")
    expect(formatAlgorithm(invertWord(b))).toBe("D' F")
    expect(stickerSources(inspectWord(commutator(a, b)).solvedAfter)).toEqual(
      trace(labels, "R U2 F' D U2 R' D' F"),
    )
    const after = applyAlgorithm(sample.cube, conjugate(a, b))
    expect(applyAlgorithm(after, invertWord(conjugate(a, b)))).toEqual(
      sample.cube,
    )
  })

  it('compresses only adjacent same-face turns and keeps all 54 sticker sources', () => {
    const notation = "R U2 U2 R F F' R U D U' B B B B L2 L'"
    const word = parseAlgorithm(notation)
    const compressed = compressWord(word)

    expect(formatAlgorithm(compressed)).toBe("R' U D U' L")
    expect(stickerSources(inspectWord(compressed).solvedAfter)).toEqual(
      trace(labels, notation),
    )
    expect(serializeCube(inspectWord(compressed, sample.cube).after)).toBe(
      trace([...referenceNoncommuting.before], notation).join(''),
    )
    expect(formatAlgorithm(word)).toBe(notation)
    expect(compressWord(parseAlgorithm("R U U' R'"))).toEqual([])
  })

  it('reports exact selected-state snapshots and sticker changes against the traced state', () => {
    const { before, after, solvedAfter, stickerDiff } = inspectWord(
      parseAlgorithm('R U'),
      sample.cube,
    )

    expect(serializeCube(before)).toBe(referenceNoncommuting.before)
    expect(serializeCube(after)).toBe(referenceNoncommuting.afterRU)
    expect(stickerSources(solvedAfter)).toEqual(trace(labels, 'R U'))
    const changedIndices = labels.filter(
      (index) =>
        referenceNoncommuting.before[index] !==
        referenceNoncommuting.afterRU[index],
    )
    expect(stickerDiff.map(({ index }) => index)).toEqual(changedIndices)
    expect(stickerDiff[0]).toEqual({
      index: 0,
      label: 'U1',
      before: 'B',
      after: 'D',
    })
    for (const { index, before, after } of stickerDiff) {
      expect(before).toBe(referenceNoncommuting.before[index])
      expect(after).toBe(referenceNoncommuting.afterRU[index])
    }
  })

  it('reports cycles from source to destination and orientation at each destination', () => {
    const { transformation } = inspectWord(parseAlgorithm('F'))

    expect(transformation).toEqual({
      cornerCycles: [['URF', 'DFR', 'DLF', 'UFL']],
      edgeCycles: [['UF', 'FR', 'DF', 'FL']],
      cornerTwists: [
        { slot: 'URF', twist: 1 },
        { slot: 'UFL', twist: 2 },
        { slot: 'DFR', twist: 2 },
        { slot: 'DLF', twist: 1 },
      ],
      edgeFlips: ['UF', 'DF', 'FR', 'FL'],
      displaced: ['URF', 'UFL', 'DFR', 'DLF', 'UF', 'DF', 'FR', 'FL'],
      changed: ['URF', 'UFL', 'DFR', 'DLF', 'UF', 'DF', 'FR', 'FL'],
      fixed: [
        'ULB',
        'UBR',
        'DBL',
        'DRB',
        'UR',
        'UL',
        'UB',
        'DR',
        'DL',
        'DB',
        'BL',
        'BR',
      ],
    })
    expect(inspectWord([]).transformation.fixed).toHaveLength(20)
  })

  it('distinguishes aligned white cross, white face, white layer, and full solve', () => {
    const statusAfter = (word: string) =>
      goalStatus(applyAlgorithm(home, parseAlgorithm(word)))

    expect(statusAfter('U')).toEqual({
      'white-face': true,
      'white-cross': false,
      'white-layer': false,
      solved: false,
    })
    expect(statusAfter("R D R' D'")).toEqual({
      'white-face': false,
      'white-cross': true,
      'white-layer': false,
      solved: false,
    })
    expect(statusAfter('D')).toEqual({
      'white-face': true,
      'white-cross': true,
      'white-layer': true,
      solved: false,
    })
    expect(statusAfter('')).toEqual({
      'white-face': true,
      'white-cross': true,
      'white-layer': true,
      solved: true,
    })
  })

  it('distinguishes preserving oriented slots and goals at the end from every boundary', () => {
    const undo = parseAlgorithm("U U'")

    expect(preservationStatus(undo, home, ['white-face'])).toEqual({
      atEnd: true,
      throughout: true,
      firstBrokenAt: null,
    })
    expect(preservationStatus(undo, home, ['white-layer'])).toEqual({
      atEnd: true,
      throughout: false,
      firstBrokenAt: 1,
    })
    expect(preservationStatus(undo, sample.cube, [], ['UR', 'URF'])).toEqual({
      atEnd: true,
      throughout: false,
      firstBrokenAt: 1,
    })
    expect(preservationStatus(parseAlgorithm('U'), home, [], ['UR'])).toEqual({
      atEnd: false,
      throughout: false,
      firstBrokenAt: 1,
    })
    expect(preservationStatus([], sample.cube, ['solved'])).toEqual({
      atEnd: false,
      throughout: false,
      firstBrokenAt: 0,
    })
    expect(preservesSlots(home, home, ['invalid'])).toBe(false)
  })
})

describe('PLGM source words and holding orientation', () => {
  it('retains source names and words and gates every slice-dependent variant', () => {
    expect(
      PLGM_SEEDS.map(({ name, originalWord, enabled }) => [
        name,
        originalWord,
        enabled,
      ]),
    ).toEqual([
      ['Transfer 1', "[F, R S R']", false],
      ['Transfer 2', "[F, R' S2 R]", false],
      ['Middle cycle', '[S, R2]', false],
      ['Front cycle', "[M, U F U']", false],
      ['Mixed cycle', "[S, R F R']", false],
      ['Mixed cycle', "[S2, R F R']", false],
      ['Corner cycle', "[R, U L U']", true],
      ['Corner twist', "[F, (R D' R' D)^2]", true],
      ['Corner twist', "[F2, (R D' R' D)^2]", true],
      ['Corner twist', "[F', (R D' R' D)^2]", true],
    ])
    for (const { id } of PLGM_SEEDS.filter(({ enabled }) => !enabled)) {
      expect(resolveSeed(id, DEFAULT_PLGM_TOP)).toMatchObject({
        enabled: false,
        word: null,
        inspection: null,
        reason: expect.stringMatching(/slice/u),
      })
    }
    expect(resolveSeed('unknown', DEFAULT_PLGM_TOP)).toMatchObject({
      seed: null,
      enabled: false,
      word: null,
    })
    expect(resolveSeed('corner-cycle', 'U')).toMatchObject({
      enabled: false,
      word: null,
    })
    expect(resolveSeed('corner-cycle', 'D')).toMatchObject({
      enabled: false,
      word: null,
    })
  })

  // Yellow points to the viewer. With the green center on top, red is to the
  // right. Rolling the viewer's frame carries the side names around that axis.
  it.each([
    [
      'F',
      "R F L F' R' F L' F'",
      'UUUUUUUUURRRRRRRRFFFFFFFRFDDDBDDDDDLLLLLLLLLFBBBBBBDBB',
    ],
    [
      'R',
      "B R F R' B' R F' R'",
      'UUUUUUUUURRRRRRBRDFFFFFFFFRDDDDDDFDLLLLLLLDLLBBBBBBBBR',
    ],
    [
      'B',
      "L B R B' L' B R' B'",
      'UUUUUUUUURRRRRRRRBFFFFFFDFFRDDDDDFDDLLLLLLLLBBBBBBBLBD',
    ],
    [
      'L',
      "F L B L' F' L B' L'",
      'UUUUUUUUURRRRRRDRRFFFFFFFFLRDBDDDDDDLLLLLLFLDBBBBBBBBL',
    ],
  ] as const)('maps Corner cycle with %s on top', (top, notation, after) => {
    const resolved = resolveSeed('corner-cycle', top)
    expect(resolved.enabled).toBe(true)
    expect(formatAlgorithm(resolved.word!)).toBe(notation)
    expect(stickerSources(resolved.inspection!.solvedAfter)).toEqual(
      trace(labels, notation),
    )
    expect(serializeCube(resolved.inspection!.solvedAfter)).toBe(after)
  })

  it('labels the actual Corner cycle and verifies orientation-only Corner twist variants', () => {
    const cycle = resolveSeed('corner-cycle', DEFAULT_PLGM_TOP).inspection!
    expect(cycle.transformation.cornerCycles).toEqual([['DFR', 'DLF', 'DRB']])
    expect(cycle.transformation.cornerTwists).toEqual([
      { slot: 'DFR', twist: 1 },
      { slot: 'DRB', twist: 2 },
    ])
    expect(cycle.transformation.edgeCycles).toEqual([])

    const fixtures = [
      ['corner-twist', 'D', "D'", ['DFR', 'DRB']],
      ['corner-twist-f2', 'D2', 'D2', ['DLF', 'DRB']],
      ['corner-twist-f-prime', "D'", 'D', ['DBL', 'DRB']],
    ] as const
    for (const [id, a, inverse, changed] of fixtures) {
      const { enabled, word, inspection } = resolveSeed(id, DEFAULT_PLGM_TOP)
      const allTurns = `${a} R B' R' B R B' R' B ${inverse} B' R B R' B' R B R'`

      expect(enabled).toBe(true)
      expect(formatAlgorithm(word!)).toBe(allTurns)
      expect(stickerSources(inspection!.solvedAfter)).toEqual(
        trace(labels, allTurns),
      )
      expect(inspection!.transformation.displaced).toEqual([])
      expect(inspection!.transformation.changed).toEqual(changed)
      const { after } = inspectWord(word!, sample.cube)
      expect(preservesSlots(sample.cube, after, [changed[0]])).toBe(false)
      expect(preservesSlots(sample.cube, after, ['DB', 'URF'])).toBe(true)
    }
  })
})
