import {create, start, startEx, crypt, poll, close} from 'dictpenlib_network'
import {bodyBytes, createNetworkClient, type NetworkBody} from './client.js'
import {webSocketFactory} from './websocket.js'

export type {NetworkBody, RequestOptions, Response, RequestTask, TlsSocket, ClientIdentity} from './client.js'
export const {request, createTlsSocket, createTcpSocket, createUdpSocket} =
  createNetworkClient({create, start, startEx, poll, close})

export function randomBytes(count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || count > 1048576) throw new RangeError('EINVAL')
  return crypt('random', '', '', '', '', count)
}

export function digest(algorithm: 'sha256' | 'sha384' | 'sha512', data: NetworkBody) {
  if (!['sha256','sha384','sha512'].includes(algorithm)) throw new TypeError('EINVAL')
  return crypt(algorithm, bodyBytes(data), '', '', '', 0)
}

export function hmacSha256(key: NetworkBody, data: NetworkBody) {
  return crypt('hmac256', bodyBytes(data), bodyBytes(key), '', '', 0)
}

type Bytes = ArrayBuffer | ArrayBufferView
export function seal(key: Bytes, data: NetworkBody, aad: NetworkBody = '') {
  const iv = randomBytes(12)
  return {iv, ciphertext: crypt('seal', bodyBytes(data), bodyBytes(key), iv, bodyBytes(aad), 0)}
}

export function open(key: Bytes, iv: Bytes, ciphertext: Bytes, aad: NetworkBody = '') {
  return crypt('open', bodyBytes(ciphertext), bodyBytes(key), bodyBytes(iv), bodyBytes(aad), 0)
}

export const createWebSocket = webSocketFactory(createTlsSocket, randomBytes,
  input => crypt('sha1', input, '', '', '', 0))
