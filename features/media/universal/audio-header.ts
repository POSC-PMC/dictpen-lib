/*
 * Header signature reference: 1232RvE/kugou-netease-qq-music-decode,
 * commit 548776cade8d8ace84192c944b926407fc21fdc7, src-tauri/src/decoders/.
 * The bounded JavaScript checks below are stricter than extension/fallback detection.
 *
 * MIT License
 * Copyright (c) 2026 1232RvE
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { SDKError } from '../../core/universal/errors.js'

export type AudioHeaderSignature = 'flac' | 'ogg' | 'id3' | 'wave' | 'iso-bmff' | 'mpeg-audio' | 'ncm' | 'kgm' | 'vpr' | 'unknown'
const kgm = [0x7c,0xd5,0x32,0xeb,0x86,0x02,0x7f,0x4b,0xa8,0xaf,0xa6,0x8e,0x0f,0xff,0x99,0x14]
const vpr = [0x05,0x28,0xbc,0x96,0xe9,0xe4,0x5a,0x43,0x91,0xaa,0xbd,0xd0,0x7a,0xf5,0x36,0x31]

/** Inspect at most 16 bytes. A signature is not decoding or playback support. */
export function sniffAudioHeader(input: ArrayBuffer | ArrayBufferView): AudioHeaderSignature {
  let bytes: Uint8Array
  if (input instanceof ArrayBuffer) bytes = new Uint8Array(input)
  else if (ArrayBuffer.isView(input)) bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
  else throw new SDKError('EINVAL', 'Expected an exact byte view')
  const text = (offset: number, value: string) => bytes.length >= offset + value.length &&
    Array.from(value).every((char, index) => bytes[offset + index] === char.charCodeAt(0))
  const prefix = (value: number[]) => bytes.length >= value.length && value.every((byte, index) => bytes[index] === byte)
  if (text(0, 'CTENFDAM')) return 'ncm'
  if (prefix(kgm)) return 'kgm'
  if (prefix(vpr)) return 'vpr'
  if (text(0, 'fLaC')) return 'flac'
  if (text(0, 'OggS')) return 'ogg'
  if (text(0, 'ID3')) return 'id3'
  if (text(0, 'RIFF') && text(8, 'WAVE')) return 'wave'
  if (bytes.length >= 16 && text(4, 'ftyp')) {
    const boxSize = bytes[0]! * 16777216 + bytes[1]! * 65536 + bytes[2]! * 256 + bytes[3]!
    if (boxSize >= 16) return 'iso-bmff'
  }
  if (bytes.length >= 4) {
    const second = bytes[1]!, third = bytes[2]!, fourth = bytes[3]!
    if (bytes[0] === 0xff && (second & 0xe0) === 0xe0 && ((second >>> 3) & 3) !== 1 &&
        ((second >>> 1) & 3) !== 0 && (third >>> 4) > 0 && (third >>> 4) < 15 &&
        ((third >>> 2) & 3) !== 3 && (fourth & 3) !== 2) return 'mpeg-audio'
  }
  return 'unknown'
}
