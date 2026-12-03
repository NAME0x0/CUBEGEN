import {
  applyMove,
  serializeCube,
  toFacelets,
  whiteProgress,
  type Cube,
} from '../../core/cube'
import { FACE_BASES, FACELETS, dot } from '../../core/geometry'
import { invertAlgorithm, type Move } from '../../core/notation'
import { PALETTE } from '../sandbox/palette'

export type LessonStep = Readonly<{
  move: Move
  before: string
  after: string
  /** All 21 sticker positions in the turning slice, including its center. */
  layer: readonly number[]
  /** Positions whose visible color changes across this checkpoint. */
  changed: readonly number[]
  beforeWhite: Readonly<ReturnType<typeof whiteProgress>>
  afterWhite: Readonly<ReturnType<typeof whiteProgress>>
  direction: string
}>

export function compareFacelets(
  before: string,
  after: string,
): readonly number[] {
  return FACELETS.flatMap((_, index) =>
    before[index] === after[index] ? [] : [index],
  )
}

export const physicalTurn = {
  1: 'a quarter turn clockwise',
  2: 'a half turn in either direction',
  3: 'a quarter turn counterclockwise',
} as const

export function buildLesson(
  start: Cube,
  moves: readonly Move[],
): readonly LessonStep[] {
  let cube = start
  let facelets = toFacelets(start)
  return moves.map((move) => {
    const before = facelets.join('')
    const beforeWhite = whiteProgress(facelets)
    cube = applyMove(cube, move)
    facelets = toFacelets(cube)
    const after = facelets.join('')
    const axis = FACE_BASES[move.face].normal
    const color = PALETTE[move.face].name.toLowerCase()
    return {
      move,
      before,
      after,
      layer: FACELETS.flatMap(({ position }, index) =>
        dot(position, axis) === 1 ? [index] : [],
      ),
      changed: compareFacelets(before, after),
      beforeWhite,
      afterWhite: whiteProgress(facelets),
      direction: `Look straight at the ${color} center from outside the cube. Turn that face ${physicalTurn[move.amount]}.`,
    }
  })
}

export function verifyReportedMove(
  expected: Cube,
  actual: Cube,
  move: Move,
): Move | undefined {
  if (serializeCube(applyMove(expected, move)) !== serializeCube(actual)) return
  const inverse = invertAlgorithm([move])[0]!
  if (serializeCube(applyMove(actual, inverse)) === serializeCube(expected)) {
    return inverse
  }
}
