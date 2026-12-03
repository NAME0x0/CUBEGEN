import { FACES, type Face, type Move, type TurnAmount } from './notation'

/** 32-bit LCG. Seed is an unsigned 32-bit integer. This is a random move word. */
export function seededScramble(seed: number, length = 25): readonly Move[] {
  let state = seed >>> 0
  function next(limit: number): number {
    const cutoff = Math.floor(0x100000000 / limit) * limit
    do {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    } while (state >= cutoff)
    return Math.floor(state / (cutoff / limit))
  }

  let previous: Face | undefined
  return Array.from({ length }, () => {
    const choices = FACES.filter((face) => face !== previous)
    const face = choices[next(choices.length)]!
    previous = face
    return { face, amount: (next(3) + 1) as TurnAmount }
  })
}
