'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const cli = path.resolve(__dirname, '../packages/cli/bin/pensdk.cjs')
const appid = '8002936112900041'
const run = (...args) => {
  const r = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 90000})
  if (r.error) throw r.error
  return {code: r.status, log: r.stdout + r.stderr}
}
const ok = r => assert.equal(r.code, 0, r.log)
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), '词典笔 cli-'))
  t.after(() => fs.rmSync(root, {recursive: true, force: true}))
  return path.join(root, '示例 工程')
}

test('create 只创建新工程，不覆盖文件，拒绝无效 appid', t => {
  const app = fixture(t)
  const invalid = run('create', app, '--appid', '../demo')
  assert.notEqual(invalid.code, 0); assert.match(invalid.log, /appid/); assert.ok(!fs.existsSync(app))
  ok(run('create', app, '--appid', appid))
  const pkg = JSON.parse(fs.readFileSync(path.join(app, 'package.json')))
  assert.equal(pkg.appid, appid); assert.equal(pkg.pensdk.platform, 'x7p'); assert.ok(!pkg.scripts?.postinstall)
  const page = fs.readFileSync(path.join(app, 'src/pages/index/index.vue'), 'utf8')
  assert.match(page, /from ['"]@dictpen\/sdk['"]/); assert.match(page, /from ['"]pensdk_native['"]/)
  const existing = path.join(app, '原有文件'); fs.writeFileSync(existing, '不要改')
  assert.notEqual(run('create', app, '--appid', appid).code, 0)
  assert.equal(fs.readFileSync(existing, 'utf8'), '不要改')
})

test('doctor 和 test 不执行项目的 npm 生命周期脚本', t => {
  const app = fixture(t); ok(run('create', app, '--appid', appid))
  const pkgPath = path.join(app, 'package.json'), pkg = JSON.parse(fs.readFileSync(pkgPath))
  const marker = path.join(app, '不得出现')
  pkg.scripts = {test: `node -e "require('fs').writeFileSync('不得出现','1')"`, postinstall: 'npm run test'}
  fs.writeFileSync(pkgPath, JSON.stringify(pkg))
  const doc = run('doctor', app); assert.match(doc.log, /Node/); assert.match(doc.log, /aiot-vue-cli/)
  const success = run('test', app); ok(success); assert.match(success.log, /不冒充原生成功/); assert.ok(!fs.existsSync(marker))
  fs.writeFileSync(path.join(app, 'tests', 'failure.test.mjs'), "throw Error('期望的宿主测试失败')")
  const failure = run('test', app); assert.notEqual(failure.code, 0); assert.match(failure.log, /期望的宿主测试失败/)
})

test('verify 拒绝无效 AMR，退出状态非零', t => {
  const f = fixture(t) + '.amr'; fs.writeFileSync(f, '不是压缩包')
  const r = run('verify', f); assert.notEqual(r.code, 0); assert.match(r.log, /AMR|ZIP/)
})

const real = process.env.PENSDK_NODE18 && process.env.PENSDK_AIOT_CLI
test('真实工具链可从带空格的中文路径复建字节相同的 AMR；坏构建保留旧包', {skip: real ? false : '设置 PENSDK_NODE18、PENSDK_AIOT_CLI 启用真实编译测试'}, t => {
  const app = fixture(t); ok(run('create', app, '--appid', appid)); ok(run('doctor', app)); ok(run('build', app))
  const file = path.join(app, 'dist', appid + '.0_1_0.amr')
  const first = fs.readFileSync(file); ok(run('verify', file)); ok(run('build', app)); assert.deepEqual(fs.readFileSync(file), first)
  fs.appendFileSync(path.join(app, 'src/app.js'), '\n%%%\n')
  assert.notEqual(run('build', app).code, 0); assert.deepEqual(fs.readFileSync(file), first)
  assert.deepEqual(fs.readdirSync(path.join(app, 'dist')), [path.basename(file)])
  assert.ok(!fs.readdirSync(app).some(n => n.startsWith('.pensdk-')))
  // 即使重算归档 CRC 和 cert，替换库也过不了可信预编译清单的 SHA-256。
  const {unpack, pack} = require('../packages/cli/lib/zip.cjs'), entries = unpack(first)
  const notice = 'assets/licenses/pensdk-native.txt', official = fs.readFileSync(path.resolve(__dirname,'../prebuilds/x7p/NOTICE.txt'))
  assert.deepEqual(entries.get(notice), official)
  const manifest0 = JSON.parse(entries.get('manifest.json')), missing = new Map(entries); missing.delete(notice); delete manifest0.cert[notice]
  missing.set('manifest.json',Buffer.from(JSON.stringify(manifest0))); const noNotice = path.join(app,'缺许可.amr'); fs.writeFileSync(noNotice,pack(missing))
  const absent = run('verify',noNotice); assert.notEqual(absent.code,0); assert.match(absent.log,/NOTICE/)
  const libName = 'libs/arm64/libjsapi_pensdk.so', elf = entries.get(libName), manifest = JSON.parse(entries.get('manifest.json'))
  elf[elf.length - 1] ^= 1; manifest.cert[libName].md5 = require('node:crypto').createHash('md5').update(elf).digest('hex')
  entries.set('manifest.json', Buffer.from(JSON.stringify(manifest))); const bad = path.join(app, '替换库.amr'); fs.writeFileSync(bad, pack(entries))
  const damaged = run('verify', bad); assert.notEqual(damaged.code, 0); assert.match(damaged.log, /SHA-256/)
})

test('仅显式声明的标准模块作为 Falcon 外部模块，默认无隐式加载', {skip: real ? false : '设置本地工具路径以启用'}, t => {
  const app = fixture(t); ok(run('create', app, '--appid', appid))
  const pj = path.join(app, 'package.json'), pkg = JSON.parse(fs.readFileSync(pj)); pkg.pensdk.capabilities = []
  const setModules = values => {pkg.pensdk.hostModules = values; fs.writeFileSync(pj, JSON.stringify(pkg))}
  const page = path.join(app, 'src/pages/index/index.vue')
  fs.writeFileSync(page, `<template><text>{{ value }}</text></template><script>\nimport storage from 'storage'\nimport sqlite3 from 'sqlite3'\nimport globalModule from 'global'\nimport {createCore} from '@dictpen/sdk/core.js'\nexport default {data() {return {value: (storage && sqlite3 && globalModule.Global && createCore().device.info().model) || '应用内存储'}}}\n</script>`)
  setModules(['storage', 'sqlite3','global']); ok(run('build', app))
  const {unpack} = require('../packages/cli/lib/zip.cjs'), entries = unpack(fs.readFileSync(path.join(app, 'dist', appid + '.0_1_0.amr')))
  const config = JSON.parse(entries.get('manifest.json')).meta.pensdk
  assert.deepEqual(config.hostModules, ['global','sqlite3','storage']); assert.ok(![...entries.keys()].some(k => k.endsWith('.so')))
  assert.ok(entries.get('app.js.bin').includes(Buffer.from('startTextEdit')))
  for (const name of config.hostModules) assert.ok(entries.get('app.js.bin').includes(Buffer.from(name)))
  setModules(['storage']); assert.notEqual(run('build', app).code, 0)
  setModules(['storage','not_allowed']); const r = run('build', app); assert.notEqual(r.code, 0); assert.match(r.log, /hostModules/)
})

test('电量独立或组合声明：按需装入相应 ELF 与许可，不执行任何设备读取', {skip: real ? false : '设置本地工具路径以启用'}, t => {
  const app = fixture(t); ok(run('create', app, '--appid', appid))
  const pj = path.join(app, 'package.json'), pkg = JSON.parse(fs.readFileSync(pj))
  const page = path.join(app, 'src/pages/index/index.vue')
  const {unpack} = require('../packages/cli/lib/zip.cjs')
  for (const combined of [false,true]) {
    pkg.pensdk.capabilities = combined ? ['native.challenge','power.battery'] : ['power.battery']
    fs.writeFileSync(pj, JSON.stringify(pkg))
    fs.writeFileSync(page, `<template><text>{{ result }}</text></template><script>\nimport power from 'pensdk_power'\nimport {createPower} from '@dictpen/sdk/power.js'\n${combined ? "import n from 'pensdk_native'" : ''}\nexport default {data() {return {result: createPower(power).readPercent() ${combined ? '+ n.challenge(1)' : ''}}}}\n</script>`)
    ok(run('build', app)); const f = path.join(app,'dist',appid+'.0_1_0.amr'); ok(run('verify', f))
    const m = unpack(fs.readFileSync(f)); assert.ok(m.has('libs/arm64/libjsapi_pensdk_power.so')); assert.equal(m.has('libs/arm64/libjsapi_pensdk.so'), combined)
    assert.deepEqual(m.get('assets/licenses/pensdk-power.txt'),fs.readFileSync(path.resolve(__dirname,'../prebuilds/x7p/power/NOTICE.txt')))
    assert.equal(m.has('assets/licenses/pensdk-native.txt'),combined)
  }
})
