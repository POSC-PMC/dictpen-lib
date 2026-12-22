import { SDKError } from '../../core/universal/errors.js'

/** Firmware-specific sp1 identity; parsing does not prove playback ownership. */
export interface SystemMediaIdentity {
  albumKey: string
  source: string
  trackId: string
  position: number
}

// An SDK input budget, not a limit promised by the system media service.
const MAX_KEY_CHARS = 4096
function textIsValid(value: unknown): value is string {
  if (typeof value !== 'string' || !value.length || value.length > MAX_KEY_CHARS) return false
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index)
    if (unit < 32 || unit === 127) return false
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++index)
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false
  }
  return true
}

/** Encode only the documented sp1 wire fields; no service or player is opened. */
export function encodeSystemMediaKey(identity: SystemMediaIdentity): string {
  if (!identity || !textIsValid(identity.albumKey) || !textIsValid(identity.source) ||
      !textIsValid(identity.trackId) || !Number.isSafeInteger(identity.position) ||
      identity.position < 0 || Object.is(identity.position, -0)) {
    throw new SDKError('EINVAL', 'Invalid system media identity')
  }
  let key: string
  try {
    const escape = (value: string) => encodeURIComponent(value).replace(/~/g, '%7E')
    key = ['sp1', escape(identity.albumKey), escape(identity.source),
      escape(identity.trackId), String(identity.position)].join('~')
  } catch {
    throw new SDKError('EINVAL', 'Invalid system media identity text')
  }
  if (key.length > MAX_KEY_CHARS) throw new SDKError('EINVAL', 'System media key exceeds SDK budget')
  return key
}

/** Return null for a foreign, malformed or oversized service reply. */
export function decodeSystemMediaKey(value: unknown): SystemMediaIdentity | null {
  if (typeof value !== 'string' || value.length > MAX_KEY_CHARS) return null
  const parts = value.split('~')
  if (parts.length !== 5 || parts[0] !== 'sp1' || !/^(0|[1-9][0-9]*)$/.test(parts[4]!)) return null
  // JavaScript $ can also match before a final newline.
  if (/[\r\n]/.test(parts[4]!)) return null
  const position = Number(parts[4])
  if (!Number.isSafeInteger(position)) return null
  try {
    const albumKey = decodeURIComponent(parts[1]!)
    const source = decodeURIComponent(parts[2]!)
    const trackId = decodeURIComponent(parts[3]!)
    if (!textIsValid(albumKey) || !textIsValid(source) || !textIsValid(trackId)) return null
    return { albumKey, source, trackId, position }
  } catch {
    return null
  }
}
