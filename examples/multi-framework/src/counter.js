export const INITIAL_COUNT = 0
export const MAX_COUNT = 99

export function stepCount(value, direction) {
  if (!Number.isInteger(value) || value < INITIAL_COUNT || value > MAX_COUNT ||
      (direction !== -1 && direction !== 1)) {
    throw new RangeError('Expected a bounded count and a unit step')
  }
  return Math.min(MAX_COUNT, Math.max(INITIAL_COUNT, value + direction))
}
