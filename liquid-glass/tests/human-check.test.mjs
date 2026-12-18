import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Script } from 'node:vm'
import { transformWithOxc } from 'vite'

const source = readFileSync(new URL('../src/site/human-check.ts', import.meta.url), 'utf8')
const { code } = await transformWithOxc(source, 'human-check.ts')
const script = new Script(code.replace(/^import .*;$/gm, '').replace(/^export /gm, '') + '\n({humanCheck,HumanCheckError})')
const proof = { ticket:'sample-ticket', randstr:'sample-random' }
const tencent = { provider:'tencent', appId:'1234567890' }

// No network, credentials, real CAPTCHA, or browser installation required.
function fixture() {
  const calls = [], scripts = [], challenges = [], dialogs = []
  const state = { calls, scripts, challenges, dialogs, result:{ret:0,...proof}, destroyed:0 }
  const window = {}
  class TencentCaptcha {
    constructor(target, appId, done, options) {
      challenges.push({target,appId,options})
      this.done = done
    }
    show() { if (state.result) this.done(state.result) }
    destroy() { state.destroyed++ }
  }
  const document = {
    head:{append(element) {
      scripts.push(element)
      if (state.failScript) return element.onerror()
      window.TencentCaptcha = TencentCaptcha
      element.onload()
    }},
    querySelector:()=>null,
    body:{append:dialog=>dialogs.push(dialog)},
    createElement:tag=>({
      tag,style:{},setAttribute(){},append(){},
      showModal(){this.open=true},
      close(){if(this.open){this.open=false;this.onclose()}},
      remove(){this.removed=true},
    }),
  }
  const { humanCheck,HumanCheckError } = script.runInNewContext({
    window,document,AbortSignal,setTimeout,clearTimeout,
    fetch:async (url,options)=>{
      calls.push({url,options})
      return Response.json(state.config,{status:state.status??200})
    },
    localChallenge:async (locale,signal)=>{
      challenges.push({locale,signal})
      return state.result
    },
  })
  return Object.assign(state,{HumanCheckError,check(config,signal=new AbortController().signal) {
    state.config=config
    return humanCheck('zh',signal)
  }})
}

test('每次操作重新读取本站配置，仅明确停用时跳过验证',async()=>{
  const f=fixture()
  assert.equal(await f.check({provider:'none'}),undefined)
  for (const bad of [null,{}, {provider:'other'}, {provider:'tencent'}, {...tencent,appId:'https://example.invalid'}]) {
    await assert.rejects(f.check(bad),f.HumanCheckError)
  }
  f.status=503
  await assert.rejects(f.check({provider:'none'}),f.HumanCheckError)
  assert.equal(f.calls.length,7)
  for (const {url,options} of f.calls) {
    assert.equal(url,'/api/human-check')
    assert.equal(options.method,'GET')
    assert.equal(options.mode,'same-origin')
    assert.equal(options.credentials,'same-origin')
    assert.equal(options.redirect,'error')
    assert.equal(options.cache,'no-store')
  }
  assert.equal(f.scripts.length,0)
})

test('本地验证仅提交两项票据，不加载腾讯脚本',async()=>{
  const f=fixture()
  const {signal}=new AbortController()
  assert.deepEqual({...await f.check({provider:'local'},signal)},proof)
  assert.deepEqual(f.challenges,[{locale:'zh',signal}])
  f.result={ticket:proof.ticket}
  await assert.rejects(f.check({provider:'local'}),f.HumanCheckError)
  assert.equal(f.scripts.length,0)
})

test('腾讯按需加载，脚本失败可重试，复用脚本但每次重新验证',async()=>{
  const f=fixture()
  f.failScript=true
  await assert.rejects(f.check(tencent),f.HumanCheckError)
  assert.ok(f.scripts[0].removed)
  f.failScript=false
  assert.deepEqual({...await f.check(tencent)},proof)
  assert.equal(f.scripts[1].src,'https://turing.captcha.qcloud.com/TJCaptcha.js')
  assert.equal(f.scripts[1].referrerPolicy,'no-referrer')
  assert.equal(f.challenges[0].appId,tencent.appId)
  assert.equal(f.challenges[0].options.userLanguage,'zh-cn')
  for (const invalid of [{ret:2}, {ret:0,...proof,ticket:'trerror_1001'}, {ret:0,...proof,errorCode:1001}, {ret:0,ticket:'missing'}]) {
    f.result=invalid
    await assert.rejects(f.check(tencent),f.HumanCheckError)
  }
  assert.equal(f.scripts.length,2)
  assert.equal(f.destroyed,5)
  assert.ok(f.dialogs.every(dialog=>dialog.removed))
})

test('关闭表单会清理仍在等待的腾讯验证',async()=>{
  const f=fixture()
  f.result=null
  const job=new AbortController()
  const pending=f.check(tencent,job.signal)
  await new Promise(resolve=>setImmediate(resolve))
  assert.ok(f.dialogs[0].open)
  job.abort()
  await assert.rejects(pending,{name:'AbortError'})
  assert.ok(f.dialogs[0].removed)
  assert.equal(f.destroyed,1)
})
