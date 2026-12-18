import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mailService } from '../src/member-mail.mjs'
import { authGuard,clientAddress } from '../src/request-guard.mjs'

function check(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status})
}
const status=n=>err=>err.status===n

test('代理开启时只使用 Caddy 覆盖的单个有效地址，直连忽略外来请求头',()=>{
  const req={socket:{remoteAddress:'::ffff:172.20.0.10'},headers:{'x-forwarded-for':'203.0.113.4','x-swan-client-ip':'2001:db8::1'}}
  assert.equal(clientAddress(req,false),'172.20.0.10')
  assert.equal(clientAddress(req,true),'2001:db8::1')
  req.headers['x-swan-client-ip']='192.0.2.1,192.0.2.2'
  assert.equal(clientAddress(req,true),'172.20.0.10')
  delete req.headers['x-swan-client-ip']
  assert.equal(clientAddress(req,true),'172.20.0.10')
})

test('登录冷却区分账号和访客，成功后重置，过期后自动释放',()=>{
  let time=500
  const limit=authGuard(check,()=>time)
  const sign=()=>limit.login('one','member',false)
  for(let i=0;i<8;i++)sign()
  assert.throws(sign,status(429))
  limit.login('two','member',false)
  limit.login('one','someone',false)
  time+=600001
  for(let i=0;i<9;i++)sign()()
  for(let i=0;i<8;i++)limit.proof('user')
  assert.throws(()=>limit.proof('user'),status(429))
  time+=600001
  limit.proof('user')()
})

function fixture({address='93.184.216.34',accepted=true,demo=false}={}){
  const settings={},audit=[],sent=[],connections=[],closed=[]
  const owner={id:'owner'}
  const password=randomUUID()
  const ctx={
    opsFile:':memory:',demo,check,
    config:(id,initial)=>settings[id]||initial,
    put:(key,value)=>{settings[key]=value},
    text:v=>String(v||'').trim(),
    role:(actor,admin)=>check(actor===owner&&admin,'限站长',403),
    active:id=>id!=='disabled',
    get:(sql,value)=>{
      if(sql.includes('WHERE owner=?'))return value==='owner'?{address:'bound@example.org',verified:1}:null
      if(value==='disabled@example.org')return {owner:'disabled'}
      return value==='bound@example.org'?{owner:'owner'}:null
    },
    audit:(...args)=>audit.push(args),run:(...args)=>audit.push(args),
  }
  const mail=mailService(ctx,{
    resolve:async(host,{family})=>{
      assert.equal(host,'mail.example.org')
      assert.equal(family,4)
      return {address}
    },
    transport:info=>{
      connections.push(info)
      return {sendMail:async message=>{sent.push(message);return {accepted:accepted?[message.to.address]:[]}},close:()=>closed.push(true)}
    }
  })
  const smtp={host:'mail.example.org',login:'sender',from:'hello@example.org',password,enabled:true,port:465}
  const configure=(data={})=>mail.configure(owner,{...smtp,...data})
  return {mail,configure,password,sent,connections,closed,settings,audit}
}

test('模拟 SMTP 465 和 587，要求 TLS、校验证书、隐藏授权码，验证码限用途且只可核销一次',async()=>{
  for(const port of [465,587]){
    const {mail,configure,password,connections,sent,closed,settings,audit}=fixture()
    const view=configure({port})
    assert.equal(view.configured,true)
    assert.equal(Object.hasOwn(view,'password'),false)
    assert.equal(JSON.stringify({view,settings,audit}).includes(password),false)
    assert.throws(()=>configure({host:'other.example.org',port,password:''}),status(400))
    assert.equal(configure({port,password:''}).configured,true)
    const address='new@example.org'
    const result=await mail.issue('bind',address,'member','browser')
    assert.deepEqual(result,{ok:true,expires:600,resend:60})
    const c=connections[0]
    assert.equal(c.secure,port===465)
    assert.equal(c.requireTLS,true)
    assert.equal(c.tls.servername,'mail.example.org')
    assert.equal(c.tls.rejectUnauthorized,true)
    assert.equal(c.tls.minVersion,'TLSv1.2')
    assert.equal(c.auth.pass,password)
    assert.equal(c.disableUrlAccess&&c.disableFileAccess,true)
    assert.equal(sent[0].to.address,address)
    assert.equal(closed.length,1)
    const code=sent[0].text.match(/\d{6}/)[0]
    assert.throws(()=>mail.verify('reset',address,code),status(400))
    assert.throws(()=>mail.verify('bind',address,code,'another'),status(400))
    assert.equal(mail.verify('bind',address,code,'member'),'member')
    assert.throws(()=>mail.verify('bind',address,code,'member'),status(400))
    await assert.rejects(mail.issue('bind',address,'member','browser'),status(429))
  }
})

test('DNS 指向内网或模拟投递未被接受时停止发送，失败验证码不可用',async()=>{
  for(const address of ['127.0.0.1','10.0.0.5','192.168.1.2','169.254.169.254','100.94.0.2','172.19.70.1']){
    const {mail,configure,sent,connections}=fixture({address})
    configure()
    await assert.rejects(mail.issue('bind','sample@example.org','member','browser'),status(503))
    assert.equal(sent.length+connections.length,0)
  }
  const {mail,configure,sent,closed}=fixture({accepted:false})
  configure()
  const address='member@example.org'
  await assert.rejects(mail.issue('bind',address,'member','browser'),status(503))
  assert.equal(closed.length,1)
  assert.throws(()=>mail.verify('bind',address,sent[0].text.match(/\d{6}/)[0],'member'),status(400))
})

test('找回入口对已绑定和未知邮箱给出同一回复，密码变更使已有验证码失效',async()=>{
  const {mail,configure,sent}=fixture()
  configure()
  const known=await mail.issue('reset','bound@example.org','','browser')
  const unknown=await mail.issue('reset','unknown@example.org','','browser')
  assert.deepEqual(known,unknown)
  assert.equal(sent.length,1)
  mail.invalidate('owner')
  assert.throws(()=>mail.verify('reset','bound@example.org',sent[0].text.match(/\d{6}/)[0]),status(400))
})

const publicReply=resend=>({ok:true,expires:600,resend})

test('自助找回重开窗口时仅返回剩余冷却秒数，未知、停用、投递中和投递失败的邮箱回复一致',async t=>{
  let now=1000
  t.mock.method(Date,'now',()=>now)
  for(const accepted of [true,false]){
    const {mail,configure,sent}=fixture({accepted})
    configure()
    const addresses=['bound@example.org','unknown@example.org','disabled@example.org']
    const request=address=>mail.issue('reset',address,'','browser')
    const start=now
    for(const address of addresses){
      const pair=await Promise.all([request(address),request(' '+address.toUpperCase()+' ')])
      assert.deepEqual(pair,[publicReply(60),publicReply(60)])
    }
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(mail.settings().delivery.last,accepted?'accepted':'failed')
    for(const [elapsed,remaining] of [[12250,48],[59999,1],[60000,60]]){
      now=start+elapsed
      for(const address of addresses)assert.deepEqual(await request(address),publicReply(remaining))
      await new Promise(resolve=>setImmediate(resolve))
      assert.equal(sent.length,elapsed===60000?2:1)
      assert.ok(sent.every(message=>message.to.address===addresses[0]))
    }
  }
})

test('站长代发后自助找回可以直接验证原码，后台重发仍限流且演示不回显原码',async t=>{
  let now=1000
  t.mock.method(Date,'now',()=>now)
  for(const demo of [false,true]){
    const {mail,configure,sent}=fixture({demo})
    if(!demo)configure()
    const address='bound@example.org'
    const assisted=()=>mail.issue('reset',address,'','staff:owner',true)
    assert.deepEqual(await assisted(),publicReply(60))
    const code=demo?mail.simulatedDelivery('owner'):sent[0].text.match(/\d{6}/)[0]
    assert.ok(/^\d{6}$/.test(code))
    now+=21000
    assert.deepEqual(await mail.issue('reset',address,'','visitor'),publicReply(39))
    await assert.rejects(assisted(),status(429))
    assert.equal(mail.verify('reset',address,code),'owner')
    assert.deepEqual(await mail.issue('reset',address,'','other'),publicReply(39))
    assert.throws(()=>mail.verify('reset',address,code),status(400))
    assert.equal(sent.length,demo?0:1)
  }
})

test('演示自助找回只在首次响应包含验证码，重开不延长有效期或重置五次校验预算',async t=>{
  let now=1000
  t.mock.method(Date,'now',()=>now)
  for(const scenario of ['valid','expired','exhausted']){
    const {mail}=fixture({demo:true})
    const address='bound@example.org'
    const request=()=>mail.issue('reset',address,'','browser')
    const {demoCode}=await request()
    assert.ok(/^\d{6}$/.test(demoCode))
    const wrong=demoCode==='000000'?'000001':'000000'
    const miss=()=>assert.throws(()=>mail.verify('reset',address,wrong),status(400))
    if(scenario==='exhausted')for(let i=0;i<4;i++)miss()
    now+=59000
    assert.deepEqual(await request(),publicReply(1))
    if(scenario==='valid')assert.equal(mail.verify('reset',address,demoCode),'owner')
    else if(scenario==='expired')now+=541000
    else miss()
    assert.throws(()=>mail.verify('reset',address,demoCode),status(400))
  }
})

test('自助重复申请仍计入邮箱和 IP 总限额，注销与撤销的重发规则不变',async t=>{
  t.mock.method(Date,'now',()=>1000)
  const {mail}=fixture({demo:true})
  const request=(index,peer='browser')=>mail.issue('reset','missing'+index+'@example.org','',peer)
  for(let i=0;i<50;i++)assert.deepEqual(await request(Math.floor(i/8)),publicReply(60))
  await assert.rejects(request(6),status(429))
  await assert.rejects(request(0,'other'),status(429))
  assert.deepEqual(await request(6,'other'),publicReply(60))
  for(const action of ['close','cancel']){
    const issue=()=>mail.issue(action,'bound@example.org','owner','other')
    await issue()
    await assert.rejects(issue(),status(429))
  }
})


test('正式注册邮件不泄露验证码，不能拿注册验证码找回密码，重复使用失败',async()=>{
  const {mail,configure,sent}=fixture()
  const address='register@example.org'
  await assert.rejects(mail.issue('signup',address),status(503))
  configure()
  const result=await mail.issue('signup',address)
  assert.deepEqual(result,{ok:true,expires:600,resend:60})
  await new Promise(done=>setImmediate(done))
  assert.equal(sent.length,1)
  const code=sent[0].text.match(/[0-9]{6}/)[0]
  assert.match(sent[0].subject,/注册/)
  assert.ok(sent[0].html.includes(code))
  assert.throws(()=>mail.verify('reset',address,code),status(400))
  assert.throws(()=>mail.verify('signup','different@example.org',code),status(400))
  mail.verify('signup',address,code)
  assert.throws(()=>mail.verify('signup',address,code),status(400))
  await assert.rejects(mail.issue('signup',address),status(429))
  const existing=await mail.issue('signup','bound@example.org')
  assert.deepEqual(existing,result)
  assert.equal(sent.length,1)
})
test('注册验证码五次失败作废，配置更改后旧验证码作废，测试邮件不能用于绑定邮箱',async()=>{
  const {mail,configure,sent}=fixture()
  configure()
  for(const action of ['tries','updated']){
    const address=action+'@example.org'
    await mail.issue('signup',address)
    await new Promise(done=>setImmediate(done))
    const code=sent.at(-1).text.match(/[0-9]{6}/)[0]
    if(action==='tries'){
      const bad=code==='000000'?'000001':'000000'
      for(let n=0;n<5;n++)assert.throws(()=>mail.verify('signup',address,bad),status(400))
    }else configure({port:587})
    assert.throws(()=>mail.verify('signup',address,code),status(400))
  }
  await mail.issue('test','bound@example.org','owner','test')
  const testCode=sent.at(-1).text.match(/[0-9]{6}/)[0]
  assert.match(sent.at(-1).subject,/发件测试/)
  assert.throws(()=>mail.verify('bind','bound@example.org',testCode,'owner'),status(400))
})
