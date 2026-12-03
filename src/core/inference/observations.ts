import { UNKNOWN, type DraftFacelet } from '../cube'
import {
  FACE_BASES,
  PROPER_POSES,
  canonicalFaceAt,
  dot,
  faceletIndex,
  faceletLabel,
  type Pose,
  type Vector,
} from '../geometry'
import { FACES, type Face } from '../notation'

export interface ObservationInput {
  stickers: readonly DraftFacelet[]
  whiteFace: boolean
  whiteLayer: boolean
  yellowFace: boolean
  /** Exterior front grid, row-major, plus the separately observed top center. */
  heldFace: { stickers: readonly DraftFacelet[]; top: DraftFacelet } | null
}

export interface ObservationHypothesis {
  id: string
  label: string
  domains: readonly number[]
  conflicts: readonly string[]
  front: Face | null
  top: Face | null
  /** Maps each held front grid cell to its canonical index. */
  heldIndices: readonly number[]
}

export function defaultObservations(): ObservationInput {
  return {
    stickers: Array<DraftFacelet>(54).fill(UNKNOWN),
    whiteFace: false,
    whiteLayer: false,
    yellowFace: false,
    heldFace: null,
  }
}

export function colorMask(face: Face): number {
  return 1 << FACES.indexOf(face)
}

function checkStickers(stickers: readonly DraftFacelet[], size: number) {
  if (stickers.length !== size) {
    throw new RangeError(
      `Expected ${size} stickers, received ${stickers.length}.`,
    )
  }
  for (const color of stickers) {
    if (color !== UNKNOWN && !FACES.includes(color)) {
      throw new TypeError(`Unsupported sticker color: ${String(color)}.`)
    }
  }
}

function heldIndices(pose: Pose, front: Face): number[] {
  const { down, right } = FACE_BASES[front]
  return Array.from({ length: 9 }, (_, offset) => {
    const external: Vector = [(offset % 3) - 1, 1 - Math.floor(offset / 3), 1]
    // Each pose column is the external image of a canonical axis.
    const canonical: Vector = [
      dot(pose[0], external),
      dot(pose[1], external),
      dot(pose[2], external),
    ]
    const row = dot(down, canonical) + 1
    const column = dot(right, canonical) + 1
    return faceletIndex(front, row * 3 + column + 1)
  })
}

type Frame = Pick<
  ObservationHypothesis,
  'id' | 'label' | 'front' | 'top' | 'heldIndices'
>

function intersect(
  input: ObservationInput,
  frame: Frame,
): ObservationHypothesis {
  const domains = Array<number>(54).fill((1 << FACES.length) - 1)
  const sources = Array.from({ length: 54 }, (): string[] => [])
  function observe(index: number, color: DraftFacelet, source: string) {
    if (color === UNKNOWN) return
    domains[index] = domains[index]! & colorMask(color)
    sources[index]!.push(`${source} requires ${color}`)
  }

  for (const face of FACES) {
    observe(faceletIndex(face, 5), face, 'fixed center')
    for (let number = 1; number <= 9; number++) {
      const index = faceletIndex(face, number)
      observe(index, input.stickers[index]!, 'canonical sticker')
      if (input.whiteFace && face === 'U')
        observe(index, face, 'solved white face')
      if (input.yellowFace && face === 'D')
        observe(index, face, 'solved yellow face')
      if (input.whiteLayer && (face === 'U' || (face !== 'D' && number <= 3))) {
        observe(index, face, 'aligned white layer')
      }
    }
  }
  input.heldFace?.stickers.forEach((color, offset) => {
    observe(frame.heldIndices[offset]!, color, `held front cell ${offset + 1}`)
  })
  const conflicts = domains.flatMap((domain, index) =>
    domain === 0
      ? [`${faceletLabel(index)}: ${sources[index]!.join(', ')}.`]
      : [],
  )
  return { ...frame, domains, conflicts }
}

/** Invalid sticker lengths or symbols throw. Incompatible held centers yield no frame. */
export function buildHypotheses(
  input: ObservationInput,
): readonly ObservationHypothesis[] {
  checkStickers(input.stickers, 54)
  const held = input.heldFace
  if (!held) {
    return [
      intersect(input, {
        id: 'canonical',
        label: 'Canonical orientation',
        front: null,
        top: null,
        heldIndices: [],
      }),
    ]
  }
  checkStickers(held.stickers, 9)
  checkStickers([held.top], 1)
  const center = held.stickers[4]!
  return PROPER_POSES.flatMap((pose) => {
    const front = canonicalFaceAt(pose, 'F')
    const top = canonicalFaceAt(pose, 'U')
    if (
      (center !== UNKNOWN && center !== front) ||
      (held.top !== UNKNOWN && held.top !== top)
    ) {
      return []
    }
    return [
      intersect(input, {
        id: `${front}-${top}`,
        label: `Front ${front}, top ${top}`,
        front,
        top,
        heldIndices: heldIndices(pose, front),
      }),
    ]
  })
}
