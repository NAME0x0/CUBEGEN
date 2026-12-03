import CubeJs from 'cubejs'
import { applyMove, serializeCube, validateFacelets } from '../../core/cube'
import { formatAlgorithm, FACES, type Move } from '../../core/notation'
import { MAX_SOLVE_DEPTH, SOLVED_FACELETS } from './verified'

type Answer =
  | { status: 'completed'; algorithm: string; initMs: number; solveMs: number }
  | { status: 'invalid' | 'budget' | 'error'; message: string }

let initialized = false
const turns: Move[] = FACES.flatMap((face) =>
  ([1, 2, 3] as const).map((amount) => ({ face, amount })),
)

// The fixed canonical center frame goes directly into Cube.js' upright search.
export function solveFacelets(
  facelets: string,
  progress: (status: 'initializing' | 'solving') => void,
): Answer {
  const validation = validateFacelets(facelets)
  if (validation.kind !== 'valid') {
    return {
      status: 'invalid',
      message: validation.diagnostics.map(({ message }) => message).join(' '),
    }
  }
  if (facelets === SOLVED_FACELETS) {
    return { status: 'completed', algorithm: '', initMs: 0, solveMs: 0 }
  }
  // Trivial states need no table warm-up and have an exact one-turn answer.
  const started = performance.now()
  const single = turns.find(
    (move) =>
      serializeCube(applyMove(validation.cube, move)) === SOLVED_FACELETS,
  )
  if (single) {
    return {
      status: 'completed',
      algorithm: formatAlgorithm([single]),
      initMs: 0,
      solveMs: performance.now() - started,
    }
  }
  let initMs = 0
  try {
    if (!initialized) {
      progress('initializing')
      const startInit = performance.now()
      CubeJs.initSolver()
      initialized = true
      initMs = performance.now() - startInit
    }
    progress('solving')
    const startSolve = performance.now()
    const algorithm = CubeJs.fromString(facelets).solveUpright(MAX_SOLVE_DEPTH)
    const solveMs = performance.now() - startSolve
    return !algorithm
      ? {
          status: 'budget',
          message: `The search exhausted its ${MAX_SOLVE_DEPTH}-move depth limit.`,
        }
      : { status: 'completed', algorithm, initMs, solveMs }
  } catch (cause) {
    return {
      status: 'error',
      message: cause instanceof Error ? cause.message : 'The solver failed.',
    }
  }
}
