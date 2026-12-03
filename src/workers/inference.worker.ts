import { runInference } from '../features/inference/analyze'
import type {
  InferenceMessage,
  InferenceRequest,
} from '../features/inference/types'

const worker = self as unknown as {
  addEventListener: (
    type: 'message',
    receive: (event: MessageEvent<InferenceRequest>) => void,
  ) => void
  postMessage: (message: InferenceMessage) => void
}

worker.addEventListener('message', ({ data: { id, input, settings } }) => {
  const outcome = runInference(input, settings, (message) =>
    worker.postMessage({ id, type: 'progress', message }),
  )
  worker.postMessage({ id, type: 'outcome', outcome })
})
