import type { TlsSocket } from './client.js'
import { createUtf8Decoder } from '../http/universal/utf8.js'

const maxMessage = 1048576
const guid = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function fail(code: string): never { throw Object.assign(new Error(code), { code }) }

function bytes(data: ArrayBuffer, size: number) {
  if (!(data instanceof ArrayBuffer) || data.byteLength !== size) fail('EINTEGRITY')
  return new Uint8Array(data)
}

function base64(data: Uint8Array) {
  let out = '', bits = 0, value = 0
  for (const b of data) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 6) { bits -= 6; out += alphabet[(value >>> bits) & 63] }
  }
  if (bits) out += alphabet[(value << (6 - bits)) & 63]
  while (out.length % 4) out += '='
  return out
}

function encode(text: string) {
  if (text.length > maxMessage) fail('ETOOBIG')
  const out = new Uint8Array(Math.min(text.length * 3, maxMessage))
  let i = 0
  for (const char of text) {
    const c = char.codePointAt(0)!
    if (c >= 0xd800 && c <= 0xdfff) fail('EINVAL')
    if (c < 128) out[i++] = c
    else {
      if (c < 2048) out[i++] = 192 | (c >> 6)
      else {
        if (c < 65536) out[i++] = 224 | (c >> 12)
        else { out[i++] = 240 | (c >> 18); out[i++] = 128 | ((c >> 12) & 63) }
        out[i++] = 128 | ((c >> 6) & 63)
      }
      out[i++] = 128 | (c & 63)
    }
    if (i > maxMessage) fail('ETOOBIG')
  }
  return out.subarray(0, i)
}

function decode(data: Uint8Array) {
  const decoder = createUtf8Decoder()
  try { return decoder.push(data) + decoder.finish() }
  catch { return fail('EUTF8') }
}

function endpoint(url: string) {
  if (typeof url !== 'string' || url.length > 8192 || /[^!-~]|[#\\]/.test(url)) fail('EINVAL')
  const m = /^wss:\/\/(\[[a-f\d.:]+\]|[a-z\d.-]+)(?::(\d{1,5}))?([/?].*)?$/i.exec(url)
  if (!m) fail('EINVAL')
  const authority = m[1]!, host = authority[0] === '[' ? authority.slice(1, -1) : authority
  const port = m[2] ? Number(m[2]) : 443
  if (!port || port > 65535 || host.length > 253 || (authority[0] === '[' ? !host.includes(':') :
    host.split('.').some(x => !x || x.length > 63 || x[0] === '-' || x.endsWith('-')))) fail('EINVAL')
  const path = m[3] || '/'
  return { host, port, header: authority + (port === 443 ? '' : ':' + port), path: path[0] === '?' ? '/' + path : path }
}

function verify(response: string, accept: string) {
  const lines = response.slice(0, -4).split('\r\n')
  if (!/^HTTP\/1\.1 101 [\t -~]*$/.test(lines.shift()!)) fail('EPROTO')
  let upgraded = false, connection = false, accepted = false
  for (const line of lines) {
    const m = /^([!#$%&'*+.^_`|~A-Za-z0-9-]+):([\t -~]*)$/.exec(line)
    if (!m) fail('EPROTO')
    const name = m[1]!.toLowerCase(), value = m[2]!.trim()
    if (name === 'upgrade') {
      if (upgraded || value.toLowerCase() !== 'websocket') fail('EPROTO')
      upgraded = true
    } else if (name === 'connection') {
      for (const token of value.toLowerCase().split(',')) {
        if (token.trim() === 'close') fail('EPROTO')
        if (token.trim() === 'upgrade') connection = true
      }
    } else if (name === 'sec-websocket-accept') {
      if (accepted || value !== accept) fail('EPROTO')
      accepted = true
    } else if (['sec-websocket-extensions','sec-websocket-protocol','transfer-encoding','content-length'].includes(name)) fail('EPROTO')
  }
  if (!upgraded || !connection || !accepted) fail('EPROTO')
}

/** RFC 6455 over a serial TLS handle. No extensions, redirects or subprotocol negotiation. */
export function webSocketFactory(createTlsSocket: () => TlsSocket, randomBytes: (n: number) => ArrayBuffer,
  sha1: (input: string) => ArrayBuffer) {
  return function createWebSocket() {
    const tls = createTlsSocket()
    let open = false, closed = false, busy = false, deadline = 0
    let closing: Promise<void> | undefined
    let input = new Uint8Array(0), cursor = 0
    function stop() {
      if (closed) return
      closed = true
      input = new Uint8Array(0)
      tls.close()
    }
    function left() {
      if (closed) fail('ECLOSED')
      const ms = deadline - Date.now()
      if (ms <= 0) fail('ETIMEDOUT')
      return Math.min(ms, 120000)
    }
    async function operation<T>(connecting: boolean, timeout: number, run: () => Promise<T>) {
      if (closed) fail('ECLOSED')
      if (busy) fail('EBUSY')
      if (connecting === open) fail(open ? 'EISCONN' : 'ENOTCONN')
      if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120000) fail('EINVAL')
      busy = true
      deadline = Date.now() + timeout
      try { return await run() }
      catch (error) {
        if (closed) fail('ECLOSED')
        stop()
        throw error
      } finally { busy = false }
    }
    async function refill() {
      const chunk = await tls.read(16384, left())
      left()
      if (!chunk.byteLength) fail('ECLOSED')
      if (chunk.byteLength > 16384) fail('ETOOBIG')
      input = new Uint8Array(chunk)
      cursor = 0
    }
    async function take(n: number) {
      const out = new Uint8Array(n)
      for (let i = 0; i < n;) {
        if (cursor === input.length) await refill()
        left()
        const count = Math.min(input.length - cursor, n - i)
        out.set(input.subarray(cursor, cursor + count), i)
        cursor += count
        i += count
      }
      return out
    }
    async function frame(op: number, body: Uint8Array) {
      const n = body.length, offset = n < 126 ? 2 : n <= 65535 ? 4 : 10
      const packet = new Uint8Array(offset + 4 + n)
      packet[0] = 128 | op
      packet[1] = 128 | (offset === 2 ? n : offset === 4 ? 126 : 127)
      for (let i = offset - 1, v = n; i >= 2; i--, v >>>= 8) packet[i] = v & 255
      const mask = bytes(randomBytes(4), 4)
      packet.set(mask, offset)
      for (let i = 0; i < n; i++) packet[offset + 4 + i] = body[i]! ^ mask[i % 4]!
      await tls.write(packet.buffer, left())
      left()
    }
    async function message(): Promise<string | ArrayBuffer | null> {
      const parts: Uint8Array[] = []
      let type = 0, total = 0
      for (let frames = 0; frames < 4096; frames++) {
        left()
        const header = await take(2), first = header[0]!, second = header[1]!
        const fin = first & 128, op = first & 15
        if ((first & 112) || (second & 128) || ![0,1,2,8,9,10].includes(op)) fail('EPROTO')
        if (op >= 8 && (!fin || second > 125)) fail('EPROTO')
        if (op < 8 && (op === 0) !== (type !== 0)) fail('EPROTO')
        let size = second
        if (size >= 126) {
          const extra = await take(second === 126 ? 2 : 8)
          if (second === 127 && (extra[0]! & 128)) fail('EPROTO')
          size = 0
          for (const b of extra) {
            size = size * 256 + b
            if (size > maxMessage) fail('ETOOBIG')
          }
          if (size < (second === 126 ? 126 : 65536)) fail('EPROTO')
        }
        if (op < 8 && size > maxMessage - total) fail('ETOOBIG')
        const body = await take(size)
        left()
        if (op === 8) {
          if (size === 1) fail('EPROTO')
          if (size >= 2) {
            const code = body[0]! * 256 + body[1]!
            if (code < 1000 || [1004,1005,1006].includes(code) || (code > 1014 && code < 3000) || code >= 5000) fail('EPROTO')
            decode(body.subarray(2))
          }
          await frame(8, body)
          stop()
          return null
        }
        if (op === 9) { await frame(10, body); continue }
        if (op === 10) continue
        if (op) type = op
        parts.push(body)
        total += size
        if (!fin) continue
        if (type === 1) {
          const decoder = createUtf8Decoder()
          try { return parts.map(part => decoder.push(part)).join('') + decoder.finish() }
          catch { return fail('EUTF8') }
        }
        if (parts.length === 1) return body.buffer
        const data = new Uint8Array(total)
        let offset = 0
        for (const part of parts) { data.set(part, offset); offset += part.length }
        return data.buffer
      }
      return fail('ETOOBIG')
    }
    return {
      connect(url: string, timeoutMs = 10000) {
        return operation(true, timeoutMs, async () => {
          const {host,port,header,path} = endpoint(url)
          const key = base64(bytes(randomBytes(16), 16))
          const expected = base64(bytes(sha1(key + guid), 20))
          await tls.connect(host, port, left())
          await tls.write(`GET ${path} HTTP/1.1\r\nHost: ${header}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${key}\r\n\r\n`, left())
          let response = ''
          while (!response.endsWith('\r\n\r\n')) {
            if (response.length >= 16384) fail('ETOOBIG')
            if (cursor === input.length) await refill()
            response += String.fromCharCode(input[cursor++]!) // HTTP header ASCII, not UTF-8 payload
          }
          verify(response, expected)
          left()
          open = true
        })
      },
      send(data: string | ArrayBuffer, timeoutMs = 10000) {
        return operation(false, timeoutMs, async () => {
          if (typeof data === 'string') return frame(1, encode(data))
          if (!(data instanceof ArrayBuffer)) fail('EINVAL')
          if (data.byteLength > maxMessage) fail('ETOOBIG')
          return frame(2, new Uint8Array(data))
        })
      },
      receive(timeoutMs = 10000) { return operation(false, timeoutMs, message) },
      close(): Promise<void> {
        if (closing) return closing
        if (closed || busy || !open) { stop(); return Promise.resolve() }
        busy = true
        deadline = Date.now() + 1000
        closing = frame(8, new Uint8Array([3,232])).finally(stop)
        return closing
      }
    }
  }
}
