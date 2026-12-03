import { describe, expect, it } from 'vitest'
import { referenceClockwise } from '../../../tests/fixtures/outer-turns'
import type { Face } from '../../core/notation'
import {
  DEFAULT_DISCOVERY_LIMITS,
  DISCOVERY_CAPS,
  runDiscovery,
  type DiscoveryConfig,
  type DiscoveryOption,
} from './discovery'

const home = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB'
const fixedClock = () => 0
const constantHash = () => 'collision'

function replay(start: string, word: string): string {
  for (const token of word.split(' ')) {
    const turn = referenceClockwise[token[0] as Face]
    const count = token.endsWith('2') ? 2 : token.endsWith("'") ? 3 : 1
    for (let step = 0; step < count; step++) {
      start = turn.map((source) => start[source]).join('')
    }
  }
  return start
}

function setup(overrides: Partial<DiscoveryConfig> = {}): DiscoveryConfig {
  return {
    ...DEFAULT_DISCOVERY_LIMITS,
    alphabet: ['U', 'D', 'R'],
    maxDepth: 3,
    maxMoves: 3,
    maxResults: 100,
    start: home,
    goals: ['white-face', 'white-cross'],
    protect: null,
    protectedSlots: [],
    throughout: false,
    targetWord: null,
    ...overrides,
  }
}

function candidateWords(depth: number, prefix = ''): string[] {
  if (depth === 0) return [prefix]
  return ['U', 'R', 'D'].flatMap((face) => {
    if (prefix.split(' ').at(-1)?.[0] === face) return []
    return ['', '2', "'"].flatMap((suffix) =>
      candidateWords(depth - 1, `${prefix} ${face}${suffix}`.trim()),
    )
  })
}

describe('bounded discovery', () => {
  it.each([
    ['U R', 'FL', [21, 41], 4],
    ['D R', 'DB', [34, 52], 1],
  ])(
    'matches independent replay for setup %s and protected slot %s under forced collisions',
    (setupWord, slot, slotIndices, expectedSize) => {
      const start = replay(home, setupWord)
      const config = setup({ start, protectedSlots: [slot] })
      const expected = new Map<string, DiscoveryOption>()
      // All U facelets and the side stickers of the aligned cross.
      const goalIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 19, 37, 46]
      for (const word of [1, 2, 3].flatMap((depth) => candidateWords(depth))) {
        const after = replay(start, word)
        if (!goalIndices.every((index) => after[index] === home[index]))
          continue
        if (!slotIndices.every((index) => after[index] === start[index]))
          continue
        const effectKey = replay(home, word)
        if (!expected.has(effectKey))
          expected.set(effectKey, { word, after, effectKey })
      }

      const result = runDiscovery(config, undefined, fixedClock, constantHash)
      expect(result.status).toBe('complete')
      expect(expected.size).toBe(expectedSize)
      expect(result.options).toEqual([...expected.values()])
      expect(result.visited).toBe(9 + 54 + 324)
    },
  )

  it('keeps true alternate words and excludes the target under forced collisions', () => {
    const start = replay(home, 'F R')
    const result = runDiscovery(
      setup({
        alphabet: ['D', 'U'],
        maxDepth: 2,
        goals: [],
        targetWord: ' U  D ',
        start,
      }),
      undefined,
      fixedClock,
      constantHash,
    )
    expect(result.status).toBe('complete')
    expect(result.options).toEqual([
      {
        word: 'D U',
        effectKey: replay(home, 'U D'),
        after: replay(start, 'D U'),
      },
    ])
  })

  it.each([{ protect: 'white-layer' as const }, { protectedSlots: ['URF'] }])(
    'checks each prefix when throughout protection is enabled',
    (protection) => {
      const config = setup({
        ...protection,
        alphabet: ['U', 'D'],
        goals: [],
        targetWord: 'D',
      })
      const endpoints = runDiscovery(config, undefined, fixedClock)
      const throughout = runDiscovery(
        { ...config, throughout: true },
        undefined,
        fixedClock,
      )

      expect(endpoints.options.map(({ word }) => word)).toEqual([
        "U D U'",
        'U2 D U2',
        "U' D U",
      ])
      for (const { word, after } of endpoints.options) {
        const first = replay(home, word.split(' ')[0]!)
        expect(first[9]).not.toBe(home[9])
        expect(after[9]).toBe(home[9])
      }
      expect(throughout.status).toBe('complete')
      expect(throughout.options).toEqual([])
      expect(throughout.visited).toBeLessThan(endpoints.visited)
    },
  )

  it('counts every outer turn and uses the smaller depth or expanded-move bound', () => {
    const config = setup({ alphabet: ['U', 'D'], goals: [], targetWord: 'U D' })
    for (const bound of [{ maxDepth: 1 }, { maxMoves: 1 }]) {
      const result = runDiscovery(
        { ...config, ...bound },
        undefined,
        fixedClock,
      )
      expect(result.options).toEqual([])
      expect(result.visited).toBe(6)
    }
    const halfTurn = runDiscovery(
      setup({ alphabet: ['R'], maxMoves: 1, goals: [], targetWord: 'R R' }),
      undefined,
      fixedClock,
    )
    expect(halfTurn.options.map(({ word }) => word)).toEqual(['R2'])
  })

  it('reports node, time and result cutoffs with bounded progress', () => {
    const progress: number[] = []
    const nodes = runDiscovery(
      setup({ maxNodes: 4 }),
      (visited) => progress.push(visited),
      fixedClock,
    )
    expect(nodes).toMatchObject({ status: 'nodes', visited: 4 })
    expect(progress).toEqual([4])

    let time = 0
    const deadline = runDiscovery(
      setup({ deadlineMs: 1 }),
      undefined,
      () => time++,
    )
    expect(deadline).toMatchObject({ status: 'deadline', visited: 0 })

    const output = runDiscovery(setup({ maxResults: 1 }), undefined, fixedClock)
    expect(output.status).toBe('output')
    expect(output.options.map(({ word }) => word)).toEqual(['D'])
  })

  it('reports completion when a node limit exactly fits all eligible words', () => {
    const result = runDiscovery(
      setup({ alphabet: ['D'], maxNodes: 3 }),
      undefined,
      fixedClock,
    )
    expect(result).toMatchObject({ status: 'complete', visited: 3 })
  })

  it('rejects unsafe limits and invalid requests before visiting words', () => {
    const rejected: Partial<DiscoveryConfig>[] = [
      ...Object.entries(DISCOVERY_CAPS).map(([limit, cap]) => ({
        [limit]: cap + 1,
      })),
      { maxDepth: NaN },
      { maxMoves: 1.5 },
      { maxNodes: 0 },
      { deadlineMs: Infinity },
      { alphabet: [] },
      { alphabet: ['U', 'U'] },
      { protectedSlots: ['UU'] },
      { goals: [], targetWord: null },
      { targetWord: 'x' },
      { start: '?'.repeat(54) },
      { start: replay(home, 'R'), protect: 'white-layer' },
    ]
    for (const overrides of rejected) {
      expect(
        runDiscovery(setup(overrides), undefined, fixedClock),
      ).toMatchObject({
        status: 'invalid',
        visited: 0,
      })
    }
  })
})
