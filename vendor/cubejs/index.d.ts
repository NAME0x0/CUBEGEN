declare class CubeJs {
  static initSolver(): void
  static fromString(facelets: string): CubeJs
  solveUpright(maxDepth: number): string | undefined
}

export = CubeJs
