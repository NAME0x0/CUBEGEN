import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  FACES,
  NotationError,
  formatAlgorithm,
  invertAlgorithm,
  parseAlgorithm,
  type Move,
} from './notation'

describe('outer-turn notation contract', () => {
  it('traces a known sequence without treating a half turn as a prime', () => {
    expect(parseAlgorithm("R U R' U' F2")).toEqual([
      { face: 'R', amount: 1 },
      { face: 'U', amount: 1 },
      { face: 'R', amount: 3 },
      { face: 'U', amount: 3 },
      { face: 'F', amount: 2 },
    ])
  })

  it('formats the concrete inverse without mutating the source', () => {
    const original = parseAlgorithm("F R2 U'")
    const before = structuredClone(original)
    expect(formatAlgorithm(invertAlgorithm(original))).toBe("U R2 F'")
    expect(original).toEqual(before)
  })

  it.each(['', ' ', '\t\n'])('accepts empty input %j', (input) => {
    expect(parseAlgorithm(input)).toEqual([])
  })

  it('normalizes whitespace', () => {
    expect(formatAlgorithm(parseAlgorithm("  U\tR2\n B'  "))).toBe("U R2 B'")
  })

  it.each(["R2'", 'R3', 'RU', 'r', 'M', 'E', 'S', 'x', '[R,U]', 'R’', 'F0'])(
    'rejects unsupported or ambiguous input %j',
    (input) => {
      expect(() => parseAlgorithm(input)).toThrow(NotationError)
    },
  )

  it('rejects the whole sequence and reports the bad token position', () => {
    try {
      parseAlgorithm('R U nope F')
      expect.fail('Expected invalid notation to throw')
    } catch (error) {
      expect(error).toBeInstanceOf(NotationError)
      expect(error).toMatchObject({ token: 'nope', tokenIndex: 2 })
    }
  })

  const move = fc.record({
    face: fc.constantFrom(...FACES),
    amount: fc.constantFrom(1 as const, 2 as const, 3 as const),
  })
  const options = { seed: 20261202, numRuns: 250 }

  it('round-trips generated valid move words', () => {
    fc.assert(
      fc.property(fc.array(move, { maxLength: 100 }), (moves: Move[]) => {
        expect(parseAlgorithm(formatAlgorithm(moves))).toEqual(moves)
      }),
      options,
    )
  })

  it('inverts generated words twice without mutating them', () => {
    fc.assert(
      fc.property(fc.array(move, { maxLength: 100 }), (moves: Move[]) => {
        const before = structuredClone(moves)
        expect(invertAlgorithm(invertAlgorithm(moves))).toEqual(moves)
        expect(moves).toEqual(before)
      }),
      options,
    )
  })
})
