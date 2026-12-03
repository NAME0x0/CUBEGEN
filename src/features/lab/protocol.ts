import type {
  BenchmarkConfig,
  BenchmarkEnvironment,
  BenchmarkReport,
} from './benchmark'
import type { DiscoveryConfig, DiscoveryResult } from './discovery'

export type LabRequest =
  | { id: number; kind: 'discovery'; config: DiscoveryConfig }
  | {
      id: number
      kind: 'benchmark'
      config: BenchmarkConfig
      environment: BenchmarkEnvironment
    }

export type LabMessage =
  | { id: number; type: 'progress'; label: string; benchmark?: BenchmarkReport }
  | { id: number; type: 'discovery'; result: DiscoveryResult }
  | { id: number; type: 'benchmark'; result: BenchmarkReport }
  | { id: number; type: 'error'; message: string }

export const labWorkerDeadline = (request: LabRequest) =>
  request.config.deadlineMs
