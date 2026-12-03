import { FACES, type Face } from '../../core/notation'
import type { ObservationInput } from '../../core/inference/observations'

export type InferenceSettings = Readonly<{
  visibleFaces: readonly Face[]
  rotationPenalty: number
  skipped: readonly number[]
  selectedPose: string | null
  skipPoseQuestion: boolean
}>

export const DEFAULT_INFERENCE_SETTINGS: InferenceSettings = {
  visibleFaces: FACES,
  rotationPenalty: 0.35,
  skipped: [],
  selectedPose: null,
  skipPoseQuestion: false,
}

export const INFERENCE_DEADLINE_MS = 3_000
export const INFERENCE_WORK_LIMIT = 2_000_000
export const ENUMERATION_CAP = 200
export const SAMPLE_CAP = 24
export const REPAIR_CHECK_CAP = 12

export type StickerQuestion = Readonly<{
  index: number
  entropy: number
  cost: number
  score: number
  counts: readonly bigint[]
}>

export type InferenceFocus = Readonly<{
  id: string
  label: string
  count: bigint
  partitions: readonly (readonly bigint[])[]
  question: StickerQuestion | null
  candidates: readonly string[]
  candidateKind: 'enumeration' | 'sample'
  sampleMethod: string
}>

export type PoseQuestion = Readonly<{
  kind: 'front' | 'top'
  options: readonly Face[]
  prompt: string
}>

export type Repair = Readonly<{ label: string; count: bigint }>
export type InferenceOutcome =
  | Readonly<{
      kind: 'complete'
      hypotheses: readonly Readonly<{
        id: string
        label: string
        count: bigint
      }>[]
      focus: InferenceFocus | null
      poseQuestion: PoseQuestion | null
      conflicts: readonly string[]
      repairs: readonly Repair[]
      elapsedMs: number
    }>
  | Readonly<{
      kind: 'deadline' | 'budget' | 'cancelled' | 'unsupported' | 'error'
      message: string
    }>

export type InferenceRequest = Readonly<{
  id: number
  input: ObservationInput
  settings: InferenceSettings
}>

export type InferenceMessage =
  | Readonly<{ id: number; type: 'progress'; message: string }>
  | Readonly<{ id: number; type: 'outcome'; outcome: InferenceOutcome }>
