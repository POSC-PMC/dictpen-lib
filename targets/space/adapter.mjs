// Self-contained target adapter. No imports, I/O, firmware modules or native libraries.
const id = 'space'
const label = 'Space'
const aliases = ['space', 'y07']
const facts = {'soc': 'Y07', 'machine': 'AArch64', 'elfClass': 64, 'libc': 'glibc 2.36', 'width': 568, 'height': 1210, 'orientation': 'portrait'}
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const names = new Set([id, label, ...aliases].map(v => v.toLowerCase()))
const unavailable = message => Object.assign(new Error(message), {code:'ENOTSUP'})

export function bindTarget(options = {}) {
  if (!options || !own(options, 'targetId') || options.targetId !== id) {
    throw unavailable('An explicit ' + id + ' targetId is required')
  }
  const core = {falcon: options.falcon}
  // No reviewed core KV protocol for this target: keep the capability explicit.
  core.storageModule = null
  return core
}

export function inspectTarget(observation = {}) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation)) {
    return {status:'UNKNOWN', reasons:['Expected an observation object']}
  }
  const model = own(observation, 'model') && typeof observation.model === 'string'
    ? observation.model.trim().toLowerCase() : ''
  const conflicts = [], unknown = []
  if (['', 'iot miniapp', 'unknown'].includes(model)) unknown.push('Explicit product model is missing')
  else if (!names.has(model)) conflicts.push('Product model is not ' + label)
  let matched = 0, unsupported = false
  for (const key of Object.keys(observation)) {
    if (key === 'model') continue
    if (!own(facts, key)) { unsupported = true; continue }
    let actual = observation[key]
    const expected = facts[key]
    if (key === 'api' && typeof actual === 'string' && /^\d+$/.test(actual)) actual = Number(actual)
    const placeholder = typeof actual === 'string' && /^(unknown|unverified|n\/a|null|\?|未知)$/i.test(actual.trim())
    if (placeholder || typeof actual !== typeof expected || (typeof actual === 'number' && (!Number.isInteger(actual) || actual < 0)) || actual === '') {
      unknown.push('Missing or invalid ' + key)
    } else if ((typeof actual === 'string' && actual.toLowerCase() === String(expected).toLowerCase()) || actual === expected) {
      matched++
    } else {
      conflicts.push(key + ' differs from the recorded ' + label + ' sample')
    }
  }
  if (unsupported) unknown.push('No ' + label + ' evidence for one or more supplied fields')
  if (conflicts.length) return {status:'MISMATCH', reasons:conflicts.concat(unknown)}
  if (!matched) unknown.push('No corroborating ' + label + ' fact supplied')
  if (unknown.length) return {status:'UNKNOWN', reasons:unknown}
  return {status:'MATCH', reasons:['Explicit product identity and supplied recorded facts agree']}
}
