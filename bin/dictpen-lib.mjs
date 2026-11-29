#!/usr/bin/env node
import {createInterface} from 'node:readline/promises'
import {readConfig, writeConfig, CONFIG_NAME} from '../lib/config.js'
import {FEATURES, DEFAULT_TARGET} from '../lib/features.js'
import {targetIds, loadTarget, copyTargetLibraries} from '../lib/targets.js'
import {generate, GENERATED_NAME} from '../lib/generate.js'
import {resolve} from 'node:path'

const usage = `dictpen-lib · 词典笔通用能力库
  dictpen-lib configure [--features core,http,...] [--target <id>] [--out <file>] [--force]
  dictpen-lib target [<id>] [--force] [--out <file>]
  dictpen-lib generate [--out <file>]
  dictpen-lib list`

function take(args, name, hasValue = true) {
  const i = args.indexOf(name)
  if (i < 0) return undefined
  if (!hasValue) { args.splice(i, 1); return true }
  if (i + 1 >= args.length) throw Object.assign(new Error(name + ' 缺少参数'), {code:'EINVAL'})
  const value = args[i + 1]; args.splice(i, 2); return value
}
function features(value) {
  const list = String(value || '').split(',').map(s => s.trim()).filter(Boolean)
  if (!list.length || list.some(x => !FEATURES.includes(x))) throw Object.assign(new Error('功能必须是：' + FEATURES.join(',')), {code:'EINVAL'})
  return [...new Set(list)].sort()
}
async function selectFeatures(current) {
  if (!process.stdin.isTTY) return current
  const rl = createInterface({input: process.stdin, output: process.stdout})
  try {
    const answer = await rl.question('功能（逗号分隔，回车=全部）[' + FEATURES.join(',') + ']：')
    return answer.trim() ? features(answer) : [...FEATURES]
  } finally { rl.close() }
}
function report(config, generated, copied, cwd) {
  console.log(`目标 ${config.target}；功能 ${config.features.join(',')}`)
  console.log('配置 ' + resolve(cwd, CONFIG_NAME))
  console.log('生成 ' + generated)
  if (copied.length) for (const item of copied) console.log('复制 ' + item.to)
  else console.log('该目标没有需要复制的二进制依赖')
}
async function main() {
  const args = process.argv.slice(2)
  const cmd = args.shift()
  if (!cmd || cmd === '--help' || cmd === '-h') { console.log(usage); return }
  if (cmd === 'list' || (cmd === 'target' && !args.length)) {
    for (const id of targetIds()) { const t = loadTarget(id); console.log([id, t.label, t.level || '', (t.libraries || []).length + ' libs'].join('\t')) }
    return
  }
  const cwd = process.cwd(), force = take(args, '--force', false) === true, out = take(args, '--out')
  if (cmd === 'configure') {
    const targetArg = take(args, '--target'), featureArg = take(args, '--features')
    if (args.length) throw Object.assign(new Error('无法识别的参数：' + args.join(' ')), {code:'EINVAL'})
    const current = readConfig(cwd)
    const config = {version:1, target: targetArg || current.target || DEFAULT_TARGET, features: featureArg ? features(featureArg) : (process.stdin.isTTY ? await selectFeatures(current.features) : current.features)}
    loadTarget(config.target)
    writeConfig(config, cwd)
    const copied = copyTargetLibraries(config.target, cwd, {force, features:config.features})
    const generated = generate(config, cwd, out || resolve(cwd, GENERATED_NAME))
    report(config, generated, copied, cwd); return
  }
  if (cmd === 'target') {
    const id = args.shift()
    if (!id || args.length) throw Object.assign(new Error('target 需要且只接受一个目标 ID'), {code:'EINVAL'})
    const config = readConfig(cwd); config.target = id; loadTarget(id); writeConfig(config, cwd)
    const copied = copyTargetLibraries(id, cwd, {force, features:config.features})
    const generated = generate(config, cwd, out || resolve(cwd, GENERATED_NAME))
    report(config, generated, copied, cwd); return
  }
  if (cmd === 'generate') {
    if (args.length) throw Object.assign(new Error('无法识别的参数'), {code:'EINVAL'})
    const config = readConfig(cwd), generated = generate(config, cwd, out || resolve(cwd, GENERATED_NAME))
    console.log('生成 ' + generated); return
  }
  throw Object.assign(new Error('未知命令：' + cmd), {code:'EINVAL'})
}
main().catch(error => { console.error('错误：' + error.message); process.exitCode = 1 })
