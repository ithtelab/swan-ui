import { createHash, createHmac } from 'node:crypto'
import { isIP } from 'node:net'

const host = 'captcha.tencentcloudapi.com'
const apiAction = 'DescribeCaptchaResult'
const contentType = 'application/json; charset=utf-8'
const signedHeaders = 'content-type;host;x-tc-action'
const ticketLifetime = 5 * 60_000
const maxConcurrent = 16
const maxTickets = 50_000

const hash = value => createHash('sha256').update(value).digest('hex')
const hmac = (key, value) => createHmac('sha256', key).update(value).digest()

// TC3 v3 signs the exact bytes sent to the API. Derive both dates from the same clock reading.
function requestHeaders(body, secretId, secretKey, now) {
  const timestamp = String(Math.floor(now / 1000))
  const date = new Date(now).toISOString().slice(0, 10)
  const scope = `${date}/captcha/tc3_request`
  const canonical = [
    'POST', '/', '', `content-type:${contentType}`, `host:${host}`,
    `x-tc-action:${apiAction.toLowerCase()}`, '', signedHeaders, hash(body),
  ].join('\n')
  const toSign = ['TC3-HMAC-SHA256', timestamp, scope, hash(canonical)].join('\n')
  const dayKey = hmac('TC3' + secretKey, date)
  const signingKey = hmac(hmac(dayKey, 'captcha'), 'tc3_request')
  const signature = hmac(signingKey, toSign).toString('hex')
  return {
    'Content-Type': contentType,
    'X-TC-Action': apiAction,
    'X-TC-Timestamp': timestamp,
    'X-TC-Version': '2019-07-22',
    Authorization: `TC3-HMAC-SHA256 Credential=${secretId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  }
}

const failure = (status, message) => Object.assign(new Error(message), { status, expose: true })
const unavailable = () => failure(503, '人机验证服务暂时不可用，请稍后再试。')
const invalid = () => failure(422, '人机验证未通过，请重新验证。')
const busy = () => failure(429, '人机验证请求过于频繁，请稍后再试。')
const token = (value, max) => typeof value === 'string' && value.length <= max && /^[!-~]+$/.test(value)

export function createHumanCheck({ env = process.env, fetcher = fetch } = {}) {
  const read = key => String(env[key] ?? '').trim()
  const provider = read('SWAN_CAPTCHA_PROVIDER').toLowerCase()
  const enabled = provider !== '' && provider !== 'off'
  const appId = read('SWAN_CAPTCHA_APP_ID')
  const appSecret = read('SWAN_CAPTCHA_SECRET_KEY')
  const secretId = read('SWAN_TENCENT_SECRET_ID')
  const secretKey = read('SWAN_TENCENT_SECRET_KEY')
  const ready = provider === 'tencent' && /^[1-9]\d*$/.test(appId) &&
    Number.isSafeInteger(Number(appId)) && Boolean(appSecret && secretId && secretKey)
  const pending = new Set()
  const used = new Map()

  // Tencent tickets are app-wide. One reservation covers all actions, IPs and random strings.
  async function verify(_action, proof, ip) {
    if (!enabled) return
    if (!ready || !isIP(ip)) throw unavailable()
    const { ticket, randstr } = proof ?? {}
    if (!token(ticket, 4096) || /^trerror/i.test(ticket) || !token(randstr, 128)) throw invalid()

    const now = Date.now()
    const key = hash(ticket)
    for (const [id, expiry] of used) {
      if (expiry > now) break
      used.delete(id)
    }
    if (pending.has(key) || used.has(key)) throw invalid()
    if (pending.size >= maxConcurrent || used.size + pending.size >= maxTickets) throw busy()
    pending.add(key)
    try {
      const body = JSON.stringify({
        CaptchaType: 9, Ticket: ticket, UserIp: ip, Randstr: randstr,
        CaptchaAppId: Number(appId), AppSecretKey: appSecret,
      })
      let result
      try {
        const response = await fetcher(`https://${host}/`, {
          method: 'POST', headers: requestHeaders(body, secretId, secretKey, now), body,
          redirect: 'error', signal: AbortSignal.timeout(5000),
        })
        if (response.ok) result = (await response.json())?.Response
      } catch {
        // Transport errors can contain credentials, request data or upstream messages.
        throw unavailable()
      }
      if (result?.Error || !Number.isInteger(result?.CaptchaCode) || result.CaptchaCode === 100) {
        throw unavailable()
      }
      if (result.CaptchaCode !== 1 || (result.EvilLevel != null && result.EvilLevel !== 0)) throw invalid()
      used.set(key, Date.now() + ticketLifetime)
    } finally {
      pending.delete(key)
    }
  }

  return { enabled, publicConfig: () => ready ? { provider, appId } : null, verify }
}
