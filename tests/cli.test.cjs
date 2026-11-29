'use strict'
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const {spawnSync} = require('node:child_process'), {createHash} = require('node:crypto')
const root = path.resolve(__dirname, '..'), cli = path.join(root, 'bin/dictpen-lib.mjs')
const run = (cwd, ...args) => { const r = spawnSync(process.execPath, [cli, ...args], {cwd, encoding:'utf8'}); return {status:r.status, log:r.stdout+r.stderr} }
const tmp = t => { const d=fs.mkdtempSync(path.join(os.tmpdir(),'dictpen-lib-')); t.after(()=>fs.rmSync(d,{recursive:true,force:true})); return d }
const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
test('configure and target write config, generated imports and pinned libs', t => {
  const d = tmp(t)
  let r = run(d, 'configure', '--features', 'core,http', '--target', 'a6p', '--out', 'generated.js'); assert.equal(r.status,0,r.log)
  const config = JSON.parse(fs.readFileSync(path.join(d,'dictpen-lib.config.json')))
  assert.deepEqual(config, {version:1,target:'a6p',features:['core','http']})
  assert.match(fs.readFileSync(path.join(d,'generated.js'),'utf8'), /dictpen-lib\/http\/universal\/index\.js/)
  assert.ok(!fs.existsSync(path.join(d,'libs')))
  r = run(d, 'target', 'x7p'); assert.equal(r.status,0,r.log)
  assert.equal(JSON.parse(fs.readFileSync(path.join(d,'dictpen-lib.config.json'))).target, 'x7p')
  const lib = path.join(d,'libs/arm64/libjsapi_pensdk.so')
  assert.equal(sha(lib), '4350be7041dccca0e46d221c38d60fec00015b81094caa4af3a633eeafea6bc8')
  assert.ok(fs.existsSync(path.join(d,'libs/licenses/pensdk-native.txt')))
  assert.ok(!fs.existsSync(path.join(d,'libs/arm64/libjsapi_pensdk_power.so')))
  const before = sha(lib); r = run(d, 'target', 'x7p'); assert.equal(r.status,0,r.log); assert.equal(sha(lib),before)
})
test('target refuses to replace different files without --force', t => {
  const d = tmp(t); assert.equal(run(d,'configure','--features','core','--target','x7p').status,0)
  const lib = path.join(d,'libs/arm64/libjsapi_pensdk.so'); fs.writeFileSync(lib, 'tampered')
  let r = run(d,'target','x7p'); assert.notEqual(r.status,0); assert.match(r.log,/EBUSY|内容不同/)
  r = run(d,'target','x7p','--force'); assert.equal(r.status,0,r.log)
  assert.equal(sha(lib), '4350be7041dccca0e46d221c38d60fec00015b81094caa4af3a633eeafea6bc8')
})
test('invalid features, targets and traversal are rejected before writing libraries', t => {
  const d = tmp(t)
  for (const args of [['configure','--features','nope'],['configure','--target','../x7p'],['target','../../x7p']]) {
    const r = run(d,...args); assert.notEqual(r.status,0); assert.doesNotMatch(r.log,/复制 libs/)
  }
  assert.ok(!fs.existsSync(path.join(d,'libs')))
})
test('list reports all explicit targets', t => {
  const r = run(tmp(t),'list'); assert.equal(r.status,0,r.log)
  for (const id of ['a6p','x7p','p5','x8p']) assert.ok(r.log.includes(id))
  assert.match(r.log,/x7p\tX7P\tdevice-verified\t2 libs/)
})
