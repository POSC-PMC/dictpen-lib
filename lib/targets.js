import {createHash} from 'node:crypto'
import {copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve, sep} from 'node:path'
import {ROOT} from './features.js'

const TARGETS = join(ROOT, 'targets')
const safe = value => typeof value === 'string' && value.length > 0 && value.length < 512 && !value.includes('\0') &&
  !/^[\/]/.test(value) && !/^[a-zA-Z]:/.test(value) && !value.split(/[\/]/).some(part => part === '..' || part === '')
const sha = data => createHash('sha256').update(data).digest('hex')
export function targetIds() {
  try { return readdirSync(TARGETS).filter(id => existsSync(join(TARGETS,id,'target.json'))).sort() } catch { return [] }
}
export function loadTarget(id) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) throw Object.assign(new Error('无效目标：' + String(id)), {code:'EINVAL'})
  const file = join(TARGETS,id,'target.json')
  if (!existsSync(file)) throw Object.assign(new Error('未知目标：' + id), {code:'ENOTSUP'})
  const t = JSON.parse(readFileSync(file,'utf8'))
  if (!t || t.schemaVersion !== 1 || t.id !== id || typeof t.label !== 'string' || !Array.isArray(t.sources)) throw Object.assign(new Error('目标描述无效：' + id), {code:'EINVAL'})
  if (t.libraries !== undefined && !Array.isArray(t.libraries)) throw Object.assign(new Error('目标库列表无效：' + id), {code:'EINVAL'})
  return t
}
export function copyTargetLibraries(id, cwd = process.cwd(), options = {}) {
  const target = loadTarget(id), force = options.force === true, written = []
  const base = resolve(cwd)
  for (const lib of target.libraries || []) {
    if (Array.isArray(options.features) && lib.feature && !options.features.includes(lib.feature)) continue
    if (!lib || !safe(lib.from) || !safe(lib.to) || !/^[a-f0-9]{64}$/.test(lib.sha256 || '')) throw Object.assign(new Error('目标库条目无效'), {code:'EINVAL'})
    const source = resolve(ROOT, lib.from), dest = resolve(base, lib.to)
    if (!source.startsWith(resolve(ROOT) + sep) || !dest.startsWith(base + sep)) throw Object.assign(new Error('目标库路径越界'), {code:'EACCES'})
    if (!existsSync(source) || lstatSync(source).isSymbolicLink() || !lstatSync(source).isFile()) throw Object.assign(new Error('缺少目标库：' + lib.from), {code:'ENOENT'})
    const data = readFileSync(source)
    if (sha(data) !== lib.sha256) throw Object.assign(new Error('目标库摘要不符：' + lib.from), {code:'EINTEGRITY'})
    if (existsSync(dest)) {
      const info = lstatSync(dest)
      if (info.isSymbolicLink() || !info.isFile()) throw Object.assign(new Error('目标位置不是普通文件'), {code:'EACCES'})
      if (sha(readFileSync(dest)) !== lib.sha256) {
        if (!force) throw Object.assign(new Error('目标文件已存在且内容不同：' + lib.to + '（使用 --force）'), {code:'EBUSY'})
      } else continue
    }
    mkdirSync(dirname(dest), {recursive:true})
    writeFileSync(dest, data, {flag: force ? 'w' : 'wx'})
    written.push({from:lib.from,to:lib.to,sha256:lib.sha256})
    if (lib.notice && lib.noticeTo) {
      if (!safe(lib.notice) || !safe(lib.noticeTo)) throw Object.assign(new Error('通知路径无效'), {code:'EINVAL'})
      const notice = resolve(ROOT, lib.notice), noticeDest = resolve(base, lib.noticeTo)
      if (!notice.startsWith(resolve(ROOT) + sep) || !noticeDest.startsWith(base + sep) || !existsSync(notice) || lstatSync(notice).isSymbolicLink()) throw Object.assign(new Error('通知文件无效'), {code:'EACCES'})
      mkdirSync(dirname(noticeDest), {recursive:true})
      if (existsSync(noticeDest)) {
        const info = lstatSync(noticeDest)
        if (info.isSymbolicLink() || !info.isFile()) throw Object.assign(new Error('通知位置不是普通文件'), {code:'EACCES'})
        if (readFileSync(noticeDest).equals(readFileSync(notice))) continue
        if (!force) throw Object.assign(new Error('通知已存在且内容不同：' + lib.noticeTo), {code:'EBUSY'})
      }
      copyFileSync(notice, noticeDest)
    }
  }
  return written
}
