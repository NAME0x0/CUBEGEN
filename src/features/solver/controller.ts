import {
  UNKNOWN,
  applyMove,
  serializeCube,
  validateFacelets,
  type DraftFacelet,
} from '../../core/cube'
import { invertAlgorithm, type Move } from '../../core/notation'
import {
  currentSnapshot,
  startSession,
  updateSession,
  type Session,
} from '../sandbox/session'
import { buildLesson, verifyReportedMove, type LessonStep } from './tutor'
import { verifySolution, type VerifiedSolution } from './verified'
import type { ClientEvent } from './workerClient'
import type { TutorReport } from '../planning/types'

export type PlaybackSpeed = 'slow' | 'normal' | 'fast'
export const PLAYBACK = {
  slow: { duration: 420, gap: 350 },
  normal: { duration: 190, gap: 190 },
  fast: { duration: 105, gap: 80 },
} as const

type SandboxAction = Parameters<typeof updateSession>[1]

type Job = Readonly<{ token: number; revision: number; facelets: string }>
export type Plan = Readonly<{
  input: string
  result: VerifiedSolution
  steps: readonly LessonStep[]
  cursor: number
  initMs: number
  solveMs: number
}>
type Pending = Readonly<{
  cursor: number
  facelets: string
  report?: TutorReport
}>

export type Lab = Readonly<{
  session: Session
  job: Job | null
  nextToken: number
  notice: string
  plan: Plan | null
  target: number | null
  pending: Pending | null
  reports: readonly TutorReport[]
  proofEpoch: number
}>

export type LabAction =
  | { type: 'sandbox'; action: SandboxAction }
  | { type: 'solve' | 'cancel-job' }
  | {
      type: 'solve-entered'
      draft: readonly DraftFacelet[] | null
      completed: readonly DraftFacelet[]
    }
  | { type: 'solver-event'; token: number; event: ClientEvent }
  | { type: 'target'; cursor: number | null }
  | { type: 'advance-target'; target: number; cursor: number; instant: boolean }
  | { type: 'step'; direction: 1 | -1; instant: boolean }
  | { type: 'recover'; instant: boolean }
  | { type: 'report'; move: Move; instant: boolean }

export function startLab(): Lab {
  return {
    session: startSession(),
    job: null,
    nextToken: 1,
    notice: '',
    plan: null,
    target: null,
    pending: null,
    reports: [],
    proofEpoch: 0,
  }
}

export function checkpoint(plan: Plan, cursor = plan.cursor): string {
  return cursor === 0 ? plan.input : plan.steps[cursor - 1]!.after
}

export function inSync(lab: Lab): boolean {
  return (
    lab.plan !== null &&
    serializeCube(currentSnapshot(lab.session).cube) === checkpoint(lab.plan)
  )
}

export function guidedStep(lab: Lab): LessonStep | undefined {
  if (!lab.plan || lab.job || lab.session.draft || !inSync(lab)) return
  const { cursor, steps } = lab.plan
  const destination = lab.pending?.cursor ?? lab.target ?? cursor
  if (destination < cursor) {
    const cube = currentSnapshot(lab.session).cube
    return buildLesson(cube, invertAlgorithm([steps[cursor - 1]!.move]))[0]
  }
  return steps[cursor]
}

export function recoveryMove(lab: Lab): Move | undefined {
  if (!lab.plan || inSync(lab)) return
  const { cube, command } = currentSnapshot(lab.session)
  if (command.kind !== 'turn') return
  const expected = validateFacelets(checkpoint(lab.plan))
  return expected.kind === 'valid'
    ? verifyReportedMove(expected.cube, cube, command.move)
    : undefined
}

function settle(lab: Lab): Lab {
  if (!lab.pending || !lab.plan || lab.session.queue.length) return lab
  if (
    serializeCube(currentSnapshot(lab.session).cube) !== lab.pending.facelets
  ) {
    return {
      ...lab,
      pending: null,
      target: null,
      notice: 'The committed cube differs from the requested checkpoint.',
    }
  }
  const cursor = lab.pending.cursor
  return {
    ...lab,
    pending: null,
    reports: lab.pending.report
      ? [...lab.reports, lab.pending.report].slice(-3)
      : lab.reports,
    target: cursor === lab.target ? null : lab.target,
    plan: { ...lab.plan, cursor },
  }
}

function sandbox(lab: Lab, action: SandboxAction): Lab {
  if (action.type === 'finish' || action.type === 'flush') {
    return settle({ ...lab, session: updateSession(lab.session, action) })
  }
  const session = updateSession(
    lab.pending ? updateSession(lab.session, { type: 'cancel' }) : lab.session,
    action,
  )
  const reset = action.type === 'restart'
  const clearPlan =
    reset || action.type === 'reset' || action.type === 'scramble'
  const notice = reset
    ? ''
    : lab.job
      ? 'Search cancelled because the input changed.'
      : clearPlan
        ? ''
        : lab.notice
  return {
    ...lab,
    session,
    plan: clearPlan ? null : lab.plan,
    pending: null,
    target: null,
    job: null,
    reports: reset ? [] : lab.reports,
    notice,
  }
}

function reduceLab(lab: Lab, action: LabAction): Lab {
  const locked = lab.session.draft !== null || lab.session.queue.length > 0
  switch (action.type) {
    case 'sandbox':
      return sandbox(lab, action.action)
    case 'solve-entered': {
      if (
        lab.session.draft !== action.draft ||
        action.draft?.some(
          (color, index) =>
            color !== UNKNOWN && color !== action.completed[index],
        )
      )
        return lab
      const committed = sandbox(
        { ...lab, session: { ...lab.session, draft: action.completed } },
        { type: 'commit-draft' },
      )
      return committed.session.draft === null
        ? reduceLab({ ...committed, plan: null }, { type: 'solve' })
        : lab
    }
    case 'solve': {
      if (locked || lab.job) return lab
      const { revision, cube } = currentSnapshot(lab.session)
      return {
        ...lab,
        job: { token: lab.nextToken, revision, facelets: serializeCube(cube) },
        nextToken: lab.nextToken + 1,
        notice: 'Starting solver worker…',
        target: null,
      }
    }
    case 'cancel-job':
      return lab.job ? { ...lab, job: null, notice: 'Search cancelled.' } : lab
    case 'solver-event': {
      const { event } = action
      const { revision, cube } = currentSnapshot(lab.session)
      if (
        !lab.job ||
        lab.job.token !== action.token ||
        lab.job.revision !== event.revision ||
        revision !== event.revision ||
        locked ||
        lab.job.facelets !== serializeCube(cube)
      )
        return lab
      if (event.status === 'initializing')
        return { ...lab, notice: 'Building local solver tables…' }
      if (event.status === 'solving')
        return { ...lab, notice: 'Searching the two-phase solution…' }
      if (event.status !== 'completed')
        return {
          ...lab,
          job: null,
          notice: 'message' in event ? event.message : lab.notice,
        }
      try {
        const result = verifySolution(lab.job.facelets, event.algorithm)
        return {
          ...lab,
          job: null,
          notice: result.htm
            ? 'Solution verified by exact replay.'
            : 'The cube is already solved.',
          plan: {
            input: lab.job.facelets,
            result,
            steps: buildLesson(cube, result.moves),
            cursor: 0,
            initMs: event.initMs,
            solveMs: event.solveMs,
          },
        }
      } catch (cause) {
        return {
          ...lab,
          job: null,
          notice:
            cause instanceof Error
              ? cause.message
              : 'Independent replay failed.',
        }
      }
    }
    case 'target':
      if (action.cursor === null) return { ...lab, target: null }
      if (
        !lab.plan ||
        locked ||
        lab.job ||
        !inSync(lab) ||
        action.cursor < 0 ||
        action.cursor > lab.plan.steps.length ||
        action.cursor === lab.plan.cursor
      )
        return lab
      return { ...lab, target: action.cursor }
    case 'step': {
      if (!lab.plan || locked || lab.job || !inSync(lab)) return lab
      const cursor = lab.plan.cursor + action.direction
      if (cursor < 0 || cursor > lab.plan.steps.length) return lab
      const move =
        action.direction === 1
          ? lab.plan.steps[lab.plan.cursor]!.move
          : invertAlgorithm([lab.plan.steps[cursor]!.move])[0]!
      return settle({
        ...lab,
        session: updateSession(lab.session, {
          type: 'enqueue',
          moves: [move],
          source: 'tutor',
          instant: action.instant,
        }),
        pending: { cursor, facelets: checkpoint(lab.plan, cursor) },
      })
    }
    case 'advance-target': {
      if (
        lab.target !== action.target ||
        lab.plan?.cursor !== action.cursor ||
        action.target === action.cursor
      )
        return lab
      return reduceLab(lab, {
        type: 'step',
        direction: action.target > action.cursor ? 1 : -1,
        instant: action.instant,
      })
    }
    case 'report': {
      if (!lab.plan || locked || lab.job) return lab
      const command = {
        type: 'enqueue',
        moves: [action.move],
        source: 'reported',
        instant: action.instant,
      } as const
      const next = lab.plan.steps[lab.plan.cursor]
      const cube = currentSnapshot(lab.session).cube
      if (!next || !inSync(lab)) return sandbox(lab, command)
      const facelets = serializeCube(applyMove(cube, action.move))
      const matched = facelets === next.after
      return settle({
        ...lab,
        session: updateSession(lab.session, command),
        target: null,
        pending: {
          cursor: lab.plan.cursor + Number(matched),
          facelets,
          report: matched ? 'matched' : 'deviated',
        },
      })
    }
    case 'recover': {
      if (!lab.plan || locked || lab.job) return lab
      const move = recoveryMove(lab)
      if (!move) return lab
      return settle({
        ...lab,
        session: updateSession(lab.session, {
          type: 'enqueue',
          moves: [move],
          source: 'recovery',
          instant: action.instant,
        }),
        pending: { cursor: lab.plan.cursor, facelets: checkpoint(lab.plan) },
        target: null,
      })
    }
  }
}

export function updateLab(lab: Lab, action: LabAction): Lab {
  const next = reduceLab(lab, action)
  return next.session === lab.session
    ? next
    : { ...next, proofEpoch: lab.proofEpoch + 1 }
}
