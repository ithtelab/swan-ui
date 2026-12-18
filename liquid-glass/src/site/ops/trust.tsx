import { request } from './api'
import { SwanSelect } from '@/site/controls/choice'
import { GlassButton, GlassTabs } from '@/components/liquid-glass'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '../space/controls'
import { fields, Photo, type Portrait } from '../space/portal'
import { Dialog } from '../space/preview'
import { FormActions, None, Pill, ViewLink, dateTime, useDesk, type Management } from './management'

function canManageTrust(props:{owner?:boolean;permissions?:readonly string[]}){
  if(props.owner)return true
  if(props.permissions)return props.permissions.includes('*')||props.permissions.includes('trust.manage')
  return true
}

const badgeNames={pending:'待审核',approved:'已认证',rejected:'未通过',revoked:'已撤销'}
const badgeFilters=Object.entries({all:'全部',...badgeNames}).map(([value,label])=>({value,label}))
type Application={updated:number;status:keyof typeof badgeNames;profile:Portrait;proof:string;note:string;reason:string;self:boolean;canSelfReview:boolean;proofWork?:{id:string;version:number;title:string;status:'published'|'pending'}|null}
type BadgeAction='approve'|'reject'|'revoke'
const decisions={approve:'通过认证',reject:'退回申请',revoke:'撤销认证'}

function ProofImage({application:a}:{application:Application}){
  const [show,setShow]=useState(false)
  const [image,setImage]=useState('')
  useEffect(()=>{
    if(!show)return
    let alive=true
    void request<{image:string}>('/api/admin/badges?image='+encodeURIComponent(a.profile.handle)+'&updated='+a.updated)
      .then(data=>{if(alive)setImage(data.image)}).catch(()=>{if(alive)setImage('error')})
    return ()=>{alive=false}
  },[show,a.profile.handle,a.updated])
  return <>
    <button type="button" className="pm-link" onClick={()=>{setImage('');setShow(true)}}>查看作品截图</button>
    {show&&<Dialog title="作品截图" wide onClose={()=>setShow(false)}>
      {image.startsWith('data:image/webp;base64,')?<img src={image} alt="申请人上传的作品截图" className="mx-auto max-h-[70dvh] max-w-full object-contain"/>:
        <p role="status">{image?'截图已更新或不可用，请刷新后重试。':'正在加载截图…'}</p>}
    </Dialog>}
  </>
}

export function Badges(props:Management){
  const canManage=canManageTrust(props)
  const {data,wait,busy,issue,submit,clear}=useDesk<{items:Application[]}>(props,'badges')
  const [current,select]=useState<{a:Application;action:BadgeAction}>()
  const selfReview=props.owner&&data?.items.find(a=>a.self&&a.canSelfReview===true)
  const mayReview=(a:Application)=>canManage&&(!a.self||!!selfReview&&selfReview.profile.handle===a.profile.handle&&selfReview.updated===a.updated)
  const manageable=useRef(mayReview)
  manageable.current=mayReview
  const canSubmit=current&&mayReview(current.a)
  const [filter,scope]=useState('all')
  const choose=(a?:Application,action?:BadgeAction)=>{
    if(a&&action&&!manageable.current(a))return
    clear();select(a&&action?{a,action}:undefined)
  }
  useEffect(()=>{
    if(canSubmit)return
    if(current){clear();select(undefined)}
  },[canSubmit,current])
  const list=data?.items.filter(a=>filter==='all'||a.status===filter)||[]
  return <>
    <div className="pm-head"><div><h2>设计师认证</h2><p>核对本人主页与作品归属。证明材料只对审核人员可见。</p></div>
      <div className="pm-head-end">
        {!canManage&&<span className="pm-readonly" role="status"><Icon name="lock" size={14}/>只读权限，仅可查看认证记录与证明材料</span>}
        <GlassTabs className="pm-filter" size="sm" aria-label="认证状态" options={badgeFilters} value={filter} onValueChange={scope}/>
      </div>
    </div>
    {!data?wait:list.length?<div className="pm-panel pm-badges">{list.map(a=>{
      const p=a.profile
      return <section key={p.handle}>
        <Photo profile={p} size={45}/>
        <div><ViewLink href={'/community?author='+p.handle}>{p.nickname}</ViewLink>
          <p>{dateTime(a.updated)}</p></div>
        <div className="pm-proof">{a.note&&<p>{a.note}</p>}{a.proof==='image'?<ProofImage key={a.updated} application={a}/>:a.proofWork?<ViewLink href={'/admin#review/'+a.proofWork.status+'/'+a.proofWork.id+'/'+a.proofWork.version}>站内作品 · {a.proofWork.title}</ViewLink>
          :a.proof?.startsWith('work:')?<p>作品已变更或撤回，请退回补充</p>:a.proof?<ViewLink href={a.proof}>查看证明材料</ViewLink>:<p>站长直接认证</p>}{a.reason&&<p>{a.reason}</p>}</div>
        <Pill tone={a.status==='pending'?'open':a.status==='approved'?'ok':'quiet'}>{badgeNames[a.status]}</Pill>
        <div className="pm-actions">{!canManage?<span className="pm-readonly-tag">只读</span>:!mayReview(a)?<small>须由其他审核员处理</small>:a.status==='pending'?<>
          <button type="button" onClick={()=>choose(a,'reject')}>退回</button>
          <button type="button" className="pm-link" disabled={a.proofWork===null} onClick={()=>choose(a,'approve')}>通过认证</button></>:a.status==='approved'?<button type="button" onClick={()=>choose(a,'revoke')}>撤销认证</button>:null}</div>
      </section>})}</div>:<None>这个状态下没有申请</None>}
    {canSubmit&&current&&<Dialog title={decisions[current.action]} onClose={()=>{if(!busy)choose()}}>
      <form className="sp-form" onSubmit={e=>{
        if(!manageable.current(current.a)){e?.preventDefault();return}
        void submit({...fields(e),action:current.action,handle:current.a.profile.handle,updated:current.a.updated},'认证结果已送达消息中心',()=>choose())
      }}>
        <b>{current.a.profile.nickname}</b>
        {current.a.self&&<p>你正在审核自己的设计师认证，确认后将记录为站长自审。</p>}
        <label>审核意见<textarea name="reason" maxLength={340} required={current.action!=='approve'} placeholder="告知设计师审核结果或需要补充的材料"/></label>
        {issue}<FormActions busy={busy} cancel={()=>choose()} confirm={(current.a.self?'确认':'')+decisions[current.action]}/>
      </form></Dialog>}
  </>
}

type ClaimEvent={state:string;actor:string;note:string;time:number}
type Claim={id:string;kind:'copyright'|'appeal'|'privacy';subject:string;work:string;sent:number;evidence:string;detail:string;closed:number|null;resolution:string;outcome:string;self:boolean;timeline?:ClaimEvent[];resource?:{title:string;edition:number;visible:boolean;path:string}}
const types={copyright:'版权投诉',appeal:'下架申诉',privacy:'个人数据请求'}
const outcomes={hide:'下架资源',restore:'恢复上架',reject:'未通过',answer:'已答复',withdrawn:'已撤回'}
const claimStates:Record<string,string>={open:'处理中',received:'已收到',withdrawn:'已撤回',hidden:'已下架核查',restored:'已恢复上架',answered:'已答复',rejected:'未通过',closed:'已结束'}
export function Claims(props:Management){
  const canManage=canManageTrust(props)
  const manageable=useRef(canManage)
  manageable.current=canManage
  const {data,wait,busy,issue,submit,clear}=useDesk<{items:Claim[]}>(props,'cases')
  const [request,pick]=useState<Claim>()
  const [filter,choose]=useState('open')
  const [kind,scope]=useState('all')
  const commit=(body:object,label:string,done?:()=>void)=>{
    if(!manageable.current)return Promise.resolve()
    return submit(body,label,done)
  }
  const chooseItem=(row?:Claim)=>{clear();pick(row)}
  useEffect(()=>{
    if(canManage)return
    clear()
  },[canManage])
  const list=data?.items.filter(r=>(filter==='open'?!r.closed:!!r.closed)&&(kind==='all'||r.kind===kind))||[]
  const target=request?.resource
  const showForm=!!request&&canManage&&!request.closed&&!request.self
  return <>
    <div className="pm-head"><div><h2>版权与申诉</h2><p>核实材料与当前版本。操作和处理意见会通知申请人。</p></div>
      <div className="pm-head-end">
        {!canManage&&<span className="pm-readonly" role="status"><Icon name="lock" size={14}/>只读权限，仅可查看申诉证据与处理历史</span>}
        <ViewLink href="/copyright">公开处理说明</ViewLink>
      </div>
    </div>
    <div className="pm-toolbar">
      <GlassTabs className="pm-filter" size="sm" aria-label="处理状态" value={filter} onValueChange={choose}
        options={[{value:'open',label:<>待处理 {data?.items.filter(c=>!c.closed).length}</>},{value:'closed',label:'已处理'}]}/>
      <SwanSelect value={kind} onValueChange={value=>scope(value)} aria-label="请求类型"><option value="all">全部类型</option>
        {Object.entries(types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</SwanSelect>
    </div>
    {!data?wait:list.length?<div className="pm-panel">{list.map(r=><section key={r.id}>
      <Pill tone={r.closed?'quiet':r.kind==='copyright'?'warn':'open'}>{types[r.kind]}</Pill>
      <div><b>{r.subject}</b><p>{dateTime(r.sent)} · #{r.id.slice(-8)}{r.resource?' · '+r.resource.title:''}</p></div>
      {r.closed&&<span>{outcomes[r.outcome as keyof typeof outcomes]}</span>}
      <button type="button" className="pm-link" onClick={()=>chooseItem(r)}>{!canManage||r.closed||r.self?'查看详情':'处理请求'} →</button>
    </section>)}</div>:<None>暂无相关申请</None>}
    {request&&<Dialog title={types[request.kind]} onClose={()=>{if(!busy)chooseItem()}}>
      <div className="sp-form">
        <b>{request.subject}</b>
        <p className="pm-prose">{request.detail}</p>
        {target&&(target.visible?<ViewLink href={target.path}>{target.title}</ViewLink>:<p>{target.title} · 已下架</p>)}
        {request.evidence&&<ViewLink href={request.evidence}>查看举证链接</ViewLink>}
        {!!request.timeline?.length&&<div className="pm-history">
          <span className="pm-history-title">处理历史</span>
          <ol>{request.timeline.map((item,index)=><li key={`${item.time}-${item.state}-${index}`}>
            <span><strong>{claimStates[item.state]||item.state}</strong><time>{dateTime(item.time)}</time></span>
            {item.note&&<p>{item.note}</p>}
          </li>)}</ol>
        </div>}
        {request.closed?<p>{outcomes[request.outcome as keyof typeof outcomes]} {request.resolution}</p>:
          !canManage?<p className="pm-readonly-note" role="status"><Icon name="lock" size={14}/>当前身份为只读权限，仅可查看举证材料与处理历史，无法执行处置操作。</p>:
          request.self?<p>涉及本账号，需要其他审核人处理。</p>:
          showForm&&<form className="sp-form" onSubmit={event=>{
            if(!manageable.current){event?.preventDefault();return}
            void commit({...fields(event),id:request.id,edition:target?.edition},'请求已处理',()=>chooseItem())
          }}>
            <label>处理方式<SwanSelect name="action" required defaultValue=""><option value="">选择操作</option>
              {target?.visible&&request.kind==='copyright'&&<option value="hide">确认侵权投诉并下架</option>}
              {target&&!target.visible&&request.kind==='appeal'&&<option value="restore">认可反证，恢复上架</option>}
              <option value="answer">答复并结案</option><option value="reject">不予通过</option>
            </SwanSelect></label>
            <label>处理意见<textarea rows={4} maxLength={640} name="reason" required/></label>
            {issue}<FormActions busy={busy} cancel={()=>chooseItem()} confirm="确认并通知"/>
          </form>}
        {!showForm&&<footer>
          <GlassButton size="sm" tempo="quick" material="tinted" className="bg-surface text-foreground" type="button" disabled={busy} onClick={()=>chooseItem()}>返回列表</GlassButton>
        </footer>}
      </div>
    </Dialog>}
  </>
}
