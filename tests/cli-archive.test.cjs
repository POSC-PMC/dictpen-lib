'use strict'
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto')
const {pack, unpack} = require('../packages/cli/lib/zip.cjs')
const {verify} = require('../packages/cli/lib/project.cjs')
const appId = '8002936112900041'
const files = () => new Map([['app.js.bin', Buffer.from([1,1,12,97,112,112,46,106,115])], ['app_icon.png',Buffer.from('89504e470d0a1a0a','hex')]])
function withManifest(entries, caps = [], change = () => {}) {
  const cert = Object.fromEntries([...entries].map(([k,v]) => [k, {size:v.length, md5:crypto.createHash('md5').update(v).digest('hex')}]))
  const m = {appid:appId, version:'1.2.3', icon:'app_icon.png', quickjs:{version:'20200705',bigNum:false}, meta:{pensdk:{platform:'x7p', capabilities:caps}}, cert}
  change(m); entries.set('manifest.json', Buffer.from(JSON.stringify(m))); return pack(entries)
}

test('逐项比对 cert，拒绝额外库和未带库的能力声明', () => {
  assert.equal(verify(withManifest(files())).manifest.appid, appId)
  assert.throws(() => verify(withManifest(files(), [], m => {m.cert['app.js.bin'].md5 = '0'.repeat(32)})), /cert/)
  assert.throws(() => verify(withManifest(files(), [], m => {m.meta.pensdk.hostModules = ['not_allowed']})), /hostModules/)
  assert.throws(() => verify(withManifest(files(), ['native.challenge'])), /原生库/)
  assert.throws(() => verify(withManifest(files().set('libs/arm64/other.so', Buffer.from('0')))), /未声明/)
})

test('拒绝普通文本冒充 QuickJS 预编译入口', () => {
  assert.throws(() => verify(withManifest(files().set('app.js.bin',Buffer.from('export default {}')))), /字节码/)
})

test('媒体外观不暴露原始代理、配置查询或系统方法', async () => {
  const {hostView} = await import('../packages/cli/lib/host-view.mjs')
  let opened = 0; class Raw { forbidden() {throw Error()} startTextEdit(s) { opened++; return s } closeTextEdit() {} }
  const mod = hostView('global', {default:{Global:Raw}}); assert.equal(opened,0)
  const editor = new mod.Global(); assert.equal(editor.startTextEdit('ID'),'ID'); assert.equal(opened,1); assert.equal(editor.forbidden,undefined)
  let fire, off; const wifi = hostView('wifi',{default:{on(topic,fn){fire=fn;return 4},off(id){off=id},getConfig(){throw Error()}}})
  let calls = []; assert.equal(wifi.getConfig,undefined); assert.equal(wifi.on('connected',(...args)=>calls.push(args)),4); fire({private:'不应转发'}); assert.deepEqual(calls,[[]]); wifi.off(99); assert.equal(off,undefined); wifi.off(4); assert.equal(off,4)
  assert.throws(() => wifi.on('configuration',()=>{}))
})

test('ZIP 固定排序、拒绝从未登记路径或双份名字读取内容', () => {
  const original = files(); const bytes = pack(original)
  assert.deepEqual(bytes, pack(new Map([...original].reverse())))
  assert.deepEqual([...unpack(bytes).keys()], ['app.js.bin','app_icon.png'])
  assert.throws(() => pack(new Map([['a/../b',Buffer.alloc(1)]])), /包名/)
  assert.throws(() => unpack(Buffer.concat([bytes,Buffer.alloc(1)])), /AMR/)
  const mismatch = Buffer.from(bytes); mismatch[30] ^= 0x20
  assert.throws(() => unpack(mismatch), /路径/)
  assert.throws(() => unpack(pack(new Map([['a', Buffer.from('a')],['A',Buffer.from('A')]]))), /重名/)
})
