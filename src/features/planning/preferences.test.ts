import { describe, expect, it } from 'vitest'
import { defaultObservations } from '../../core/inference/observations'
import { formatAlgorithm, parseAlgorithm } from '../../core/notation'
import {
  automaticHint,
  defaultPreferences,
  rankCertified,
  readKnownAlgorithms,
} from './preferences'
import type { ProofCertificate } from './types'

function certificate(word: string): ProofCertificate {
  const sequence = parseAlgorithm(word)
  return {
    version: 'test',
    method: 'exact-domain-count',
    result: 'certified',
    input: {
      revision: 'test-belief',
      observations: defaultObservations(),
      goal: {
        id: 'goal',
        label: 'Test goal',
        stickers: [{ index: 0, color: 'U' }],
      },
      protected: [],
      protectEveryStep: false,
      frame: 'canonical',
    },
    sequence,
    cases: [
      {
        id: 'pose',
        label: 'Test pose',
        compatible: 2n,
        goalBefore: 0n,
        goalAfter: 2n,
        canonicalWord: sequence,
        protections: [],
      },
    ],
  }
}

describe('known algorithms', () => {
  it('normalizes duplicates and reports unsupported notation and long words by line', () => {
    const maxWord = 'D '.repeat(12).trimEnd()
    const result = readKnownAlgorithms(
      `\r\nR  U\r\nR\tU\r\nRw\r\n${maxWord}\r\n${maxWord} D`,
    )
    expect(result.words.map(formatAlgorithm)).toEqual(['R U', maxWord])
    expect(result.errors).toEqual([
      expect.stringMatching(/Line 4.*Unsupported move "Rw"/u),
      expect.stringMatching(/Line 6.*12-turn limit/u),
    ])
  })

  it('accepts eight distinct words and bounds oversized input before parsing', () => {
    const words = ['U', 'R', 'F', 'D', 'L', 'B', 'U2', 'R2', 'F2']
    const result = readKnownAlgorithms(
      [...words, '  U ', 'R'.repeat(4_000)].join('\n'),
    )
    expect(result.words.map(formatAlgorithm)).toEqual(words.slice(0, 8))
    expect(result.errors).toHaveLength(2)
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/2048 characters/u),
        expect.stringMatching(/Line 9.*8-algorithm limit/u),
      ]),
    )
  })

  it('keeps a valid word that ends exactly at the character limit', () => {
    const result = readKnownAlgorithms(`${' '.repeat(2_047)}R\nU`)
    expect(result.words.map(formatAlgorithm)).toEqual(['R'])
    expect(result.errors).toEqual([expect.stringMatching(/2048 characters/u)])
  })
})

describe('ranking certified options', () => {
  it('favors familiar face turns for simplicity and fewer HTM for length', () => {
    const shorter = certificate('F')
    const familiar = certificate('R U')
    const options = [shorter, familiar]
    const preferences = {
      ...defaultPreferences(),
      knownFaces: ['R', 'U'] as const,
    }
    expect(rankCertified(options, preferences)[0]?.certificate).toBe(familiar)
    expect(
      rankCertified(options, { ...preferences, priority: 'length' })[0]
        ?.certificate,
    ).toBe(shorter)
  })

  it('recognizes contiguous known words with exact directions', () => {
    const different = certificate("R U' F")
    const reuse = certificate('R U F')
    const options = [different, reuse]
    const preferences = { ...defaultPreferences(), knownAlgorithms: 'R U' }
    expect(rankCertified(options, preferences)[0]?.certificate).toBe(reuse)
    expect(
      rankCertified(options, { ...preferences, priority: 'rules' })[0]
        ?.certificate,
    ).toBe(reuse)
  })

  it('ranks favored grips and consistent quarter-turn directions by heuristic', () => {
    const right = certificate('R U')
    const left = certificate('L U')
    const reversal = certificate("R U'")
    const options = [reversal, left, right]
    const preferences = { ...defaultPreferences(), priority: 'speed' } as const
    const ranked = rankCertified(options, { ...preferences, grip: 'right' })
    expect(ranked.map((option) => option.certificate)).toEqual([
      right,
      reversal,
      left,
    ])
    expect(
      rankCertified(options, { ...preferences, grip: 'left' })[0]?.certificate,
    ).toBe(left)
    expect(ranked[0]?.components.map(({ label }) => label)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/heuristic.*right grip/u),
        expect.stringMatching(/direction changes heuristic/u),
      ]),
    )
  })

  it('applies avoidance softly and preserves all evidence and input ordering', () => {
    const avoided = certificate('R')
    const alternative = certificate('F')
    const options = [avoided, alternative]
    const preferences = { ...defaultPreferences(), avoidFaces: ['R'] as const }
    const snapshots = structuredClone(options)
    const ranked = rankCertified(options, preferences)
    expect(ranked[0]?.certificate).toBe(alternative)
    expect(ranked[1]?.certificate).toBe(avoided)
    expect(ranked[1]?.certificate.cases).toBe(avoided.cases)
    expect(options).toEqual(snapshots)
    expect(
      rankCertified(options, defaultPreferences()).map(
        ({ certificate }) => certificate,
      ),
    ).toEqual(options)
    for (const { score, components } of ranked) {
      expect(score).toBe(
        components.reduce((total, { points }) => total + points, 0),
      )
    }
  })
})

describe('automatic hint depth', () => {
  it('starts at the middle and reduces detail after three consecutive matches', () => {
    expect(automaticHint([])).toBe(2)
    expect(automaticHint(['matched', 'matched'])).toBe(2)
    expect(automaticHint(['deviated', 'matched', 'matched', 'matched'])).toBe(1)
  })

  it('deepens after a deviation and keeps more detail after repeated recent deviations', () => {
    expect(automaticHint(['matched', 'matched', 'matched', 'deviated'])).toBe(3)
    expect(automaticHint(['deviated', 'deviated', 'matched'])).toBe(3)
    expect(automaticHint(['deviated', 'deviated', 'matched', 'matched'])).toBe(
      2,
    )
  })
})
