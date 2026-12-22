export type NetworkBody = string | ArrayBuffer | ArrayBufferView
type Connection = 'connect' | 'tcp' | 'udp'
type Operation = 'GET' | 'POST' | Connection | 'read' | 'write'
export interface ClientIdentity { cert: string; key: string }
type Headers = [string, string][]

export interface RequestOptions {
  identity?: ClientIdentity
  onChunk?: (chunk: ArrayBuffer) => void | Promise<void>
  url: string
  method?: 'GET' | 'POST'
  headers?: Record<string, string> | Headers
  body?: NetworkBody
  timeoutMs?: number
  maxBytes?: number
}

export interface Response {
  status: number
  body: ArrayBuffer
  headers: Headers
}

export interface RequestTask {
  promise: Promise<Response>
  cancel(): void
}

export interface TlsSocket {
  connect(host: string, port: number, timeoutMs?: number): Promise<void>
  write(data: NetworkBody, timeoutMs?: number): Promise<void>
  read(limit?: number, timeoutMs?: number): Promise<ArrayBuffer>
  close(): void
}

export interface NetworkBinding {
  startEx(handle: object, op: Operation, target: string, port: number, body: string | ArrayBuffer,
    timeoutMs: number, limit: number, cert: string, key: string, stream: number, ...headers: string[]): void
  create(): object
  start(handle: object, op: Operation, target: string, port: number, body: string | ArrayBuffer,
    timeoutMs: number, limit: number, ...headers: string[]): void
  poll(handle: object): (Response & {error: string}) | null
  close(handle: object): void
}

function failure(code: string) {
  return Object.assign(new Error(code), {code})
}

function positive(value: number, max: number) {
  if (!Number.isInteger(value) || value < 1 || value > max) throw failure('EINVAL')
  return value
}

export function bodyBytes(data: NetworkBody): string | ArrayBuffer {
  if (typeof data === 'string' || data instanceof ArrayBuffer) return data
  if (!ArrayBuffer.isView(data)) throw failure('EINVAL')
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer
}

function flatten(headers: RequestOptions['headers'] = {}) {
  if (!headers || typeof headers !== 'object') throw failure('EINVAL')
  const pairs = Array.isArray(headers) ? headers : Object.entries(headers)
  if (pairs.length > 128) throw failure('EINVAL')
  const args: string[] = []
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !pair[0] ||
        typeof pair[1] !== 'string' || /[\r\n\0]/.test(pair[0] + pair[1])) throw failure('EINVAL')
    args.push(pair[0], pair[1])
  }
  return args
}

// A native handle has one result slot. Keep ownership until poll consumes it or close invalidates it.
function channel(native: NetworkBinding) {
  let handle: object | undefined
  let closed = false, connected = false
  let pending: ((reason: unknown) => void) | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let deadline: ReturnType<typeof setTimeout> | undefined

  function close(reason: unknown = failure('ECLOSED')) {
    if (closed) return
    closed = true
    const reject = pending
    pending = undefined
    if (timer !== undefined) clearTimeout(timer)
    if (deadline !== undefined) clearTimeout(deadline)
    reject?.(reason)
    if (handle) native.close(handle)
    handle = undefined
  }

  function run<T>(op: Operation, target: string, port: number, body: NetworkBody, timeoutMs = 10000,
    limit: number, headers: string[], select: (result: Response) => T,
    identity?: ClientIdentity, onChunk?: RequestOptions['onChunk']): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (closed) throw failure('ECLOSED')
      if (pending) throw failure('EBUSY')
      const opening = op === 'connect' || op === 'tcp' || op === 'udp'
      if (identity !== undefined && (!identity || typeof identity.cert !== 'string' || !identity.cert ||
          typeof identity.key !== 'string' || !identity.key || identity.cert.length > 65536 || identity.key.length > 65536)) throw failure('EINVAL')
      if (onChunk !== undefined && typeof onChunk !== 'function') throw failure('EINVAL')
      if (opening) {
        if (connected) throw failure('EISCONN')
        positive(port, 65535)
      } else if ((op === 'read' || op === 'write') && !connected) throw failure('ENOTCONN')
      positive(timeoutMs, 120000)
      positive(limit, 8388608)
      const data = bodyBytes(body)
      const current = handle ?? (handle = native.create())
      pending = reject
      function tick() {
        if (pending !== reject) return
        timer = undefined
        try {
          const result = native.poll(current)
          if (pending !== reject) return
          if (result === null) { timer = setTimeout(tick, 25); return }
          // Explicit JS cancellation already invalidated pending. A live stream's
          // native callback only aborts when its bounded queue hits the deadline.
          if (result.error) throw failure(onChunk && result.error === 'ECANCELED' ? 'ETIMEDOUT' : result.error)
          if (result.status === -1) {
            if (!onChunk) throw failure('EPROTO')
            Promise.resolve(onChunk(result.body)).then(() => {
              if (pending === reject) timer = setTimeout(tick, 0)
            }).catch(close)
            return
          }
          if (opening) connected = true
          const value = select(result)
          pending = undefined
          resolve(value)
        } catch (error) { close(error) }
      }
      try {
        if (onChunk) deadline = setTimeout(() => close(failure('ETIMEDOUT')), timeoutMs)
        if (identity || onChunk) native.startEx(current, op, target, port, data, timeoutMs, limit,
          identity?.cert ?? '', identity?.key ?? '', onChunk ? 1 : 0, ...headers)
        else native.start(current, op, target, port, data, timeoutMs, limit, ...headers)
        if (pending === reject) timer = setTimeout(tick, 25)
      } catch (error) { close(error) }
    })
  }
  return {run, close: () => close()}
}

export function createNetworkClient(native: NetworkBinding) {
  function request(options: RequestOptions): RequestTask {
    const {run, close} = channel(native)
    async function execute() {
      const {url, method = 'GET', body = '', timeoutMs, maxBytes = 1048576, headers} = options
      if (method !== 'GET' && method !== 'POST') throw failure('EINVAL')
      try {
        return await run(method, url, 0, body, timeoutMs, maxBytes, flatten(headers),
          ({status, body, headers}) => ({status, body, headers}), options.identity, options.onChunk)
      } finally { close() }
    }
    return {promise: execute(), cancel: close}
  }

  function socket(mode: Connection, identity?: ClientIdentity): TlsSocket {
    const {run, close} = channel(native)
    return {
      connect: (host, port, timeout) => run(mode, host, port, '', timeout, 1, [], () => {}, identity),
      write: (data, timeout) => run('write', '', 0, data, timeout, 1, [], () => {}),
      read: (limit = 16384, timeout) => run('read', '', 0, '', timeout, limit, [], result => result.body),
      close,
    }
  }
  return {request, createTlsSocket: (identity?: ClientIdentity) => socket('connect', identity),
    createTcpSocket: () => socket('tcp'), createUdpSocket: () => socket('udp')}
}
