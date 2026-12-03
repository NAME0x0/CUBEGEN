import { describe, expect, it } from 'vitest'
import {
  referenceClockwise,
  referenceNoncommuting,
} from '../../../tests/fixtures/outer-turns'
import {
  applyAlgorithm,
  applyMove,
  serializeCube,
  solvedCube,
} from '../../core/cube'
import { FACES, parseAlgorithm } from '../../core/notation'
import { buildLesson, verifyReportedMove } from './tutor'

const setup = applyAlgorithm(
  solvedCube(),
  parseAlgorithm(referenceNoncommuting.setup),
)

describe('lesson checkpoints', () => {
  it('traces the visible side rows and white-layer disruption through U and its inverse', () => {
    const [forward, back] = buildLesson(solvedCube(), parseAlgorithm("U U'"))
    expect(forward!.after).toBe(
      [
        'UUUUUUUUU',
        'BBBRRRRRR',
        'RRRFFFFFF',
        'DDDDDDDDD',
        'FFFLLLLLL',
        'LLLBBBBBB',
      ].join(''),
    )
    expect(forward!.changed).toEqual([
      9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47,
    ])
    expect(forward!.beforeWhite).toEqual({ face: true, layer: true })
    expect(forward!.afterWhite).toEqual({ face: true, layer: false })
    expect(back!.before).toBe(forward!.after)
    expect(back!.after).toBe(forward!.before)
    expect(back!.beforeWhite).toEqual(forward!.afterWhite)
    expect(back!.afterWhite).toEqual(forward!.beforeWhite)
    expect(forward!.direction).toMatch(
      /white center from outside.*quarter turn clockwise/i,
    )
    expect(back!.direction).toContain('quarter turn counterclockwise')
  })

  it.each(FACES)(
    'marks the whole %s slice and the exact color changes for every amount',
    (face) => {
      const destinations = referenceClockwise[face]
      const center = FACES.indexOf(face) * 9 + 4
      const slice = destinations.flatMap((source, index) =>
        source !== index || index === center ? [index] : [],
      )
      let after: string = referenceNoncommuting.before
      for (const amount of [1, 2, 3] as const) {
        after = destinations.map((index) => after[index]).join('')
        const [step] = buildLesson(setup, [{ face, amount }])
        expect(step!.before).toBe(referenceNoncommuting.before)
        expect(step!.after).toBe(after)
        expect(step!.layer).toEqual(slice)
        expect(step!.changed).toEqual(
          slice.filter(
            (index) => after[index] !== referenceNoncommuting.before[index],
          ),
        )
        if (amount === 2)
          expect(step!.direction).toContain('half turn in either direction')
      }
    },
  )

  it('leaves a completed checkpoint without any lessons', () => {
    expect(buildLesson(solvedCube(), [])).toEqual([])
  })
})

describe('reported move recovery', () => {
  it.each([1, 2, 3] as const)(
    'restores the exact expected checkpoint after an R turn of amount %i',
    (amount) => {
      const move = { face: 'R', amount } as const
      const actual = applyMove(setup, move)
      const inverse = verifyReportedMove(setup, actual, move)
      expect(inverse).toEqual({ face: 'R', amount: 4 - amount })
      expect(serializeCube(applyMove(actual, inverse!))).toBe(
        referenceNoncommuting.before,
      )
    },
  )

  it('rejects a different turn, wrong direction, missing turn and extra turn', () => {
    const reported = { face: 'R', amount: 1 } as const
    for (const word of ['U', "R'", '', 'R U']) {
      const actual = applyAlgorithm(setup, parseAlgorithm(word))
      expect(verifyReportedMove(setup, actual, reported)).toBeUndefined()
    }
  })
})
