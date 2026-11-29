import {readFileSync, writeFileSync, lstatSync, renameSync, unlinkSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {FEATURES, DEFAULT_TARGET, validateFeature} from './features.js'

export const CONFIG_NAME = 'dictpen-lib.config.json'
export function configPath(cwd = process.cwd()) { return join(resolve(cwd), CONFIG_NAME) }
export function readConfig(cwd = process.cwd()) {
  const file = configPath(cwd)
  let raw
  try { raw = JSON.parse(readFileSync(file, 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return {version:1, target:DEFAULT_TARGET, features:[...FEATURES]}
    throw Object.assign(new Error('无法读取配置：' + file), {code:'EINVAL'})
  }
  validateConfig(raw); return raw
}
export function validateConfig(raw) {
  if (!raw || typeof raw !== 'object' || raw.version !== 1) throw Object.assign(new Error('配置版本必须为 1'), {code:'EINVAL'})
  if (typeof raw.target !== 'string' || !/^[a-z][a-z0-9-]*$/.test(raw.target)) throw Object.assign(new Error('无效目标'), {code:'EINVAL'})
  if (!Array.isArray(raw.features) || raw.features.length === 0 || new Set(raw.features).size !== raw.features.length) throw Object.assign(new Error('功能列表无效'), {code:'EINVAL'})
  for (const name of raw.features) validateFeature(name)
  return raw
}
export function writeConfig(config, cwd = process.cwd()) {
  validateConfig(config)
  const file = configPath(cwd)
  try { if (lstatSync(file).isSymbolicLink()) throw new Error('配置不能是链接') } catch (e) { if (e.code !== 'ENOENT') throw e }
  const temp = file + '.tmp-' + process.pid
  writeFileSync(temp, JSON.stringify(config, null, 2) + '\n', {flag:'wx'})
  try { renameSync(temp, file) } catch (e) { try { unlinkSync(temp) } catch {} throw e }
  return file
}
