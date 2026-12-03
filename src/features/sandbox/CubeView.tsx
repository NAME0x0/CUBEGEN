import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BoxGeometry, Group, Matrix4, Quaternion, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { type DraftFacelet } from '../../core/cube'
import {
  dot,
  FACE_BASES,
  FACELETS,
  type Pose,
  type Vector,
} from '../../core/geometry'
import { PALETTE } from './palette'
import { type PendingTurn } from './session'

const coordinates = [-1, 0, 1]
const cubies = coordinates.flatMap((x) =>
  coordinates.flatMap((y) =>
    coordinates
      .filter((z) => x !== 0 || y !== 0 || z !== 0)
      .map((z): Vector => [x, y, z]),
  ),
)
const bodyGeometry = new BoxGeometry(0.955, 0.955, 0.955)
const stickerGeometry = new BoxGeometry(0.8, 0.8, 0.035)
const cameraHome: Vector = [5.2, 4.3, 6.4]
const front = new Vector3(0, 0, 1)
const stickerMeshes = FACELETS.map(({ normal, position }) => ({
  center: [
    position[0] + normal[0] * 0.482,
    position[1] + normal[1] * 0.482,
    position[2] + normal[2] * 0.482,
  ] as Vector,
  orientation: new Quaternion().setFromUnitVectors(
    front,
    new Vector3(...normal),
  ),
}))

type Props = {
  facelets: readonly DraftFacelet[]
  pose: Pose
  turn: PendingTurn | undefined
  selected: number | null
  layer: ReadonlySet<number>
  changed: ReadonlySet<number>
  turnDuration: number
  cameraVersion: number
  onReady: () => void
  onSelect: (index: number) => void
  onFinish: (id: number) => void
  onUnavailable: () => void
}

function Orbit({
  version,
  onUnavailable,
}: {
  version: number
  onUnavailable: () => void
}) {
  const { camera, gl, invalidate } = useThree()
  useEffect(() => {
    camera.position.set(...cameraHome)
    const controls = new OrbitControls(camera, gl.domElement)
    controls.enablePan = false
    controls.minDistance = 5.4
    controls.maxDistance = 13
    controls.update()
    invalidate()
    const render = () => invalidate()
    controls.addEventListener('change', render)
    return () => {
      controls.removeEventListener('change', render)
      controls.dispose()
    }
  }, [camera, gl, invalidate, version])

  useEffect(() => {
    const canvas = gl.domElement
    canvas.addEventListener('webglcontextlost', onUnavailable)
    return () => canvas.removeEventListener('webglcontextlost', onUnavailable)
  }, [gl, onUnavailable])
  return null
}

function Layer({
  bodies,
  indices,
  facelets,
  turn,
  selected,
  layer,
  changed,
  turnDuration,
  onFinish,
  onSelect,
}: Pick<
  Props,
  | 'facelets'
  | 'turn'
  | 'selected'
  | 'layer'
  | 'changed'
  | 'turnDuration'
  | 'onFinish'
  | 'onSelect'
> & {
  bodies: readonly Vector[]
  indices: readonly number[]
}) {
  const group = useRef<Group>(null)
  const started = useRef<number | null>(null)
  const completed = useRef(false)
  const axis = useMemo(
    () => (turn ? new Vector3(...FACE_BASES[turn.move.face].normal) : null),
    [turn],
  )

  useFrame(({ invalidate }) => {
    if (!turn || !axis || !group.current || completed.current) return
    const now = performance.now()
    started.current ??= now
    const progress = Math.min(1, (now - started.current) / turnDuration)
    const eased = progress * progress * (3 - 2 * progress)
    const quarterTurns = turn.move.amount === 3 ? 1 : -turn.move.amount
    group.current.quaternion.setFromAxisAngle(
      axis,
      (eased * quarterTurns * Math.PI) / 2,
    )
    if (progress === 1) {
      completed.current = true
      onFinish(turn.id)
    } else {
      invalidate()
    }
  })

  return (
    <group ref={group}>
      {bodies.map((position) => (
        <mesh
          key={position.join(',')}
          position={position}
          geometry={bodyGeometry}
        >
          <meshStandardMaterial
            color="#24282b"
            roughness={0.44}
            metalness={0.14}
          />
        </mesh>
      ))}
      {indices.map((index) => {
        const { center, orientation } = stickerMeshes[index]!
        return (
          <mesh
            key={index}
            position={center}
            quaternion={orientation}
            geometry={stickerGeometry}
            onClick={(event: ThreeEvent<MouseEvent>) => {
              if (event.delta > 5) return
              event.stopPropagation()
              onSelect(index)
            }}
          >
            <meshBasicMaterial
              color={PALETTE[facelets[index]!].paint}
              toneMapped={false}
            />
            {(index === selected || layer.has(index)) && (
              <mesh
                position={[0, 0, -0.012]}
                scale={[1.105, 1.105, 0.6]}
                geometry={stickerGeometry}
              >
                <meshBasicMaterial
                  color={changed.has(index) ? '#fff4bc' : '#a1ffec'}
                  toneMapped={false}
                />
              </mesh>
            )}
          </mesh>
        )
      })}
    </group>
  )
}

function Scene({
  pose,
  turn,
  facelets,
  selected,
  layer,
  changed,
  turnDuration,
  onSelect,
  onFinish,
}: Omit<Props, 'cameraVersion' | 'onUnavailable' | 'onReady'>) {
  const orientation = useMemo(
    () =>
      new Quaternion().setFromRotationMatrix(
        new Matrix4().makeBasis(
          ...(pose.map((axis) => new Vector3(...axis)) as [
            Vector3,
            Vector3,
            Vector3,
          ]),
        ),
      ),
    [pose],
  )
  const axis = turn && FACE_BASES[turn.move.face].normal
  const inLayer = (position: Vector) =>
    axis !== undefined && dot(position, axis) === 1
  const stationary = cubies.filter((position) => !inLayer(position))
  const fixedStickers = FACELETS.flatMap(({ position }, index) =>
    inLayer(position) ? [] : [index],
  )
  return (
    <group quaternion={orientation}>
      <Layer
        bodies={stationary}
        indices={fixedStickers}
        facelets={facelets}
        turn={undefined}
        selected={selected}
        layer={layer}
        changed={changed}
        turnDuration={turnDuration}
        onFinish={onFinish}
        onSelect={onSelect}
      />
      {turn && (
        <Layer
          key={turn.id}
          bodies={cubies.filter(inLayer)}
          indices={FACELETS.flatMap(({ position }, index) =>
            inLayer(position) ? [index] : [],
          )}
          facelets={facelets}
          turn={turn}
          selected={selected}
          layer={layer}
          changed={changed}
          turnDuration={turnDuration}
          onFinish={onFinish}
          onSelect={onSelect}
        />
      )}
    </group>
  )
}

export default function CubeView({
  cameraVersion,
  onUnavailable,
  onReady,
  ...scene
}: Props) {
  const [supported] = useState(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      return Boolean(gl)
    } catch {
      return false
    }
  })

  useEffect(() => {
    if (!supported) onUnavailable()
  }, [supported, onUnavailable])
  if (!supported) return null
  return (
    <Canvas
      aria-hidden="true"
      frameloop="demand"
      dpr={[1, 1.75]}
      camera={{ position: cameraHome, fov: 34 }}
      onCreated={onReady}
    >
      <ambientLight intensity={1.6} />
      <directionalLight position={[5, 8, 6]} intensity={2.2} />
      <Orbit version={cameraVersion} onUnavailable={onUnavailable} />
      <Scene {...scene} />
    </Canvas>
  )
}
