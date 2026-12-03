import {
  applyAlgorithm,
  applyMove,
  cornerSlots,
  edgeSlots,
  solvedCube,
  toFacelets,
  whiteProgress,
  type Cube,
  type Piece,
} from '../../core/cube'
import {
  PROPER_POSES,
  canonicalFaceAt,
  faceletLabel,
} from '../../core/geometry'
import {
  invertAlgorithm,
  parseAlgorithm,
  type Face,
  type Move,
  type TurnAmount,
} from '../../core/notation'

export { invertAlgorithm as invertWord } from '../../core/notation'

export function commutator(
  a: readonly Move[],
  b: readonly Move[],
): readonly Move[] {
  return [...a, ...b, ...invertAlgorithm(a), ...invertAlgorithm(b)]
}

export function conjugate(
  a: readonly Move[],
  b: readonly Move[],
): readonly Move[] {
  return [...a, ...b, ...invertAlgorithm(a)]
}

/** Combine adjacent turns of the same face modulo four. */
export function compressWord(word: readonly Move[]): readonly Move[] {
  const compressed: Move[] = []
  for (const move of word) {
    const previous = compressed.at(-1)
    if (previous?.face !== move.face) {
      compressed.push(move)
      continue
    }
    compressed.pop()
    const amount = (previous.amount + move.amount) % 4
    if (amount !== 0)
      compressed.push({ face: move.face, amount: amount as TurnAmount })
  }
  return compressed
}

export const MACRO_GOALS = [
  'white-face',
  'white-cross',
  'white-layer',
  'solved',
] as const
export type MacroGoal = (typeof MACRO_GOALS)[number]
export const LAB_GOALS: Readonly<Record<MacroGoal, string>> = {
  'white-face': 'Solid white face',
  'white-cross': 'Aligned white cross',
  'white-layer': 'Aligned white layer',
  solved: 'Solved cube',
}

function isHome({ piece, orientation }: Piece, slot: number) {
  return piece === slot && orientation === 0
}

export function goalStatus(cube: Cube): Readonly<Record<MacroGoal, boolean>> {
  const { face, layer } = whiteProgress(toFacelets(cube))
  return {
    'white-face': face,
    // A cross also has to match the four side centers.
    'white-cross': cube.edges.every(
      (piece, slot) =>
        !edgeSlots[slot]!.colors.includes('U') || isHome(piece, slot),
    ),
    'white-layer': layer,
    solved: cube.corners.every(isHome) && cube.edges.every(isHome),
  }
}

const slotsByName = new Map(
  (
    [
      ['corners', cornerSlots],
      ['edges', edgeSlots],
    ] as const
  ).flatMap(([kind, slots]) =>
    slots.map(({ name }, index) => [name, { kind, index }] as const),
  ),
)

export function preservesSlots(
  before: Cube,
  after: Cube,
  slots: readonly string[],
): boolean {
  return slots.every((name) => {
    const slot = slotsByName.get(name)
    if (!slot) return false
    const source = before[slot.kind][slot.index]!
    const target = after[slot.kind][slot.index]!
    return (
      source.piece === target.piece && source.orientation === target.orientation
    )
  })
}

/** Boundaries are the input and the state after each notation move. */
export function preservationStatus(
  word: readonly Move[],
  start: Cube,
  goals: readonly MacroGoal[] = [],
  slots: readonly string[] = [],
): Readonly<{
  atEnd: boolean
  throughout: boolean
  firstBrokenAt: number | null
}> {
  function holds(cube: Cube) {
    if (!preservesSlots(start, cube, slots)) return false
    if (!goals.length) return true
    const status = goalStatus(cube)
    return goals.every((goal) => status[goal])
  }

  if (!holds(start))
    return { atEnd: false, throughout: false, firstBrokenAt: 0 }
  let atEnd = true
  let firstBrokenAt: number | null = null
  let cube = start
  word.forEach((move, index) => {
    cube = applyMove(cube, move)
    atEnd = holds(cube)
    if (!atEnd && firstBrokenAt === null) firstBrokenAt = index + 1
  })
  return { atEnd, throughout: firstBrokenAt === null, firstBrokenAt }
}

type Transformation = Readonly<{
  /** Cycles follow each piece from its source to its destination. */
  cornerCycles: readonly (readonly string[])[]
  edgeCycles: readonly (readonly string[])[]
  /** Offsets use the core convention at the destination slot. */
  cornerTwists: readonly Readonly<{ slot: string; twist: number }>[]
  edgeFlips: readonly string[]
  displaced: readonly string[]
  changed: readonly string[]
  fixed: readonly string[]
}>

export type MacroInspection = Readonly<{
  word: readonly Move[]
  before: Cube
  after: Cube
  /** Solved input encodes the exact permutation and orientation of the word. */
  solvedAfter: Cube
  transformation: Transformation
  stickerDiff: readonly Readonly<{
    index: number
    label: string
    before: Face
    after: Face
  }>[]
  goalsBefore: Readonly<Record<MacroGoal, boolean>>
  goalsAfter: Readonly<Record<MacroGoal, boolean>>
}>

function permutationCycles(
  pieces: readonly Piece[],
  slots: readonly { name: string }[],
) {
  const destination = pieces.map((_, index) => index)
  pieces.forEach(({ piece }, slot) => {
    destination[piece] = slot
  })
  const visited = new Set<number>()
  const cycles: string[][] = []
  destination.forEach((target, source) => {
    if (target === source || visited.has(source)) return
    const cycle: string[] = []
    for (let slot = source; !visited.has(slot); slot = destination[slot]!) {
      visited.add(slot)
      cycle.push(slots[slot]!.name)
    }
    cycles.push(cycle)
  })
  return cycles
}

export function inspectWord(
  word: readonly Move[],
  start: Cube = solvedCube(),
): MacroInspection {
  const solvedAfter = applyAlgorithm(solvedCube(), word)
  const after = applyAlgorithm(start, word)
  const beforeStickers = toFacelets(start)
  const afterStickers = toFacelets(after)
  const { corners, edges } = solvedAfter
  const entries = [
    ...corners.map((piece, slot) => ({
      piece,
      slot,
      name: cornerSlots[slot]!.name,
    })),
    ...edges.map((piece, slot) => ({
      piece,
      slot,
      name: edgeSlots[slot]!.name,
    })),
  ]

  return {
    word,
    before: start,
    after,
    solvedAfter,
    transformation: {
      cornerCycles: permutationCycles(corners, cornerSlots),
      edgeCycles: permutationCycles(edges, edgeSlots),
      cornerTwists: corners.flatMap(({ orientation }, slot) =>
        orientation
          ? [{ slot: cornerSlots[slot]!.name, twist: orientation }]
          : [],
      ),
      edgeFlips: edges.flatMap(({ orientation }, slot) =>
        orientation ? [edgeSlots[slot]!.name] : [],
      ),
      displaced: entries.flatMap(({ piece, slot, name }) =>
        piece.piece !== slot ? [name] : [],
      ),
      changed: entries.flatMap(({ piece, slot, name }) =>
        isHome(piece, slot) ? [] : [name],
      ),
      fixed: entries.flatMap(({ piece, slot, name }) =>
        isHome(piece, slot) ? [name] : [],
      ),
    },
    stickerDiff: beforeStickers.flatMap((before, index) => {
      const after = afterStickers[index]!
      return before === after
        ? []
        : [{ index, label: faceletLabel(index), before, after }]
    }),
    goalsBefore: goalStatus(start),
    goalsAfter: goalStatus(after),
  }
}

export const PLGM_TOPS = ['F', 'R', 'B', 'L'] as const
/** Green is the lab's default roll within the guide's yellow-front grip. */
export const DEFAULT_PLGM_TOP = 'F' satisfies (typeof PLGM_TOPS)[number]

type SeedDefinition = readonly [
  id: string,
  name: string,
  a: string,
  b: string,
  power?: number,
]

const cornerTwist = "R D' R' D"
const seedDefinitions: readonly SeedDefinition[] = [
  ['transfer-1', 'Transfer 1', 'F', "R S R'"],
  ['transfer-2', 'Transfer 2', 'F', "R' S2 R"],
  ['middle-cycle', 'Middle cycle', 'S', 'R2'],
  ['front-cycle', 'Front cycle', 'M', "U F U'"],
  ['mixed-cycle', 'Mixed cycle', 'S', "R F R'"],
  ['mixed-cycle-s2', 'Mixed cycle', 'S2', "R F R'"],
  ['corner-cycle', 'Corner cycle', 'R', "U L U'"],
  ['corner-twist', 'Corner twist', 'F', cornerTwist, 2],
  ['corner-twist-f2', 'Corner twist', 'F2', cornerTwist, 2],
  ['corner-twist-f-prime', 'Corner twist', "F'", cornerTwist, 2],
]

export type PLGMSeed = Readonly<{
  id: string
  name: string
  originalWord: string
  enabled: boolean
  description: string
}>

function inspectSeed([, , a, b, power = 1]: SeedDefinition, top: Face) {
  // Select one proper roll with original yellow at front and white at back.
  const pose = PROPER_POSES.find(
    (candidate) =>
      canonicalFaceAt(candidate, 'F') === 'D' &&
      canonicalFaceAt(candidate, 'B') === 'U' &&
      canonicalFaceAt(candidate, 'U') === top,
  )
  if (!pose)
    return {
      enabled: false,
      word: null,
      inspection: null,
      reason: 'Choose a side center for the top.',
    } as const
  if (/[MES]/u.test(a + b)) {
    return {
      enabled: false,
      word: null,
      inspection: null,
      reason: 'Requires slice turns and movable centers.',
    } as const
  }

  const action = parseAlgorithm(b)
  const expanded = commutator(
    parseAlgorithm(a),
    Array.from({ length: power }, () => action).flat(),
  )
  const word = compressWord(
    expanded.map(({ face, amount }) => ({
      face: canonicalFaceAt(pose, face),
      amount,
    })),
  )
  const inspection = inspectWord(word)
  const enabled = inspection.transformation.changed.length > 0
  return {
    enabled,
    word,
    inspection,
    reason: enabled ? null : 'The exact effect is identity.',
  }
}

export const PLGM_SEEDS: readonly PLGMSeed[] = seedDefinitions.map(
  (definition) => {
    const [id, name, a, b, power] = definition
    const { enabled, reason } = inspectSeed(definition, DEFAULT_PLGM_TOP)
    return {
      id,
      name,
      originalWord: `[${a}, ${power ? `(${b})^${power}` : b}]`,
      enabled,
      description: reason ?? 'Verified outer-turn effect.',
    }
  },
)

export function resolveSeed(id: string, top: Face) {
  const seed = PLGM_SEEDS.find((entry) => entry.id === id)
  const definition = seedDefinitions.find(([seedId]) => seedId === id)
  if (!seed || !definition)
    return {
      seed: null,
      top,
      enabled: false,
      word: null,
      inspection: null,
      reason: 'Unknown PLGM seed.',
    } as const
  return { seed, top, ...inspectSeed(definition, top) }
}
