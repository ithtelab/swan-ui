import { useEffect, useRef, useState, type FormEvent } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { SwanSelect } from '../controls/choice'
import type { Locale } from '../i18n'
import { Icon } from './controls'
import { api, ApiIssue, useData } from './model'
import { Action, PortalInput, State, useTask } from './portal'
import { copyFor } from './lex'
import { words } from './words'
import { categories, feedbackWords } from './feedback-words'
import { reportDraft, reportPayload, type ReportDraft } from './feedback-create'
import './feedback.css'

export const icons={preview:'albums',link:'pin',content:'edit',idea:'star',account:'profile',recommend:'works',other:'feedback'} as const
const feedbackNotice:Record<Locale,string>={
  zh:'每项反馈都有编号和状态。本站会按实际情况处理，不承诺固定时限。',
  en:'Each thread has a reference number and status. We handle reports as circumstances allow and do not promise a fixed response deadline.',
  ko:'각 의견에는 참조 번호와 상태가 있습니다. 상황에 맞춰 처리하며 고정된 처리 기한은 약속하지 않습니다.',
  ja:'各フィードバックには受付番号と状態があります。状況に応じて対応し、固定の回答期限は約束しません。',
  tr:'Her bildirimin bir referans numarası ve durumu vardır. Koşullara göre ele alırız ve sabit bir yanıt süresi taahhüt etmeyiz.',
}

export type Receipt={id:string;number?:string}
type Props={
  account:string;locale:Locale;resource:string;recommend?:boolean
  dialog?:{onClose:()=>void;onSent:(receipt:Receipt)=>void;onExpired:()=>void}
}

export function FeedbackCompose({account,locale,resource,recommend,dialog}:Props){
  const t=feedbackWords(locale),c=copyFor(locale),w=words(locale)
  const {run,message,busy}=useTask(locale)
  const [cache]=useState(()=>dialog?reportDraft(account,resource):undefined)
  const [draft,setDraft]=useState<ReportDraft>(()=>cache?.read()??{
    kind:recommend?'recommend':resource?'preview':'idea',attached:true,title:'',message:'',url:'',
  })
  const {kind,attached}=draft
  const suggest=kind==='recommend'
  const related=attached&&!suggest&&resource
  const ref=useData<{resource:{id:string;title:string}|null}>(related?'/api/feedback?resource='+resource:'',account)
  const live=useRef(false)
  useEffect(()=>{
    live.current=true
    return ()=>{live.current=false}
  },[])
  useEffect(()=>{
    if(ref.httpStatus===401)dialog?.onExpired()
  },[ref.httpStatus])
  function update(changes:Partial<ReportDraft>){
    const next={...draft,...changes}
    setDraft(next)
    cache?.save(next)
  }
  const blocked=busy||!!related&&!ref.data&&!ref.failed
  function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(blocked)return
    void run(async()=>{
      try{
        const result=await api<Receipt>('/api/feedback',reportPayload(draft,ref.data?.resource?.id),account)
        cache?.clear()
        if(!live.current)return
        if(dialog)dialog.onSent(result)
        else location.replace('#feedback='+result.id)
      }catch(error){
        if(dialog&&live.current&&error instanceof ApiIssue&&error.status===401)return dialog.onExpired()
        throw error
      }
    })
  }
  const form=<form className={'sp-form fb-form '+(dialog?'fb-inline':'sp-panel')} onSubmit={send} aria-busy={busy}>
      {!dialog&&<a href="#feedback" className="sp-link"><Icon name="back" size={15}/>{t.thread}</a>}
      <label>{t.type}
        <SwanSelect leading={<Icon name={icons[kind]}/>} aria-label={t.type} value={kind} disabled={busy}
          onValueChange={value=>update({kind:value as ReportDraft['kind']})}>
          {categories.map(k=><option key={k} value={k}>{t[k]}</option>)}
        </SwanSelect>
      </label>
      {related&&(ref.data?.resource?<div className="fb-ref">
        <Icon name="works"/><bdi>{ref.data.resource.title}</bdi>
        <GlassButton type="button" disabled={busy} size="sm" className="size-8 p-0!" aria-label={t.detach} onClick={()=>update({attached:false})}><Icon name="close"/></GlassButton>
      </div>:ref.data||ref.failed?<p>{t.missing}</p>:<State locale={locale}/>)}
      <label>{suggest?t.title:t.subject}<PortalInput required name="title" maxLength={72} dir="auto" autoComplete="off"
        value={draft.title} readOnly={busy} onValueChange={title=>update({title})}/></label>
      {suggest&&<label>{t.source}<PortalInput type="url" name="url" maxLength={650} placeholder="https://" required autoComplete="off"
        value={draft.url} readOnly={busy} onValueChange={url=>update({url})}/></label>}
      <label><span className="fb-label">{suggest?t.note:t.message}<small aria-hidden>{draft.message.length} / 1200</small></span>
        <textarea name="message" required rows={dialog?4:5} maxLength={1200} placeholder={suggest?t.why:kind==='idea'?t.ideaHint:t.steps} dir="auto"
          value={draft.message} readOnly={busy} onChange={event=>update({message:event.currentTarget.value})}/></label>
      {dialog&&suggest&&<p>{t.review}</p>}
      <p className="fb-safe"><Icon name="lock" size={15}/>{t.safe}</p>{message}
      <footer><Action plain disabled={busy} click={dialog?.onClose??(()=>location.hash='feedback')}>{w.cancel}</Action>
        <Action disabled={blocked}>{suggest?t.suggest:t.send}</Action></footer>
    </form>
  if(dialog)return form
  return <div className="fb-compose">
    {form}
    <aside>
      <h3><Icon name={suggest?'pin':'feedback'} size={18}/>{suggest?c.suggest:t.new}</h3>
      {suggest&&<p>{t.review}</p>}<p>{t.private}</p><p>{feedbackNotice[locale]}</p>
      <a className="sp-link" href="#rights">{c.rights}<Icon name="forward" size={13}/></a>
    </aside>
  </div>
}
