import test from 'node:test'
import assert from 'node:assert/strict'
import * as media from '../dist/features/media/index.js'

const sniff = bytes => {
  assert.equal(typeof media.sniffAudioHeader, 'function', 'public audio header helper exists')
  return media.sniffAudioHeader(bytes)
}
const ascii = text => Uint8Array.from(text, char => char.charCodeAt(0))

test('audio signatures stay conservative about tags, containers and encryption', () => {
  for (const [header, expected] of [
    ['fLaC', 'flac'], ['OggS', 'ogg'], ['ID3', 'id3'], ['RIFFxxxxWAVE', 'wave'], ['CTENFDAM', 'ncm']
  ]) assert.equal(sniff(ascii(header)), expected)
  assert.equal(sniff(new Uint8Array([0xff, 0xfb, 0x90, 0x64])), 'mpeg-audio')
  assert.equal(sniff(new Uint8Array([0, 0, 0, 16, 102, 116, 121, 112, 77, 52, 65, 32, 0, 0, 0, 0])), 'iso-bmff')
  assert.equal(sniff(new Uint8Array([0x7c,0xd5,0x32,0xeb,0x86,0x02,0x7f,0x4b,0xa8,0xaf,0xa6,0x8e,0x0f,0xff,0x99,0x14])), 'kgm')
  assert.equal(sniff(new Uint8Array([0x05,0x28,0xbc,0x96,0xe9,0xe4,0x5a,0x43,0x91,0xaa,0xbd,0xd0,0x7a,0xf5,0x36,0x31])), 'vpr')
})

test('audio helper respects exact TypedArray/DataView windows without mutating bytes', () => {
  const backing = ascii('xxfLaCyy')
  assert.equal(sniff(backing.subarray(2, 6)), 'flac')
  assert.equal(sniff(new DataView(backing.buffer, 2, 4)), 'flac')
  assert.equal(sniff(new DataView(backing.buffer, 2, 3)), 'unknown')
  assert.equal(sniff(ascii('OggS').buffer), 'ogg')
  assert.deepEqual(backing, ascii('xxfLaCyy'))
})

test('audio helper does not label arbitrary RIFF, MP4 brands or AAC as MP3/WAV', () => {
  for (const bytes of [ascii('RIFFxxxxAVI '), ascii('RIFFxxxxWEBP'),
    new Uint8Array([0xff, 0xf1, 0x50, 0x80]), new Uint8Array([0xff, 0xfb]),
    new Uint8Array([0xff, 0xfb, 0xf0, 0x64]), new Uint8Array([0xff, 0xfb, 0x9c, 0x64]),
    ascii('xxxxftyp'), ascii('random.qmcflac'), new Uint8Array()]) {
    assert.equal(sniff(bytes), 'unknown')
  }
})

test('audio helper refuses filenames and implicit string conversion', () => {
  for (const value of ['music.mp3', null, [], {buffer: new ArrayBuffer(8)}]) {
    assert.throws(() => sniff(value), {code: 'EINVAL'})
  }
})
