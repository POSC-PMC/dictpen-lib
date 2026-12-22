import { SDKError } from '../../core/universal/errors.js'

export interface SseEvent {
  event: string
  data: string
  /** Last valid id, initially empty. An empty id field resets it. */
  id: string
  /** Last valid retry field in milliseconds; metadata only, never a reconnect timer. */
  retry?: number
}
export interface SseParserOptions {
  /** UTF-16 code units per physical line, excluding its terminator. Default 8192. */
  maxLineChars?: number
  /** Sum of non-terminator code units between blank lines. Default 65536. */
  maxEventChars?: number
  /** Synchronous callback. Throwing closes the parser and reports EIO. */
  onEvent(event: SseEvent): void
}
export interface SseParser {
  push(text: string): void
  /** Discard any event not already terminated by a blank line, then close. */
  finish(): void
  /** Discard buffered text and close. Idempotent, including from onEvent. */
  close(): void
}

/** Already-decoded SSE text only. UTF-8 streaming decode and transport policy belong to the caller. */
export function createSseParser(options: SseParserOptions): Readonly<SseParser> {
  const limit = (value: unknown, fallback: number) => {
    if (value === undefined) return fallback
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > 1048576) {
      throw new SDKError('EINVAL', 'Invalid SSE text limit')
    }
    return value
  }
  if (!options || typeof options !== 'object' || Array.isArray(options) || typeof options.onEvent !== 'function') {
    throw new SDKError('EINVAL', 'Expected an SSE event callback')
  }
  const maxLine = limit(options.maxLineChars, 8192)
  const maxEvent = limit(options.maxEventChars, 65536)
  let onEvent: SseParserOptions['onEvent'] | undefined = options.onEvent
  let closed = false, active = false, atStart = true, skipLf = false
  let line = '', event = '', id = '', retry: number | undefined
  let data: string[] = [], eventChars = 0

  function close() {
    closed = true
    line = event = id = ''
    data = []
    retry = undefined
    eventChars = 0
    skipLf = false
    onEvent = undefined
  }
  function fail(code: string, message: string): never {
    close()
    throw new SDKError(code, message)
  }
  function enter() {
    if (closed) throw new SDKError('ECLOSED', 'SSE parser is closed')
    if (active) fail('EBUSY', 'SSE parsing is not reentrant')
  }
  function consumeLine() {
    const current = line
    line = ''
    if (current === '') {
      const result: SseEvent | undefined = data.length ? {event: event || 'message', data: data.join('\n'), id} : undefined
      if (result && retry !== undefined) result.retry = retry
      // Clear event-local state before entering application code. id/retry persist across events.
      data = []
      event = ''
      eventChars = 0
      if (result) {
        try { onEvent!(result) }
        catch (error) {
          if (closed && error instanceof SDKError && 'code' in error && error.code === 'EBUSY') throw error
          fail('EIO', 'SSE event callback failed')
        }
      }
      return
    }
    if (current[0] === ':') return
    const colon = current.indexOf(':')
    const field = colon < 0 ? current : current.slice(0, colon)
    let value = colon < 0 ? '' : current.slice(colon + 1)
    if (value[0] === ' ') value = value.slice(1)
    switch (field) {
      case 'data': data.push(value); break
      case 'event': event = value; break
      case 'id': if (!value.includes('\0')) id = value; break
      case 'retry':
        if (/^[0-9]+$/.test(value)) {
          const parsed = Number(value)
          if (Number.isSafeInteger(parsed)) retry = parsed
        }
        break
    }
  }
  return Object.freeze({
    push(text: string) {
      enter()
      if (typeof text !== 'string') fail('EINVAL', 'Expected decoded SSE text')
      active = true
      try {
        for (let i = 0; i < text.length && !closed; i++) {
          const char = text[i]!
          if (atStart) {
            atStart = false
            if (char === '\ufeff') continue
          }
          if (skipLf) {
            skipLf = false
            if (char === '\n') continue
          }
          if (char === '\r' || char === '\n') {
            skipLf = char === '\r'
            consumeLine()
          } else {
            if (line.length >= maxLine || eventChars >= maxEvent) fail('ENOSPC', 'SSE text limit exceeded')
            line += char
            eventChars++
          }
        }
      } finally { active = false }
    },
    finish() { enter(); close() },
    close
  })
}
