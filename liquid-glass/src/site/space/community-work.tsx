import { Related } from '../collection/related'
import { AgentMenu } from '../ai-handoff'
import { SwanSelect } from '@/site/controls/choice'
import { useLocation } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { SaveComponent, useAccount } from '../account'
import { FeedbackLink } from './feedback-link'
import { measure } from '../activity'
import { dashboardPath, localizedPath, type Locale } from '../i18n'
import { usePublicShare } from '../share-head'
import { workSummary } from '../share-summary'
import { categories } from '../collection/classify'
import { SitesReturn } from '../collection/site-return'
import { words } from './words'
import { writing } from './writing'
import { api, ApiIssue, asResource, communityName, useData, type Work } from './model'
import { Avatar, Dialog, WorkPreview } from './preview'
import { SourceView } from './lab-view'
import { countCopy, useWorkView } from './creator-activity'
import { isProjectCode } from './lab-project'
import { Icon, Empty, More } from './controls'
import { ResourceCard } from './tile'
import { copyFor } from './lex'
import { usePurchase } from './wallet'
import { Badge } from './portal'
import { WorkSocial } from '../collection/community-social'

type LocaleProp={locale:Locale}
type WorkDetailProps=LocaleProp&{
  id:string
  request:ReturnType<typeof useData<Work>>
  related?:{parent:Work|null;remixes:Work[]}
}

export default function WorkDetail({locale,id,request,related}:WorkDetailProps){
  const t=words(locale),w=writing(locale)
  const back=localizedPath('/community',locale)
  const fromSites=useLocation({select:l=>l.state.fromSites})
  const {enter,profile}=useAccount()
  const {data:work,failed,retry,httpStatus}=request
  const purchase=usePurchase(locale,work,retry)
  useWorkView(work)
  useEffect(()=>{
    if(!work?.price||!profile?.user.id)return
    const check=()=>{if(document.visibilityState==='visible')retry()}
    const timer=window.setInterval(check,30000)
    document.addEventListener('visibilitychange',check)
    window.addEventListener('focus',check)
    return ()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',check);window.removeEventListener('focus',check)}
  },[id,work?.price,profile?.user.id])
  const [limit,changeLimit]=useState(4)
  const [code,toggle]=useState(false)
  const [copied,say]=useState('')
  const [linkState,showLink]=useState<'copied'|'failed'>()
  const [report,show]=useState(false)
  const [received,success]=useState(false)
  usePublicShare(work?.id === id ? workSummary(locale, work) : undefined, httpStatus)
  async function share() {
    try {
      await navigator.clipboard.writeText(new URL(back+'?item='+id,location.origin).href)
      showLink('copied')
    }catch{showLink('failed')}
    window.setTimeout(()=>showLink(undefined),2200)
  }
  async function copy(){
    try {
      await navigator.clipboard.writeText(work!.code!)
      countCopy(work!)
      measure('copy')
      say(t.copied)
    }catch{say(t.failed)}
    window.setTimeout(()=>say(''),2100)
  }
  if (!work)return failed&&fromSites?<><SitesReturn locale={locale} className="uc-back"/><Empty title={t.missing} text={t.retry} action={retry}/></>:
    failed?<Empty title={t.missing} text={t.back} action={()=>location.assign(back)}/>:<div className="uc-pending">{t.loading}</div>
  const local=work.source.startsWith('/')
  const link=local?related?.parent?localizedPath(work.source,locale):'':work.source
  const reuse=!!work.code&&work.license!=='reference'&&work.origin!=='find'
  return <div className="uc-single">
    {fromSites?<SitesReturn locale={locale} className="uc-back"/>:<a className="uc-back" href={back}><Icon name="back"/>{communityName[locale]}</a>}
    <div className="uc-head">
      <div>
        <h1><bdi>{work.title}</bdi></h1>
        <p><a href={back+'?author='+encodeURIComponent(work.creator)}><Avatar name={work.credit} size={23} photo={work.avatar}/><bdi>{work.credit}</bdi>{work.certified&&<Badge locale={locale}/>}</a> · {t[work.origin]} · {work.kind==='component'?categories[work.category][locale]:t[work.kind]}</p>
      </div>
      <div className="uc-actions">
        {purchase}
        {work.ai&&!work.price&&work.license!=='reference'&&work.origin!=='find'&&
          <AgentMenu id={id} title={work.title} locale={locale} image={work.picture?'/api/showcase/'+id+'/cover?v='+work.published:undefined}/>}
        {reuse&&<GlassButton size="sm" material="tinted" className="uc-primary" asChild><a href={dashboardPath(locale,'remix='+id)}>{w.remixAction}</a></GlassButton>}
        <GlassButtonGroup size="sm" tempo="quick" className="bg-surface text-foreground" aria-label={work.title}>
          {link&&!local&&<>
            <GlassButtonGroupItem asChild><a href={link} target="_blank" rel="noopener noreferrer ugc nofollow">{t.visit} ↗</a></GlassButtonGroupItem>
            <GlassButtonGroupSeparator/>
          </>}
          <GlassButtonGroupItem className="size-8! p-0!" onClick={share} data-swan-hint={t.copyLink} aria-label={t.copyLink}>
            <Icon name={linkState==='copied'?'check':'pin'} size={16}/>
          </GlassButtonGroupItem>
          <FeedbackLink grouped locale={locale} id={id}/>
          <SaveComponent grouped slug={id} locale={locale}/>
        </GlassButtonGroup>
        {linkState&&<span className="uc-copy-alert" role="status">{t[linkState]}</span>}
      </div>
    </div>
    <section className="uc-stage" data-priced={!!work.price||undefined}>
      {work.code&&<div>
        <GlassTabs size="sm" value={code?'code':'preview'} aria-label={t.preview} onValueChange={v=>toggle(v==='code')}
          options={[{value:'preview',label:t.preview},{value:'code',label:t.sourceCode}]}/>
        {(reuse||work.unlocked)&&!isProjectCode(work.code)&&<GlassButton size="sm" onClick={()=>void copy()}>{copied||t.copy}</GlassButton>}
      </div>}
      {code&&work.code?<SourceView code={work.code} locale={locale} work={work} allowed={reuse||work.unlocked}/>:<WorkPreview work={work} locale={locale}/>}
    </section>
    <div className="uc-foot">
      <div>
        <p>{work.description}</p>
        {work.tags&&<div>{work.tags.split(', ').map(x=><a key={x} href={back+'?q='+encodeURIComponent(x)}>#{x}</a>)}</div>}
        {work.changes&&<p><strong>{t.changes}</strong>　{work.changes}</p>}
      </div>
      <aside>
        {work.author&&<p>{t.author}{local||!link?<b><bdi>{work.author}</bdi></b>:<a href={link} target="_blank" rel="noopener noreferrer ugc nofollow"><bdi>{work.author}</bdi> ↗</a>}</p>}
        {related?.parent&&<p>{t.originalWork}<a href={link}><bdi>{related.parent.title}</bdi> →</a></p>}
        <p>{t.license}<b>{work.license==='reference'?t.reference:work.license}</b></p>
        <p>{t.published}<b>{new Date(work.published!).toLocaleDateString(locale)}</b></p>
        <GlassButtonGroup size="sm" tempo="quick" className="uc-rights bg-surface text-foreground" aria-label={t.license}>
          <GlassButtonGroupItem asChild><a href={dashboardPath(locale,'rights='+id)}>{copyFor(locale).copyright} ↗</a></GlassButtonGroupItem>
          <GlassButtonGroupSeparator/>
          <GlassButtonGroupItem disabled={received} onClick={()=>enter(()=>show(true))}>{t.report}</GlassButtonGroupItem>
        </GlassButtonGroup>
        {received&&<p role="status">{t.reported}</p>}
      </aside>
    </div>
    <WorkSocial locale={locale} work={id}/>
    {!!related?.remixes.length&&<section className="uc-curated uc-related">
      <h2>{t.derived} · {related.remixes.length}</h2>
      <div className="sw-grid uc-feed">{related.remixes.slice(0,limit).map(child=>
        <ResourceCard key={child.id} item={asResource(child)} locale={locale}/>)}</div>
      {limit<related.remixes.length&&<More locale={locale} load={()=>changeLimit(limit+8)}/>}
    </section>}
    <Related key={id} id={id} locale={locale}/>
    {report&&<Report id={id} locale={locale} cancel={()=>show(false)} finish={()=>{show(false);success(true)}}/>}
  </div>
}

function Report({locale,id,cancel,finish}:LocaleProp&{id:string;cancel:()=>void;finish:()=>void}) {
  const t=words(locale)
  const {profile}=useAccount()
  const [busy,wait]=useState(false)
  const [error,say]=useState('')
  return <Dialog title={t.report} onClose={()=>{if(!busy)cancel()}}><form onSubmit={async e=>{
    e.preventDefault()
    if (busy||!profile)return
    const form=new FormData(e.currentTarget)
    wait(true)
    try {
      await api('/api/studio',{action:'report',id,reason:form.get('reason'),note:form.get('note')},profile.user.id)
      finish()
    } catch(error){say(error instanceof ApiIssue&&locale==='zh'?error.message:t.failed)}
    finally{wait(false)}
  }}>
    <label>{t.report}<SwanSelect name="reason">{(['copyright','broken','unsafe','other'] as const).map(x=><option key={x} value={x}>{t[x]}</option>)}</SwanSelect></label>
    <label>{t.note}<textarea name="note" rows={4} maxLength={480}/></label>
    {error&&<p role="alert" className="uc-error">{error}</p>}
    <footer><GlassButton size="sm" disabled={busy} onClick={cancel}>{t.cancel}</GlassButton>
      <GlassButton size="sm" type="submit" material="tinted" className="uc-primary" disabled={busy||!profile}>{t.confirm}</GlassButton></footer>
  </form></Dialog>
}
