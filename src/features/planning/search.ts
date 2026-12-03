import {
  FACES,
  formatAlgorithm,
  parseAlgorithm,
  type Move,
} from '../../core/notation'
import { readKnownAlgorithms } from './preferences'
import { prepareVerifier } from './verifier'
import {
  PLANNING_CANDIDATE_LIMIT,
  PLANNING_DEADLINE_MS,
  PLANNING_WORD_LIMIT,
  PLANNING_WORK_LIMIT,
  stoppedPlanning,
  type PlanningCandidate,
  type PlanningOutcome,
  type PlanningRequest,
  type ProofCertificate,
} from './types'

class ProofLimit extends Error {}

function candidates(knownAlgorithms: string): readonly (readonly Move[])[] {
  const { words } = readKnownAlgorithms(knownAlgorithms)
  const single = FACES.flatMap((face) =>
    ([1, 2, 3] as const).map((amount): Move[] => [{ face, amount }]),
  )
  const seen = new Map<string, readonly Move[]>()
  for (const word of [...single, ...words])
    seen.set(formatAlgorithm(word), word)
  // The bounded two-turn supplement rotates through starting faces and uses
  // different faces so that it contributes words outside the single turns.
  for (let offset = 1; offset < FACES.length; offset++) {
    for (const [index, face] of FACES.entries()) {
      if (seen.size >= PLANNING_CANDIDATE_LIMIT) return [...seen.values()]
      const word: Move[] = [
        { face, amount: 1 },
        {
          face: FACES[(index + offset) % FACES.length]!,
          amount: offset % 2 === 1 ? 1 : 3,
        },
      ]
      seen.set(formatAlgorithm(word), word)
    }
  }
  return [...seen.values()]
}

export function runPlanning(
  request: PlanningRequest,
  progress: (message: string) => void = () => {},
  limits: { ms: number; work: number } = {
    ms: PLANNING_DEADLINE_MS,
    work: PLANNING_WORK_LIMIT,
  },
  now: () => number = () => performance.now(),
): PlanningOutcome {
  const start = now()
  let work = 0
  let tested = 0
  function check() {
    if (now() - start >= limits.ms) {
      throw new ProofLimit('Proof deadline reached. The result is unknown.')
    }
    if (++work > limits.work) {
      throw new ProofLimit('Proof work limit reached. The result is unknown.')
    }
  }

  try {
    const direct = request.mode === 'verify'
    const words = direct
      ? [parseAlgorithm(request.word)]
      : candidates(request.knownAlgorithms)
    if (
      direct &&
      (words[0]!.length === 0 || words[0]!.length > PLANNING_WORD_LIMIT)
    ) {
      return stoppedPlanning(
        `Enter one to ${PLANNING_WORD_LIMIT} outer turns to verify a sequence.`,
      )
    }
    progress('Counting every compatible cube and pose…')
    const verifier = prepareVerifier(request.input, check)
    if (verifier.kind !== 'ready') {
      return {
        ...stoppedPlanning(verifier.reason),
        tested: 0,
        kind: verifier.kind === 'empty' ? 'empty' : 'unknown',
      }
    }
    if (!direct && verifier.goalAlreadySatisfied) {
      const stationary = verifier.verify([])
      if (stationary.kind !== 'certified') {
        return {
          ...stoppedPlanning(stationary.reason),
          kind: stationary.kind === 'rejected' ? 'no-plan' : 'unknown',
          tested: 0,
        }
      }
      return {
        ...stoppedPlanning(
          'The goal already holds for every compatible cube and pose.',
        ),
        tested: 0,
        kind: 'already',
      }
    }
    const certificates: ProofCertificate[] = []
    const exploration: PlanningCandidate[] = []
    for (const word of words) {
      check()
      if (tested % 6 === 0)
        progress(`Checking sequence ${tested + 1} of ${words.length} exactly…`)
      const result = verifier.verify(word)
      if (result.kind === 'unknown')
        return { ...stoppedPlanning(result.reason), tested }
      tested++
      if (result.kind === 'certified') {
        certificates.push(result.certificate)
      } else if (exploration.length < 6) {
        exploration.push({ word: formatAlgorithm(word), reason: result.reason })
      }
    }
    check()
    return {
      kind: certificates.length ? 'complete' : 'no-plan',
      message: certificates.length
        ? 'Each option reaches the goal for every compatible cube and pose.'
        : direct
          ? exploration[0]!.reason
          : 'No sequence in the bounded search reached the goal with the requested protections in every case.',
      tested,
      certificates,
      exploration,
    }
  } catch (cause) {
    const message =
      cause instanceof Error
        ? cause.message
        : 'Could not verify this planning request.'
    return { ...stoppedPlanning(message), tested }
  }
}
