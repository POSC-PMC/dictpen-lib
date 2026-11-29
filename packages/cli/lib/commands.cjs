'use strict'
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const {spawnSync} = require('node:child_process')
const {createRequire} = require('node:module')
const {SDK, TEMPLATE, CAP, BACKENDS, dir, need, read, tree, copyTree, json, project, appId, prebuild, verify} = require('./project.cjs')
const {pack} = require('./zip.cjs')
function env() {
  const e = {...process.env}
  for (const key of Object.keys(e)) if (/^(NODE_OPTIONS|NODE_PATH|NODE_V8_COVERAGE|NODE_COMPILE_CACHE|NODE_TEST_CONTEXT)$/i.test(key)) delete e[key]
  return e
}
function child(node, args, cwd) {
  const r = spawnSync(node, args, {cwd, env: env(), shell: false, stdio: 'inherit', timeout: 120000})
  if (r.error) throw r.error
  need(r.status === 0, '子进程未成功退出：' + (r.signal || r.status))
}
function node18() {
  const node = process.env.PENSDK_NODE18 || process.execPath
  need(path.isAbsolute(node), 'PENSDK_NODE18 必须是本地可执行文件的绝对路径')
  const r = spawnSync(node, ['--version'], {encoding: 'utf8', env: env(), timeout: 45000})
  if (r.error) throw Error(`Node 版本探测${r.error.code === 'ETIMEDOUT' ? '超时（45 秒）' : '启动失败'}：${node}；${r.error.code || ''} ${r.error.message}`)
  need(r.status === 0, `Node 版本探测未成功：${node}；退出 ${r.status ?? r.signal} ${r.stderr.trim()}`)
  const version = r.stdout.trim()
  need(/^v18\.\d+\.\d+$/.test(version), `Node 版本不兼容：${node} 返回 ${JSON.stringify(version)}。请将 PENSDK_NODE18 指向本地 Node 18；不会自动下载`)
  return {node, version}
}
function tool(root) {
  const entry = process.env.PENSDK_AIOT_CLI || path.join(root, 'node_modules/aiot-vue-cli/src/cli.js')
  need(path.isAbsolute(entry) && fs.existsSync(entry), '未找到 aiot-vue-cli；请将 PENSDK_AIOT_CLI 指向已审阅安装的 src/cli.js 绝对路径')
  const base = path.resolve(path.dirname(entry), '..'), pkg = json(path.join(base, 'package.json'))
  need(pkg.name === 'aiot-vue-cli' && pkg.version === '1.0.32' && path.resolve(entry) === path.join(base, 'src/cli.js'), '仅支持 aiot-vue-cli@1.0.32 的 src/cli.js')
  const local = createRequire(entry)
  for (const id of ['./libs/parser','./steps/qjsc','./steps/manifest','rollup','@rollup/plugin-json']) local.resolve(id)
  const bin = path.join(base, 'cli-libs/aiot-qjsc-tool/assets/bin', process.platform, ...(process.platform === 'darwin' ? [process.arch] : []), 'qjsc20200705' + (process.platform === 'win32' ? '.exe' : ''))
  need(fs.existsSync(bin), '本地缺少适用于本机的 qjsc20200705：' + bin)
  return path.resolve(entry)
}
function create(root, id) {
  appId(id)
  // mkdir 的排他语义保证空目录、旧工程和链接都不会被覆盖。
  need(!fs.existsSync(root), '目标已存在，不会覆盖：' + root)
  fs.mkdirSync(path.dirname(root), {recursive: true}); fs.mkdirSync(root)
  try {
    copyTree(TEMPLATE, root)
    const file = path.join(root, 'package.json'), pkg = json(file); pkg.appid = id
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n'); project(root)
    console.log('已创建 x7p 工程：' + root)
  } catch (e) { fs.rmSync(root, {recursive: true, force: true}); throw e }
}
function doctor(root, requireProject) {
  let valid = true
  const check = (label, fn) => { try { console.log('[通过] ' + label + '：' + fn()) } catch (e) { console.error('[失败] ' + label + '：' + e.message); valid = false } }
  check('Node 18', () => { const {node, version} = node18(); return version + ' ' + node })
  check('aiot-vue-cli 1.0.32 / QuickJS 20200705', () => tool(root))
  check('SDK ESM', () => { const f = path.join(SDK, 'index.js'); read(f); return f })
  if (requireProject) check('工程', () => project(root).pkg.appid)
  const caps = requireProject ? projectCapabilities(root) : [CAP]
  for (const b of BACKENDS.filter(b => caps.includes(b.cap))) check('x7p AArch64 ' + b.module + ' / NOTICE / SHA-256', () => prebuild(b).sha256)
  need(valid, '请修正上述问题后重试；不需要 C 编译器')
}
function projectCapabilities(root) { try { return project(root).pkg.pensdk.capabilities } catch { return [CAP] } }
function build(root) {
  const {pkg, app} = project(root), {node} = node18(), entry = tool(root)
  const backends = BACKENDS.filter(b => pkg.pensdk.capabilities.includes(b.cap)).map(b => ({...b, ...prebuild(b)}))
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'pensdk-build-'))
  try {
    copyTree(path.join(root, 'src'), path.join(stage, 'src'))
    copyTree(SDK, path.join(stage, '.sdk'), rel => /\.(?:m?js|json)$/.test(rel))
    if (fs.existsSync(path.join(root, 'assets'))) copyTree(path.join(root, 'assets'), path.join(stage, 'assets'))
    fs.copyFileSync(path.join(root, pkg.icon), path.join(stage, pkg.icon))
    fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(pkg)); fs.writeFileSync(path.join(stage, 'src/app.json'), JSON.stringify(app))
    for (const b of backends) {
      for (const [rel, data] of [[b.member,b.data], [b.notice,b.noticeBytes]]) {
        const f = path.join(stage, rel); fs.mkdirSync(path.dirname(f), {recursive: true})
        need(!fs.existsSync(f), '项目资产占用了预留的 SDK 路径：' + rel); fs.writeFileSync(f, data, {flag:'wx'})
      }
    }
    // Falcon 固定以 app.js 启动；纯 TS 入口只在暂存中加一层 ESM 转发。
    const bootstrap = path.join(stage, 'src/app.js')
    if (!fs.existsSync(bootstrap)) fs.writeFileSync(bootstrap, "export { default } from './app.ts'\n", {flag:'wx'})
    child(node, [path.join(__dirname, 'compiler.cjs'), stage, entry, root], stage)
    const files = new Map(); tree(path.join(stage, '.falcon_'), (f, key) => files.set(key, read(f)))
    const bytes = pack(files), result = verify(bytes)
    need(result.manifest.appid === pkg.appid && result.manifest.version === pkg.version, 'AMR 身份不符')
    const dist = path.join(root, 'dist'); if (!fs.existsSync(dist)) fs.mkdirSync(dist); dir(dist)
    const name = `${pkg.appid}.${pkg.version.replace(/\./g, '_')}.amr`, dest = path.join(dist, name)
    // 只在同一卷内原子替换本版本包；构建失败不会删除上次好包或其他文件。
    const publish = fs.mkdtempSync(path.join(dist, '.pensdk-'))
    try { const tmp = path.join(publish, name); fs.writeFileSync(tmp, bytes, {flag:'wx'}); fs.renameSync(tmp, dest) }
    finally { fs.rmSync(publish, {recursive: true, force: true}) }
    console.log('已生成 ' + dest + '\nSHA-256 ' + result.sha256)
  } finally { fs.rmSync(stage, {recursive: true, force: true}) }
}
function hostTest(root) {
  const {pkg} = project(root), testDir = dir(path.join(root, 'tests'))
  const names = fs.readdirSync(testDir).sort().filter(n => /^[\w.-]+\.test\.(?:cjs|mjs)$/.test(n))
  need(names.length > 0, '请在 tests/ 放入已审阅的 *.test.mjs 或 *.test.cjs 测试')
  // 本地 ESM 按与设备相同的包名解析；不建项目链接、不依赖 npm、也不执行包脚本。
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'pensdk-test-'))
  try {
    for (const key of ['src','tests','assets']) if (fs.existsSync(path.join(root, key))) copyTree(path.join(root, key), path.join(stage, key))
    copyTree(SDK, path.join(stage, 'node_modules/@dictpen/sdk'), n => /\.(?:m?js|json)$/.test(n))
    fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({...pkg, type:'module'}))
    child(process.execPath, ['--test', ...names.map(n => path.join(stage, 'tests', n))], stage)
    console.log('宿主测试通过；不代表已在设备执行原生库。')
  } finally { fs.rmSync(stage, {recursive: true, force: true}) }
}
module.exports = {create, doctor, build, hostTest}
