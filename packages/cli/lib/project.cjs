'use strict'
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto')
const { unpack, MAX, safeName } = require('./zip.cjs')
const ROOT = path.resolve(__dirname, '../../..')
const SDK = path.join(ROOT, 'packages/sdk'), TEMPLATE = path.join(ROOT, 'templates/app')
const CAP = 'native.challenge'
// 只打包发布树中的固定后端，不从项目接收库路径或任意设备模块名。
const BACKENDS = [
  {cap: CAP, module: 'pensdk_native', dir: '', file: 'libjsapi_pensdk.so', notice: 'assets/licenses/pensdk-native.txt'},
  {cap: 'power.battery', module: 'pensdk_power', dir: 'power', file: 'libjsapi_pensdk_power.so', notice: 'assets/licenses/pensdk-power.txt'}
].map(b => ({...b, member: 'libs/arm64/' + b.file}))
const HOST_MODULES = new Set(['storage', 'sqlite3', 'global', 'wifi', 'smta', 'mplayer', 'mpp'])
const need = (ok, why) => { if (!ok) throw Error(why) }
const hash = (data, algorithm = 'sha256') => crypto.createHash(algorithm).update(data).digest('hex')
const object = x => !!x && typeof x === 'object' && !Array.isArray(x)
function read(file, limit = MAX) {
  const st = fs.lstatSync(file); need(st.isFile() && st.size <= limit, '不是普通文件或大小超限：' + file)
  return fs.readFileSync(file)
}
const json = file => JSON.parse(read(file, 2 * 1024 * 1024).toString('utf8'))
function appId(x) { need(typeof x === 'string' && /^800\d{13}$/.test(x), 'appid 必须是以 800 开头的 16 位数字字符串') }
function version(x) { need(typeof x === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(x), 'version 应为三段数字，如 0.1.0') }
function profile(p) {
  need(object(p) && p.platform === 'x7p', '仅支持平台 x7p')
  const caps = p.capabilities, host = p.hostModules === undefined ? [] : p.hostModules
  need(Array.isArray(caps) && caps.every(k => BACKENDS.some(b => b.cap === k)) && caps.length === new Set(caps).size, 'capabilities 只接受不重复的受支持能力：' + BACKENDS.map(b => b.cap).join('、'))
  need(Array.isArray(host) && host.every(k => HOST_MODULES.has(k)) && host.length === new Set(host).size, 'hostModules 只接受显式的标准模块：' + [...HOST_MODULES].join('、'))
  return {platform: 'x7p', capabilities: [...caps].sort(), ...(host.length ? {hostModules:[...host].sort()} : {})}
}
function dir(p) { need(fs.lstatSync(p).isDirectory(), '不是普通目录（不跟随链接）：' + p); return p }
function tree(root, visit, prefix = '') {
  dir(root)
  for (const n of fs.readdirSync(root).sort()) {
    const full = path.join(root, n), rel = prefix + n, stat = fs.lstatSync(full)
    need(safeName(rel), '不支持的路径：' + rel)
    if (stat.isDirectory()) tree(full, visit, rel + '/')
    else { need(stat.isFile(), '拒绝链接或特殊文件：' + full); visit(full, rel) }
  }
}
function copyTree(from, to, filter = () => true) {
  fs.mkdirSync(to, {recursive: true})
  tree(from, (f, rel) => {
    if (!filter(rel)) return
    const dest = path.join(to, rel); fs.mkdirSync(path.dirname(dest), {recursive: true}); fs.copyFileSync(f, dest, fs.constants.COPYFILE_EXCL)
  })
}
function project(root) {
  dir(root)
  const p = json(path.join(root, 'package.json'))
  appId(p.appid); version(p.version)
  need(typeof p.name === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(p.name), 'name 使用小写字母、数字和连字符')
  need(typeof p.appName === 'string' && p.appName.length > 0 && p.appName.length <= 80, 'appName 必须是 1–80 个字符')
  need(p.icon === 'app_icon.png' && read(path.join(root, p.icon)).subarray(0, 8).toString('hex') === '89504e470d0a1a0a', '图标应为项目根目录的 app_icon.png')
  const sdkProfile = profile(p.pensdk)
  need(p.quickjs?.version === '20200705' && p.quickjs.bigNum === false && p['single-js-bundle'] === true, 'x7p 使用单 JS 包、QuickJS 20200705、bigNum=false')
  const src = dir(path.join(root, 'src')), appEntry = fs.existsSync(path.join(src, 'app.js')) ? 'app.js' : 'app.ts'
  need(fs.existsSync(path.join(src, appEntry)), '需要 src/app.js 或 src/app.ts 应用入口'); read(path.join(src, appEntry))
  const app = json(path.join(src, 'app.json'))
  need(object(app.pages) && Object.hasOwn(app.pages, 'index'), 'src/app.json 需要 index 页面')
  for (const [id, file] of Object.entries(app.pages)) {
    need(/^[a-zA-Z][a-zA-Z0-9_]*$/.test(id) && !['constructor','prototype'].includes(id) && typeof file === 'string' && /^[\w/-]+\.(js|ts|vue)$/.test(file) && safeName(file), '无效的页面名或相对路径：' + id)
    read(path.join(src, file))
  }
  need(Object.keys(app).every(k => ['pages','meta','props'].includes(k)), '当前仅支持 pages、meta、props 应用配置')
  return {pkg: {name: p.name, appName: p.appName, appid: p.appid, version: p.version, icon: p.icon, quickjs: p.quickjs, 'single-js-bundle': true, pensdk: sdkProfile}, app: {...app, meta: {...app.meta, pensdk: sdkProfile}}}
}
function prebuild(b) {
  const base = path.join(ROOT, 'prebuilds/x7p', b.dir), meta = json(path.join(base, 'manifest.json')), data = read(path.join(base, b.file)), notice = read(path.join(base, 'NOTICE.txt'), 1024 * 1024)
  need(notice.length > 0, '原生库 NOTICE.txt 为空')
  need(meta.file === b.file && meta.platform === 'x7p' && meta.module === b.module && meta.size === data.length && /^[a-f0-9]{64}$/.test(meta.sha256) && hash(data) === meta.sha256, 'x7p 预编译库清单或 SHA-256 不符：' + b.module)
  need(data.length >= 64 && data.subarray(0, 7).toString('hex') === '7f454c46020101' && data.readUInt16LE(16) === 3 && data.readUInt16LE(18) === 183, '预编译库不是 AArch64 ELF64 小端共享库')
  return {data, noticeBytes: notice, sha256: meta.sha256}
}
function verify(bytes) {
  const files = unpack(bytes)
  need(files.has('manifest.json') && files.has('app.js.bin') && files.get('app.js.bin').length > 0, 'AMR 缺少 manifest.json 或 app.js.bin')
  const bytecode = files.get('app.js.bin')
  // 固定版、无 BigNum 的 QuickJS 使用版本字节 1；不在宿主机运行不可信字节码。
  need(bytecode[0] === 1 && bytecode.includes(Buffer.from('app.js')), 'AMR 入口没有预期的 QuickJS 字节码头或模块名')
  const m = JSON.parse(files.get('manifest.json')); appId(m.appid); version(m.version)
  need(m.quickjs?.version === '20200705' && m.quickjs.bigNum === false, 'AMR QuickJS 参数不符')
  need(m.icon === 'app_icon.png' && files.has(m.icon), 'AMR 缺少应用图标')
  const caps = profile(m.meta?.pensdk).capabilities
  need(object(m.cert) && Object.keys(m.cert).length === files.size - 1, 'AMR manifest.cert 数量不符')
  for (const [key, data] of files) {
    if (key === 'manifest.json') continue
    const c = m.cert[key]; need(Object.hasOwn(m.cert, key) && c?.size === data.length && c.md5 === hash(data, 'md5'), 'AMR manifest.cert 校验失败：' + key)
    need(key === m.icon || key === 'app.js.bin' || BACKENDS.some(b => b.member === key) || (key.startsWith('assets/') && !/\.(so|amr|js|bin)$/i.test(key)), '未声明的 AMR 内容：' + key)
  }
  for (const b of BACKENDS) {
    const active = caps.includes(b.cap)
    need(files.has(b.member) === active, 'AMR 原生库路径或能力声明不符：' + b.cap)
    need(files.has(b.notice) === active, 'AMR 原生库 NOTICE 缺少或未声明：' + b.notice)
    if (active) {
      const ref = prebuild(b)
      need(hash(files.get(b.member)) === ref.sha256, 'AMR 内的原生库 SHA-256 不符：' + b.module)
      need(files.get(b.notice).equals(ref.noticeBytes), 'AMR 原生库 NOTICE 与随库许可原文不符：' + b.notice)
    }
  }
  return {manifest: m, sha256: hash(bytes), files: [...files.keys()]}
}
module.exports = {ROOT, SDK, TEMPLATE, CAP, BACKENDS, need, json, dir, read, tree, copyTree, project, appId, prebuild, verify}
