import {
  applyAlgorithm,
  serializeCube,
  solvedCube,
  validateFacelets,
} from '../../core/cube'
import { formatAlgorithm, parseAlgorithm, type Move } from '../../core/notation'

export const SOLVER_NAME = 'Cube.js 1.3.2'
export const MAX_SOLVE_DEPTH = 22
export const SOLVED_FACELETS = serializeCube(solvedCube())

export type VerifiedSolution = Readonly<{
  moves: readonly Move[]
  algorithm: string
  htm: number
  qtm: number
}>

/** Independently replay the worker's answer in the exact engine before exposing it. */
export function verifySolution(
  facelets: string,
  answer: string,
): VerifiedSolution {
  const input = validateFacelets(facelets)
  if (input.kind !== 'valid')
    throw new Error('The solve input must be a complete legal cube.')
  const moves = parseAlgorithm(answer)
  if (moves.length > MAX_SOLVE_DEPTH)
    throw new Error('The answer exceeded the configured move limit.')
  if (serializeCube(applyAlgorithm(input.cube, moves)) !== SOLVED_FACELETS) {
    throw new Error('The solver answer failed independent replay.')
  }
  return {
    moves,
    algorithm: formatAlgorithm(moves),
    htm: moves.length,
    qtm: moves.reduce((total, move) => total + (move.amount === 2 ? 2 : 1), 0),
  }
}
