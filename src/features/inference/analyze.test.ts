import { describe, expect, it } from 'vitest'
import { validateFacelets, type DraftFacelet } from '../../core/cube'
import { faceletIndex } from '../../core/geometry'
import { FACES, type Face } from '../../core/notation'
import { defaultObservations } from '../../core/inference/observations'
import { runInference } from './analyze'
import { DEFAULT_INFERENCE_SETTINGS, type InferenceOutcome } from './types'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'
const blank = defaultObservations()
const settings = DEFAULT_INFERENCE_SETTINGS
function completed(outcome: InferenceOutcome) {
  expect(outcome.kind).toBe('complete')
  if (outcome.kind !== 'complete') throw new Error(outcome.message)
  return outcome
}

describe('partial cube analysis', () => {
  it('enumerates the coupled swap and partitions every useful answer exactly', () => {
    // Leave only the side stickers of URF, UFL, UR and UF unknown.
    // The white stickers fix their orientations, so equal parity gives
    // either no swaps or one swap in each piece family.
    const a = [...home] as DraftFacelet[]
    const b = [...home] as DraftFacelet[]
    const changes = [
      ['R', 1, 'F'],
      ['F', 3, 'L'],
      ['F', 1, 'R'],
      ['L', 3, 'F'],
      ['R', 2, 'F'],
      ['F', 2, 'R'],
    ] as const
    for (const [face, number, color] of changes) {
      a[faceletIndex(face, number)] = '?'
      b[faceletIndex(face, number)] = color
    }
    const input = { ...blank, stickers: a }
    const result = completed(runInference(input, settings))
    expect(result.focus?.count).toBe(2n)
    expect(new Set(result.focus?.candidates)).toEqual(
      new Set([home, b.join('')]),
    )
    expect(result.focus?.candidateKind).toBe('enumeration')
    const question = result.focus!.question!
    expect(question.entropy).toBe(1)
    expect(question.counts.filter((count) => count > 0n)).toEqual([1n, 1n])
    const skip = completed(
      runInference(input, { ...settings, skipped: [question.index] }),
    )
    expect(skip.focus?.question?.index).not.toBe(question.index)
    expect(
      completed(runInference(input, { ...settings, visibleFaces: ['B'] })).focus
        ?.question,
    ).toBeNull()
    for (const [i, color] of FACES.entries()) {
      const answered = [...a]
      answered[question.index] = color
      const narrowed = completed(
        runInference({ ...input, stickers: answered }, settings),
      )
      expect(narrowed.hypotheses[0]?.count).toBe(question.counts[i])
    }
  })

  it('keeps inference, observations and the sample gallery separate', () => {
    const before = structuredClone(blank)
    const result = completed(
      runInference({ ...blank, whiteLayer: true }, settings),
    )
    const detail = result.focus!
    expect(detail.count).toBe(1672151040n)
    expect(detail.candidateKind).toBe('sample')
    expect(new Set(detail.candidates).size).toBe(24)
    for (const sample of detail.candidates) {
      expect(validateFacelets(sample).kind).toBe('valid')
      expect(sample.slice(0, 9)).toBe('UUUUUUUUU')
      for (const face of ['R', 'F', 'L', 'B'] as const) {
        const start = faceletIndex(face, 1)
        expect(sample.slice(start, start + 3)).toBe(face.repeat(3))
      }
    }
    expect(blank).toEqual(before)
    expect(detail.partitions[0]).toEqual([detail.count, 0n, 0n, 0n, 0n, 0n])
  })

  it('charges rotation costs in bits while preserving exact partition counts', () => {
    const result = completed(
      runInference(blank, {
        ...settings,
        visibleFaces: ['B'],
        rotationPenalty: 0.5,
      }),
    )
    const detail = result.focus!
    const question = detail.question!
    expect(question.index).toBeGreaterThanOrEqual(faceletIndex('B', 1))
    expect(question.cost).toBe(0.5)
    expect(question.entropy).toBeCloseTo(Math.log2(6))
    expect(question.score).toBeCloseTo(Math.log2(6) - 0.5)
    expect(question.counts.reduce((sum, count) => sum + count, 0n)).toBe(
      detail.count,
    )
  })

  it('keeps overlapping pose counts separate and asks for the next alignment clue', () => {
    const face = Array<DraftFacelet>(9).fill('?')
    const unresolved = completed(
      runInference(
        { ...blank, heldFace: { stickers: face, top: '?' } },
        settings,
      ),
    )
    expect(unresolved.hypotheses).toHaveLength(24)
    expect(new Set(unresolved.hypotheses.map(({ count }) => count))).toEqual(
      new Set([43252003274489856000n]),
    )
    expect(unresolved.focus).toBeNull()
    expect(unresolved.poseQuestion?.kind).toBe('front')
    face[4] = 'F'
    const front = { ...blank, heldFace: { stickers: face, top: '?' as const } }
    const rolling = completed(
      runInference(front, { ...settings, selectedPose: 'F-U' }),
    )
    expect(rolling.hypotheses).toHaveLength(4)
    expect(rolling.focus?.id).toBe('F-U')
    expect(rolling.poseQuestion).toMatchObject({
      kind: 'top',
      options: ['U', 'R', 'D', 'L'],
    })
    const aligned = completed(
      runInference(
        { ...front, heldFace: { stickers: face, top: 'U' } },
        settings,
      ),
    )
    expect(aligned.hypotheses).toHaveLength(1)
    expect(aligned.focus?.id).toBe('F-U')
    expect(aligned.poseQuestion).toBeNull()
  })

  it('reports violated clues and verifies bounded correction options', () => {
    const stickers = [...blank.stickers]
    stickers[faceletIndex('F', 1)] = 'R'
    const partial = completed(
      runInference({ ...blank, whiteLayer: true, stickers }, settings),
    )
    expect(partial.hypotheses[0]?.count).toBe(0n)
    expect(
      partial.conflicts.some(
        (line) => line.includes('F1') && line.includes('aligned white layer'),
      ),
    ).toBe(true)
    expect(partial.repairs).toContainEqual({
      label: 'Recheck F1: Green is feasible.',
      count: 1672151040n,
    })
    const heldFace = {
      stickers: Array<DraftFacelet>(9).fill('?'),
      top: 'B' as Face,
    }
    heldFace.stickers[4] = 'F'
    const impossible = completed(runInference({ ...blank, heldFace }, settings))
    expect(impossible.hypotheses).toHaveLength(0)
    expect(impossible.conflicts[0]).toMatch(/adjacent/)
    expect(impossible.repairs.length).toBeGreaterThan(0)
    expect(impossible.repairs.every(({ count }) => count > 0n)).toBe(true)
  })

  it('distinguishes a fully observed illegal cube from unsupported and limited work', () => {
    const flipped = [...home] as DraftFacelet[]
    ;[flipped[5], flipped[10]] = [flipped[10]!, flipped[5]!]
    const none = completed(
      runInference({ ...blank, stickers: flipped }, settings),
    )
    expect(none.hypotheses[0]?.count).toBe(0n)
    expect(none.conflicts.join(' ')).toMatch(/Edge flips/)
    expect(runInference({ ...blank, stickers: ['?'] }, settings)).toMatchObject(
      { kind: 'unsupported' },
    )
    expect(
      runInference(blank, settings, undefined, { ms: 0, work: 1 }, () => 0),
    ).toMatchObject({ kind: 'deadline' })
    expect(
      runInference(blank, settings, undefined, { ms: 10, work: 0 }, () => 0),
    ).toMatchObject({ kind: 'budget' })
  })
})
