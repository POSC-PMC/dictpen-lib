// Keep this module self-contained: it is also copied into app-local SDK builds.
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const facts = {
  os:'Linux', distribution:'Buildroot', release:'2021.11', kernel:'5.10.160',
  machine:'AArch64', elfClass:64, endian:'little', falcon:'1.6.3', api:1, width:936, height:280
}

export function bindTarget(options = {}) {
  if (!options || !own(options, 'targetId') || options.targetId !== 'x7p') {
    throw Object.assign(new Error('An explicit x7p targetId is required'), {code:'ENOTSUP'})
  }
  const core = {falcon:options.falcon, native:options.native}
  // Even explicit undefined selects the positional storage protocol in createCore.
  if (own(options, 'storageModule')) core.storageModule = options.storageModule
  return core
}

export function inspectTarget(observation = {}) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation)) {
    return {status:'UNKNOWN', reasons:['Expected an observation object']}
  }
  const conflicts = [], unknown = []
  const label = own(observation, 'model') && typeof observation.model === 'string'
    ? observation.model.trim().toLowerCase() : ''
  if (['', 'iot miniapp', 'unknown'].includes(label)) unknown.push('Explicit product model is missing')
  else if (label !== 'x7p') conflicts.push('Product model is not X7P')

  let matched = 0, unsupported = false
  for (const key of Object.keys(observation)) {
    if (key === 'model') continue
    if (!own(facts, key)) { unsupported = true; continue }
    let actual = observation[key]
    const expected = facts[key]
    // The host also reports the API level as a decimal string.
    if (key === 'api' && typeof actual === 'string' && /^\d+$/.test(actual)) actual = Number(actual)
    const placeholder = typeof actual === 'string' && /^(unknown|unverified|n\/a|null|\?|未知)$/i.test(actual.trim())
    if (placeholder || typeof actual !== typeof expected || (typeof actual === 'number' && (!Number.isInteger(actual) || actual < 0)) || actual === '') {
      unknown.push('Missing or invalid ' + key)
    } else if (actual === expected || (key === 'machine' && actual.toLowerCase() === 'aarch64')) {
      matched++
    } else {
      conflicts.push(key + ' differs from the historical X7P sample')
    }
  }
  if (unsupported) unknown.push('No X7P evidence for one or more supplied fields')
  if (conflicts.length) return {status:'MISMATCH', reasons:conflicts.concat(unknown)}
  if (!matched) unknown.push('No corroborating X7P fact supplied')
  if (unknown.length) return {status:'UNKNOWN', reasons:unknown}
  return {status:'MATCH', reasons:['Explicit X7P model and supplied historical facts agree']}
}
