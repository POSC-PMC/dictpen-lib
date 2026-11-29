'use strict'
// AMR 是 ZIP。限定为本 CLI 的普通文件布局，校验全程在内存里完成，不解压到磁盘。
// 使用固定时间、排序后的文件名和相同的 DEFLATE 参数，排除文件系统时间戳的影响。
const zlib = require('node:zlib')
const MAX = 64 * 1024 * 1024, COUNT = 2048
const LOCAL = 0x04034b50, CENTRAL = 0x02014b50, END = 0x06054b50
const crcTable = Uint32Array.from({length: 256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n >>> 0
})
function crc32(buf) {
  let n = 0xffffffff
  for (const b of buf) n = crcTable[(n ^ b) & 255] ^ (n >>> 8)
  return (n ^ 0xffffffff) >>> 0
}
function check(ok, why) { if (!ok) throw Error('AMR/ZIP 格式无效：' + why) }
function safeName(name) {
  return !!name && name.length <= 240 && name.split('/').every(s => s && s !== '.' && s !== '..' && !/[\\:\x00-\x1f<>"|?*]|[ .]$/.test(s))
}
function pack(files) {
  const blocks = [], directory = [], names = [...files.keys()].sort()
  let offset = 0, total = 0
  check(names.length && names.length <= COUNT, '条目数超限')
  for (const name of names) {
    const data = files.get(name), raw = Buffer.from(name)
    total += data.length; check(safeName(name) && total <= MAX, '包名或大小超限')
    const body = zlib.deflateRawSync(data, {level: 9}), crc = crc32(data)
    const local = Buffer.alloc(30); local.writeUInt32LE(LOCAL); local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8); local.writeUInt16LE(33, 12)
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(raw.length, 26)
    const central = Buffer.alloc(46); central.writeUInt32LE(CENTRAL); central.writeUInt16LE(20, 4)
    local.copy(central, 6, 4, 30); central.writeUInt32LE(offset, 42)
    blocks.push(local, raw, body); directory.push(central, raw); offset += local.length + raw.length + body.length
  }
  const dir = Buffer.concat(directory), end = Buffer.alloc(22)
  end.writeUInt32LE(END); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10)
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16)
  const result = Buffer.concat([...blocks, dir, end]); check(result.length <= MAX, '包过大'); return result
}
function unpack(buf) {
  const e = buf.length - 22
  check(buf.length <= MAX && e >= 0 && buf.readUInt32LE(e) === END && buf.readUInt32LE(e + 4) === 0 && !buf.readUInt16LE(e + 20), '缺少单卷结束记录')
  const count = buf.readUInt16LE(e + 10), start = buf.readUInt32LE(e + 16)
  check(count && count <= COUNT && count === buf.readUInt16LE(e + 8) && start + buf.readUInt32LE(e + 12) === e, '目录长度不符')
  let p = start, local = 0, total = 0
  const result = new Map(), seen = new Set()
  for (let i = 0; i < count; i++) {
    check(p + 46 <= e && buf.readUInt32LE(p) === CENTRAL && local + 30 <= start && buf.readUInt32LE(local) === LOCAL, '文件头缺失')
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10), nameLen = buf.readUInt16LE(p + 28)
    const size = buf.readUInt32LE(p + 24), compressed = buf.readUInt32LE(p + 20), crc = buf.readUInt32LE(p + 16)
    total += size
    check((flags === 0 || flags === 0x800) && [0, 8].includes(method) && total <= MAX, '不支持的压缩方式或大小超限')
    check(buf.readUInt32LE(p + 42) === local && !buf.readUInt16LE(p + 30) && !buf.readUInt16LE(p + 32) && !buf.readUInt16LE(p + 34) && !buf.readUInt32LE(p + 38), '非标准文件布局')
    const begin = local + 30 + nameLen, next = begin + compressed
    check(next <= start && p + 46 + nameLen <= e && buf.subarray(local + 4, local + 30).equals(buf.subarray(p + 6, p + 32)), '本地头和目录不一致')
    const raw = buf.subarray(p + 46, p + 46 + nameLen), name = raw.toString('utf8')
    check(Buffer.from(name).equals(raw) && raw.equals(buf.subarray(local + 30, begin)) && safeName(name) && !seen.has(name.toLowerCase()), '路径或重名条目')
    seen.add(name.toLowerCase())
    const body = buf.subarray(begin, next)
    const data = method === 8 ? zlib.inflateRawSync(body, {maxOutputLength: Math.max(1, size)}) : body
    check(data.length === size && crc32(data) === crc, name + ' 的长度或 CRC 不符')
    result.set(name, data); local = next; p += 46 + nameLen
  }
  check(local === start && p === e, '有未登记数据'); return result
}
module.exports = {pack, unpack, MAX, safeName}
