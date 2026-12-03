import type { ObservationInput } from '../../core/inference/observations'
import type { Face, Move } from '../../core/notation'

export type StickerRequirement = Readonly<{ index: number; color: Face }>
export type Predicate = Readonly<{
  id: string
  label: string
  stickers: readonly StickerRequirement[]
}>

export type ProofInput = Readonly<{
  revision: string
  observations: ObservationInput
  goal: Predicate
  protected: readonly Predicate[]
  protectEveryStep: boolean
  frame: 'canonical' | 'physical'
}>

export type ProofCase = Readonly<{
  id: string
  label: string
  compatible: bigint
  goalBefore: bigint
  goalAfter: bigint
  canonicalWord: readonly Move[]
  protections: readonly Readonly<{
    id: string
    checks: readonly Readonly<{ step: number; count: bigint }>[]
  }>[]
}>

export type ProofCertificate = Readonly<{
  version: string
  method: 'exact-domain-count'
  result: 'certified'
  input: ProofInput
  sequence: readonly Move[]
  cases: readonly ProofCase[]
}>

export type WordProof =
  | Readonly<{ kind: 'certified'; certificate: ProofCertificate }>
  | Readonly<{ kind: 'rejected' | 'unknown'; reason: string }>

export type PreparedVerifier =
  | Readonly<{
      kind: 'ready'
      goalAlreadySatisfied: boolean
      verify: (word: readonly Move[]) => WordProof
    }>
  | Readonly<{ kind: 'empty' | 'unsupported'; reason: string }>

export type TutorReport = 'matched' | 'deviated'
export type PlanningPreferences = Readonly<{
  priority: 'simplicity' | 'length' | 'speed' | 'rules'
  knownFaces: readonly Face[]
  knownAlgorithms: string
  grip: 'neutral' | 'right' | 'left'
  avoidFaces: readonly Face[]
}>

export type GoalChoice =
  'white-face' | 'white-cross' | 'white-layer' | 'solved' | 'sticker'
export type ProtectionChoice =
  'none' | 'white-face' | 'white-cross' | 'white-layer'
export type PlanningConfig = Readonly<{
  goal: GoalChoice
  stickerIndex: number
  stickerColor: Face
  protect: ProtectionChoice
  protectEveryStep: boolean
  frame: ProofInput['frame']
  word: string
}>

export type PlanningCandidate = Readonly<{ word: string; reason: string }>
export type PlanningOutcome = Readonly<{
  kind: 'complete' | 'unknown' | 'empty' | 'already' | 'no-plan'
  message: string
  tested: number | null
  certificates: readonly ProofCertificate[]
  exploration: readonly PlanningCandidate[]
}>

export type PlanningRequest = Readonly<{
  id: number
  input: ProofInput
  mode: 'search' | 'verify'
  knownAlgorithms: string
  word: string
}>

export type PlanningMessage =
  | Readonly<{ id: number; type: 'progress'; message: string }>
  | Readonly<{ id: number; type: 'outcome'; outcome: PlanningOutcome }>

export type PlanningFallback = Readonly<{ prompt: string; available: boolean }>

export const PLANNING_DEADLINE_MS = 4_000
export const PLANNING_WORK_LIMIT = 800_000
export const PLANNING_CANDIDATE_LIMIT = 48
export const PLANNING_WORD_LIMIT = 12

export function stoppedPlanning(message: string): PlanningOutcome {
  return {
    kind: 'unknown',
    message,
    tested: null,
    certificates: [],
    exploration: [],
  }
}
