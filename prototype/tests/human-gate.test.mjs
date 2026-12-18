import { test } from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {humanGate} from '../src/human-gate.mjs'
const ip='192.0.2.1'
test('切换无感与图片验证即时生效，无感凭据短时、单次并绑定用途和来源，关闭仍限制发信',async()=>{
 let time=0, mode='silent'
 const h=humanGate({active:true,env:{},now:()=>time,mode:()=>mode,render:async()=>''})
 assert.deepEqual(h.config(),{provider:'silent'})
 await assert.rejects(h.challenge(ip,'other'),{status:400})
 const issue=async()=>{
   const {ticket}=await h.challenge(ip,'admin')
   for(let i=0;i<65536;i++){
     if(createHash('sha256').update(ticket+':'+i).digest().readUInt16BE()<16)return {ticket,randstr:String(i)}
   }
   assert.fail('no solution')
 }
 const p=await issue()
 await h.verify('admin',p,ip)
 await assert.rejects(h.verify('admin',p,ip),{status:422})
 await assert.rejects(h.verify('login',await issue(),ip),{status:422})
 await assert.rejects(h.verify('admin',await issue(),'192.0.2.2'),{status:422})
 const stale=await issue()
 time+=90001
 await assert.rejects(h.verify('admin',stale,ip),{status:422})
 const previous=await issue()
 mode='image'
 assert.equal(h.config().provider,'local')
 await assert.rejects(h.verify('admin',previous,ip),{status:422})
 mode='off'
 assert.equal(h.config().provider,'none')
 await assert.rejects(h.challenge(ip),{status:404})
 for(let i=0;i<8;i++)await h.verify('signup-mail',null,ip)
 await assert.rejects(h.verify('signup-mail',null,ip),{status:429})
 mode='image'
 await assert.rejects(h.verify('admin',undefined,ip),{status:422})
})
test('图片挑战有效三分钟，仅可核销一次，不返回答案且绑定请求地址',async()=>{
 let time=1,code
 const h=humanGate({active:true,env:{},now:()=>time,render:async x=>{code=x;return 'png'}})
 assert.equal(h.config().provider,'local')
 const proof=async()=>{
   const ch=await h.challenge(ip)
   assert.deepEqual(Object.keys(ch).sort(),['expires','image','ticket'])
   return {ticket:ch.ticket,randstr:code.toLowerCase()}
 }
 await assert.rejects(h.verify('admin',undefined,ip),{status:422})
 let p=await proof()
 await h.verify('admin',p,ip)
 await assert.rejects(h.verify('signup',p,ip),{status:422})
 p=await proof()
 await assert.rejects(h.verify('signup',{...p,randstr:'11111'},ip),{status:422})
 await assert.rejects(h.verify('signup',p,ip),{status:422})
 p=await proof()
 await assert.rejects(h.verify('signup',p,'192.0.2.2'),{status:422})
 p=await proof();time+=180001
 await assert.rejects(h.verify('signup',p,ip),{status:422})
})
test('生成和邮件请求独立限额，未正确配置的服务拒绝放行',async()=>{
 let answer
 const h=humanGate({active:true,env:{},render:async x=>{answer=x;return 'png'}})
 for(let i=0;i<24;i++){
  const {ticket}=await h.challenge(ip)
  const job=h.verify('signup-mail',{ticket,randstr:answer},ip)
  if(i<8)await job
  else await assert.rejects(job,{status:429})
 }
 await assert.rejects(h.challenge(ip),{status:429})
 const off=humanGate({active:true,env:{SWAN_CAPTCHA_PROVIDER:'tencent'}})
 assert.throws(()=>off.config(),{status:503})
 await assert.rejects(off.verify('login',null,ip),{status:503})
})
