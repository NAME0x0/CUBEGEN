import {
  INFERENCE_DEADLINE_MS,
  type InferenceMessage,
  type InferenceOutcome,
  type InferenceRequest,
} from './types'

export function startInferenceWorker(
  request: InferenceRequest,
  receive: (message: InferenceMessage) => void,
): () => void {
  let worker: Worker | undefined
  let closed = false
  const timer = window.setTimeout(
    () =>
      complete({
        kind: 'deadline',
        message: 'Time limit reached. The number of completions is unknown.',
      }),
    INFERENCE_DEADLINE_MS,
  )
  function release() {
    if (closed) return
    closed = true
    window.clearTimeout(timer)
    worker?.terminate()
  }
  function complete(outcome: InferenceOutcome) {
    if (closed) return
    release()
    receive({ id: request.id, type: 'outcome', outcome })
  }
  try {
    worker = new Worker(
      new URL('../../workers/inference.worker.ts', import.meta.url),
      { type: 'module' },
    )
    worker.onmessage = ({ data }: MessageEvent<InferenceMessage>) => {
      if (closed || data?.id !== request.id) return
      if (data.type === 'outcome') complete(data.outcome)
      else if (data.type === 'progress') receive(data)
    }
    worker.onerror = () =>
      complete({
        kind: 'error',
        message: 'The inference worker could not complete the analysis.',
      })
    worker.onmessageerror = () =>
      complete({
        kind: 'error',
        message: 'Could not read the inference result.',
      })
    worker.postMessage(request)
  } catch {
    queueMicrotask(() =>
      complete({
        kind: 'error',
        message: 'Could not start the inference worker.',
      }),
    )
  }
  return release
}
