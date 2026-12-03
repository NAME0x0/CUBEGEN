/**
 * Facelets are numbered 0–53 in URFDLB order, row by row as seen from
 * outside each face. World axes are +x right, +y up and +z front.
 *
 * Face   outward normal   increasing column   increasing row
 * U           +y                 +x                +z
 * R           +x                 -z                -y
 * F           +z                 +x                -y
 * D           -y                 +x                -z
 * L           -x                 +z                -y
 * B           -z                 -x                -y
 *
 * Herbert Kociemba's FaceletMove gives the destination of each source
 * sticker under a clockwise quarter turn viewed from outside the face.
 * Each table below is its inverse mapping, so after[d] = before[table[d]].
 * For example, F carries F1 to F3, so referenceClockwise.F[20] is 18.
 * Each line is one destination face, in URFDLB order.
 *
 * https://kociemba.org/math/CubeDefs.htm
 * https://kociemba.org/math/faceletlevel.htm
 */
export const referenceClockwise: Readonly<
  Record<'U' | 'R' | 'F' | 'D' | 'L' | 'B', readonly number[]>
> = {
  U: [
    6, 3, 0, 7, 4, 1, 8, 5, 2, 45, 46, 47, 12, 13, 14, 15, 16, 17, 9, 10, 11,
    21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 18, 19, 20, 39,
    40, 41, 42, 43, 44, 36, 37, 38, 48, 49, 50, 51, 52, 53,
  ],
  R: [
    0, 1, 20, 3, 4, 23, 6, 7, 26, 15, 12, 9, 16, 13, 10, 17, 14, 11, 18, 19, 29,
    21, 22, 32, 24, 25, 35, 27, 28, 51, 30, 31, 48, 33, 34, 45, 36, 37, 38, 39,
    40, 41, 42, 43, 44, 8, 46, 47, 5, 49, 50, 2, 52, 53,
  ],
  F: [
    0, 1, 2, 3, 4, 5, 44, 41, 38, 6, 10, 11, 7, 13, 14, 8, 16, 17, 24, 21, 18,
    25, 22, 19, 26, 23, 20, 15, 12, 9, 30, 31, 32, 33, 34, 35, 36, 37, 27, 39,
    40, 28, 42, 43, 29, 45, 46, 47, 48, 49, 50, 51, 52, 53,
  ],
  D: [
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 24, 25, 26, 18, 19, 20,
    21, 22, 23, 42, 43, 44, 33, 30, 27, 34, 31, 28, 35, 32, 29, 36, 37, 38, 39,
    40, 41, 51, 52, 53, 45, 46, 47, 48, 49, 50, 15, 16, 17,
  ],
  L: [
    53, 1, 2, 50, 4, 5, 47, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 0, 19, 20,
    3, 22, 23, 6, 25, 26, 18, 28, 29, 21, 31, 32, 24, 34, 35, 42, 39, 36, 43,
    40, 37, 44, 41, 38, 45, 46, 33, 48, 49, 30, 51, 52, 27,
  ],
  B: [
    11, 14, 17, 3, 4, 5, 6, 7, 8, 9, 10, 35, 12, 13, 34, 15, 16, 33, 18, 19, 20,
    21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 36, 39, 42, 2, 37, 38, 1,
    40, 41, 0, 43, 44, 51, 48, 45, 52, 49, 46, 53, 50, 47,
  ],
}

// From solved, apply setup left to right, then apply R U or U R.
// Fixed strings were computed by rotating sticker positions and normals
// in the bases above and cross-checked against Kociemba's tables.
export const referenceNoncommuting = {
  setup: "F L2 D B'",
  before: 'BDDDUUDLLURRURUBFUBFFBFFDLLLUUDDRFRRDLLDLLRBFFFRBBRBBU',
  afterRU: 'DDBLUDLFFLFRFRRUURBUUBFRDLRLUBDDBFRFBFUDLLRBFDLLUBRDBU',
  afterUR: 'DDRLUFLULBUFFRFUURURUBFRDLRLUBDDBFRDBFFDLLRBFDLLDBRBBU',
} as const
