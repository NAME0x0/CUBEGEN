export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const

export type Face = (typeof FACES)[number]
export type TurnAmount = 1 | 2 | 3
export type Move = Readonly<{ face: Face; amount: TurnAmount }>

export class NotationError extends Error {
  constructor(
    public readonly token: string,
    public readonly tokenIndex: number,
  ) {
    super(
      `Unsupported move "${token}" at token ${tokenIndex + 1}. Use space-separated U R F D L B turns with an optional prime or 2.`,
    )
    this.name = 'NotationError'
  }
}

export function parseAlgorithm(input: string): readonly Move[] {
  if (input.trim() === '') return []
  return input
    .trim()
    .split(/\s+/u)
    .map((token, tokenIndex) => {
      if (!/^[URFDLB](?:2|')?$/u.test(token)) {
        throw new NotationError(token, tokenIndex)
      }
      const face = token.charAt(0) as Face
      const amount: TurnAmount = token.endsWith('2')
        ? 2
        : token.endsWith("'")
          ? 3
          : 1
      return { face, amount }
    })
}

export function formatAlgorithm(moves: readonly Move[]): string {
  return moves
    .map(
      ({ face, amount }) =>
        face + (amount === 2 ? '2' : amount === 3 ? "'" : ''),
    )
    .join(' ')
}

export function invertAlgorithm(moves: readonly Move[]): readonly Move[] {
  return [...moves].reverse().map(({ face, amount }) => ({
    face,
    amount: amount === 1 ? 3 : amount === 3 ? 1 : 2,
  }))
}
