import { UNKNOWN, validateFacelets, type DraftFacelet } from '../../core/cube'
import { FACELETS, faceletLabel } from '../../core/geometry'
import { FACES, type Face } from '../../core/notation'
import {
  analyzeDomains,
  countDomains,
  SAMPLE_METHOD,
} from '../../core/inference/exact'
import {
  buildHypotheses,
  colorMask,
  type ObservationHypothesis,
  type ObservationInput,
} from '../../core/inference/observations'
import { PALETTE } from '../sandbox/palette'
import {
  ENUMERATION_CAP,
  INFERENCE_DEADLINE_MS,
  INFERENCE_WORK_LIMIT,
  REPAIR_CHECK_CAP,
  SAMPLE_CAP,
  type InferenceFocus,
  type InferenceOutcome,
  type InferenceSettings,
  type PoseQuestion,
  type Repair,
  type StickerQuestion,
} from './types'

const fixedView: readonly Face[] = ['U', 'F', 'R']
const alphabet: readonly DraftFacelet[] = [...FACES, UNKNOWN]
const sampleSeed = 20261202
type Counted = Readonly<{ hypothesis: ObservationHypothesis; count: bigint }>

class Limit extends Error {
  constructor(
    readonly kind: 'deadline' | 'budget',
    message: string,
  ) {
    super(message)
  }
}

function validStickers(stickers: unknown, length: number): boolean {
  return (
    Array.isArray(stickers) &&
    stickers.length === length &&
    Array.from(stickers).every((sticker) => alphabet.includes(sticker))
  )
}

function supported(
  input: ObservationInput,
  settings: InferenceSettings,
): boolean {
  return (
    validStickers(input.stickers, 54) &&
    [input.whiteFace, input.whiteLayer, input.yellowFace].every(
      (flag) => typeof flag === 'boolean',
    ) &&
    (input.heldFace === null ||
      (validStickers(input.heldFace.stickers, 9) &&
        alphabet.includes(input.heldFace.top))) &&
    Array.isArray(settings.visibleFaces) &&
    settings.visibleFaces.every((face) => FACES.includes(face)) &&
    Number.isFinite(settings.rotationPenalty) &&
    settings.rotationPenalty >= 0 &&
    settings.rotationPenalty <= 8
  )
}

function poseQuestion(
  input: ObservationInput,
  settings: InferenceSettings,
  viable: readonly Counted[],
): PoseQuestion | null {
  if (!input.heldFace || settings.skipPoseQuestion || viable.length < 2)
    return null
  for (const kind of ['front', 'top'] as const) {
    const options = FACES.filter((face) =>
      viable.some(({ hypothesis }) => hypothesis[kind] === face),
    )
    if (options.length > 1) {
      return {
        kind,
        options,
        prompt:
          kind === 'front'
            ? 'What is the center color of the front face you entered?'
            : 'Which adjacent center is above that face in your view?',
      }
    }
  }
  return null
}

export function bestStickerQuestion(
  hypothesis: ObservationHypothesis,
  partitions: readonly (readonly bigint[])[],
  count: bigint,
  settings: InferenceSettings,
): StickerQuestion | null {
  if (count === 0n) return null
  const immediate =
    hypothesis.front && hypothesis.top
      ? [hypothesis.front, hypothesis.top]
      : fixedView
  const accessible = new Set(settings.visibleFaces)
  const skipped = new Set(settings.skipped)
  const total = Number(count)
  let best: StickerQuestion | null = null
  partitions.forEach((counts, index) => {
    const face = FACELETS[index]!.face
    if (
      !accessible.has(face) ||
      skipped.has(index) ||
      counts.filter((value) => value > 0n).length < 2
    )
      return
    const entropy = counts.reduce((bits, value) => {
      if (value === 0n) return bits
      const probability = Number(value) / total
      return bits - probability * Math.log2(probability)
    }, 0)
    const cost = immediate.includes(face) ? 0 : settings.rotationPenalty
    const score = entropy - cost
    if (!best || score > best.score + 1e-12)
      best = { index, entropy, cost, score, counts }
  })
  return best
}

function verifyCandidates(
  candidates: readonly string[],
  hypothesis: ObservationHypothesis,
  expected: number,
): void {
  if (
    candidates.length !== expected ||
    new Set(candidates).size !== candidates.length
  ) {
    throw new Error(
      'Candidate generation returned an unexpected number of distinct cubes.',
    )
  }
  for (const candidate of candidates) {
    const legal = validateFacelets(candidate)
    if (
      legal.kind !== 'valid' ||
      Array.from(candidate).some(
        (color, index) =>
          (hypothesis.domains[index]! & colorMask(color as Face)) === 0,
      )
    )
      throw new Error('A candidate failed independent state validation.')
  }
}

function focus(
  selected: Counted,
  settings: InferenceSettings,
  check: () => void,
): InferenceFocus {
  const { hypothesis, count } = selected
  const analysis = analyzeDomains(hypothesis.domains, check)
  if (analysis.count !== count)
    throw new Error('The count changed when computing answer partitions.')
  const small = count <= BigInt(ENUMERATION_CAP)
  const candidates = small
    ? analysis.enumerate(ENUMERATION_CAP)
    : analysis.sample(SAMPLE_CAP, sampleSeed)
  verifyCandidates(candidates, hypothesis, small ? Number(count) : SAMPLE_CAP)
  return {
    id: hypothesis.id,
    label: hypothesis.label,
    count,
    partitions: analysis.partitions,
    question: bestStickerQuestion(
      hypothesis,
      analysis.partitions,
      count,
      settings,
    ),
    candidates,
    candidateKind: small ? 'enumeration' : 'sample',
    sampleMethod: small ? 'Complete enumeration' : SAMPLE_METHOD,
  }
}

const macroNames = {
  whiteFace: 'white face',
  whiteLayer: 'whole white layer',
  yellowFace: 'yellow face',
} as const

function repairVariants(input: ObservationInput, conflicts: readonly string[]) {
  const variants: {
    input: ObservationInput
    label: string
    index?: number
    heldIndex?: number
    original?: Face
  }[] = []
  for (const macro of ['whiteFace', 'whiteLayer', 'yellowFace'] as const) {
    if (input[macro])
      variants.push({
        input: { ...input, [macro]: false },
        label: `Recheck the ${macroNames[macro]} claim`,
      })
  }
  if (input.heldFace && input.heldFace.top !== UNKNOWN)
    variants.push({
      input: { ...input, heldFace: { ...input.heldFace, top: UNKNOWN } },
      label: 'Recheck the top adjacent center color',
    })
  if (input.heldFace && input.heldFace.stickers[4] !== UNKNOWN) {
    const stickers = [...input.heldFace.stickers]
    stickers[4] = UNKNOWN
    variants.push({
      input: { ...input, heldFace: { ...input.heldFace, stickers } },
      label: 'Recheck the held front center color',
    })
  }
  const mentioned = new Set(
    conflicts.flatMap((message) => message.match(/\b[URFDLB][1-9]\b/gu) ?? []),
  )
  const observed = input.stickers.flatMap((value, index) =>
    value === UNKNOWN ? [] : [{ value, index }],
  )
  observed.sort(
    (a, b) =>
      Number(mentioned.has(faceletLabel(b.index))) -
      Number(mentioned.has(faceletLabel(a.index))),
  )
  for (const { value, index } of observed) {
    const stickers = [...input.stickers]
    stickers[index] = UNKNOWN
    variants.push({
      input: { ...input, stickers },
      label: faceletLabel(index),
      index,
      original: value,
    })
  }
  const heldFace = input.heldFace
  heldFace?.stickers.forEach((original, heldIndex) => {
    if (original === UNKNOWN || heldIndex === 4) return
    const stickers = [...heldFace.stickers]
    stickers[heldIndex] = UNKNOWN
    variants.push({
      input: { ...input, heldFace: { ...heldFace, stickers } },
      label: `held front cell ${heldIndex + 1}`,
      heldIndex,
      original,
    })
  })
  return variants
}

function contradiction(
  input: ObservationInput,
  counted: readonly Counted[],
  check: () => void,
  remaining: () => number,
): { conflicts: string[]; repairs: Repair[] } {
  const conflicts = [
    ...new Set(counted.flatMap(({ hypothesis }) => hypothesis.conflicts)),
  ].slice(0, 8)
  if (!counted.length) {
    conflicts.push(
      'The reported front and top centers cannot be adjacent in a proper cube pose.',
    )
  }
  if (conflicts.length === 0) {
    const only = counted.length === 1 ? counted[0]!.hypothesis : undefined
    if (only) {
      const stickers = only.domains.map(
        (mask) => FACES.find((color) => colorMask(color) === mask) ?? UNKNOWN,
      )
      const decoded = validateFacelets(stickers)
      if (decoded.kind !== 'valid') {
        conflicts.push(
          ...decoded.diagnostics
            .filter(({ code }) => code !== 'incomplete')
            .slice(0, 5)
            .map(({ message, facelets }) =>
              facelets.length
                ? `${message} Positions ${facelets.map(faceletLabel).join(', ')}.`
                : message,
            ),
        )
      }
    }
    if (!conflicts.length)
      conflicts.push(
        'The observations have no completion under the cubie uniqueness, orientation, and parity rules.',
      )
  }
  const repairs: Repair[] = []
  let trials = 0
  let bounded = false
  for (const variant of repairVariants(input, conflicts)) {
    if (
      trials >= REPAIR_CHECK_CAP ||
      repairs.length >= 3 ||
      remaining() < 350
    ) {
      bounded = true
      break
    }
    for (const hypothesis of buildHypotheses(variant.input)) {
      if (
        trials >= REPAIR_CHECK_CAP ||
        repairs.length >= 3 ||
        remaining() < 350
      ) {
        bounded = true
        break
      }
      if (hypothesis.conflicts.length) continue
      trials++
      try {
        const count = countDomains(hypothesis.domains, check)
        if (!count) continue
        const under = input.heldFace ? ` under ${hypothesis.label}` : ''
        const repairIndex =
          variant.heldIndex === undefined
            ? variant.index
            : hypothesis.heldIndices[variant.heldIndex]
        if (repairIndex !== undefined) {
          const partition = analyzeDomains(hypothesis.domains, check)
            .partitions[repairIndex]!
          const replacement = FACES.find(
            (color, index) =>
              color !== variant.original && partition[index]! > 0n,
          )
          if (replacement) {
            repairs.push({
              label: `Recheck ${variant.label}: ${PALETTE[replacement].name} is feasible${under}.`,
              count: partition[FACES.indexOf(replacement)]!,
            })
          }
        } else {
          repairs.push({
            label: `${variant.label}. Removing that clue allows completions${under}.`,
            count,
          })
        }
        break
      } catch (cause) {
        if (!(cause instanceof Limit)) throw cause
        bounded = true
        break
      }
    }
    if (bounded) break
  }
  if (bounded)
    conflicts.push(
      `Repair assistance checked ${trials} variants within its ${REPAIR_CHECK_CAP}-variant and time limits.`,
    )
  return { conflicts, repairs }
}

export function runInference(
  input: ObservationInput,
  settings: InferenceSettings,
  report: (message: string) => void = () => {},
  limits: { ms: number; work: number } = {
    ms: INFERENCE_DEADLINE_MS,
    work: INFERENCE_WORK_LIMIT,
  },
  now: () => number = () => performance.now(),
): InferenceOutcome {
  const start = now()
  let iterations = 0
  const remaining = () => limits.ms - (now() - start)
  const check = () => {
    if (remaining() <= 0)
      throw new Limit(
        'deadline',
        'Time limit reached. The number of completions is unknown.',
      )
    if (++iterations > limits.work)
      throw new Limit(
        'budget',
        'Work limit reached. The number of completions is unknown.',
      )
  }

  try {
    if (!supported(input, settings)) {
      return {
        kind: 'unsupported',
        message:
          'Unsupported observations. Use well-formed sticker clues and the listed presets.',
      }
    }
    check()
    const cache = new Map<string, bigint>()
    const counted = buildHypotheses(input).map((hypothesis): Counted => {
      check()
      if (hypothesis.conflicts.length) return { hypothesis, count: 0n }
      const key = hypothesis.domains.join(',')
      let count = cache.get(key)
      if (count === undefined) {
        report(`Counting completions for ${hypothesis.label}…`)
        count = countDomains(hypothesis.domains, check)
        cache.set(key, count)
      }
      return { hypothesis, count }
    })
    const viable = counted.filter(({ count }) => count > 0n)
    const selected =
      viable.find(
        ({ hypothesis }) => hypothesis.id === settings.selectedPose,
      ) ?? (viable.length === 1 ? viable[0] : undefined)
    const detail = selected ? focus(selected, settings, check) : null
    const diagnosis =
      viable.length > 0
        ? { conflicts: [], repairs: [] }
        : contradiction(input, counted, check, remaining)
    return {
      kind: 'complete',
      hypotheses: counted.map(({ hypothesis, count }) => ({
        id: hypothesis.id,
        label: hypothesis.label,
        count,
      })),
      focus: detail,
      poseQuestion: poseQuestion(input, settings, viable),
      ...diagnosis,
      elapsedMs: now() - start,
    }
  } catch (cause) {
    return cause instanceof Limit
      ? { kind: cause.kind, message: cause.message }
      : {
          kind: 'error',
          message: cause instanceof Error ? cause.message : 'Inference failed.',
        }
  }
}
