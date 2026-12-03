import {
  NotationError,
  formatAlgorithm,
  parseAlgorithm,
  type Move,
} from '../../core/notation'
import {
  PLANNING_WORD_LIMIT,
  type PlanningPreferences,
  type ProofCertificate,
  type TutorReport,
} from './types'

const KNOWN_ALGORITHM_LIMIT = 8
const KNOWN_INPUT_LIMIT = 2_048
const TURN_COST = {
  simplicity: 1,
  // The length priority gives avoidance enough weight to break an HTM tie.
  length: PLANNING_WORD_LIMIT + 1,
  speed: 2,
  rules: 1,
} as const

export type RankedOption = Readonly<{
  certificate: ProofCertificate
  score: number
  components: readonly Readonly<{ label: string; points: number }>[]
}>

export function defaultPreferences(): PlanningPreferences {
  return {
    priority: 'simplicity',
    knownFaces: [],
    knownAlgorithms: '',
    grip: 'neutral',
    avoidFaces: [],
  }
}

export function readKnownAlgorithms(text: string): {
  words: readonly (readonly Move[])[]
  errors: readonly string[]
} {
  const lines = text.slice(0, KNOWN_INPUT_LIMIT).split(/\r\n?|\n/u)
  const errors: string[] = []
  if (text.length > KNOWN_INPUT_LIMIT) {
    const next = text[KNOWN_INPUT_LIMIT]
    if (next !== '\n' && next !== '\r') lines.pop()
    errors.push(
      `Only complete lines within the first ${KNOWN_INPUT_LIMIT} characters were processed.`,
    )
  }
  const words: (readonly Move[])[] = []
  const seen = new Set<string>()
  for (const [index, line] of lines.entries()) {
    let moves: readonly Move[]
    try {
      moves = parseAlgorithm(line)
    } catch (error) {
      if (!(error instanceof NotationError)) throw error
      errors.push(`Line ${index + 1}. ${error.message}`)
      continue
    }
    if (moves.length === 0) continue
    if (moves.length > PLANNING_WORD_LIMIT) {
      errors.push(
        `Line ${index + 1} exceeds the ${PLANNING_WORD_LIMIT}-turn limit.`,
      )
      continue
    }
    const word = formatAlgorithm(moves)
    if (seen.has(word)) continue
    if (words.length === KNOWN_ALGORITHM_LIMIT) {
      errors.push(
        `Line ${index + 1} exceeds the ${KNOWN_ALGORITHM_LIMIT}-algorithm limit.`,
      )
      continue
    }
    seen.add(word)
    words.push(moves)
  }
  return { words, errors }
}

function knownAlgorithmCoverage(
  sequence: readonly Move[],
  knownWords: readonly (readonly Move[])[],
): ReadonlySet<number> {
  const covered = new Set<number>()
  for (const [index] of sequence.entries()) {
    for (const word of knownWords) {
      const matches = word.every(({ face, amount }, offset) => {
        const move = sequence[index + offset]
        return move?.face === face && move.amount === amount
      })
      if (matches) {
        word.forEach((_, offset) => covered.add(index + offset))
      }
    }
  }
  return covered
}

export function rankCertified(
  certificates: readonly ProofCertificate[],
  prefs: PlanningPreferences,
): readonly RankedOption[] {
  const { words } = readKnownAlgorithms(prefs.knownAlgorithms)
  const { priority, grip, knownFaces, avoidFaces } = prefs
  return certificates
    .map((certificate) => {
      const moves = certificate.sequence
      const components: { label: string; points: number }[] = [
        {
          label: 'Move count (HTM)',
          points: -moves.length * TURN_COST[priority],
        },
        {
          label: 'Avoided face turns',
          points:
            -moves.filter(({ face }) => avoidFaces.includes(face)).length *
            (priority === 'length' ? 1 : 2),
        },
      ]
      if (priority === 'simplicity') {
        const covered = knownAlgorithmCoverage(moves, words)
        const unfamiliar = moves.filter(
          ({ face }, index) =>
            !covered.has(index) && !knownFaces.includes(face),
        ).length
        components.push({
          label: 'Turns outside known faces and algorithms',
          points: -3 * unfamiliar,
        })
      }
      if (priority === 'rules' && words.length > 0) {
        const covered = knownAlgorithmCoverage(moves, words)
        components.push({
          label: 'Turns outside known algorithms',
          points: -4 * (moves.length - covered.size),
        })
      }
      if (priority === 'speed') {
        const awkward = moves.filter(
          ({ face }) =>
            face === 'B' ||
            face === 'D' ||
            (grip === 'right' && face === 'L') ||
            (grip === 'left' && face === 'R'),
        ).length
        const directionChanges = moves.filter(({ amount }, index) => {
          const previous = moves[index - 1]?.amount
          return (
            previous !== undefined &&
            previous !== 2 &&
            amount !== 2 &&
            previous !== amount
          )
        }).length
        components.push(
          {
            label: `Face reach heuristic (${grip} grip)`,
            points: -3 * awkward,
          },
          {
            label: 'Quarter-turn direction changes heuristic',
            points: -directionChanges,
          },
        )
      }
      return {
        certificate,
        components,
        score: components.reduce(
          (total, component) => total + component.points,
          0,
        ),
      }
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.certificate.sequence.length - b.certificate.sequence.length,
    )
}

export function automaticHint(reports: readonly TutorReport[]): 1 | 2 | 3 {
  const recent = reports.slice(-3)
  if (
    recent.at(-1) === 'deviated' ||
    recent.filter((report) => report === 'deviated').length >= 2
  )
    return 3
  if (recent.length === 3 && recent.every((report) => report === 'matched'))
    return 1
  return 2
}
