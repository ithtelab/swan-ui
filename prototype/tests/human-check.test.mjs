import assert from 'node:assert/strict'
import test from 'node:test'
import { createHumanCheck } from '../src/human-check.mjs'

const env = {
  SWAN_CAPTCHA_PROVIDER: 'tencent',
  SWAN_CAPTCHA_APP_ID: '123456789',
  SWAN_CAPTCHA_SECRET_KEY: 'test-app-secret',
  SWAN_TENCENT_SECRET_ID: 'test-id',
  SWAN_TENCENT_SECRET_KEY: 'test-cloud-secret',
}
const ip = '203.0.113.5'
const proof = { ticket: 'test-ticket', randstr: '@Vki' }
const reply = Response => ({ ok: true, json: async () => ({ Response }) })
const success = () => reply({ CaptchaCode: 1, EvilLevel: 0 })
const denied = status => error => {
  assert.ok(error instanceof Error)
  assert.equal(error.status, status)
  assert.equal(error.expose, true)
  assert.match(error.message, /人机验证/)
  assert.doesNotMatch(error.message, /test-|@Vki|203\.0\.113/)
  return true
}

test('disabled by default, configured errors never skip verification', async () => {
  let calls = 0
  const fetcher = () => { calls++; return success() }
  for (const config of [{}, { ...env, SWAN_CAPTCHA_PROVIDER: 'off' }]) {
    const guard = createHumanCheck({ env: config, fetcher })
    assert.equal(guard.enabled, false)
    assert.equal(guard.publicConfig(), null)
    await guard.verify('signup')
  }
  for (const [field, value] of [
    ['SWAN_CAPTCHA_PROVIDER', 'unknown'], ['SWAN_CAPTCHA_APP_ID', '123e2'],
    ['SWAN_CAPTCHA_APP_ID', '0'], ['SWAN_CAPTCHA_APP_ID', '9007199254740992'],
    ['SWAN_CAPTCHA_SECRET_KEY', ' '], ['SWAN_TENCENT_SECRET_ID', ''], ['SWAN_TENCENT_SECRET_KEY', ''],
  ]) {
    const guard = createHumanCheck({ env: { ...env, [field]: value }, fetcher })
    assert.equal(guard.enabled, true)
    assert.equal(guard.publicConfig(), null)
    await assert.rejects(guard.verify('signup', proof, ip), denied(503))
  }
  assert.equal(calls, 0)
})

test('signs a fixed TC3 request and consumes the ticket across actions', async t => {
  t.mock.method(Date, 'now', () => 1551113065000)
  const requests = []
  const guard = createHumanCheck({ env, fetcher: (url, init) => {
    requests.push({ url, ...init })
    return success()
  } })
  assert.deepEqual(guard.publicConfig(), { provider: 'tencent', appId: '123456789' })
  await guard.verify('signup', proof, ip)
  const [request] = requests
  assert.equal(request.url, 'https://captcha.tencentcloudapi.com/')
  assert.equal(request.method, 'POST')
  assert.equal(request.redirect, 'error')
  assert.ok(request.signal instanceof AbortSignal)
  assert.deepEqual(JSON.parse(request.body), {
    CaptchaType: 9, Ticket: proof.ticket, UserIp: ip, Randstr: proof.randstr,
    CaptchaAppId: 123456789, AppSecretKey: env.SWAN_CAPTCHA_SECRET_KEY,
  })
  assert.deepEqual(request.headers, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-TC-Action': 'DescribeCaptchaResult',
    'X-TC-Timestamp': '1551113065',
    'X-TC-Version': '2019-07-22',
    Authorization: 'TC3-HMAC-SHA256 Credential=test-id/2019-02-25/captcha/tc3_request, ' +
      'SignedHeaders=content-type;host;x-tc-action, Signature=4efc578b5ca2d2e0d1e0f30885f82350b8f1977b712ff51f6e834e1e5e79a314',
  })
  await assert.rejects(guard.verify('admin', { ...proof, randstr: 'changed' }, '::1'), denied(422))
  assert.equal(requests.length, 1)
})

test('after local replay cache expiry the provider must still validate the ticket', async t => {
  let now = 1551113065000
  t.mock.method(Date, 'now', () => now)
  let calls = 0
  const guard = createHumanCheck({ env, fetcher: () => ++calls === 1 ? success() : reply({ CaptchaCode: 8 }) })
  await guard.verify('signup', proof, ip)
  now += 299_999
  await assert.rejects(guard.verify('signup', proof, ip), denied(422))
  assert.equal(calls, 1)
  now++
  await assert.rejects(guard.verify('signup', proof, ip), denied(422))
  assert.equal(calls, 2)
})

test('rejects invalid input and fallback tickets locally', async () => {
  let calls = 0
  const guard = createHumanCheck({ env, fetcher: () => { calls++; return success() } })
  for (const input of [null, {}, { ticket: 2 }, { ...proof, randstr: '' }, { ...proof, randstr: [] },
    { ...proof, ticket: 'trerror_test' }, { ...proof, ticket: 'a'.repeat(4097) }, { ...proof, ticket: ' a' }]) {
    await assert.rejects(guard.verify('signup', input, ip), denied(422))
  }
  await assert.rejects(guard.verify('signup', proof, ''), denied(503))
  assert.equal(calls, 0)
})

test('only explicit verification succeeds, including expiry, reuse and risk checks', async () => {
  for (const result of [0, 7, 8, 9, 15, 16, 21, 999].map(CaptchaCode => ({ CaptchaCode }))
    .concat({ CaptchaCode: 1, EvilLevel: 100 })) {
    const guard = createHumanCheck({ env, fetcher: () => reply(result) })
    await assert.rejects(guard.verify('signup', proof, ip), denied(422))
  }
})

test('redacts provider, transport and parsing errors, then releases the reservation', async () => {
  const fail = () => { throw new Error('test-cloud-secret') }
  for (const fetcher of [
    fail, () => ({ ok: false, json: success }), () => ({ ok: true, json: fail }),
    () => reply(null), () => reply({ CaptchaCode: '1' }), () => reply({ CaptchaCode: 100 }),
    () => reply({ Error: { Message: 'test-app-secret' }, CaptchaCode: 1 }),
  ]) {
    let first = true
    const guard = createHumanCheck({ env, fetcher: () => {
      if (!first) return success()
      first = false
      return fetcher()
    } })
    await assert.rejects(guard.verify('admin', proof, ip), denied(503))
    await guard.verify('admin', proof, ip)
  }
})

test('reserves in-flight tickets and caps simultaneous upstream requests', async () => {
  let finish
  const pending = new Promise(resolve => { finish = resolve })
  const guard = createHumanCheck({ env, fetcher: () => pending })
  const run = n => guard.verify('signup', { ...proof, ticket: 'test-' + n }, ip)
  const batch = Array.from({ length: 16 }, (_, n) => run(n))
  await assert.rejects(run(0), denied(422))
  await assert.rejects(run(16), denied(429))
  finish(success())
  await Promise.all(batch)
  await run(16)
})
