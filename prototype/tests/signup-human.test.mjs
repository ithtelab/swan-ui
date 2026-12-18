import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { createSwanServer } from '../server.mjs'

const publicOrigin = 'https://swan.example.org'

function localServer() {
  // The gate reads these settings when the server is constructed.
  const { NODE_TEST_CONTEXT, SWAN_CAPTCHA_PROVIDER } = process.env
  try {
    delete process.env.NODE_TEST_CONTEXT
    process.env.SWAN_CAPTCHA_PROVIDER = 'local'
    return createSwanServer({
      publicOrigin, database: ':memory:', opsFile: ':memory:',
      libraryFile: ':memory:', motionFile: ':memory:', webSources: '', publicSources: '',
    })
  } finally {
    for (const [key, value] of Object.entries({ NODE_TEST_CONTEXT, SWAN_CAPTCHA_PROVIDER })) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

test('注册只在请求邮件验证码时验证人机，登录和找回密码仍需验证', async t => {
  const server = localServer()
  t.after(() => server[Symbol.asyncDispose]())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')

  async function api(path, body) {
    const req = request({
      hostname: '127.0.0.1', port: server.address().port, path,
      method: body ? 'POST' : 'GET',
      headers: { host: new URL(publicOrigin).host, origin: publicOrigin, 'content-type': 'application/json' },
    })
    const response = once(req, 'response')
    req.end(JSON.stringify(body))
    const [res] = await response
    let data = ''
    for await (const chunk of res.setEncoding('utf8')) data += chunk
    return { status: res.statusCode, human: res.headers['x-swan-human-check'], body: JSON.parse(data) }
  }

  const policy = await api('/api/policy')
  assert.equal(policy.status, 200)
  assert.equal(policy.body.signupEmail, true)
  assert.equal(policy.body.email, false)
  const address = 'signup@example.org'
  const credentials = { name: 'signup-test', password: 'test-password' }
  for (const [path, input] of [
    ['/api/register-code', { address }],
    ['/api/login', credentials],
    ['/api/login', { ...credentials, portal: 'admin' }],
    ['/api/reset', { action: 'request', address }],
  ]) {
    const result = await api(path, input)
    assert.equal(result.status, 422, input.portal || path)
    assert.equal(result.human, 'failed', input.portal || path)
  }

  const signup = await api('/api/register', {
    ...credentials, consent: policy.body.version, address, code: '123456',
  })
  assert.equal(signup.human, undefined)
  assert.equal(signup.status, 503)
  assert.match(signup.body.error, /验证邮件尚未启用/)
})
