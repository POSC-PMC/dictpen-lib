'use strict'
const {readdirSync} = require('node:fs')
const {join, resolve} = require('node:path')
const {spawnSync} = require('node:child_process')
const root=resolve(__dirname,'..'), dir=join(root,'tests')
const tests=readdirSync(dir).filter(f=>/\.test\.(cjs|mjs)$/.test(f)).sort().map(f=>join(dir,f))
if (!tests.length) throw Error('没有 SDK 测试文件')
const result=spawnSync(process.execPath,['--test','--test-concurrency=2',...tests],{cwd:root,stdio:'inherit'})
if (result.error) throw result.error
process.exitCode=result.status === null ? 1 : result.status
