import { runBenchmark } from '../features/lab/benchmark'
import { runDiscovery } from '../features/lab/discovery'
import type { LabMessage, LabRequest } from '../features/lab/protocol'

const worker = self as unknown as {
  addEventListener: (
    type: 'message',
    receive: (event: MessageEvent<LabRequest>) => void,
  ) => void
  postMessage: (message: LabMessage) => void
}

worker.addEventListener('message', ({ data: request }) => {
  const { id } = request
  try {
    if (request.kind === 'discovery') {
      const result = runDiscovery(request.config, (visited) =>
        worker.postMessage({
          id,
          type: 'progress',
          label: `Checked ${visited} words…`,
        }),
      )
      worker.postMessage({ id, type: 'discovery', result })
    } else {
      const result = runBenchmark(
        request.config,
        request.environment,
        (benchmark, label) =>
          worker.postMessage({ id, type: 'progress', label, benchmark }),
      )
      worker.postMessage({ id, type: 'benchmark', result })
    }
  } catch (cause) {
    worker.postMessage({
      id,
      type: 'error',
      message:
        cause instanceof Error
          ? cause.message
          : 'The strategy worker could not finish.',
    })
  }
})
