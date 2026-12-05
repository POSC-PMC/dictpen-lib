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
const serviceState = {
  proto: 1, http_served: 4, http_rejected: 2, apps: 0, peer_pid: -1, peer_appid: '',
  request_identity: 'unavailable', call_context_api: false, kernel: '',
  target: 's7p', kernel_backend: 'unsupported', enforcing: false,
}

test('state exposes validated service fields without confusing reachability with enforcement', async () => {
  const http = fakeHttp(() => ok(serviceState)), pm = createPermissions({http})
  assert.equal(await pm.available(), true)
  const state = await pm.state()
  assert.deepEqual(state, serviceState)
  assert.ok(Object.isFrozen(state))
  assert.equal(http.calls[1].url, 'http://127.0.0.1:18765/v1/state')
  assert.equal(http.calls[1].method, 'GET')
  assert.equal(http.calls[1].timeout, 2000)
  for (const enforcing of [true, false]) {
    const result = await createPermissions({http: fakeHttp(() => ok({...serviceState, enforcing}))}).state()
    assert.equal(result.enforcing, enforcing)
  }
})

test('old live service state leaves new trust and backend fields unknown, never guessed', async () => {
  const old = {proto: 1, http_served: 0, http_rejected: 0, apps: 0, peer_pid: 1260, peer_appid: '', kernel: ''}
  const pm = createPermissions({http: fakeHttp(() => ok(old))})
  assert.equal(await pm.available(), true)
  assert.deepEqual(await pm.state(), {
    ...old, target: null, kernel_backend: null, enforcing: null,
    request_identity: null, call_context_api: null,
  })
  const {request_identity} = serviceState
  const current = {...serviceState, kernel: 'enforcing=1;'}
  delete current.enforcing
  const unknown = await createPermissions({http: fakeHttp(() => ok(current))}).state()
  assert.equal(unknown.enforcing, null, 'kernel text is not an authoritative enforcing boolean')
  assert.equal(unknown.request_identity, request_identity)
})

test('malformed state is an integrity failure while available remains only a reachability probe', async () => {
  for (const bad of [null, [], 1, 'state', {}, {...serviceState, proto: '1'},
    {...serviceState, proto: 0}, {...serviceState, target: []}, {...serviceState, kernel_backend: 1},
    {...serviceState, enforcing: 'true'}, {...serviceState, request_identity: true},
    {...serviceState, call_context_api: 1}, {...serviceState, http_served: -1},
    {...serviceState, peer_pid: {}}, {...serviceState, kernel: []}]) {
    const pm = createPermissions({http: fakeHttp(() => ok(bad))})
    assert.equal(await pm.available(), true)
    await assert.rejects(pm.state(), hasCode('EINTEGRITY'), JSON.stringify(bad))
  }
})

test('object endpoints reject null, arrays and scalars without leaking TypeError', async () => {
  const appid = '8009991234560001'
  for (const bad of [null, [], [1], 0, true, 'not an object']) {
    const pm = createPermissions({http: fakeHttp(() => ok(bad))})
    for (const operation of [
      () => pm.check(appid, 'dev.camera'), () => pm.query(appid),
      () => pm.request(appid, 'dev.camera', 'allow'), () => pm.events(),
    ]) await assert.rejects(operation, hasCode('EINTEGRITY'), JSON.stringify(bad))
  }
})

test('malformed event numbers are integrity failures rather than coercion exceptions or NaN', async () => {
  for (const value of [null, [], {}, {valueOf: null, toString: null}, 'not a number']) {
    const row = {seq: 7, ts: 1234, decision: 2, cap: '1000000', appid: '8009991234560001', op: 'access', path: '/dev/video0'}
    for (const key of ['seq', 'ts']) {
      await assert.rejects(
        createPermissions({http: fakeHttp(() => ok({events: [{...row, [key]: value}]}))}).events(),
        hasCode('EINTEGRITY'), key + ': ' + JSON.stringify(value),
      )
    }
  }
})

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

test('query consumes the service default policy only after explicit deny, ask and allow bits', async () => {
  const appid = '8009991234560001';
  const pm = createPermissions({http: fakeHttp(() => ok({appid, allow: '100', deny: '1000000', ask: '2000000', default_state: 'allow'}))});
  const result = await pm.query(appid);
  assert.equal(result.capabilities['dev.camera'], 'deny');
  assert.equal(result.capabilities['dev.mic'], 'ask');
  assert.equal(result.capabilities['exec.shell'], 'allow');
  assert.equal(result.capabilities['net.connect'], 'allow');
  assert.equal(result.defaultState, 'allow');
});

test('query preserves conservative deny for legacy services and rejects invalid default policies', async () => {
  const appid = '8009991234560001', masks = {appid, allow: '0', deny: '0', ask: '0'};
  const legacy = await createPermissions({http: fakeHttp(() => ok(masks))}).query(appid);
  assert.equal(legacy.capabilities['dev.camera'], 'deny');
  assert.equal(legacy.defaultState, null);
  for (const default_state of ['ask', 'ALLOW', null, 1, {}]) {
    await assert.rejects(createPermissions({http: fakeHttp(() => ok({...masks, default_state}))}).query(appid), hasCode('EINTEGRITY'));
  }
});

test('full-width masks work without a BigInt global', async () => {
  const appid = '8009991234560001'
  const http = fakeHttp(() => ok({
    appid,
    allow: '8000050101000003',
    deny: '100000001',
    ask: '40001000000',
  }))
  const original = globalThis.BigInt
  try {
    globalThis.BigInt = undefined
    const { capabilities } = await createPermissions({ http }).query(appid)
    assert.equal(capabilities['file.read_own'], 'deny')
    assert.equal(capabilities['file.write_own'], 'allow')
    assert.equal(capabilities['dev.camera'], 'ask')
    assert.equal(capabilities['sys.mount'], 'deny')
    assert.equal(capabilities['app.install'], 'allow')
    assert.equal(capabilities['app.start_other'], 'ask')
  } finally {
    globalThis.BigInt = original
  }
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

test('HTTP request remains compatible but the real service refuses caller identity with EACCES', async () => {
  const http = fakeHttp(() => ({statusCode: 403, data: '{"err":"caller identity unavailable"}'}))
  await assert.rejects(
    createPermissions({http}).request('8009991234560001', 'dev.camera', 'allow'),
    hasCode('EACCES'),
  )
  assert.equal(http.calls.length, 1)
  assert.match(http.calls[0].url, /\/v1\/request\?appid=8009991234560001&cap=dev\.camera&want=allow$/)
  await assert.rejects(
    createPermissions({http}).request('8009991234560001', 'dev.camera', 'maybe'),
    hasCode('EINVAL'),
  )
  assert.equal(http.calls.length, 1)
})

test('compatible request success requires an exact appid, capability, want and a nonempty status', async () => {
  const reply = {appid: '8009991234560001', cap: 'dev.camera', want: 'allow', status: 'pending'}
  const pm = createPermissions({http: fakeHttp(() => ok(reply))})
  assert.deepEqual(await pm.request('8009991234560001', 'dev.camera', 'allow'), {
    appid: '8009991234560001', capability: 'dev.camera', want: 'allow', status: 'pending',
  })
  for (const bad of [
    {...reply, appid: '8009991234560002'}, {...reply, cap: 'dev.mic'},
    {...reply, want: 'deny'}, {...reply, status: ''}, {...reply, status: 1},
    {status: 'pending'}, {appid: reply.appid, cap: reply.cap, want: reply.want},
  ]) {
    await assert.rejects(
      createPermissions({http: fakeHttp(() => ok(bad))}).request(reply.appid, reply.cap, reply.want),
      hasCode('EINTEGRITY'), JSON.stringify(bad),
    )
  }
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

// Documented native ES-module contract, not a claim about the current device's first failure.
test('documented native HTTP status/body supports PM state without bridge response keys', async () => {
  const http = fakeHttp(() => ({
    status: 200,
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(serviceState),
  }))
  const state = await createPermissions({http}).state()
  assert.deepEqual(state, serviceState)
  assert.ok(Object.isFrozen(state))
  assert.deepEqual(http.calls, [{
    url: 'http://127.0.0.1:18765/v1/state', method: 'GET',
    headers: {accept: 'application/json'}, timeout: 2000,
  }])
})

test('documented native HTTP status/body supports PM check without bridge response keys', async () => {
  const appid = '8009991234560001'
  const http = fakeHttp(() => ({
    status: 200,
    headers: {'content-type': 'application/json'},
    body: JSON.stringify({appid, cap: 'dev.camera', state: 'allow'}),
  }))
  assert.equal(await createPermissions({http}).check(appid, 'dev.camera'), 'allow')
  assert.deepEqual(http.calls, [{
    url: 'http://127.0.0.1:18765/v1/check?appid=8009991234560001&cap=dev.camera',
    method: 'GET', headers: {accept: 'application/json'}, timeout: 2000,
  }])
})

for (const operation of ['state', 'check']) {
  test(`documented native HTTP 403 maps PM ${operation} to EACCES`, async () => {
    const pm = createPermissions({http: fakeHttp(() => ({
      status: 403, headers: {'content-type': 'application/json'},
      body: '{"err":"caller identity unavailable"}',
    }))})
    await assert.rejects(
      operation === 'state' ? pm.state() : pm.check('8009991234560001', 'dev.camera'),
      hasCode('EACCES'),
    )
  })
}

for (const [statusCode, status] of [[200, 403], [403, 200]]) {
  for (const operation of ['state', 'check']) {
    test(`conflicting HTTP statusCode=${statusCode}/status=${status} fails PM ${operation} integrity`, async () => {
      const payload = JSON.stringify(operation === 'state' ? serviceState : {
        appid: '8009991234560001', cap: 'dev.camera', state: 'allow',
      })
      const pm = createPermissions({http: fakeHttp(() => ({
        statusCode, status, headers: {'content-type': 'application/json'},
        data: payload, body: payload,
      }))})
      await assert.rejects(
        operation === 'state' ? pm.state() : pm.check('8009991234560001', 'dev.camera'),
        hasCode('EINTEGRITY'),
      )
    })
  }
}
