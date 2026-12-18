import { SDKError } from '../../core/universal/errors.js'

/** The caller identifies the evidence; this helper does not verify its source. */
export type FrameSampleSource = 'timer' | 'animation-callback' | 'presentation'
export interface FrameSamples {
  source: FrameSampleSource
  /** Consecutive intervals from one clock and observation window, in ms. */
  intervalsMs: readonly number[]
  /** An application-supplied budget, not an instruction to change the host. */
  targetFps?: number | null
  /** An independently obtained engine setting, not a measured display rate. */
  readbackFps?: number | null
}

function invalid(): never { throw new SDKError('EINVAL', 'Invalid frame sample evidence') }
function setting(value: unknown): number | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 1000 || !Number.isFinite(1000 / value)) invalid()
  return value
}

/** Pure, bounded statistics. No timers, native imports, file or system writes. */
export function summarizeFrameSamples(options: FrameSamples) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) invalid()
  const {source, intervalsMs} = options
  if (!['timer', 'animation-callback', 'presentation'].includes(source) || !Array.isArray(intervalsMs) || intervalsMs.length > 512) invalid()
  const targetFps = setting(options.targetFps), readbackFps = setting(options.readbackFps)
  const rawMs: number[] = []
  let totalMs = 0
  for (let i = 0; i < intervalsMs.length; i++) {
    const value = intervalsMs[i]
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 600000 || !Number.isFinite(1000 / value)) invalid()
    rawMs.push(value); totalMs += value
  }
  const sorted = rawMs.slice().sort((a, b) => a - b), sampleCount = rawMs.length
  const rank = (percent: number) => sampleCount ? sorted[Math.ceil(percent * sampleCount / 100) - 1]! : null
  const meanMs = sampleCount ? totalMs / sampleCount : null
  const observedHz = meanMs === null ? null : 1000 / meanMs
  const budgetMs = targetFps === null ? null : 1000 / targetFps
  return {
    source, targetFps, readbackFps, sampleCount, rawMs, meanMs,
    p50Ms: rank(50), p95Ms: rank(95), p99Ms: rank(99), maxMs: rank(100), budgetMs,
    overBudgetCount: budgetMs === null ? null : rawMs.filter(value => value > budgetMs).length,
    callbackHz: source === 'presentation' ? null : observedHz,
    presentationHz: source === 'presentation' ? observedHz : null
  }
}
