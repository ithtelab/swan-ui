import { useHydrated, useLocation, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassTabs } from '@/components/liquid-glass'
import { column } from '../chrome'
import { useAccount } from '../account'
import { useSearchMeasure } from '../activity'
import { arranged, useDiscovery } from './discovery'
import { FeatureIntro } from './feature'
import { dashboardPath, localizedPath, type Locale } from '../i18n'
import { usePublicShare } from '../share-head'
import { featureSummary, profileSummary } from '../share-summary'
import { usePublication } from '../publication'
import { EntryCards } from '../collection/cards'
import { collection } from '../collection/catalog'
import { labels } from '../collection/labels'
import { useLocalSearch } from '../collection/search-local'
import { createSearchQuery } from '../collection/search'
import { indexCreator } from '../collection/site-catalog'
import { indexCommunitySites, matchCommunitySiteIds } from './community-site-search'
import { words } from './words'
import { asResource, communityName, kinds, matches, origins, useData, type Desk, type Work, type Resource } from './model'
import { Filters, Icon, Empty, More, Search, type Filter } from './controls'
import { ResourceCard } from './tile'
import { copyFor } from './lex'
import { PublicProfile } from './profile'
import { type GrowthNetwork, type GrowthPublicAuthor } from './creator-profile-growth'
import { collectionWords, PublicCollections, type CollectionData, type PublicCollectionsHub } from './collections'
import { ChallengesBoard, challengeWords, type ChallengeOwnEntry, type ChallengeHub } from './challenges'
import './community.css'

type LocaleProp={locale:Locale}
type Board={items:(Resource&{saves:number})[];threshold:number}
const spans=['week','month','forever'] as const
const plain=(value:unknown)=>typeof value==='string'?value:''

// A feed visit needs neither the detail editor nor the checkout bundle.
const WorkDetail = lazy(() => import('./community-work'))

export function Community({locale}:LocaleProp){
  const ready=useHydrated()
  const params=useLocation({select:l=>l.search}) as Record<string,unknown>
  const search=ready?params:{}
  const item=plain(search.item)
  const curation=!!plain(search.collection)||!!plain(search.challenge)||search.tab==='collections'||search.tab==='challenges'
  // Do not remount filters or refetch the feed when changing a local facet.
  const routed=ready&&Object.keys(search).some(key=>key!=='kind'&&key!=='origin'&&search[key]!==undefined)
  return <main className={column+' uc-community'}>
    {item?<ReadWork key={'item:'+item} id={item} locale={locale}/>:curation?<CurationHub key={routed?'routed':'base'} locale={locale} search={search}/>:<Discover key={routed?'routed':'base'} locale={locale} search={search}/>}
  </main>
}

type CommunityHub=PublicCollectionsHub&ChallengeHub&{
  collections?:readonly CollectionData[]
  challenges?:ChallengeHub['challenges']
  counts?:{collections?:number;challenges?:number}
}
type CommunityDesk=GrowthNetwork&{
  collections?:readonly CollectionData[]
  challengeEntries?:readonly ChallengeOwnEntry[]
}

type CommunitySection='latest'|'picks'|'hot'|'collections'|'challenges'
// Crossing between the feed and curation starts a clean history entry. Keep
// the current locale and document, but drop detail links and local search.
function openSection(navigate:ReturnType<typeof useNavigate>,next:CommunitySection){
  const search:Record<string,unknown>=next==='latest'?{}:{tab:next}
  void navigate({to:'.',search,hash:'',state:{},resetScroll:false})
}

function CommunityTabs({locale,section,pick}:{locale:Locale;section:CommunitySection;pick:(next:CommunitySection)=>void}){
  const nav=useRef<HTMLElement>(null)
  const t=words(locale)
  const entries=[
    ['latest','works',t.latest],['picks','star',copyFor(locale).editPick],['hot','hot',t.hot],
    ['collections','albums',collectionWords(locale).publicTitle],['challenges','flag',challengeWords(locale).boardKicker],
  ] as const
  useEffect(()=>{
    const root=nav.current
    const selected=root?.querySelector<HTMLElement>('[aria-current]')
    if(!root||!selected)return
    const rect=selected.getBoundingClientRect(),bounds=root.getBoundingClientRect()
    if(rect.right>bounds.right)root.scrollLeft+=rect.right-bounds.right+16
    if(rect.left<bounds.left)root.scrollLeft+=rect.left-bounds.left-16
  },[section,locale])
  // Let arrows move focus without navigating.
  return <nav ref={nav} className="uc-main-switch sn-toolbar-rail" aria-label={communityName[locale]}>
    <GlassButtonGroup size="sm" tempo="quick" className="bg-surface text-foreground" aria-label={communityName[locale]}>
      {entries.map(([key,icon,text])=><GlassButtonGroupItem key={key} aria-current={section===key?'page':undefined}
        onClick={()=>pick(key)}><Icon name={icon}/>{text}</GlassButtonGroupItem>)}
    </GlassButtonGroup>
  </nav>
}

// History can restore a collection without remounting the community route.
// Change the resource key so the previous snapshot stays hidden during validation.
function useCreatorEpoch(viewer:string,active:boolean){
  const [visit,setVisit]=useState(0)
  useEffect(()=>{
    if(!active)return
    const refresh=()=>setVisit(n=>n+1)
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)refresh()}
    window.addEventListener('popstate',refresh)
    window.addEventListener('pageshow',restore)
    return ()=>{
      window.removeEventListener('popstate',refresh)
      window.removeEventListener('pageshow',restore)
    }
  },[active])
  return viewer+':'+visit
}

function CurationHub({locale,search}:{locale:Locale;search:Record<string,unknown>}){
  const t=words(locale)
  const navigate=useNavigate()
  // Detail links reuse their list's history state. A new tab entry resets the
  // panel (including a reselected tab's detail) without discarding hub data.
  const panelKey=useLocation({select:l=>l.state.__TSR_key})
  const account=useAccount()
  const userId=account.profile?.user.id||''
  const challenge=plain(search.challenge)
  const collections=!challenge&&search.tab!=='challenges'
  const visit=useCreatorEpoch(userId||'guest',collections)
  const hub=useData<CommunityHub>('/api/creator?id=community',visit)
  const network=useData<CommunityDesk>(userId?'/api/network':'',visit)
  const deskRequest=useData<{user:unknown}>('/api/desk?optional=1',userId||'guest')
  const desk=userId&&deskRequest.data?.user?deskRequest.data as unknown as Desk:null
  const reload=async()=>{
    hub.retry()
    network.retry()
    if(userId)deskRequest.retry()
  }
  const create=()=>location.assign(dashboardPath(locale,'new'))
  return <>
    <div className="uc-head">
      <div><h1>{communityName[locale]}</h1></div>
      <GlassButton material="tinted" className="uc-primary" size="sm" onClick={create} icon={<Icon name="new"/>}>{t.newWork}</GlassButton>
    </div>
    <CommunityTabs locale={locale} section={collections?'collections':'challenges'} pick={next=>openSection(navigate,next)}/>
    {hub.failed?<Empty title={t.failed} text={t.retry} action={hub.retry}/>:
      collections?<PublicCollections key={panelKey} locale={locale} hub={hub.data} ownCollections={network.data?.collections}
          onEdit={()=>location.assign(dashboardPath(locale,'albums'))}/>:
      !hub.data?<div className="uc-pending" aria-busy>{t.loading}</div>:
        <ChallengesBoard key={panelKey} locale={locale} hub={hub.data} desk={desk} data={network.data||null} reload={reload}/>}
  </>
}

function Discover({locale,search}:{locale:Locale;search:Record<string,unknown>}) {
  const t=words(locale)
  const {hidden}=usePublication()
  const ready=useHydrated()
  const navigate=useNavigate()
  const hot=search.tab==='hot'&&!plain(search.author)
  const picks=search.tab==='picks'&&!plain(search.author)
  const c=copyFor(locale)
  const today=spans.find(k=>k===search.range)??'week'
  const days={week:7,month:30,forever:'all'}[today]
  const kind:Filter=kinds.find(k=>k===search.kind)??'all'
  const origin=origins.find(x=>x===search.origin)
  const [limit,take]=useState(18)
  const author=plain(search.author)
  const {query,setQuery,state}=useLocalSearch({section:'community',search})
  const terms=useMemo(()=>query.trim().toLowerCase().split(/\s+/).filter(Boolean),[query])
  const curatedList=useDiscovery(picks)
  const current=curatedList.data?.feature
  const requested=plain(search.feature)
  const focused=!!current&&requested===current.id
  const latest=useData<Work[]>(!ready||hot||picks?'':'/api/community')
  const chart=useData<Board>(hot?'/api/charts?days='+days+'&kind='+kind:'')
  const account=useAccount()
  const prev=useRef(account.profile?.state.saved)
  useEffect(()=>{
    const next=account.profile?.state.saved
    if(hot&&prev.current&&next&&prev.current.join('|')!==next.join('|'))chart.retry()
    prev.current=next
  },[hot,account.profile?.state.saved])
  const status=hot?chart:picks?curatedList:latest
  function update(delta:Record<string,unknown>){
    take(18)
    const next:Record<string,unknown>={...search,q:undefined,...delta}
    void navigate({to:'.',search:next,state:'q' in delta?{}:state,replace:true,resetScroll:false})
  }
  const visit=useCreatorEpoch(account.profile?.user.id||'guest',!!author)
  const authorRequest=useData<GrowthPublicAuthor>(author?'/api/creator?id='+encodeURIComponent(author):'',visit)
  const album=plain(search.album)
  const selectedAlbum=authorRequest.data?.albums.find(a=>a.id===album)
  const ordered=selectedAlbum?.items
  usePublicShare(author && authorRequest.data?.handle === author
    ? profileSummary(locale, authorRequest.data, album)
    : focused ? featureSummary(locale, current) : undefined, authorRequest.httpStatus)
  const curated=useMemo(()=>arranged(curatedList.data),[curatedList.data])
  const selected=useMemo(()=>curated.filter(item=>(!focused||current.items.includes(item.id))&&(kind==='all'||item.kind===kind)&&terms.every(word=>
    [item.title,item.author,item.category,item.editorNote,item.work?.tags,item.work?.description].join(' ').toLowerCase().includes(word))),
    [curated,focused,current,kind,terms])
  const siteIndex=useMemo(()=>{
    if(hot||picks||kind!=='site')return null
    return indexCommunitySites(latest.data,indexCreator)
  },[hot,picks,kind,latest.data])
  const siteMatches=useMemo(()=>matchCommunitySiteIds(siteIndex,query,createSearchQuery),[siteIndex,query])
  const list=useMemo(()=>{
    if(hot)return chart.data?.items||[]
    if(picks)return selected
    const works=(latest.data||[]).filter(w=>(!author||w.creator===author)&&(!origin||w.origin===origin)&&
      (kind==='all'||w.kind===kind)&&(!terms.length||(siteMatches?siteMatches.has(w.id):matches(w,terms))))
    if(!author||!album)return works.map(asResource)
    const byId=new Map(works.map(work=>[work.id,work]))
    return (ordered||[]).map(id=>byId.get(id)).filter((w):w is Work=>!!w).map(asResource)
  },[hot,chart.data,picks,selected,latest.data,author,origin,kind,terms,siteMatches,album,ordered])
  const studies=useMemo(()=>(!hot&&!picks&&!author&&(!origin||origin==='find')&&(kind==='all'||kind==='component'))?collection.filter(item=>
    item.kind==='community'&&!hidden.has(item.id)&&(origin!=='find'||!!item.sample.reference)&&terms.every(word=>
      [item.sample.reference,item.sample.author,item.sample.keywords,...Object.values(item.title),...Object.values(item.sample.summary)].join(' ').toLowerCase().includes(word))):[],
    [hot,picks,author,origin,kind,hidden,terms])
  const spotlight=studies.length>0
  useSearchMeasure(query,list.length+studies.length,!hot&&!!status.data)
  const create=()=>location.assign(dashboardPath(locale,'new'))
  return <>
    <div className="uc-head">
      <div>{author?<a className="uc-back" href={localizedPath('/community',locale)}><Icon name="back"/>{communityName[locale]}</a>:<h1>{communityName[locale]}</h1>}</div>
      <GlassButton material="tinted" className="uc-primary" size="sm" onClick={create} icon={<Icon name="new"/>}>{t.newWork}</GlassButton>
    </div>
    {author&&<PublicProfile request={authorRequest} locale={locale} handle={author} album={album} choose={album=>update({album,kind:undefined,q:undefined,origin:undefined})}/>}
    {!author&&<CommunityTabs locale={locale} section={hot?'hot':picks?'picks':'latest'} pick={next=>{
      if(next==='latest')update({tab:undefined,range:undefined,feature:undefined})
      else if(next==='picks')update({tab:next,feature:undefined,origin:undefined,range:undefined,q:undefined})
      else if(next==='hot')update({tab:next,q:undefined,origin:undefined,feature:undefined})
      else openSection(navigate,next)
    }}/>}
    {picks&&requested&&curatedList.data&&!focused&&<p className="ed-expired" role="status">{c.featureEnded}</p>}
    {picks&&current&&<FeatureIntro locale={locale} feature={current} active={focused}/>}
    <div className="uc-tools">
      <Filters locale={locale} kind={kind} change={x=>update({kind:x==='all'?undefined:x})}/>
      {hot?<GlassTabs size="sm" aria-label={t.hot} value={today} options={spans.map(value=>({value,label:t[value]}))}
        onValueChange={range=>update({range})}/>:
        <Search locale={locale} q={query} change={q=>{take(18);setQuery(q)}}/>}
    </div>
    {hot?<p className="uc-about">{t.chartInfo}</p>:picks?null:
      <div className="uc-scopes sn-toolbar-rail">
        <GlassTabs size="sm" aria-label={t.allOrigins} value={origin||'all'}
          options={[
            {value:'all','aria-label':t.allOrigins,label:<><span className="uc-scope-full">{t.allOrigins}</span><span className="uc-scope-short">{t.all}</span></>},
            ...origins.map(value=>({value,label:t[value]})),
          ]}
          onValueChange={value=>update({origin:value==='all'?undefined:value})}/>
      </div>}
    {status.failed?<Empty title={t.failed} text={t.retry} action={status.retry}/>:
      author&&album&&!authorRequest.data?null:
      author&&album&&!selectedAlbum?<Empty title={collectionWords(locale).unavailable} icon="albums"
        text={collectionWords(locale).backToCreator} action={()=>update({album:undefined,kind:undefined,origin:undefined})}/>:
      !status.data?<div className="uc-pending" aria-busy>{t.loading}</div>:
        !!list.length?<div className="sw-grid uc-feed">
          {list.slice(0,limit).map((item,i)=><ResourceCard key={item.id} item={item} locale={locale} editorialIndex={picks?i:undefined} rank={hot?i+1:undefined}
            meta={picks?<span className="sp-editor-note" data-swan-hint={selected[i].editorNote}>{item.source==='glass'?'Liquid Glass UI':item.author}{selected[i].editorNote&&' · '+selected[i].editorNote}</span>:hot?<><strong>{chart.data!.items[i].saves.toLocaleString(locale)} {t.save}</strong> · {item.source==='glass'?'Liquid Glass UI':item.author}</>:undefined}/>)}
        </div>:!spotlight?<Empty title={hot?t.chartEmpty:(query||author||origin||kind!=='all'?t.empty:t.communityEmpty)} icon={hot?'hot':'works'}
          text={hot?t.browse:query||author||origin||kind!=='all'?t.reset:t.newWork}
          action={hot?()=>location.assign(localizedPath('/components',locale)):query||author||origin||kind!=='all'?()=>update({q:undefined,origin:undefined,kind:undefined,author:undefined}):create}/>:null}
    {list.length>limit&&<More locale={locale} load={()=>take(limit+18)}/>}
    {spotlight&&!!status.data&&<div className="uc-curated"><h2>{origin==='find'?t.studies:labels(locale).community}</h2><EntryCards entries={studies} locale={locale}/></div>}
  </>
}

function ReadWork({locale,id}:LocaleProp&{id:string}){
  const {profile}=useAccount()
  const request=useData<Work>('/api/community?item='+encodeURIComponent(id),profile?.user.id||'guest')
  const related=useData<{parent:Work|null;remixes:Work[]}>('/api/community?related='+encodeURIComponent(id)).data
  return <Suspense fallback={<div className="uc-pending" aria-busy>{words(locale).loading}</div>}>
    <WorkDetail locale={locale} id={id} request={request} related={related}/>
  </Suspense>
}
