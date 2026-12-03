import {
  FACELETS,
  PROPER_POSES,
  canonicalFaceAt,
  clockwiseFacelets,
} from '../../core/geometry'
import { countDomains } from '../../core/inference/exact'
import { buildHypotheses, colorMask } from '../../core/inference/observations'
import { FACES, type Move } from '../../core/notation'
import type {
  Predicate,
  PreparedVerifier,
  ProofCase,
  ProofInput,
  WordProof,
} from './types'

export const PROOF_VERSION = 'cubegen-exact-v1'

const identity = FACELETS.map((_, index) => index)
const turnSources = new Map(
  FACES.map((face) => {
    const quarter = clockwiseFacelets(face)
    const half = quarter.map((source) => quarter[source]!)
    const prime = quarter.map((source) => half[source]!)
    return [face, [identity, quarter, half, prime]] as const
  }),
)
const poses = new Map(
  PROPER_POSES.map((pose) => [
    `${canonicalFaceAt(pose, 'F')}-${canonicalFaceAt(pose, 'U')}`,
    pose,
  ]),
)

export function prepareVerifier(
  input: ProofInput,
  check?: () => void,
): PreparedVerifier {
  check?.()
  if (input.frame === 'physical' && !input.observations.heldFace) {
    return {
      kind: 'unsupported',
      reason:
        'Capture the held front face and top center to establish the physical move directions.',
    }
  }
  const request = structuredClone(input)
  const predicates = [request.goal, ...request.protected]
  if (
    (request.frame !== 'canonical' && request.frame !== 'physical') ||
    predicates.some(
      ({ stickers }) =>
        stickers.length === 0 ||
        stickers.some(
          ({ index, color }) =>
            !Number.isInteger(index) ||
            index < 0 ||
            index >= identity.length ||
            !FACES.includes(color),
        ),
    )
  ) {
    return {
      kind: 'unsupported',
      reason: 'Goals and protections require valid canonical stickers.',
    }
  }

  const cachedCounts = new Map<string, bigint>()
  function count(domains: readonly number[]) {
    check?.()
    const key = domains.join(',')
    const prior = cachedCounts.get(key)
    if (prior !== undefined) return prior
    const exact = countDomains(domains, check)
    cachedCounts.set(key, exact)
    return exact
  }

  // Pull the final sticker requirements back to the original cube before
  // intersecting them with the observation domains.
  function countMatching(
    domains: readonly number[],
    predicate: Predicate,
    sources: readonly number[],
  ) {
    check?.()
    const restricted = [...domains]
    for (const { index, color } of predicate.stickers) {
      const source = sources[index]!
      const mask = restricted[source]! & colorMask(color)
      if (mask === 0) return 0n
      restricted[source] = mask
    }
    return count(restricted)
  }

  const belief = buildHypotheses(request.observations).flatMap((hypothesis) => {
    const compatible = count(hypothesis.domains)
    if (compatible === 0n) return []
    const goalBefore = countMatching(hypothesis.domains, request.goal, identity)
    const pose =
      request.frame === 'physical'
        ? poses.get(`${hypothesis.front}-${hypothesis.top}`)!
        : undefined
    return [{ hypothesis, pose, compatible, goalBefore }]
  })
  if (belief.length === 0) {
    return {
      kind: 'empty',
      reason: 'The observations admit no legal cube in the chosen frame.',
    }
  }

  function verify(word: readonly Move[]): WordProof {
    check?.()
    if (
      word.some(
        ({ face, amount }) =>
          !turnSources.has(face) || ![1, 2, 3].includes(amount),
      )
    ) {
      return {
        kind: 'unknown',
        reason: 'The sequence requires supported outer-face turns.',
      }
    }
    const sequence = word.map((move) => ({ ...move }))
    const cases: ProofCase[] = []
    for (const { hypothesis, pose, compatible, goalBefore } of belief) {
      const { id, label, domains } = hypothesis
      const canonicalWord = pose
        ? sequence.map(({ face, amount }) => ({
            face: canonicalFaceAt(pose, face),
            amount,
          }))
        : sequence
      const sources: (readonly number[])[] = [identity]
      for (const { face, amount } of canonicalWord) {
        check?.()
        const prior = sources[sources.length - 1]!
        // The new turn first names a source in the previous prefix. That
        // prefix then names the source in the original cube.
        sources.push(
          turnSources.get(face)![amount]!.map((source) => prior[source]!),
        )
      }

      const end = canonicalWord.length
      const goalAfter = countMatching(domains, request.goal, sources[end]!)
      if (goalAfter !== compatible) {
        return {
          kind: 'rejected',
          reason: `The goal fails for a compatible cube in ${label}.`,
        }
      }
      const steps =
        request.protectEveryStep || end === 0
          ? Array.from(sources.keys())
          : [0, end]
      const protections: ProofCase['protections'][number][] = []
      for (const predicate of request.protected) {
        const checks: { step: number; count: bigint }[] = []
        for (const step of steps) {
          const matching = countMatching(domains, predicate, sources[step]!)
          if (matching !== compatible) {
            return {
              kind: 'rejected',
              reason: `Protection “${predicate.label}” fails at step ${step} in ${label}.`,
            }
          }
          checks.push({ step, count: matching })
        }
        protections.push({ id: predicate.id, checks })
      }
      cases.push({
        id,
        label,
        compatible,
        goalBefore,
        goalAfter,
        canonicalWord,
        protections,
      })
    }
    return {
      kind: 'certified',
      certificate: {
        version: PROOF_VERSION,
        method: 'exact-domain-count',
        result: 'certified',
        input: structuredClone(request),
        sequence,
        cases,
      },
    }
  }

  return {
    kind: 'ready',
    goalAlreadySatisfied: belief.every(
      ({ compatible, goalBefore }) => compatible === goalBefore,
    ),
    verify,
  }
}
