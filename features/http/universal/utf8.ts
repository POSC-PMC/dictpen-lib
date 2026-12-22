import { SDKError } from '../../core/universal/errors.js'

export interface Utf8DecoderOptions {
  /** Cumulative input budget, including bytes held in an unfinished character. */
  maxBytes?: number
}

export interface Utf8Decoder {
  push(chunk: ArrayBuffer | ArrayBufferView): string
  finish(): string
  close(): void
}

/** Strict incremental UTF-8; preserves BOM and retains no emitted input or output. */
export function createUtf8Decoder(options: Utf8DecoderOptions = {}): Utf8Decoder {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    throw new SDKError('EINVAL', 'Expected UTF-8 decoder options')
  }
  const maxBytes = options.maxBytes === undefined ? 1024 * 1024 : options.maxBytes
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) {
    throw new SDKError('EINVAL', 'Expected a positive safe integer byte budget')
  }

  let closed = false, consumed = 0, remaining = 0, scalar = 0
  let nextMin = 0x80, nextMax = 0xbf
  function close(): void {
    closed = true
    remaining = 0
    scalar = 0
  }
  function fail(code: string, message: string): never {
    close()
    throw new SDKError(code, message)
  }
  function live(): void {
    if (closed) throw new SDKError('ECLOSED', 'UTF-8 decoder is closed')
  }

  return Object.freeze({
    push(chunk: ArrayBuffer | ArrayBufferView): string {
      live()
      let input: Uint8Array
      try {
        if (chunk instanceof ArrayBuffer) input = new Uint8Array(chunk)
        else if (ArrayBuffer.isView(chunk)) input = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
        else return fail('EINVAL', 'Expected an ArrayBuffer or byte view')
      } catch {
        return fail('EINVAL', 'Invalid byte buffer')
      }
      if (input.byteLength > maxBytes - consumed) fail('ENOSPC', 'UTF-8 input budget exceeded')
      consumed += input.byteLength

      const parts: string[] = [], units: number[] = []
      function emit(value: number): void {
        if (value <= 0xffff) units.push(value)
        else {
          const supplementary = value - 0x10000
          units.push(0xd800 + (supplementary >>> 10), 0xdc00 + (supplementary & 0x3ff))
        }
        // Bound apply's argument count even for a large single input chunk.
        if (units.length >= 4096) {
          parts.push(String.fromCharCode.apply(null, units))
          units.length = 0
        }
      }

      for (const byte of input) {
        if (remaining) {
          if (byte < nextMin || byte > nextMax) fail('EINTEGRITY', 'Invalid UTF-8 continuation')
          scalar = (scalar << 6) | (byte & 0x3f)
          remaining--
          nextMin = 0x80
          nextMax = 0xbf
          if (!remaining) emit(scalar)
        } else if (byte <= 0x7f) emit(byte)
        else if (byte >= 0xc2 && byte <= 0xdf) {
          scalar = byte & 0x1f
          remaining = 1
        } else if (byte >= 0xe0 && byte <= 0xef) {
          scalar = byte & 0x0f
          remaining = 2
          // Exclude overlong forms and UTF-16 surrogates at the second byte.
          nextMin = byte === 0xe0 ? 0xa0 : 0x80
          nextMax = byte === 0xed ? 0x9f : 0xbf
        } else if (byte >= 0xf0 && byte <= 0xf4) {
          scalar = byte & 0x07
          remaining = 3
          nextMin = byte === 0xf0 ? 0x90 : 0x80
          nextMax = byte === 0xf4 ? 0x8f : 0xbf
        } else fail('EINTEGRITY', 'Invalid UTF-8 leading byte')
      }
      if (units.length) parts.push(String.fromCharCode.apply(null, units))
      return parts.join('')
    },
    finish(): string {
      live()
      if (remaining) fail('EINTEGRITY', 'Incomplete UTF-8 character at EOF')
      close()
      return ''
    },
    close,
  })
}
