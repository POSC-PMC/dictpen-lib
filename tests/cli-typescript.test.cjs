'use strict'
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), {spawnSync} = require('node:child_process')
const {unpack} = require('../packages/cli/lib/zip.cjs')
const cli = path.resolve(__dirname,'../packages/cli/bin/pensdk.cjs'), appid = '8002936112900041'
const skip = process.env.PENSDK_NODE18 && process.env.PENSDK_AIOT_CLI ? false : '设置本地 Node 18、Falcon 工具及 TypeScript 5.9.3 后运行'
function run(args, env = {}) {
  const r = spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:120000,env:{...process.env,...env}})
  if (r.error) throw r.error
  return {status:r.status, output:r.stdout+r.stderr}
}
const ok = r => assert.equal(r.status,0,r.output)
function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'pensdk-ts-')); t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const app = path.join(tmp,'示例'); ok(run(['create',app,'--appid',appid]))
  const page = path.join(app,'src/pages/index/index.vue'), amr = path.join(app,'dist',appid+'.0_1_0.amr')
  return {app,page,amr}
}

test('真实 TS：独立 .ts、内联 script lang=ts 经 qjsc 成包；拒绝外部配置/输入', {skip}, t => {
  const {app,page,amr} = fixture(t), helper = path.join(app,'src/label.ts')
  fs.renameSync(path.join(app,'src/app.js'),path.join(app,'src/app.ts'))
  const src = `interface WordOnlyType { value: number }\nexport function label(x: WordOnlyType): string { return 'TS_QJSC_LABEL_' + x.value }\n`
  const vue = `<template><text>{{ result }}</text></template>\n<script lang="ts">\nimport { label } from '../../label'\nimport { createPenSDK } from '@dictpen/sdk'\ninterface PageOnlyType { result: string }\nexport default {data(): PageOnlyType { return {result:label({value:createPenSDK().time.now()})} }}\n</script>\n<style scoped>.text { color: #112233; }</style>`
  fs.writeFileSync(helper,src); fs.writeFileSync(page,vue)
  ok(run(['build',app])); ok(run(['verify',amr])); const initial = fs.readFileSync(amr), files = unpack(initial), bin = files.get('app.js.bin')
  assert.ok(bin.includes(Buffer.from('TS_QJSC_LABEL_'))); assert.ok(!bin.includes(Buffer.from('WordOnlyType')) && !bin.includes(Buffer.from('PageOnlyType')))
  assert.ok(![...files.keys()].some(k => /\.ts$|\.map$/.test(k))); assert.equal(fs.readFileSync(page,'utf8'),vue)
  const rejected = (re) => { const r = run(['build',app]); assert.notEqual(r.status,0); assert.match(r.output,re); assert.deepEqual(fs.readFileSync(amr),initial) }
  fs.writeFileSync(helper,'const syntax: = 1'); rejected(/label\.ts.*TS\d+/)
  fs.writeFileSync(helper,'/// <reference path="../external.ts" />\n'+src); rejected(/reference/)
  fs.writeFileSync(helper,"import type {Outside} from '../../external.ts'\n"+src); rejected(/越出源码/)
  fs.writeFileSync(helper,src); fs.writeFileSync(path.join(app,'tsconfig.json'),JSON.stringify({compilerOptions:{plugins:[{name:'not-a-plugin'}]}})); rejected(/plugins/)
  fs.unlinkSync(path.join(app,'tsconfig.json')); fs.writeFileSync(page,`<template><text>不应出包</text></template><script lang="ts" src="../../outside.ts"></script>`); rejected(/内联/)
})

test('纯 JS 忽略未引用的 TS；仅引用 TS 时诊断缺失或版本不符的本地编译器', {skip}, t => {
  const {app,page,amr} = fixture(t), absent = path.join(app,'不存在的编译器'), env = {PENSDK_TYPESCRIPT:absent}
  fs.writeFileSync(path.join(app,'src/unused.ts'),'这不是 : 合法的 = TS')
  ok(run(['build',app],env)); const initial = fs.readFileSync(amr)
  fs.writeFileSync(page,'<template><text>测试</text></template><script lang="ts">export default {data(): object {return {}}}</script>')
  let r = run(['build',app],env); assert.notEqual(r.status,0); assert.match(r.output,/TypeScript 5\.9\.3/); assert.match(r.output,/PENSDK_TYPESCRIPT/)
  fs.mkdirSync(absent); fs.writeFileSync(path.join(absent,'package.json'),'{"name":"typescript","version":"4.9.5"}')
  r = run(['build',app],env); assert.notEqual(r.status,0); assert.match(r.output,/4\.9\.5/); assert.deepEqual(fs.readFileSync(amr),initial)
})
