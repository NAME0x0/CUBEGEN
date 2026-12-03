import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SolverClient,
  type ClientEvent,
  type SolverRequest,
} from './workerClient'

class FakeWorker {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null
  onmessageerror: ((event: MessageEvent<unknown>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  postMessage = vi.fn<(request: SolverRequest) => void>()
  terminate = vi.fn()

  reply(data: unknown) {
    this.onmessage?.(new MessageEvent('message', { data }))
  }
}

function setup() {
  const first = new FakeWorker()
  const second = new FakeWorker()
  const factory = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second)
  const client = new SolverClient(factory)
  const events = vi.fn<(event: ClientEvent) => void>()
  client.start(4, 'facelets', events)
  return { first, second, client, events, factory }
}

const key = { id: 1, revision: 4 }
const complete = {
  ...key,
  status: 'completed',
  algorithm: 'U',
  initMs: 1,
  solveMs: 2,
}

afterEach(() => vi.useRealTimers())

describe('solver worker client', () => {
  it('forwards progress and a single result, then reuses the warm worker', () => {
    vi.useFakeTimers()
    const { first, factory, client, events } = setup()
    expect(first.postMessage).toHaveBeenCalledWith({
      ...key,
      facelets: 'facelets',
    })
    first.reply({ ...key, status: 'initializing' })
    first.reply({ ...key, status: 'solving' })
    first.reply(complete)
    first.reply(complete)
    vi.advanceTimersByTime(15_000)
    expect(events.mock.calls.flat().map((event) => event.status)).toEqual([
      'initializing',
      'solving',
      'completed',
    ])
    expect(events).toHaveBeenLastCalledWith(complete)
    client.start(5, 'next', events)
    expect(first.postMessage).toHaveBeenLastCalledWith({
      id: 2,
      revision: 5,
      facelets: 'next',
    })
    first.reply(complete)
    first.reply({ ...complete, id: 2 })
    first.reply({ ...complete, revision: 5 })
    expect(events).toHaveBeenCalledTimes(3)
    first.reply({ ...complete, id: 2, revision: 5 })
    expect(events).toHaveBeenCalledTimes(4)
    expect(factory).toHaveBeenCalledTimes(1)
    expect(first.terminate).not.toHaveBeenCalled()
    client.dispose()
    expect(first.terminate).toHaveBeenCalledOnce()
  })

  it.each([
    null,
    { id: 1 },
    { ...key, status: 'unknown' },
    { ...complete, initMs: NaN },
    { ...complete, solveMs: -1 },
    { ...complete, algorithm: 3 },
    { ...key, status: 'invalid' },
  ])('rejects malformed replies (%j)', (data) => {
    const { first, events } = setup()
    first.reply(data)
    expect(events).toHaveBeenCalledWith({
      ...key,
      status: 'error',
      message: expect.any(String),
    })
    expect(first.terminate).toHaveBeenCalledOnce()
  })

  it.each(['invalid', 'budget', 'error'] as const)(
    'delivers worker %s replies and clears the deadline',
    (status) => {
      vi.useFakeTimers()
      const { first, events, client } = setup()
      const response = { ...key, status, message: 'solver details' }
      first.reply(response)
      vi.runAllTimers()
      expect(events).toHaveBeenCalledExactlyOnceWith(response)
      expect(first.terminate).toHaveBeenCalledTimes(status === 'error' ? 1 : 0)
      client.dispose()
    },
  )

  it.each(['cancel', 'dispose', 'replace'] as const)(
    'ignores queued events from a retired worker after %s',
    (action) => {
      const { first, second, events, client } = setup()
      const oldMessage = first.onmessage!
      const oldError = first.onerror!
      if (action !== 'replace') client[action]()
      const nextEvents = vi.fn()
      client.start(5, 'new', nextEvents)
      if (action === 'dispose') expect(events).not.toHaveBeenCalled()
      else
        expect(events).toHaveBeenCalledWith({
          ...key,
          status: 'cancelled',
          message: expect.any(String),
        })
      const next = second.postMessage.mock.calls[0]![0]
      oldMessage(
        new MessageEvent('message', {
          data: { ...complete, id: next.id, revision: next.revision },
        }),
      )
      oldError({ message: 'retired worker' } as ErrorEvent)
      expect(nextEvents).not.toHaveBeenCalled()
      expect(first.terminate).toHaveBeenCalledOnce()
      expect(second.terminate).not.toHaveBeenCalled()
      second.reply({ ...complete, id: next.id, revision: next.revision })
      expect(nextEvents).toHaveBeenCalledOnce()
      client.dispose()
    },
  )

  it('enforces the full-request deadline across progress messages and allows retry', () => {
    vi.useFakeTimers()
    const { first, second, client, events } = setup()
    vi.advanceTimersByTime(14_999)
    first.reply({ ...key, status: 'solving' })
    expect(events).toHaveBeenCalledExactlyOnceWith({
      ...key,
      status: 'solving',
    })
    vi.advanceTimersByTime(1)
    expect(events).toHaveBeenLastCalledWith({
      ...key,
      status: 'deadline',
      message: expect.any(String),
    })
    expect(first.terminate).toHaveBeenCalledOnce()
    client.start(4, 'retry', events)
    expect(second.postMessage).toHaveBeenCalledWith({
      id: 2,
      revision: 4,
      facelets: 'retry',
    })
    client.dispose()
  })

  it.each(['error', 'messageerror'] as const)(
    'replaces the worker after a transport %s event',
    (signal) => {
      const { first, second, client, events } = setup()
      if (signal === 'error')
        first.onerror!({ message: 'worker crashed' } as ErrorEvent)
      else first.onmessageerror!(new MessageEvent('messageerror'))
      expect(events).toHaveBeenCalledWith({
        ...key,
        status: 'error',
        message: expect.any(String),
      })
      expect(first.terminate).toHaveBeenCalledOnce()
      client.start(5, 'retry', events)
      expect(second.postMessage).toHaveBeenCalledOnce()
      client.dispose()
    },
  )

  it('handles a synchronous completion that starts another job before postMessage returns', () => {
    vi.useFakeTimers()
    const worker = new FakeWorker()
    const client = new SolverClient(() => worker)
    worker.postMessage.mockImplementationOnce(() => worker.reply(complete))
    const nextEvents = vi.fn()
    client.start(4, 'facelets', () => client.start(5, 'next', nextEvents))
    vi.advanceTimersByTime(15_000)
    expect(nextEvents).toHaveBeenCalledExactlyOnceWith({
      id: 2,
      revision: 5,
      status: 'deadline',
      message: expect.any(String),
    })
  })

  it('recovers from failure during worker creation or posting', () => {
    vi.useFakeTimers()
    const broken = new FakeWorker()
    broken.postMessage.mockImplementation(() => {
      throw new Error('post failed')
    })
    const ready = new FakeWorker()
    const factory = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('create failed')
      })
      .mockReturnValueOnce(broken)
      .mockReturnValueOnce(ready)
    const client = new SolverClient(factory)
    const events = vi.fn()
    client.start(4, 'first', events)
    client.start(4, 'second', events)
    client.start(4, 'third', events)
    ready.reply({ ...complete, id: 3 })
    vi.runAllTimers()
    expect(events.mock.calls.flat().map((event) => event.status)).toEqual([
      'error',
      'error',
      'completed',
    ])
    expect(broken.terminate).toHaveBeenCalledOnce()
    client.dispose()
  })
})
