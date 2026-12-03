import { describe, expect, it } from 'vitest'
import { UNKNOWN, type DraftFacelet } from '../cube'
import { faceletIndex } from '../geometry'
import { FACES, type Face } from '../notation'
import { buildHypotheses, colorMask, defaultObservations } from './observations'

function capture(center: DraftFacelet = UNKNOWN, top: DraftFacelet = UNKNOWN) {
  const stickers = Array<DraftFacelet>(9).fill(UNKNOWN)
  stickers[4] = center
  return { stickers, top }
}

describe('canonical observations', () => {
  it('applies only the six physical centers to a blank draft', () => {
    const input = defaultObservations()
    expect(input.stickers).toEqual(Array(54).fill('?'))
    expect(buildHypotheses(input)).toEqual([
      {
        id: 'canonical',
        label: expect.any(String),
        front: null,
        top: null,
        heldIndices: [],
        conflicts: [],
        domains: FACES.flatMap((_, index) => [
          63,
          63,
          63,
          63,
          2 ** index,
          63,
          63,
          63,
          63,
        ]),
      },
    ])
  })

  it.each(['whiteFace', 'whiteLayer', 'yellowFace'] as const)(
    'constrains exactly the stickers of %s',
    (macro) => {
      const [result] = buildHypotheses({
        ...defaultObservations(),
        [macro]: true,
      })
      const asserted = new Set<number>()
      const face = macro === 'yellowFace' ? 'D' : 'U'
      for (let n = 1; n <= 9; n++) asserted.add(faceletIndex(face, n))
      if (macro === 'whiteLayer') {
        for (const side of ['R', 'F', 'L', 'B'] as const) {
          for (const n of [1, 2, 3]) asserted.add(faceletIndex(side, n))
        }
      }
      expect(asserted.size).toBe(macro === 'whiteLayer' ? 21 : 9)
      for (const side of FACES) {
        for (let n = 1; n <= 9; n++) {
          const index = faceletIndex(side, n)
          const expected = asserted.has(index) || n === 5 ? colorMask(side) : 63
          expect(result!.domains[index]).toBe(expected)
        }
      }
    },
  )

  it('retains every conflicting source at the affected sticker', () => {
    const input = defaultObservations()
    const stickers = [...input.stickers]
    stickers[0] = 'R'
    stickers[4] = 'D'
    const heldFace = capture('U', 'B')
    heldFace.stickers[0] = 'L'
    const [frame] = buildHypotheses({
      ...input,
      stickers,
      whiteLayer: true,
      whiteFace: true,
      heldFace,
    })
    expect(frame!.domains[0]).toBe(0)
    expect(frame!.domains[4]).toBe(0)
    expect(frame!.conflicts).toHaveLength(2)
    const [corner, center] = frame!.conflicts
    for (const source of [
      'U1',
      'canonical sticker requires R',
      'solved white face requires U',
      'aligned white layer requires U',
      'held front cell 1 requires L',
    ]) {
      expect(corner).toContain(source)
    }
    expect(center).toContain('U5')
    expect(center).toContain('fixed center requires U')
    expect(center).toContain('canonical sticker requires D')
  })
})

describe('held front capture', () => {
  // Neighboring faces at the upper, right, lower and left edge of each exterior grid.
  const neighbors: Record<Face, readonly Face[]> = {
    U: ['B', 'R', 'F', 'L'],
    R: ['U', 'B', 'D', 'F'],
    F: ['U', 'R', 'D', 'L'],
    D: ['F', 'R', 'B', 'L'],
    L: ['U', 'F', 'D', 'B'],
    B: ['U', 'L', 'D', 'R'],
  }
  const rolls = [
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
    [3, 6, 9, 2, 5, 8, 1, 4, 7],
    [9, 8, 7, 6, 5, 4, 3, 2, 1],
    [7, 4, 1, 8, 5, 2, 9, 6, 3],
  ]

  it('keeps each of the 24 rotations and maps all nine cells without reflection', () => {
    const heldFace = capture()
    heldFace.stickers[1] = 'B'
    const frames = buildHypotheses({ ...defaultObservations(), heldFace })
    expect(frames).toHaveLength(24)
    expect(new Set(frames.map(({ id }) => id)).size).toBe(24)
    for (const face of FACES) {
      neighbors[face].forEach((top, roll) => {
        const frame = frames.find(
          (item) => item.front === face && item.top === top,
        )!
        const indices = rolls[roll]!.map((number) => faceletIndex(face, number))
        expect(frame.heldIndices).toEqual(indices)
        expect(frame.domains[indices[1]!]).toBe(colorMask('B'))
        expect(frame.conflicts).toEqual([])
      })
    }
  })

  it.each([
    ['?', 'F', 4],
    ['L', '?', 4],
    ['B', 'D', 1],
    ['L', 'L', 0],
    ['U', 'D', 0],
  ] as const)(
    'filters front %s and top %s to %i frames',
    (center, top, count) => {
      const frames = buildHypotheses({
        ...defaultObservations(),
        heldFace: capture(center, top),
      })
      expect(frames).toHaveLength(count)
      for (const frame of frames) {
        if (center !== UNKNOWN) expect(frame.front).toBe(center)
        if (top !== UNKNOWN) expect(frame.top).toBe(top)
      }
    },
  )

  it('keeps conflicting evidence specific to its roll', () => {
    const heldFace = capture('F')
    heldFace.stickers[1] = 'R'
    const frames = buildHypotheses({
      ...defaultObservations(),
      heldFace,
      whiteLayer: true,
    })
    expect(frames).toHaveLength(4)
    const conflicts = frames.filter(({ conflicts }) => conflicts.length > 0)
    expect(conflicts.map(({ id }) => id)).toEqual(['F-U'])
    expect(conflicts[0]!.conflicts[0]).toContain('F2')
  })

  it('rejects malformed sticker grids and unrecognized colors', () => {
    const input = defaultObservations()
    expect(() => buildHypotheses({ ...input, stickers: [] })).toThrow('54')
    expect(() =>
      buildHypotheses({ ...input, heldFace: { stickers: [], top: '?' } }),
    ).toThrow('9')
    expect(() =>
      buildHypotheses({
        ...input,
        heldFace: { ...capture(), top: 'X' as Face },
      }),
    ).toThrow('color')
  })
})
