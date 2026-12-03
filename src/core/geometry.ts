import { FACES, type Face } from './notation'

export type Vector = readonly [number, number, number]

export const FACE_BASES = {
  U: { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  R: { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  F: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  D: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  L: { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  B: { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
} as const satisfies Record<Face, Record<'normal' | 'right' | 'down', Vector>>

export function dot([x, y, z]: Vector, [u, v, w]: Vector): number {
  return x * u + y * v + z * w
}

function cross([x, y, z]: Vector, [u, v, w]: Vector): Vector {
  return [y * w - z * v, z * u - x * w, x * v - y * u]
}

function clockwise(vector: Vector, normal: Vector): Vector {
  const along = dot(vector, normal)
  const [x, y, z] = cross(vector, normal)
  return [x + along * normal[0], y + along * normal[1], z + along * normal[2]]
}

export function faceletIndex(face: Face, number: number): number {
  return FACES.indexOf(face) * 9 + number - 1
}

export const FACELETS = FACES.flatMap((face) => {
  const { normal, right, down } = FACE_BASES[face]
  return Array.from({ length: 9 }, (_, offset) => {
    const row = Math.floor(offset / 3) - 1
    const column = (offset % 3) - 1
    const at = (axis: 0 | 1 | 2) =>
      normal[axis] + right[axis] * column + down[axis] * row
    return {
      face,
      number: offset + 1,
      position: [at(0), at(1), at(2)] as Vector,
      normal,
    }
  })
})

export function faceletLabel(index: number): string {
  const facelet = FACELETS[index]!
  return facelet.face + facelet.number
}

function faceOf(normal: Vector): Face {
  return FACES.find((face) => dot(FACE_BASES[face].normal, normal) === 1)!
}

/** Destination -> source, with both positions and sticker normals rotated. */
export function clockwiseFacelets(face: Face): readonly number[] {
  const axis = FACE_BASES[face].normal
  const permutation = FACELETS.map((_, index) => index)
  FACELETS.forEach(({ position, normal }, source) => {
    if (dot(position, axis) !== 1) return
    const destination = faceOf(clockwise(normal, axis))
    const { right, down } = FACE_BASES[destination]
    const rotated = clockwise(position, axis)
    const row = dot(rotated, down) + 1
    const column = dot(rotated, right) + 1
    permutation[faceletIndex(destination, row * 3 + column + 1)] = source
  })
  return permutation
}

/** Images of canonical +x, +y and +z in the external frame. */
export type Pose = readonly [Vector, Vector, Vector]

export const HOME_POSE: Pose = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
const normals = FACES.map((face) => FACE_BASES[face].normal)
export const PROPER_POSES: readonly Pose[] = normals.flatMap((right) =>
  normals
    .filter((up) => dot(right, up) === 0)
    .map((up): Pose => [right, up, cross(right, up)]),
)

export function turnPose(pose: Pose, externalFace: Face): Pose {
  const axis = FACE_BASES[externalFace].normal
  return [
    clockwise(pose[0], axis),
    clockwise(pose[1], axis),
    clockwise(pose[2], axis),
  ]
}

export function canonicalFaceAt(pose: Pose, externalFace: Face): Face {
  const normal = FACE_BASES[externalFace].normal
  return faceOf([
    dot(pose[0], normal),
    dot(pose[1], normal),
    dot(pose[2], normal),
  ])
}
