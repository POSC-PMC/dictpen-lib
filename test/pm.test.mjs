import test from 'node:test'
import assert from 'node:assert/strict'
import { createPermissions } from '../dist/features/pm/universal/permissions.js'

const api = () => import('../dist/features/pm/universal/permissions.js')
const hasCode = expected => error =>
  error && error.code === expected && error.name === 'SDKError'

/* 假 http 后端：只实现 SDK 真正用到的那一小块，便于断言双向行为 */
function fakeHttp(handler) {
  const calls = []
  return {
    calls,
    async request(q) {
      calls.push(q)
      return handler(q)
    },
  }
}

const ok = body => ({ statusCode: 200, data: JSON.stringify(body) })

test('unreachable service reports ENOTSUP, not a guessed permission state', async () => {

  const down = fakeHttp(() => { throw new Error('ECONNREFUSED') })
  await assert.rejects(
    createPermissions({ http: down }).check('8009991234560001', 'dev.camera'),
    hasCode('ENOTSUP'),
  )

  const noHttp = createPermissions({})
  await assert.rejects(
    noHttp.check('8009991234560001', 'dev.camera'),
    hasCode('ENOTSUP'),
  )
  assert.equal(await noHttp.available(), false)
})

test('403 is an authorization failure, other statuses are IO failures', async () => {

  const denied = fakeHttp(() => ({ statusCode: 403, data: '{}' }))
  await assert.rejects(
    createPermissions({ http: denied }).check('8009991234560001', 'dev.camera'),
    hasCode('EACCES'),
  )

  const broken = fakeHttp(() => ({ statusCode: 500, data: '{}' }))
  await assert.rejects(
    createPermissions({ http: broken }).check('8009991234560001', 'dev.camera'),
    hasCode('EIO'),
  )
})

test('unknown FreeBSD-style state strings degrade to deny, never to allow', async () => {
  for (const state of ['ALLOW', 'yes', '', 'allow ', null, 1, {}]) {
    const http = fakeHttp(() => ok({
      appid: '8009991234560001',
      cap: 'dev.camera',
      state,
    }))
    const got = await createPermissions({ http }).check(
      '8009991234560001', 'dev.camera')
    assert.equal(got, 'deny', 'state ' + JSON.stringify(state))
  }
})

test('reply echoing a different appid or capability is an integrity failure', async () => {
  const wrongApp = fakeHttp(() => ok({
    appid: '8000000000000001', cap: 'dev.camera', state: 'allow',
  }))
  await assert.rejects(
    createPermissions({ http: wrongApp }).check('8009991234560001', 'dev.camera'),
    hasCode('EINTEGRITY'),
  )

  const wrongCap = fakeHttp(() => ok({
    appid: '8009991234560001', cap: 'dev.mic', state: 'allow',
  }))
  await assert.rejects(
    createPermissions({ http: wrongCap }).check('8009991234560001', 'dev.camera'),
    hasCode('EINTEGRITY'),
  )
})

test('masks are expanded per capability with deny winning over ask and allow', async () => {
  /* dev.camera = bit 24, dev.mic = bit 25, exec.shell = bit 8
   * ask=0x1000000 (camera), deny=0x3000000 (camera + mic)
   * camera 同时出现在 ask 与 deny 里 → deny 优先，这是内核的判定顺序 */
  const http = fakeHttp(() => ok({
    appid: '8009991234560001',
    allow: '100',
    deny: '3000000',
    ask: '1000000',
  }))
  const result = await createPermissions({ http }).query('8009991234560001')
  assert.equal(result.appid, '8009991234560001')
  assert.equal(result.capabilities['dev.camera'], 'deny')
  assert.equal(result.capabilities['dev.mic'], 'deny')
  assert.equal(result.capabilities['exec.shell'], 'allow')
  assert.equal(result.capabilities['net.connect'], 'deny')
  assert.ok(Object.isFrozen(result))
  assert.ok(Object.isFrozen(result.capabilities))
})

test('query result never disagrees with check for the same masks', async () => {
  /*
   * 这是最容易被忽略的一致性要求：
   * SDK 自己算出来的状态，必须和端到端 check 接口的结论相同。
   * 一旦不一致，用户就会看到"列表说能开、点了却报没权限"。
   * 这里用真实服务端产生的掩码形态（三者互斥）做比对。
   */
  const cases = [
    { allow: '1000000', deny: '0', ask: '0' },
    { allow: '0', deny: '1000000', ask: '0' },
    { allow: '0', deny: '0', ask: '1000000' },
    { allow: '0', deny: '0', ask: '0' },
  ]
  for (const masks of cases) {
    const http = fakeHttp(q => ok(q.url.includes('/v1/check')
      ? { appid: '8009991234560001', cap: 'dev.camera',
          state: masks.allow === '1000000' ? 'allow'
            : masks.ask === '1000000' ? 'ask' : 'deny' }
      : { appid: '8009991234560001', ...masks }))
    const pm = createPermissions({ http })
    const fromQuery = (await pm.query('8009991234560001')).capabilities['dev.camera']
    const fromCheck = await pm.check('8009991234560001', 'dev.camera')
    assert.equal(fromQuery, fromCheck, JSON.stringify(masks))
    if (masks.ask === '1000000') assert.equal(fromQuery, 'ask')
  }
})

test('input validation rejects hostile shapes before any request is sent', async () => {
  const http = fakeHttp(() => ok({}))
  const pm = createPermissions({ http })

  for (const appid of ['', '../etc', '8009991234560001x', 12345, null, '1e5']) {
    await assert.rejects(pm.check(appid, 'dev.camera'), hasCode('EINVAL'))
  }
  for (const cap of ['', 'dev', 'DEV.CAMERA', 'dev camera', 'a.' + 'b'.repeat(80), 1]) {
    await assert.rejects(pm.check('8009991234560001', cap), hasCode('EINVAL'))
  }
  assert.equal(http.calls.length, 0, 'validation must not reach the host')
})

test('request registers a pending change and reports the stage honestly', async () => {
  const http = fakeHttp(() => ok({
    appid: '8009991234560001', cap: 'dev.camera',
    want: 'allow', status: 'pending',
  }))
  const r = await createPermissions({ http }).request(
    '8009991234560001', 'dev.camera', 'allow')
  assert.deepEqual(
    { ...r },
    {
      appid: '8009991234560001', capability: 'dev.camera',
      want: 'allow', status: 'pending',
    },
  )
  assert.equal(http.calls.length, 1)
  assert.match(http.calls[0].url, /\/v1\/request\?appid=8009991234560001&cap=dev\.camera&want=allow$/)

  await assert.rejects(
    createPermissions({ http }).request('8009991234560001', 'dev.camera', 'maybe'),
    hasCode('EINVAL'),
  )
})

test('events are normalised and a non-array payload is rejected', async () => {
  const rows = fakeHttp(() => ok({
    events: [{ seq: 7, ts: 1234, decision: 2, cap: '1000000',
      appid: '8009991234560001', op: 'access', path: '/dev/video0' }],
  }))
  const events = await createPermissions({ http: rows }).events()
  assert.equal(events.length, 1)
  assert.deepEqual({ ...events[0] }, {
    seq: 7, timestamp: 1234, decision: 'deny',
    capability: '1000000', appid: '8009991234560001',
    op: 'access', path: '/dev/video0',
  })
  assert.ok(Object.isFrozen(events))
  assert.ok(Object.isFrozen(events[0]))

  for (const bad of [{ events: 'nope' }, { events: [null] }, { events: [1] }]) {
    await assert.rejects(
      createPermissions({ http: fakeHttp(() => ok(bad)) }).events(),
      hasCode('EINTEGRITY'),
    )
  }
})

test('capability list comes from the host so new caps need no SDK release', async () => {
  const http = fakeHttp(() => ok(['dev.camera', 'dev.mic']))
  assert.deepEqual(await createPermissions({ http }).listCapabilities(),
    ['dev.camera', 'dev.mic'])

  const broken = fakeHttp(() => ok(['dev.camera', 'not a name']))
  await assert.rejects(
    createPermissions({ http: broken }).listCapabilities(),
    hasCode('EINVAL'),
  )
})

test('supports answers locally and never claims an unknown capability', async () => {
  const pm = createPermissions({ http: fakeHttp(() => ok({})) })
  assert.equal(pm.supports('dev.camera'), true)
  assert.equal(pm.supports('dev.teleport'), false)
  assert.equal(pm.supports(42), false)
})

test('oversized bodies are refused instead of parsed', async () => {
  const huge = fakeHttp(() => ({ statusCode: 200, data: 'x'.repeat(65537) }))
  await assert.rejects(
    createPermissions({ http: huge }).check('8009991234560001', 'dev.camera'),
    hasCode('EINTEGRITY'),
  )
})