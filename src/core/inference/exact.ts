import { cornerSlots, edgeSlots } from '../cube'
import { FACES } from '../notation'

export type ExactAnalysis = Readonly<{
  count: bigint
  /** [canonical facelet][color in URFDLB order]. */
  partitions: readonly (readonly bigint[])[]
  enumerate(limit: number): readonly string[]
  sample(limit: number, seed: number): readonly string[]
}>

export const SAMPLE_METHOD =
  'Seeded pseudorandom ranks without replacement, using rejection sampling and exact completion counts.'

const popcount = new Uint8Array(1 << edgeSlots.length)
for (let mask = 1; mask < popcount.length; mask++) {
  popcount[mask] = popcount[mask >>> 1]! + (mask & 1)
}

type Assignment = Readonly<{
  piece: number
  bit: number
  orientation: number
  colors: readonly number[]
}>

// At a DP node, residue and parity are what the remaining assignments must
// contribute. Inversions with the prefix are charged when appending a piece.
class PieceTable {
  private readonly domains: Assignment[][]
  private readonly full: number
  private readonly modulus: number
  private readonly memo: (bigint | undefined)[]
  private visited = 0
  readonly totals: readonly [bigint, bigint]

  constructor(
    private readonly slots: typeof cornerSlots,
    masks: readonly number[],
    private readonly check?: () => void,
  ) {
    this.modulus = slots[0]!.indices.length
    this.full = (1 << slots.length) - 1
    this.memo = new Array((this.full + 1) * this.modulus * 2)
    const assignments = slots.flatMap(({ colors }, piece) =>
      colors.map((_, orientation) => ({
        piece,
        bit: 1 << piece,
        orientation,
        colors: colors.map((_, offset) =>
          FACES.indexOf(
            colors[(offset - orientation + this.modulus) % this.modulus]!,
          ),
        ),
      })),
    )
    this.domains = slots.map(({ indices }) =>
      assignments.filter(({ colors }) =>
        indices.every(
          (index, offset) => (masks[index]! & (1 << colors[offset]!)) !== 0,
        ),
      ),
    )
    this.totals = [this.suffix(0, 0, 0), this.suffix(0, 0, 1)]
  }

  private key(mask: number, residue: number, parity: number): number {
    return (mask * this.modulus + residue) * 2 + parity
  }

  private nextResidue(residue: number, choice: Assignment): number {
    return (residue + this.modulus - choice.orientation) % this.modulus
  }

  private nextParity(mask: number, parity: number, choice: Assignment): number {
    return parity ^ (popcount[mask >>> (choice.piece + 1)]! & 1)
  }

  private suffix(mask: number, residue: number, parity: number): bigint {
    if (mask === this.full) return residue === 0 && parity === 0 ? 1n : 0n
    const key = this.key(mask, residue, parity)
    const cached = this.memo[key]
    if (cached !== undefined) return cached
    if ((this.visited++ & 127) === 0) this.check?.()
    let count = 0n
    for (const choice of this.domains[popcount[mask]!]!) {
      if (mask & choice.bit) continue
      count += this.suffix(
        mask | choice.bit,
        this.nextResidue(residue, choice),
        this.nextParity(mask, parity, choice),
      )
    }
    this.memo[key] = count
    return count
  }

  // Carry counts of prefixes weighted by the compatible opposite component.
  // Each arc's prefix weight × number of suffixes gives its full-cube support.
  addPartitions(opposite: readonly bigint[], partitions: bigint[][]) {
    const prefixes = new Array<bigint | undefined>(this.memo.length)
    prefixes[0] = opposite[0]
    prefixes[1] = opposite[1]
    const support = this.domains.map((row) => row.map(() => 0n))
    for (let mask = 0; mask < this.full; mask++) {
      if ((mask & 63) === 0) this.check?.()
      const slot = popcount[mask]!
      for (let residue = 0; residue < this.modulus; residue++) {
        for (let parity = 0; parity < 2; parity++) {
          const prefix = prefixes[this.key(mask, residue, parity)]
          if (!prefix) continue
          this.domains[slot]!.forEach((choice, i) => {
            if (mask & choice.bit) return
            const nextMask = mask | choice.bit
            const nextResidue = this.nextResidue(residue, choice)
            const nextParity = this.nextParity(mask, parity, choice)
            const suffix = this.suffix(nextMask, nextResidue, nextParity)
            if (suffix === 0n) return
            const next = this.key(nextMask, nextResidue, nextParity)
            prefixes[next] = (prefixes[next] ?? 0n) + prefix
            support[slot]![i] = support[slot]![i]! + prefix * suffix
          })
        }
      }
    }
    this.domains.forEach((row, slot) => {
      row.forEach((choice, i) => {
        this.slots[slot]!.indices.forEach((index, offset) => {
          const color = choice.colors[offset]!
          partitions[index]![color] =
            partitions[index]![color]! + support[slot]![i]!
        })
      })
    })
  }

  writeRank(rank: bigint, parity: number, facelets: string[]) {
    let mask = 0
    let residue = 0
    for (const [slot, choices] of this.domains.entries()) {
      for (const choice of choices) {
        if (mask & choice.bit) continue
        const nextResidue = this.nextResidue(residue, choice)
        const nextParity = this.nextParity(mask, parity, choice)
        const weight = this.suffix(mask | choice.bit, nextResidue, nextParity)
        if (rank < weight) {
          mask |= choice.bit
          residue = nextResidue
          parity = nextParity
          this.slots[slot]!.indices.forEach((index, offset) => {
            facelets[index] = FACES[choice.colors[offset]!]!
          })
          break
        }
        rank -= weight
      }
    }
  }
}

function prepare(masks: readonly number[], check?: () => void) {
  check?.()
  if (masks.length !== 54) throw new RangeError('Expected 54 sticker domains.')
  for (const mask of masks) {
    if (!Number.isInteger(mask) || mask < 0 || mask > 63)
      throw new RangeError('Sticker domains must be six-bit masks.')
  }
  if (
    masks.includes(0) ||
    FACES.some((_, i) => !(masks[9 * i + 4]! & (1 << i)))
  )
    return
  const corners = new PieceTable(cornerSlots, masks, check)
  if (corners.totals.every((n) => n === 0n)) return
  const edges = new PieceTable(edgeSlots, masks, check)
  const even = corners.totals[0] * edges.totals[0]
  const count = even + corners.totals[1] * edges.totals[1]
  return { corners, edges, even, count }
}

export function countDomains(
  domains: readonly number[],
  check?: () => void,
): bigint {
  return prepare(domains, check)?.count ?? 0n
}

// SplitMix64 feeds as many words as the rank requires. Rejection avoids a
// modulo bias and retains all high bits for spaces larger than 2^64.
function rankGenerator(seed: number) {
  if (!Number.isSafeInteger(seed))
    throw new RangeError('Expected an integer sample seed.')
  let state = BigInt(seed)
  function word() {
    state = BigInt.asUintN(64, state + 0x9e3779b97f4a7c15n)
    let z = state
    z = BigInt.asUintN(64, (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n)
    z = BigInt.asUintN(64, (z ^ (z >> 27n)) * 0x94d049bb133111ebn)
    return z ^ (z >> 31n)
  }
  return (bound: bigint) => {
    if (bound === 1n) return 0n
    const bits = (bound - 1n).toString(2).length
    const mask = (1n << BigInt(bits)) - 1n
    for (;;) {
      let value = 0n
      for (let i = 0; i < bits; i += 64) value = (value << 64n) | word()
      value &= mask
      if (value < bound) return value
    }
  }
}

function checkedLimit(limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new RangeError('Expected a nonnegative integer limit.')
  return BigInt(limit)
}

export function analyzeDomains(
  domains: readonly number[],
  check?: () => void,
): ExactAnalysis {
  const tables = prepare(domains, check)
  const count = tables?.count ?? 0n
  const partitions = Array.from({ length: 54 }, () => FACES.map(() => 0n))
  if (tables && count > 0n) {
    tables.corners.addPartitions(tables.edges.totals, partitions)
    tables.edges.addPartitions(tables.corners.totals, partitions)
    FACES.forEach((_, i) => {
      partitions[i * 9 + 4]![i] = count
    })
  }
  function stateAt(rank: bigint): string {
    check?.()
    const { even, corners, edges } = tables!
    const parity = rank < even ? 0 : 1
    const withinParity = parity === 0 ? rank : rank - even
    const facelets = FACES.flatMap((face) => Array<string>(9).fill(face))
    corners.writeRank(withinParity / edges.totals[parity], parity, facelets)
    edges.writeRank(withinParity % edges.totals[parity], parity, facelets)
    return facelets.join('')
  }
  return {
    count,
    partitions,
    enumerate(limit) {
      if (count > checkedLimit(limit))
        throw new RangeError('Complete set exceeds the enumeration limit.')
      return Array.from({ length: Number(count) }, (_, rank) =>
        stateAt(BigInt(rank)),
      )
    },
    sample(limit, seed) {
      const cap = checkedLimit(limit)
      const size = Number(count < cap ? count : cap)
      const draw = rankGenerator(seed)
      const moved = new Map<bigint, bigint>()
      // A sparse Fisher–Yates shuffle over exact ranks, drawing from the end.
      return Array.from({ length: size }, (_, i) => {
        const remaining = count - BigInt(i)
        const selected = draw(remaining)
        const rank = moved.get(selected) ?? selected
        const last = remaining - 1n
        moved.set(selected, moved.get(last) ?? last)
        moved.delete(last)
        return stateAt(rank)
      })
    },
  }
}
