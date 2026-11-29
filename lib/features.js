import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

export const ROOT = fileURLToPath(new URL('..', import.meta.url))
export const FEATURES = Object.freeze(['benchmark', 'camera', 'core', 'http', 'media', 'power', 'storage'])
export const DEFAULT_TARGET = 'x7p'

export function validateTargetId(id) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id)) throw Object.assign(new Error('无效目标：' + String(id)), {code:'EINVAL'})
  return id
}
export function validateFeature(name) {
  if (!FEATURES.includes(name)) throw Object.assign(new Error('未知功能：' + String(name)), {code:'EINVAL'})
  return name
}
export function featureEntry(name, targetId) {
  validateFeature(name); validateTargetId(targetId)
  const specific = join(ROOT, name, targetId, 'index.js')
  return existsSync(specific) ? specific : join(ROOT, name, 'universal', 'index.js')
}
export function featureSpecifier(name, targetId) {
  validateFeature(name); validateTargetId(targetId)
  return existsSync(join(ROOT, name, targetId, 'index.js'))
    ? `dictpen-lib/${name}/${targetId}/index.js`
    : `dictpen-lib/${name}/universal/index.js`
}
