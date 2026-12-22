declare module 'dictpenlib_network' {
  type Binding = import('./client.js').NetworkBinding
  export const create: Binding['create']
  export const start: Binding['start']
  export const startEx: Binding['startEx']
  export function crypt(op: string, data: string | ArrayBuffer, key: string | ArrayBuffer,
    iv: string | ArrayBuffer, aad: string | ArrayBuffer, count: number): ArrayBuffer
  export const poll: Binding['poll']
  export const close: Binding['close']
}
