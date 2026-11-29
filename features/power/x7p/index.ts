// @ts-nocheck
export * from '../universal/index.js'
import { createPower } from '../universal/power.js'
export const targetId = 'x7p'
export function createTargetPower(nativeModule) { return createPower(nativeModule) }
