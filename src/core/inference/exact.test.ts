import { describe, expect, it } from 'vitest'
import { referenceNoncommuting } from '../../../tests/fixtures/outer-turns'
import { validateFacelets } from '../cube'
import { FACES } from '../notation'
import { analyzeDomains, countDomains } from './exact'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'
const palette = 'URFDLB'
const unrestricted = () => Array<number>(54).fill(63)
const colors = (symbols: string) =>
  [...symbols].reduce((mask, c) => mask | (1 << palette.indexOf(c)), 0)
const fixed = (s: string) => [...s].map(colors)

function top(aligned: boolean, yellow = false) {
  const masks = unrestricted()
  masks.fill(colors('U'), 0, 9)
  if (aligned)
    for (const face of 'RFLB') {
      const first = palette.indexOf(face) * 9
      masks.fill(colors(face), first, first + 3)
    }
  if (yellow) masks.fill(colors('D'), 27, 36)
  return masks
}

// Independent oracle: try every allowed COLOR at each sticker. Only after
// all 54 stickers have been assigned does the existing validator see them.
function bruteForce(masks: readonly number[]) {
  const options = masks.map((mask) => FACES.filter((_, i) => mask & (1 << i)))
  const completions: string[] = []
  function extend(prefix: string) {
    if (prefix.length === 54) {
      if (validateFacelets(prefix).kind === 'valid') completions.push(prefix)
      return
    }
    for (const face of options[prefix.length]!) extend(prefix + face)
  }
  extend('')
  return completions
}

function smallConstraints() {
  const masks = fixed(home)
  // The UR/UF edge swap must accompany the URF/UFL corner swap. Independently,
  // DR/DF may both flip. Try every sticker combination, including impossible ones.
  for (const index of [9, 18, 10, 19]) masks[index] = colors('RF')
  for (const index of [20, 38]) masks[index] = colors('FL')
  for (const index of [32, 16]) masks[index] = colors('DR')
  for (const index of [28, 25]) masks[index] = colors('DF')
  return masks
}

describe('fixed-center sticker inference', () => {
  it.each([
    ['unrestricted', unrestricted(), 43_252_003_274_489_856_000n],
    ['white face', top(false), 963_158_999_040n],
    ['aligned white layer', top(true), 1_672_151_040n],
    ['aligned white layer plus yellow face', top(true, true), 55_296n],
  ] as const)('counts the %s anchor', (_, masks, count) => {
    expect(countDomains(masks)).toBe(count)
  })

  it('checks complete nonsymmetric legal, flipped, twisted, mirrored and parity-violating states', () => {
    const single = analyzeDomains(fixed(referenceNoncommuting.afterRU))
    expect(single.count).toBe(1n)
    expect(single.enumerate(1)).toEqual([referenceNoncommuting.afterRU])
    for (const indices of [
      [5, 10],
      [8, 9, 20],
      [9, 20],
      [10, 19],
      [4, 31],
    ]) {
      const masks = fixed(home)
      indices.forEach((index, offset) => {
        masks[index] = colors(home[indices[(offset + 1) % indices.length]!]!)
      })
      expect(countDomains(masks)).toBe(0n)
    }
  })

  it('distinguishes empty domains and incompatible centers from malformed input', () => {
    for (const [index, mask] of [
      [14, 0],
      [4, colors('DB')],
    ] as const) {
      const masks = unrestricted()
      masks[index] = mask
      const none = analyzeDomains(masks)
      expect(none.count).toBe(0n)
      expect(none.partitions.flat()).toEqual(Array(324).fill(0n))
      expect(none.sample(3, 2)).toEqual([])
      expect(none.enumerate(0)).toEqual([])
    }
    expect(() => countDomains([])).toThrow(RangeError)
    for (const mask of [64, -1, 0.1, NaN]) {
      const masks = unrestricted()
      masks[18] = mask
      expect(() => countDomains(masks)).toThrow(RangeError)
    }
  })

  it('matches exhaustive sticker enumeration and all 324 marginal counts with coupled permutations and edge flips', () => {
    const masks = smallConstraints()
    const exhaustive = bruteForce(masks)
    expect(exhaustive).toHaveLength(4)
    const result = analyzeDomains(masks)
    expect(result.count).toBe(4n)
    expect(countDomains(masks)).toBe(result.count)
    expect(new Set(result.enumerate(4))).toEqual(new Set(exhaustive))
    expect(new Set(result.sample(24, 972))).toEqual(new Set(exhaustive))
    expect(() => result.enumerate(3)).toThrow(RangeError)
    expect(() => result.sample(-1, 1)).toThrow(RangeError)
    for (let i = 0; i < 54; i++) {
      expect(result.partitions[i]).toEqual(
        FACES.map((color) =>
          BigInt(exhaustive.filter((state) => state[i] === color).length),
        ),
      )
    }
  })

  it('matches exhaustive cyclic corner twists with opposed residues', () => {
    const masks = fixed(home)
    for (const index of [8, 9, 20]) masks[index] = colors('URF')
    for (const index of [27, 36 + 8, 18 + 6]) masks[index] = colors('DLF')
    const exhaustive = bruteForce(masks)
    expect(exhaustive).toHaveLength(3)
    const result = analyzeDomains(masks)
    expect(result.count).toBe(3n)
    expect(new Set(result.enumerate(3))).toEqual(new Set(exhaustive))
  })

  it('gives symmetric unrestricted partitions including a fixed center on each face', () => {
    const result = analyzeDomains(unrestricted())
    expect(result.count).toBe(43_252_003_274_489_856_000n)
    for (const [index, row] of result.partitions.entries()) {
      expect(row.reduce((sum, n) => sum + n, 0n)).toBe(result.count)
      expect(row).toEqual(
        FACES.map((_, color) =>
          index % 9 !== 4
            ? result.count / 6n
            : color === Math.floor(index / 9)
              ? result.count
              : 0n,
        ),
      )
    }
    const samples = result.sample(24, 73)
    // The odd-parity block starts above 2^64. A generator that truncates a
    // rank to one word would still produce legal states, all of even parity.
    const parities = samples.map((state) => {
      const parsed = validateFacelets(state)
      if (parsed.kind !== 'valid') throw new Error('Illegal sampled state')
      const corners = parsed.cube.corners
      const inversions = corners.reduce(
        (sum, { piece }, i) =>
          sum +
          corners.slice(i + 1).filter((later) => piece > later.piece).length,
        0,
      )
      return inversions % 2
    })
    expect(new Set(parities)).toEqual(new Set([0, 1]))
    expect(new Set(samples).size).toBe(24)
    expect(result.sample(24, 73)).toEqual(samples)
    expect(result.sample(24, 74)).not.toEqual(samples)
  })

  it('samples compatible legal states and matches a separate restriction of a nonsymmetric partition', () => {
    const masks = top(true, true)
    masks[14] = colors('RF')
    const result = analyzeDomains(masks)
    for (const [i, row] of result.partitions.entries()) {
      expect(row.reduce((sum, n) => sum + n, 0n)).toBe(result.count)
      expect(row.every((n, c) => n === 0n || !!(masks[i]! & (1 << c)))).toBe(
        true,
      )
    }
    for (let c = 0; c < 6; c++) {
      const branch = [...masks]
      branch[14] = masks[14]! & (1 << c)
      expect(result.partitions[14]![c]).toBe(countDomains(branch))
    }
    const sample = result.sample(24, 42)
    expect(new Set(sample).size).toBe(24)
    for (const state of sample) {
      expect(validateFacelets(state).kind).toBe('valid')
      expect([...state].every((c, i) => !!(masks[i]! & colors(c)))).toBe(true)
    }
  })

  it('propagates budget failures during counting and materialization', () => {
    let checks = 0
    expect(() =>
      countDomains(unrestricted(), () => {
        if (++checks === 5) throw new Error('deadline')
      }),
    ).toThrow('deadline')
    let expired = false
    const result = analyzeDomains(smallConstraints(), () => {
      if (expired) throw new Error('deadline')
    })
    expired = true
    expect(() => result.enumerate(4)).toThrow('deadline')
    expect(() => result.sample(1, 0)).toThrow('deadline')
  })
})
