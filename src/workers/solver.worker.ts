import { solveFacelets } from '../features/solver/adapter'
import type {
  SolverRequest,
  SolverResponse,
} from '../features/solver/workerClient'

const worker = self as unknown as {
  addEventListener: (
    type: 'message',
    receive: (event: MessageEvent<SolverRequest>) => void,
  ) => void
  postMessage: (message: SolverResponse) => void
}

worker.addEventListener('message', ({ data }) => {
  const { id, revision, facelets } = data
  const result = solveFacelets(facelets, (status) =>
    worker.postMessage({ id, revision, status }),
  )
  worker.postMessage({ id, revision, ...result })
})
