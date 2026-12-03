import { runPlanning } from '../features/planning/search'
import type {
  PlanningMessage,
  PlanningRequest,
} from '../features/planning/types'

const worker = self as unknown as {
  addEventListener: (
    type: 'message',
    receive: (event: MessageEvent<PlanningRequest>) => void,
  ) => void
  postMessage: (message: PlanningMessage) => void
}

worker.addEventListener('message', ({ data }) => {
  const outcome = runPlanning(data, (message) =>
    worker.postMessage({ id: data.id, type: 'progress', message }),
  )
  worker.postMessage({ id: data.id, type: 'outcome', outcome })
})
