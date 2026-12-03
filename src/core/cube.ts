import {
  PROPER_POSES,
  canonicalFaceAt,
  clockwiseFacelets,
  faceletIndex,
  faceletLabel,
} from './geometry'
import { FACES, type Face, type Move } from './notation'

export type Piece = Readonly<{ piece: number; orientation: number }>
/** Each entry describes the piece occupying that slot. */
export type Cube = Readonly<{
  corners: readonly Piece[]
  edges: readonly Piece[]
}>

// Kociemba slot order and orientation reference sticker (first in each slot).
const corners = [
  ['U9', 'R1', 'F3'],
  ['U7', 'F1', 'L3'],
  ['U1', 'L1', 'B3'],
  ['U3', 'B1', 'R3'],
  ['D3', 'F9', 'R7'],
  ['D1', 'L9', 'F7'],
  ['D7', 'B9', 'L7'],
  ['D9', 'R9', 'B7'],
] as const
const edges = [
  ['U6', 'R2'],
  ['U8', 'F2'],
  ['U4', 'L2'],
  ['U2', 'B2'],
  ['D6', 'R8'],
  ['D2', 'F8'],
  ['D4', 'L8'],
  ['D8', 'B8'],
  ['F6', 'R4'],
  ['F4', 'L6'],
  ['B6', 'L4'],
  ['B4', 'R6'],
] as const

function key(colors: readonly string[]): string {
  return [...colors].sort().join('')
}

type Slot = Readonly<{
  name: string
  identity: string
  colors: readonly Face[]
  indices: readonly number[]
}>

function makeSlots(labels: readonly (readonly string[])[]): readonly Slot[] {
  return labels.map((group) => {
    const colors = group.map((label) => label[0] as Face)
    return {
      name: colors.join(''),
      identity: key(colors),
      colors,
      indices: group.map((label) =>
        faceletIndex(label[0] as Face, Number(label[1])),
      ),
    }
  })
}

export const cornerSlots = makeSlots(corners)
export const edgeSlots = makeSlots(edges)
const homeFacelets = FACES.flatMap((face) => Array<Face>(9).fill(face))
const centers = FACES.map((face) => faceletIndex(face, 5))
export const UNKNOWN = '?'
export type DraftFacelet = Face | typeof UNKNOWN
export type CenterScheme = Readonly<Record<Face, string>>
export const STANDARD_SCHEME = {
  U: 'U',
  R: 'R',
  F: 'F',
  D: 'D',
  L: 'L',
  B: 'B',
} as const satisfies CenterScheme
const standardPalettes = [
  FACES,
  ['W', 'R', 'G', 'Y', 'O', 'B'],
  ['white', 'red', 'green', 'yellow', 'orange', 'blue'],
] as const

export function solvedCube(): Cube {
  const solvedPiece = (_: unknown, piece: number): Piece => ({
    piece,
    orientation: 0,
  })
  return {
    corners: cornerSlots.map(solvedPiece),
    edges: edgeSlots.map(solvedPiece),
  }
}

export function toFacelets(cube: Cube): Face[] {
  const facelets = [...homeFacelets]
  for (const [pieces, slots] of [
    [cube.corners, cornerSlots],
    [cube.edges, edgeSlots],
  ] as const) {
    pieces.forEach(({ piece, orientation }, slot) => {
      const source = slots[piece]!.colors
      slots[slot]!.indices.forEach((index, offset) => {
        facelets[index] =
          source[(offset - orientation + source.length) % source.length]!
      })
    })
  }
  return facelets
}

export function serializeCube(cube: Cube): string {
  return toFacelets(cube).join('')
}

export type Diagnostic = Readonly<{
  code:
    | 'length'
    | 'domain'
    | 'center-scheme'
    | 'center'
    | 'incomplete'
    | 'color-count'
    | 'piece-identity'
    | 'duplicate-piece'
    | 'missing-piece'
    | 'corner-chirality'
    | 'edge-flip'
    | 'corner-twist'
    | 'permutation-parity'
  message: string
  /** Zero-based indices in URFDLB order. */
  facelets: readonly number[]
}>

export type Validation =
  | Readonly<{ kind: 'valid'; cube: Cube }>
  | Readonly<{
      kind: 'invalid' | 'incomplete'
      diagnostics: readonly Diagnostic[]
    }>

function readPieces(
  facelets: readonly DraftFacelet[],
  slots: typeof cornerSlots,
  type: 'corner' | 'edge',
  complete: boolean,
  diagnostics: Diagnostic[],
): (Piece | undefined)[] {
  const occurrences = slots.map((): number[] => [])
  const pieces = slots.map(({ name, indices }) => {
    const colors = indices.map((index) => facelets[index]!)
    if (colors.includes(UNKNOWN)) return
    const identity = key(colors)
    const piece = slots.findIndex((slot) => slot.identity === identity)
    if (piece === -1) {
      diagnostics.push({
        code: 'piece-identity',
        message: `${name} contains an impossible ${type} (${colors.join('')}).`,
        facelets: indices,
      })
      return
    }
    occurrences[piece]!.push(...indices)
    const reference = slots[piece]!.colors
    const orientation = colors.indexOf(reference[0]!)
    if (
      !reference.every(
        (color, offset) =>
          colors[(offset + orientation) % colors.length] === color,
      )
    ) {
      diagnostics.push({
        code: 'corner-chirality',
        message: `The ${slots[piece]!.name} corner at ${name} has mirrored sticker order.`,
        facelets: indices,
      })
      return
    }
    return { piece, orientation }
  })
  occurrences.forEach((indices, piece) => {
    const { name, colors } = slots[piece]!
    if (indices.length > colors.length) {
      diagnostics.push({
        code: 'duplicate-piece',
        message: `${name} appears more than once.`,
        facelets: indices,
      })
    }
    if (complete && indices.length === 0) {
      diagnostics.push({
        code: 'missing-piece',
        message: `${name} is missing.`,
        facelets: [],
      })
    }
  })
  return pieces
}

function parity(pieces: readonly Piece[]): number {
  let odd = 0
  pieces.forEach(({ piece }, slot) => {
    for (let earlier = 0; earlier < slot; earlier++) {
      if (pieces[earlier]!.piece > piece) odd ^= 1
    }
  })
  return odd
}

function orientations(
  pieces: readonly (Piece | undefined)[],
  slots: typeof cornerSlots,
  modulus: 2 | 3,
  diagnostics: Diagnostic[],
) {
  if (!pieces.every((piece) => piece !== undefined)) return
  const sum = pieces.reduce((total, piece) => total + piece.orientation, 0)
  if (sum % modulus === 0) return
  diagnostics.push({
    code: modulus === 2 ? 'edge-flip' : 'corner-twist',
    message:
      modulus === 2
        ? 'Edge flips must sum to an even number.'
        : 'Corner twists must sum to a multiple of three.',
    facelets: pieces.flatMap((piece, slot) =>
      piece.orientation ? slots[slot]!.indices : [],
    ),
  })
}

/**
 * Strings use one symbol per facelet. Arrays also accept longer color names
 * through a deliberately supplied scheme. Successful states use face IDs.
 */
export function validateFacelets(
  input: string | readonly unknown[],
  scheme: CenterScheme = STANDARD_SCHEME,
): Validation {
  const source = [...input]
  if (source.length !== 54) {
    return {
      kind: 'invalid',
      diagnostics: [
        {
          code: 'length',
          message: `Expected 54 facelets, received ${source.length}.`,
          facelets: [],
        },
      ],
    }
  }
  const colors = FACES.map((face) => scheme[face])
  const badScheme =
    new Set(colors).size !== 6 ||
    colors.some(
      (color) =>
        typeof color !== 'string' || color.trim() === '' || color === UNKNOWN,
    )
  const lowerColors = colors.map((color) =>
    typeof color === 'string' ? color.trim().toLowerCase() : color,
  )
  const standardPalette = standardPalettes.find((palette) =>
    palette.every((color) => lowerColors.includes(color.toLowerCase())),
  )
  if (
    badScheme ||
    (standardPalette &&
      !PROPER_POSES.some((pose) =>
        FACES.every(
          (face, index) =>
            lowerColors[index] ===
            standardPalette[
              FACES.indexOf(canonicalFaceAt(pose, face))
            ]!.toLowerCase(),
        ),
      ))
  ) {
    return {
      kind: 'invalid',
      diagnostics: [
        {
          code: 'center-scheme',
          message:
            'Center colors must be distinct. A rearrangement of the standard scheme must be a proper cube rotation.',
          facelets: centers,
        },
      ],
    }
  }

  const domainErrors = source.flatMap((value, index) =>
    value === UNKNOWN || (typeof value === 'string' && colors.includes(value))
      ? []
      : [index],
  )
  if (domainErrors.length) {
    return {
      kind: 'invalid',
      diagnostics: [
        {
          code: 'domain',
          message: `Unsupported sticker color at ${domainErrors.map(faceletLabel).join(', ')}.`,
          facelets: domainErrors,
        },
      ],
    }
  }
  const facelets = source.map((value) =>
    value === UNKNOWN ? UNKNOWN : FACES[colors.indexOf(value as string)]!,
  )
  const diagnostics: Diagnostic[] = []
  const unknowns = facelets.flatMap((value, index) =>
    value === UNKNOWN ? [index] : [],
  )
  centers.forEach((index, offset) => {
    const expected = FACES[offset]!
    if (facelets[index] !== expected && facelets[index] !== UNKNOWN) {
      diagnostics.push({
        code: 'center',
        message: `${faceletLabel(index)} must match the supplied ${expected} center.`,
        facelets: [index],
      })
    }
  })
  if (unknowns.length) {
    diagnostics.push({
      code: 'incomplete',
      message: `${unknowns.length} unknown ${unknowns.length === 1 ? 'sticker remains' : 'stickers remain'}.`,
      facelets: unknowns,
    })
  }
  const complete = unknowns.length === 0
  FACES.forEach((face, offset) => {
    const indices = facelets.flatMap((value, index) =>
      value === face ? [index] : [],
    )
    if (indices.length > 9 || (complete && indices.length < 9)) {
      diagnostics.push({
        code: 'color-count',
        message: `Expected nine ${colors[offset]} stickers, found ${indices.length}.`,
        facelets: indices,
      })
    }
  })
  const readCorners = readPieces(
    facelets,
    cornerSlots,
    'corner',
    complete,
    diagnostics,
  )
  const readEdges = readPieces(
    facelets,
    edgeSlots,
    'edge',
    complete,
    diagnostics,
  )
  orientations(readEdges, edgeSlots, 2, diagnostics)
  orientations(readCorners, cornerSlots, 3, diagnostics)
  if (
    readEdges.every((piece) => piece !== undefined) &&
    readCorners.every((piece) => piece !== undefined)
  ) {
    const uniqueEdges =
      new Set(readEdges.map(({ piece }) => piece)).size === edgeSlots.length
    const uniqueCorners =
      new Set(readCorners.map(({ piece }) => piece)).size === cornerSlots.length
    if (
      uniqueEdges &&
      uniqueCorners &&
      parity(readEdges) !== parity(readCorners)
    ) {
      diagnostics.push({
        code: 'permutation-parity',
        message: 'Corner and edge permutations have different parity.',
        facelets: [],
      })
    }
    if (diagnostics.length === 0) {
      return { kind: 'valid', cube: { corners: readCorners, edges: readEdges } }
    }
  }
  return {
    kind: diagnostics.every(({ code }) => code === 'incomplete')
      ? 'incomplete'
      : 'invalid',
    diagnostics,
  }
}

/** Apply first, then second. Orientations are cyclic offsets in the slot order. */
export function compose(first: Cube, second: Cube): Cube {
  const combine = (
    before: readonly Piece[],
    after: readonly Piece[],
    modulus: number,
  ) =>
    after.map(({ piece, orientation }) => {
      const source = before[piece]!
      return {
        piece: source.piece,
        orientation: (source.orientation + orientation) % modulus,
      }
    })
  return {
    corners: combine(first.corners, second.corners, 3),
    edges: combine(first.edges, second.edges, 2),
  }
}

// Derive transforms from exact integer layer motion. Independent fixtures
// exercise all labels and check the cubie composition against those transforms.
const turns = new Map(
  FACES.map((face) => {
    const decoded = validateFacelets(
      clockwiseFacelets(face).map((source) => homeFacelets[source]!),
    )
    if (decoded.kind !== 'valid')
      throw new Error(`Invalid internal ${face} transform`)
    const half = compose(decoded.cube, decoded.cube)
    return [face, [decoded.cube, half, compose(half, decoded.cube)] as const]
  }),
)

export function applyMove(cube: Cube, move: Move): Cube {
  return compose(cube, turns.get(move.face)![move.amount - 1]!)
}

export function applyAlgorithm(cube: Cube, moves: readonly Move[]): Cube {
  return moves.reduce(applyMove, cube)
}

export function whiteProgress(facelets: readonly Face[]) {
  const face = facelets.slice(0, 9).every((color) => color === 'U')
  const sides = (['R', 'F', 'L', 'B'] as const).every((side) => {
    const start = faceletIndex(side, 1)
    return facelets.slice(start, start + 3).every((color) => color === side)
  })
  return { face, layer: face && sides }
}
