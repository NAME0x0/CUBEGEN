import { describe, expect, it } from 'vitest'
import {
  referenceClockwise,
  referenceNoncommuting,
} from '../../../tests/fixtures/outer-turns'
import { parseAlgorithm, type Move } from '../../core/notation'
import { seededScramble } from '../../core/scramble'
import { solveFacelets } from './adapter'
import { SOLVED_FACELETS, verifySolution } from './verified'

function referenceReplay(facelets: string, moves: readonly Move[]) {
  for (const { face, amount } of moves) {
    for (let i = 0; i < amount; i++) {
      facelets = referenceClockwise[face]
        .map((index) => facelets[index])
        .join('')
    }
  }
  return facelets
}

describe('pinned two-phase solver adapter', () => {
  it('handles solved and every one-turn input without initializing tables', () => {
    const progress: string[] = []
    const report = (status: string) => progress.push(status)
    const home = solveFacelets(SOLVED_FACELETS, report)
    expect(home).toEqual({
      status: 'completed',
      algorithm: '',
      initMs: 0,
      solveMs: 0,
    })
    for (const face of Object.keys(referenceClockwise)) {
      for (const suffix of ['', "'", '2']) {
        const facelets = referenceReplay(
          SOLVED_FACELETS,
          parseAlgorithm(face + suffix),
        )
        const answer = solveFacelets(facelets, report)
        expect(answer.status).toBe('completed')
        if (answer.status === 'completed') {
          expect(verifySolution(facelets, answer.algorithm)).toMatchObject({
            htm: 1,
            qtm: suffix === '2' ? 2 : 1,
          })
          expect(
            referenceReplay(facelets, parseAlgorithm(answer.algorithm)),
          ).toBe(SOLVED_FACELETS)
        }
      }
    }
    expect(progress).toEqual([])
  })

  it('rejects incomplete and impossible states before table initialization', () => {
    const invalid = [
      '?' + SOLVED_FACELETS.slice(1),
      SOLVED_FACELETS.slice(0, 4) + 'D' + SOLVED_FACELETS.slice(5),
    ]
    for (const facelets of invalid) {
      expect(
        solveFacelets(facelets, () =>
          expect.fail('Invalid state reached solver'),
        ),
      ).toMatchObject({ status: 'invalid' })
    }
  })

  it('solves an independently constructed fixed and seeded corpus', () => {
    const fixed = [
      referenceNoncommuting.before,
      referenceNoncommuting.afterRU,
      referenceNoncommuting.afterUR,
    ]
    const seeds = [
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 17, 23, 42, 99, 123, 321, 501, 1009,
      4242, 12345, 65536, 20261202, 0xffffffff,
    ]
    const states = [
      ...fixed,
      ...seeds.map((seed) =>
        referenceReplay(SOLVED_FACELETS, seededScramble(seed)),
      ),
    ]
    for (const [index, facelets] of states.entries()) {
      const progress: string[] = []
      const answer = solveFacelets(facelets, (status) => progress.push(status))
      expect(answer.status, 'Corpus item ' + index).toBe('completed')
      if (answer.status !== 'completed') continue
      expect(progress).toEqual(
        index === 0 ? ['initializing', 'solving'] : ['solving'],
      )
      expect(
        verifySolution(facelets, answer.algorithm).htm,
      ).toBeLessThanOrEqual(22)
      expect(referenceReplay(facelets, parseAlgorithm(answer.algorithm))).toBe(
        SOLVED_FACELETS,
      )
    }
  }, 60_000)

  it('rejects malformed, non-solving and over-budget answers', () => {
    const cube = referenceReplay(SOLVED_FACELETS, parseAlgorithm('R'))
    expect(() => verifySolution(cube, 'M')).toThrow(/Unsupported/)
    expect(() => verifySolution(cube, '')).toThrow(/independent replay/)
    expect(() => verifySolution(cube, 'U '.repeat(24) + "R'")).toThrow(
      /move limit/,
    )
  })
})
