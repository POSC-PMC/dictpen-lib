#!/usr/bin/env node
'use strict'
const path = require('node:path')
const {create, doctor, build, hostTest} = require('../lib/commands.cjs')
const {need, read, verify} = require('../lib/project.cjs')
const usage = `词典笔 SDK · 本地 Falcon x7p 工具
  pensdk create <新目录> --appid <800 开头的 16 位数字>
  pensdk doctor [项目目录]
  pensdk build  [项目目录]
  pensdk verify <AMR 文件>
  pensdk test   [项目目录]
环境：PENSDK_NODE18、PENSDK_AIOT_CLI 均指向本地工具；TS 项目可用 PENSDK_TYPESCRIPT 指定本地 TypeScript 5.9.3 的包目录（绝对路径）。`
try {
  const [cmd, ...args] = process.argv.slice(2)
  if (!cmd || cmd === '--help' || cmd === '-h') console.log(usage)
  else if (cmd === 'create') {
    need(args.length === 3 && args[1] === '--appid' && args[0], usage); create(path.resolve(args[0]), args[2])
  } else if (cmd === 'verify') {
    need(args.length === 1, usage)
    const v = verify(read(path.resolve(args[0]))); console.log(`AMR 校验通过：${v.manifest.appid} v${v.manifest.version}，${v.files.length} 个文件\nSHA-256 ${v.sha256}`)
  } else {
    need(['doctor','build','test'].includes(cmd) && args.length <= 1, usage); const root = path.resolve(args[0] || '.')
    if (cmd === 'doctor') doctor(root, args.length > 0 || require('node:fs').existsSync(path.join(root, 'src/app.json')))
    if (cmd === 'build') build(root)
    if (cmd === 'test') hostTest(root)
  }
} catch (e) { console.error('错误：' + e.message); process.exitCode = 1 }
