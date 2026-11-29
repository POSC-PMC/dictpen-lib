import type { SDKErrorCode } from '../../core/universal/errors.js'

/** Milliseconds, non-decreasing now(), asynchronous one-shot timers. */
export interface BenchmarkClock<Handle> {
  now(): number
  setTimeout(callback: () => void, ms: number): Handle
  clearTimeout(handle: Handle): void
}

export interface BenchmarkStorage {
  getStorage?(args: {key: string}): unknown
  setStorage?(args: {key: string; data: string}): unknown
}

export interface BenchmarkOptions {
  /** Number of timer gaps, 1..512. Default: 40 (blank/memory), 1 (explicit commit). */
  samples?: number
  /** Requested delay, 1..60000 ms. Default: 16. */
  intervalMs?: number
  /** Whole-run deadline, 1..600000 ms. Default: 10000. */
  timeoutMs?: number
}

export type BenchmarkMode = 'blank' | 'memory' | 'commit'
export type BenchmarkStatus = 'completed' | 'cancelled' | 'timed-out' | 'failed'

export interface BenchmarkReport {
  mode: BenchmarkMode
  status: BenchmarkStatus
  code: SDKErrorCode | null
  requestedSamples: number
  intervalMs: number
  timeoutMs: number
  /** Actual chronological timer gaps, not excess delay or flush duration. */
  rawMs: number[]
  sampleCount: number
  maxMs: number | null
  p50Ms: number | null
  p95Ms: number | null
  p99Ms: number | null
  storageCalls: {reads: number; writes: number}
  stagedUpdates: number
  peakStagedKeys: 0 | 1
  commitCalls: number
  skippedBusy: number
}

export interface BenchmarkRun {
  /** Resolves once, including partial data on timeout, cancellation or failure. */
  readonly done: Promise<BenchmarkReport>
  cancel(): void
}

export interface CommitPermit {
  /** Flush only this interval's fixture, at most once. Expires with the callback/run. */
  flush(): Promise<number>
}

export interface Benchmark {
  start(mode: 'blank' | 'memory', options?: BenchmarkOptions): BenchmarkRun
  startCommit(callback: (kv: CommitPermit) => unknown, options?: BenchmarkOptions): BenchmarkRun
}

export declare function createBenchmark<Handle = unknown>(config?: {
  clock?: BenchmarkClock<Handle>
  storage?: BenchmarkStorage | null
}): Benchmark
