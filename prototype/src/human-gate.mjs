import {randomInt, randomBytes, createHash, createHmac,timingSafeEqual} from 'node:crypto'
import {createHumanCheck} from './human-check.mjs'

const chars='23456789ACDEFGHJKMNPQRTUVWXY'
function deny(status=422){
 throw Object.assign(Error(status===429?'真人验证请求过多，请稍后再试。':status===503?'真人验证暂不可用。':'真人验证失败或已过期，请重试。'),{status,expose:true})
}
async function raster(answer){
 const {createCanvas}=await import('@napi-rs/canvas')
 const c=createCanvas(216,72),g=c.getContext('2d')
 // A transparent background lets the image blend into the panel at any width.
 for(let i=0;i<14;i++){
   g.strokeStyle='rgba(49,128,223,.13)';g.lineWidth=.85
   g.beginPath();g.moveTo(0,16+i*4);g.bezierCurveTo(85,86+i*3,133,-35+i*5,216,32+i*4);g.stroke()
 }
 for(let i=0;i<115;i++){
   g.fillStyle='rgba(45,83,160,.2)'
   g.fillRect(randomInt(216),randomInt(72),randomInt(1,4),2)
 }
 g.textBaseline='middle';g.textAlign='center'
 for(const [i,x] of [...answer].entries()){
   g.save()
   g.translate(32+i*38+randomInt(-3,4),36+randomInt(-5,6))
   g.rotate(randomInt(-21,22)*Math.PI/180)
   g.font='bold '+randomInt(34,42)+'px "DejaVu Sans",Arial,sans-serif'
   g.fillStyle=['#173762','#184e97','#123b70','#125680'][randomInt(4)]
   if(!g.measureText(x).width)deny(503)
   g.fillText(x,0,0,34)
   g.restore()
 }
 for(let i=0;i<3;i++){
   g.strokeStyle='rgba(48,93,153,.34)';g.lineWidth=1.6;g.beginPath()
   g.moveTo(0,randomInt(8,64));g.bezierCurveTo(74,randomInt(72),140,randomInt(72),216,randomInt(8,64));g.stroke()
 }
 return 'data:image/png;base64,'+(await c.encode('png')).toString('base64')
}
// Keep only a keyed digest in memory. Both correct and incorrect answers
// consume the ticket. No readable challenge data in cookies, URLs or logs.
export function humanGate({active,env=process.env,now=Date.now,render=raster,mode=()=>'image'}={}){
 const configured=!active?'none':env.SWAN_CAPTCHA_PROVIDER?.trim().toLowerCase()||'local'
 const remote=configured==='tencent'?createHumanCheck({env}):null
 const methods=new Map([['image','local'],['silent','silent'],['off','none']])
 const selected=()=>configured==='local'?methods.get(mode())??'local':configured
 const actions=new Set(['login','admin','signup-mail','reset','cancel'])
 const salt=randomBytes(32),tickets=new Map(),limits=new Map()
 const digest=(...parts)=>createHmac('sha256',salt).update(JSON.stringify(parts)).digest()
 let next=0,busy=0
 function spend(bucket,key,n,ms){
   const at=now()
   if(at>=next){
     next=at+15000
     for(const [k,r] of limits)if(r.until<=at)limits.delete(k)
     for(const [k,r] of tickets)if(r.until<=at)tickets.delete(k)
   }
   const id=digest(bucket,key).toString('hex')
   let row=limits.get(id)
   if(!row||row.until<=at){
     if(limits.size>=20000)deny(429)
     row={until:at+ms,used:0};limits.set(id,row)
   }
   if(++row.used>n)deny(429)
 }
 function config(){
   const provider=selected()
   if(provider==='none'||provider==='local'||provider==='silent')return {provider}
   return remote?.publicConfig()??deny(503)
 }
 async function challenge(ip,action){
   const provider=selected()
   if(provider!=='local'&&provider!=='silent')deny(404)
   if(provider==='silent'&&!actions.has(action))deny(400)
   spend('images',ip,24,60000);spend('global-images','',500,60000)
   if(tickets.size>=6000||busy>=12)deny(429)
   const ticket=randomBytes(24).toString('base64url')
   if(provider==='silent'){
     // A small browser puzzle limits automation cost without collecting fingerprints.
     tickets.set(ticket,{until:now()+90000,action,value:digest(ip,ticket,action)})
     return {ticket,expires:90}
   }
   const answer=Array.from({length:5},()=>chars[randomInt(chars.length)]).join('')
   busy++
   try{
     const image=await render(answer)
     tickets.set(ticket,{until:now()+180000,value:digest(ip,ticket,answer)})
     return {ticket,image,expires:180}
   }catch{deny(503)}finally{busy--}
 }
 async function verify(action,proof,ip){
   if(configured==='none')return
   const provider=selected()
   spend('submit',ip,45,60000)
   if(provider==='silent'){
     const {ticket,randstr}=proof??{}
     const row=tickets.get(ticket)
     if(!row)deny()
     tickets.delete(ticket)
     if(row.until<=now()||row.action!==action||!timingSafeEqual(row.value,digest(ip,ticket,action))||
       typeof randstr!=='string'||!/^\d{1,5}$/.test(randstr))deny()
     const hash=createHash('sha256').update(ticket+':'+randstr).digest()
     if(hash[0]!==0||hash[1]>=16)deny()
   }else if(provider==='local'){
     const {ticket,randstr}=proof??{}
     const row=tickets.get(ticket)
     if(!row)deny()
     tickets.delete(ticket)
     if(row.action||row.until<=now()||typeof randstr!=='string'||!(/^[A-Za-z0-9]{5}$/).test(randstr)||
       !timingSafeEqual(row.value,digest(ip,ticket,randstr.toUpperCase())))deny()
   }else if(provider!=='none'){
     if(!remote?.publicConfig())deny(503)
     try{await remote.verify(action,proof,ip)}catch(e){deny([422,429,503].includes(e.status)?e.status:503)}
   }
   if(['signup-mail','reset','cancel'].includes(action)){
     spend('outbound',ip,8,600000)
     spend('global-mail','',100,3600000)
   }
 }
 return {config,challenge,verify}
}
