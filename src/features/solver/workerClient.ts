export type SolverRequest = { id: number; revision: number; facelets: string }
type JobKey = Pick<SolverRequest, 'id' | 'revision'>

export type SolverResponse = JobKey &
  (
    | { status: 'initializing' | 'solving' }
    | {
        status: 'completed'
        algorithm: string
        initMs: number
        solveMs: number
      }
    | { status: 'invalid' | 'budget' | 'error'; message: string }
  )

export type ClientEvent =
  | SolverResponse
  | (JobKey & { status: 'cancelled' | 'deadline'; message: string })

type SolverWorker = {
  postMessage(request: SolverRequest): void
  terminate(): void
  onmessage: ((event: MessageEvent<unknown>) => void) | null
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

type Job = JobKey & {
  onEvent: (event: ClientEvent) => void
  timer: ReturnType<typeof setTimeout>
  expires: number
}

const deadlineMs = 15_000
const createWorker = () =>
  new Worker(new URL('../../workers/solver.worker.ts', import.meta.url), {
    type: 'module',
  })

function hasJobKey(value: unknown): value is JobKey & Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    Number.isSafeInteger(value.id) &&
    'revision' in value &&
    Number.isSafeInteger(value.revision)
  )
}

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function isResponse(
  value: JobKey & Record<string, unknown>,
): value is SolverResponse & Record<string, unknown> {
  switch (value.status) {
    case 'initializing':
    case 'solving':
      return true
    case 'completed':
      return (
        typeof value.algorithm === 'string' &&
        isDuration(value.initMs) &&
        isDuration(value.solveMs)
      )
    case 'invalid':
    case 'budget':
    case 'error':
      return typeof value.message === 'string'
    default:
      return false
  }
}

export class SolverClient {
  private worker: SolverWorker | null = null
  private job: Job | null = null
  private sequence = 0
  private readonly factory: () => SolverWorker

  constructor(factory: () => SolverWorker = createWorker) {
    this.factory = factory
  }

  start(
    revision: number,
    facelets: string,
    onEvent: (event: ClientEvent) => void,
  ): void {
    const id = ++this.sequence
    this.cancel()
    // A cancellation listener can start a newer job or dispose the client.
    if (id !== this.sequence) return

    const expires = performance.now() + deadlineMs
    const timer = setTimeout(() => {
      if (this.job?.id === id) this.deadline()
    }, deadlineMs)
    this.job = { id, revision, onEvent, timer, expires }
    try {
      if (!this.worker) {
        const worker = this.factory()
        this.worker = worker
        worker.onmessage = ({ data }) => {
          if (worker === this.worker) this.receive(data)
        }
        worker.onerror = (event) => {
          if (worker === this.worker)
            this.fail(event.message || 'Solver worker failed.')
        }
        worker.onmessageerror = () => {
          if (worker === this.worker)
            this.fail('Could not read the solver worker message.')
        }
      }
      this.worker.postMessage({ id, revision, facelets })
    } catch (error) {
      if (this.job?.id === id)
        this.fail(
          error instanceof Error
            ? error.message
            : 'Could not start the solver worker.',
        )
    }
  }

  private receive(value: unknown) {
    const job = this.job
    if (!job) return
    if (performance.now() >= job.expires) return this.deadline()
    if (hasJobKey(value)) {
      if (value.id !== job.id || value.revision !== job.revision) return
      if (isResponse(value)) {
        if (value.status === 'initializing' || value.status === 'solving')
          job.onEvent(value)
        else this.finish(value, value.status === 'error')
        return
      }
    }
    this.fail('Invalid response from the solver worker.')
  }

  cancel(): void {
    if (this.job) {
      const { id, revision } = this.job
      this.finish(
        { id, revision, status: 'cancelled', message: 'Solve cancelled.' },
        true,
      )
    }
  }

  dispose(): void {
    ++this.sequence
    this.clearJob()
    this.terminate()
  }

  private deadline() {
    if (!this.job) return
    const { id, revision } = this.job
    this.finish(
      {
        id,
        revision,
        status: 'deadline',
        message: 'Solve timed out after 15 seconds.',
      },
      true,
    )
  }

  private fail(message: string) {
    if (!this.job) return this.terminate()
    const { id, revision } = this.job
    this.finish({ id, revision, status: 'error', message }, true)
  }

  private finish(event: ClientEvent, terminate: boolean) {
    const job = this.job
    this.clearJob()
    if (terminate) this.terminate()
    job?.onEvent(event)
  }

  private clearJob() {
    if (this.job) clearTimeout(this.job.timer)
    this.job = null
  }

  private terminate() {
    const worker = this.worker
    if (!worker) return
    this.worker = null
    worker.onmessage = worker.onerror = worker.onmessageerror = null
    worker.terminate()
  }
}
