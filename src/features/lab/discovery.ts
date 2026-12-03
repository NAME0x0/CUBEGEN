import {
  applyAlgorithm,
  applyMove,
  compose,
  cornerSlots,
  edgeSlots,
  serializeCube,
  solvedCube,
  validateFacelets,
  type Cube,
} from '../../core/cube'
import {
  FACES,
  formatAlgorithm,
  parseAlgorithm,
  type Face,
  type Move,
} from '../../core/notation'
import {
  MACRO_GOALS,
  goalStatus,
  preservesSlots,
  type MacroGoal,
} from './effects'

export const DISCOVERY_CAPS = {
  maxDepth: 12,
  maxMoves: 12,
  maxNodes: 30_000,
  deadlineMs: 3_000,
  maxResults: 100,
} as const

export const DEFAULT_DISCOVERY_LIMITS = {
  maxDepth: 4,
  maxMoves: 4,
  maxNodes: 10_000,
  deadlineMs: 1_000,
  maxResults: 20,
} satisfies Record<keyof typeof DISCOVERY_CAPS, number>

export type DiscoveryConfig = Readonly<{
  alphabet: readonly Face[]
  maxDepth: number
  maxMoves: number
  maxNodes: number
  deadlineMs: number
  maxResults: number
  start: string
  goals: readonly MacroGoal[]
  protect: MacroGoal | null
  protectedSlots: readonly string[]
  throughout: boolean
  targetWord: string | null
}>

export type DiscoveryOption = Readonly<{
  word: string
  effectKey: string
  after: string
}>

export type DiscoveryResult = Readonly<{
  status: 'complete' | 'nodes' | 'deadline' | 'output' | 'invalid'
  message: string
  visited: number
  elapsedMs: number
  options: readonly DiscoveryOption[]
}>

type SearchNode = Readonly<{
  effect: Cube
  word: string
  lastFace: Face | null
}>

const slotNames = [...cornerSlots, ...edgeSlots].map(({ name }) => name)
const targetTextLimit = 4_096
const targetMoveLimit = 256
const deadlineMessage = 'The discovery deadline was reached.'

function shortHash(key: string): string {
  let value = 0x811c9dc5
  for (let index = 0; index < key.length; index++) {
    value = Math.imul(value ^ key.charCodeAt(index), 0x01000193)
  }
  return (value >>> 0).toString(36)
}

function validChoices<T>(values: readonly T[], allowed: readonly T[]): boolean {
  return (
    Array.isArray(values) &&
    values.length <= allowed.length &&
    new Set(values).size === values.length &&
    [...values].every((value) => allowed.includes(value))
  )
}

/**
 * Breadth-first over nonempty words with no adjacent turns of the same face.
 * Depth and expanded moves both count outer-turn tokens in this grammar.
 */
export function runDiscovery(
  config: DiscoveryConfig,
  progress: (visited: number) => void = () => {},
  now: () => number = () => performance.now(),
  hash: (key: string) => string = shortHash,
): DiscoveryResult {
  const started = now()
  let visited = 0
  let reported = 0
  const options: DiscoveryOption[] = []
  function finish(
    status: DiscoveryResult['status'],
    message: string,
  ): DiscoveryResult {
    const elapsedMs = Math.max(0, now() - started)
    if (visited !== reported) progress(visited)
    return { status, message, visited, elapsedMs, options }
  }

  if (!config || typeof config !== 'object') {
    return finish('invalid', 'Enter a discovery configuration.')
  }
  for (const field of Object.keys(
    DISCOVERY_CAPS,
  ) as (keyof typeof DISCOVERY_CAPS)[]) {
    const value = config[field]
    if (
      !Number.isInteger(value) ||
      value < 1 ||
      value > DISCOVERY_CAPS[field]
    ) {
      return finish(
        'invalid',
        `${field} must be a whole number from 1 to ${DISCOVERY_CAPS[field]}.`,
      )
    }
  }
  if (!validChoices(config.alphabet, FACES) || config.alphabet.length === 0) {
    return finish('invalid', 'Select one or more distinct outer faces.')
  }
  if (
    !validChoices(config.goals, MACRO_GOALS) ||
    (config.protect !== null && !MACRO_GOALS.includes(config.protect))
  ) {
    return finish('invalid', 'Choose valid discovery and protection goals.')
  }
  if (
    !validChoices(config.protectedSlots, slotNames) ||
    typeof config.throughout !== 'boolean'
  ) {
    return finish(
      'invalid',
      'Choose valid oriented slots and a protection mode.',
    )
  }
  if (typeof config.start !== 'string' || config.start.length !== 54) {
    return finish(
      'invalid',
      'Discovery needs a legal 54-facelet starting cube.',
    )
  }
  const validated = validateFacelets(config.start)
  if (validated.kind !== 'valid') {
    return finish(
      'invalid',
      'Discovery needs a legal 54-facelet starting cube.',
    )
  }
  const start = validated.cube
  const initialEffect = solvedCube()
  let target: { word: string; key: string; bucket: string } | null = null
  if (config.targetWord !== null) {
    if (
      typeof config.targetWord !== 'string' ||
      config.targetWord.length > targetTextLimit
    ) {
      return finish('invalid', 'Enter a bounded outer-turn target word.')
    }
    let moves: readonly Move[]
    try {
      moves = parseAlgorithm(config.targetWord)
    } catch (cause) {
      return finish(
        'invalid',
        cause instanceof Error
          ? cause.message
          : 'Enter a valid outer-turn target word.',
      )
    }
    if (moves.length === 0 || moves.length > targetMoveLimit) {
      return finish(
        'invalid',
        `Enter a target word of 1 to ${targetMoveLimit} outer turns.`,
      )
    }
    const key = serializeCube(applyAlgorithm(initialEffect, moves))
    target = { word: formatAlgorithm(moves), key, bucket: hash(key) }
  } else if (config.goals.length === 0) {
    return finish(
      'invalid',
      'Choose an end goal or enter an exact-effect target word.',
    )
  }
  if (config.protect && !goalStatus(start)[config.protect]) {
    return finish(
      'invalid',
      'The protected goal must hold on the starting cube.',
    )
  }

  const moves = FACES.filter((face) => config.alphabet.includes(face)).flatMap(
    (face) =>
      ([1, 2, 3] as const).map((amount) => {
        const move = { face, amount }
        return { move, token: formatAlgorithm([move]) }
      }),
  )
  const limit = Math.min(config.maxDepth, config.maxMoves)
  const seen = new Map<string, Set<string>>()
  let layer: SearchNode[] = [
    { effect: initialEffect, word: '', lastFace: null },
  ]

  for (let depth = 1; depth <= limit && layer.length > 0; depth++) {
    const next: SearchNode[] = []
    for (const parent of layer) {
      for (const { move, token } of moves) {
        if (move.face === parent.lastFace) continue
        if (now() - started >= config.deadlineMs) {
          return finish('deadline', deadlineMessage)
        }
        if (visited >= config.maxNodes) {
          return finish(
            'nodes',
            'The node limit stopped discovery before the bounded search finished.',
          )
        }
        if (options.length >= config.maxResults) {
          return finish(
            'output',
            'The result limit stopped discovery before the bounded search finished.',
          )
        }

        visited++
        if (visited % 256 === 0) {
          progress(visited)
          reported = visited
        }
        const effect = applyMove(parent.effect, move)
        const word = parent.word ? `${parent.word} ${token}` : token
        const after = compose(start, effect)
        const goals =
          config.protect || config.goals.length ? goalStatus(after) : null
        const protects =
          (!config.protect || goals?.[config.protect]) &&
          preservesSlots(start, after, config.protectedSlots)
        if (depth < limit && (!config.throughout || protects)) {
          next.push({ effect, word, lastFace: move.face })
        }
        if (!protects || !config.goals.every((goal) => goals?.[goal])) continue

        const effectKey = serializeCube(effect)
        const bucket = hash(effectKey)
        if (target) {
          if (
            bucket !== target.bucket ||
            effectKey !== target.key ||
            word === target.word
          )
            continue
        } else {
          // Only deduplicate output. An equivalent prefix can have a different
          // last face and alternate mode needs every distinct word.
          const keys = seen.get(bucket)
          if (keys?.has(effectKey)) continue
          if (keys) keys.add(effectKey)
          else seen.set(bucket, new Set([effectKey]))
        }
        options.push({ word, effectKey, after: serializeCube(after) })
      }
    }
    layer = next
  }
  if (now() - started >= config.deadlineMs) {
    return finish('deadline', deadlineMessage)
  }
  return finish(
    'complete',
    options.length
      ? 'Finished the bounded search.'
      : 'No matching words in the completed bounded search.',
  )
}
