'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')

const dir = path.resolve(__dirname, '../prebuilds/x7p')
const file = 'libjsapi_pensdk.so'

test('X7P prebuild and manifest describe the same AArch64 shared library', () => {
  assert.ok(fs.existsSync(path.join(dir, file)), 'missing X7P ELF')
  const elf = fs.readFileSync(path.join(dir, file))
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')))
  assert.equal(manifest.file, file)
  assert.equal(manifest.module, 'pensdk_native')
  assert.equal(manifest.abi, 'aarch64-linux-gnu')
  assert.equal(manifest.sha256, createHash('sha256').update(elf).digest('hex'))
  assert.deepEqual([...elf.subarray(0, 8)], [0x7f, 69, 76, 70, 2, 1, 1, 0])
  assert.equal(elf.readUInt16LE(16), 3) // ET_DYN
  assert.equal(elf.readUInt16LE(18), 183) // EM_AARCH64
  assert.equal(manifest.elf.machine, 'AArch64')
  assert.equal(manifest.deviceVerified, false)
})

test('X7P dynamic linkage exposes the loader and uses only in-process JS APIs', () => {
  assert.ok(fs.existsSync(path.join(dir, file)), 'missing X7P ELF')
  const e = fs.readFileSync(path.join(dir, file))
  const u64 = offset => Number(e.readBigUInt64LE(offset))
  const sections = Array.from({ length: e.readUInt16LE(60) }, (_, i) => {
    const h = u64(40) + i * e.readUInt16LE(58)
    return { type: e.readUInt32LE(h + 4), offset: u64(h + 24), size: u64(h + 32), link: e.readUInt32LE(h + 40), stride: u64(h + 56) }
  })
  const sym = sections.find(s => s.type === 11) // SHT_DYNSYM
  assert.equal(sym.stride, 24)
  const str = sections[sym.link].offset
  const imported = [], exported = []
  for (let p = sym.offset + sym.stride; p < sym.offset + sym.size; p += sym.stride) {
    const start = str + e.readUInt32LE(p)
    const name = e.toString('utf8', start, e.indexOf(0, start))
    ;(e.readUInt16LE(p + 6) === 0 ? imported : exported).push(name)
  }
  assert.deepEqual(exported, ['custom_init_jsapis'])
  assert.ok(imported.includes('registerCModuleLoader'))
  const allowed = new Set(['registerCModuleLoader', 'JS_NewCModule', 'JS_AddModuleExport', 'JS_NewCFunction2', 'JS_SetModuleExport', 'JS_NewObject', 'JS_DefinePropertyValueStr', '__JS_FreeValue', 'JS_ThrowTypeError', 'JS_ThrowRangeError'])
  for (const name of imported) assert.ok(allowed.has(name), `unexpected import: ${name}`)
  const dynamic = sections.find(s => s.type === 6) // SHT_DYNAMIC
  assert.equal(dynamic.stride, 16)
  for (let p = dynamic.offset; p < dynamic.offset + dynamic.size; p += dynamic.stride) {
    // No DT_NEEDED, DT_INIT, DT_RPATH, DT_TEXTREL, DT_INIT_ARRAY or DT_RUNPATH.
    assert.ok(![1, 12, 15, 22, 25, 29].includes(u64(p)), `unexpected dynamic tag: ${u64(p)}`)
  }
})
