import {
  defaultObservations,
  type ObservationInput,
} from '../../core/inference/observations'
import {
  DEFAULT_INFERENCE_SETTINGS,
  type InferenceMessage,
  type InferenceOutcome,
  type InferenceRequest,
  type InferenceSettings,
} from './types'

type InferenceSession = Readonly<{
  input: ObservationInput
  revision: number
  settings: InferenceSettings
  request: InferenceRequest | null
  nextId: number
  outcome: InferenceOutcome | null
  progress: string
}>

export type InferenceAction =
  | { type: 'input'; input: ObservationInput; analyze: boolean }
  | { type: 'settings'; settings: InferenceSettings; analyze: boolean }
  | { type: 'analyze' | 'cancel' }
  | { type: 'ensure-analysis' }
  | { type: 'receive'; message: InferenceMessage }

export function startInferenceSession(): InferenceSession {
  return {
    input: defaultObservations(),
    revision: 0,
    settings: DEFAULT_INFERENCE_SETTINGS,
    request: null,
    nextId: 1,
    outcome: null,
    progress: '',
  }
}

function startRequest(session: InferenceSession): InferenceSession {
  const { input, settings, nextId } = session
  return {
    ...session,
    request: { id: nextId, input, settings },
    nextId: nextId + 1,
    outcome: null,
    progress: 'Starting the inference worker…',
  }
}

export function updateInferenceSession(
  session: InferenceSession,
  action: InferenceAction,
): InferenceSession {
  switch (action.type) {
    case 'input': {
      const held = session.input.heldFace
      const next = action.input.heldFace
      const reoriented =
        Boolean(held) !== Boolean(next) ||
        held?.top !== next?.top ||
        held?.stickers[4] !== next?.stickers[4]
      const cleared =
        next === null &&
        action.input.stickers.every((sticker) => sticker === '?') &&
        !action.input.whiteFace &&
        !action.input.whiteLayer &&
        !action.input.yellowFace
      const settings =
        reoriented || cleared
          ? {
              ...session.settings,
              selectedPose: null,
              skipped: [],
              skipPoseQuestion: false,
            }
          : session.settings
      const updated = {
        ...session,
        input: action.input,
        revision: session.revision + 1,
        settings,
        request: null,
        outcome: null,
        progress: '',
      }
      return action.analyze ? startRequest(updated) : updated
    }
    case 'settings': {
      const updated = {
        ...session,
        settings: action.settings,
        request: null,
        outcome: null,
        progress: '',
      }
      return action.analyze ? startRequest(updated) : updated
    }
    case 'analyze':
      return startRequest(session)
    case 'ensure-analysis':
      return session.request || session.outcome?.kind === 'complete'
        ? session
        : startRequest(session)
    case 'cancel':
      return session.request
        ? {
            ...session,
            request: null,
            outcome: {
              kind: 'cancelled',
              message:
                'Analysis cancelled. The number of completions is unknown.',
            },
            progress: '',
          }
        : session
    case 'receive':
      if (session.request?.id !== action.message.id) return session
      return action.message.type === 'progress'
        ? { ...session, progress: action.message.message }
        : {
            ...session,
            request: null,
            progress: '',
            outcome: action.message.outcome,
          }
  }
}
