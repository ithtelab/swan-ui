import { memo, useEffect, useRef, useState } from 'react'
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator, GlassTabs } from '@/components/liquid-glass'
import { SwanSelect } from '../controls/choice'
import { dashboardPath, localizedPath, type Locale } from '../i18n'
import { useAccount } from '../account'
import { api, useData, notifyPublication } from './model'
import { Action, Badge, Cover, PortalInput, Row, State, fields, themes, useTask, type Area, type Album, type ProofWork } from './portal'
import { copyFor } from './lex'
import { words } from './words'
import { PendingImages, ProfileMedia, type ProfileImages } from './profile-media'
import { Icon,Empty } from './controls'
import { Dialog,WorkPreview } from './preview'
import { ProfileGrowthCard, PublicGrowthPanel, ProfileHero, FollowingFeed, profileCover, type GrowthNetwork, type GrowthPublicAuthor } from './creator-profile-growth'
import { collectionSharePath, collectionWords } from './collections'

type Props=Area&{data:GrowthNetwork;reload:()=>void}
const themeNames:Record<Locale,Record<typeof themes[number],string>>={
  zh:{lagoon:'湖蓝',night:'夜色',iris:'鸢尾',peach:'蜜桃',mint:'薄荷',silver:'银灰'},
  en:{lagoon:'Lagoon',night:'Night',iris:'Iris',peach:'Peach',mint:'Mint',silver:'Silver'},
  ko:{lagoon:'라군',night:'밤하늘',iris:'아이리스',peach:'복숭아',mint:'민트',silver:'실버'},
  ja:{lagoon:'ラグーン',night:'夜空',iris:'アイリス',peach:'ピーチ',mint:'ミント',silver:'シルバー'},
  tr:{lagoon:'Lagün',night:'Gece',iris:'Süsen',peach:'Şeftali',mint:'Nane',silver:'Gümüş'},
}
function AlbumPicker({locale,albums,album,choose}:{locale:Locale;albums:Album[];album?:string;choose:(id?:string)=>void}){
  const label=copyFor(locale).albums
  const all=words(locale).all
  const select=(next:string)=>choose(next||undefined)
  const value=albums.find(item=>item.id===album)?.id??''
  const rail=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const root=rail.current
    const selected=root?.querySelector<HTMLElement>('[aria-checked=true]')
    if(!root||!selected)return
    const item=selected.getBoundingClientRect(),bounds=root.getBoundingClientRect()
    if(item.left<bounds.left||item.right>bounds.right)root.scrollLeft+=item.left-bounds.left-8
  },[value,locale])
  // Keep the lens bounded even on profiles with many long album names.
  if(albums.length>4||albums.some(item=>item.title.length>18)){
    return <SwanSelect className="cpp-album-picker" aria-label={label} value={value} onValueChange={select} leading={<Icon name="albums"/>}>
      <option value="">{all}</option>
      {albums.map(item=><option key={item.id} value={item.id}>{item.title} · {item.items.length}</option>)}
    </SwanSelect>
  }
  return <div ref={rail} className="sn-toolbar-rail sp-album-tabs cpp-albums">
    <GlassTabs aria-label={label} value={value} onValueChange={select}
      options={[{value:'',label:all},...albums.map(item=>({
        value:item.id,icon:<Icon name="albums"/>,label:<><bdi>{item.title}</bdi><small>{item.items.length}</small></>,
      }))]}/>
  </div>
}
function safeHost(value:string){
  try{
    const url=new URL(value)
    return url.protocol==='https:'?url.hostname:''
  }catch{return ''}
}

export function PublicProfile({locale,handle,album,choose,request}:{locale:Locale;handle:string;album?:string;choose:(id?:string)=>void;request:ReturnType<typeof useData<GrowthPublicAuthor>>}) {
  const {enter}=useAccount()
  const {data,...status}=request
  const {run,busy,message}=useTask(locale)
  const t=copyFor(locale),w=words(locale),components=collectionWords(locale)
  if(status.failed)return <Empty title={w.missing} text={w.back} action={()=>location.assign(localizedPath('/community',locale))}/>
  if(!data)return <State locale={locale}/>
  type PublicCollections=GrowthPublicAuthor&{collections?:{id:string;title:string;description?:string;kind?:string;items?:readonly unknown[]}[]}
  const publicData=data as PublicCollections
  const publicWorks=Array.isArray(publicData.workItems)?publicData.workItems:[]
  const collections=Array.isArray(publicData.collections)?publicData.collections:[]
  const toggle=()=>enter(actor=>{
    void run(async()=>{
      await api('/api/network',{action:'follow',handle,follow:!data.following},actor.user.id)
      status.retry()
    })
  })
  return <div className="sp-public cpp-profile">
    <PublicGrowthPanel locale={locale} data={publicData} works={publicWorks}
      stats={<div className="sp-auth-actions">
        <span><b>{data.followers.toLocaleString(locale)}</b> {t.fans}</span>
        <span><b>{data.works.toLocaleString(locale)}</b> {w.published}</span>
        {!!collections.length&&<span><b>{collections.length.toLocaleString(locale)}</b> {components.publicTitle}</span>}
      </div>}>
      <div className="cpf-public-actions">
        {data.mine?<GlassButton asChild material="tinted"><a href={dashboardPath(locale,'profile')}><Icon name="edit" size={15}/>{t.profileEdit}</a></GlassButton>:
          <GlassButton material="tinted" tempo="quick" disabled={busy} aria-pressed={data.following} aria-busy={busy} onClick={toggle}>
            <Icon name={data.following?'check':'new'} size={15}/>{data.following?t.following:t.follow}</GlassButton>}
        {message}
      </div>
    </PublicGrowthPanel>
    {!!collections.length&&<section className="cpf-public-collections" aria-label={components.publicTitle}>
      {collections.map(item=><a key={item.id} href={collectionSharePath(locale,item.id)}>
        <span><Icon name="albums" size={16}/>{item.kind==='topic'?components.publicTopic:components.publicPortfolio}</span>
        <strong><bdi>{item.title}</bdi><Icon name="forward" size={15}/></strong>
        {item.description&&<p><bdi>{item.description}</bdi></p>}
        <small>{components.itemsHeading} · {item.items?.length||0}</small>
      </a>)}
    </section>}
    {!!data.albums.length&&<AlbumPicker locale={locale} albums={data.albums} album={album} choose={choose}/>}
    {album&&<p className="sp-album-info">{data.albums.find(a=>a.id===album)?.blurb}</p>}
  </div>
}

export function ProfileEditor({request,...props}:Area&{request:ReturnType<typeof useData<GrowthNetwork>>}){
  // A failed background poll must not unmount the form or interrupt an IME.
  const {data,failed,httpStatus,retry}=request
  const transient=failed&&(!httpStatus||httpStatus===408||httpStatus===429||httpStatus>=500)
  const [last,setLast]=useState(data)
  useEffect(()=>{if(!transient)setLast(data)},[data,transient])
  const current=data??(transient?last:undefined)
  if(!current)return <State locale={props.locale} failed={failed} retry={retry}/>
  const w=words(props.locale)
  return <>
    <ProfileForm {...props} data={current} reload={retry}/>
    {failed&&<div className="ws-notice" role="status">{w.failed}<GlassButton size="sm" onClick={retry}>{w.retry}</GlassButton></div>}
  </>
}

const GrowthSettings=memo(ProfileGrowthCard)

function ProfileForm({locale,desk,data,reload,refresh}:Props){
  const {profile,badge}=data
  const w=words(locale),t=copyFor(locale)
  const {busy,run,message,clear}=useTask(locale)
  const [name,setName]=useState(profile?.nickname||'')
  const composing=useRef(false)
  const [bio,setBio]=useState(profile?.bio||'')
  const [images,setImages]=useState<ProfileImages>({})
  const cover=images.cover===undefined?profileCover(data.growth?.cover):images.cover||''
  const [url,setUrl]=useState(profile?.url||'')
  const [theme,setTheme]=useState(profile?.theme||themes[0])
  const avatar=images.avatar===undefined?profile?.avatar||'':images.avatar||''
  const person={handle:profile?.handle||'',nickname:name.trim()||t.first,bio,theme,avatar,url,certified:!!profile?.certified}
  return <div className="cpg-editor">
    <form className="cpg-form cpg-overview sn-panel" onChange={clear} onSubmit={event=>{
      const {nickname,url}=fields(event)
      if(composing.current)return
      void run(async()=>{
        await api('/api/network',{action:'profile',nickname,theme,url,...images},desk.user.id)
        notifyPublication()
        reload()
        await refresh()
        setImages({})
      },t.saved)
    }}>
      <header><h3>{t.profileEdit}</h3><p>{t.profileHelp}</p></header>
      <aside className="cpg-preview" aria-label={w.preview} data-layout={data.growth?.layout || 'editorial'}>
        <ProfileHero locale={locale} profile={person} cover={cover} preview
          stats={<div className="sp-auth-actions">
            <span><b>{data.followers.toLocaleString(locale)}</b> {t.fans}</span>
            <span><b>{data.works.length.toLocaleString(locale)}</b> {w.published}</span>
            <span><b>{data.following.length.toLocaleString(locale)}</b> {t.follow}</span>
          </div>}
          summary={safeHost(url)&&<span className="cpp-links"><a href={url} target="_blank" rel="noopener noreferrer nofollow ugc">
            <bdi>{safeHost(url)}</bdi><Icon name="out" size={14}/>
          </a></span>}/>
      </aside>
      <ProfileMedia locale={locale} cover={cover} avatar={avatar} disabled={busy}
        change={next=>{clear();setImages(prev=>({...prev,...next}))}}/>
      {!cover&&<div><h4>{t.theme}</h4><div className="sp-swatches" role="group" aria-label={t.theme}>{themes.map(x=>
        <button key={x} type="button" disabled={busy} aria-label={themeNames[locale][x]} data-swan-hint={themeNames[locale][x]}
          aria-pressed={theme===x} onClick={()=>{clear();setTheme(x)}}>
          <Cover theme={x}/>{x===theme&&<Icon name="check"/>}
        </button>)}</div></div>}
      <div className="cpg-pair">
        <label>{w.credit}<PortalInput name="nickname" required disabled={busy} defaultValue={name} maxLength={32}
          onCompositionStart={()=>{composing.current=true}}
          onCompositionEnd={event=>{composing.current=false;setName(event.currentTarget.value)}}
          onBlur={event=>{composing.current=false;setName(event.currentTarget.value)}}
          onValueChange={value=>{if(!composing.current)setName(value)}}/></label>
        <label>{t.website}<PortalInput name="url" type="url" placeholder="https://" maxLength={650}
          disabled={busy} value={url} onChange={e=>setUrl(e.target.value)}/></label>
      </div>
      <footer className="sn-actions">
        {message||(!busy&&Object.keys(images).length>0&&<PendingImages locale={locale}/>)}
        <GlassButton size="sm" tempo="quick" material="tinted" className="uc-primary" type="submit" disabled={busy}>{busy?w.loading:t.update}</GlassButton>
      </footer>
    </form>
    <GrowthSettings locale={locale} desk={desk} data={data} reload={reload} refresh={refresh}
      bio={bio} setBio={setBio}/>
    <VerificationForm key={desk.user.id+':'+badge?.status} locale={locale} desk={desk} data={data} reload={reload}/>
  </div>
}

const proofKey=(work:ProofWork)=>`work:${work.id}:${work.version}`
const screenshotTypes=['image/png','image/jpeg','image/webp']
async function encodeScreenshot(file:File){
  if(!screenshotTypes.includes(file.type)||!file.size||file.size>8*1024*1024)throw new Error()
  const image=await createImageBitmap(file)
  try {
    if(image.width*image.height>40_000_000)throw new Error()
    const canvas=document.createElement('canvas')
    const context=canvas.getContext('2d')
    if(!context)throw new Error()
    // Reduce dimensions if a highly detailed screenshot still exceeds the byte limit.
    for(const edge of [1600,1280,960,720]){
      const scale=Math.min(1,edge/Math.max(image.width,image.height))
      canvas.width=Math.round(image.width*scale)
      canvas.height=Math.round(image.height*scale)
      if(canvas.width<80||canvas.height<50)break
      context.imageSmoothingQuality='high'
      context.drawImage(image,0,0,canvas.width,canvas.height)
      for(const quality of [.9,.76,.58]){
        const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality))
        if(!blob?.size||blob.type!=='image/webp')throw new Error()
        if(blob.size<=512*1024){
          return await new Promise<string>((resolve,reject)=>{
            const reader=new FileReader()
            reader.onload=()=>resolve(String(reader.result))
            reader.onerror=()=>reject(reader.error)
            reader.readAsDataURL(blob)
          })
        }
      }
    }
    throw new Error()
  }finally{image.close()}
}

function VerificationForm({locale,desk,data,reload}:Omit<Props,'refresh'>){
  const {badge,proofWorks=[]}=data
  const approved=badge?.status==='approved'
  const pending=badge?.status==='pending'
  const w=words(locale),t=copyFor(locale)
  const {busy,run,message,clear}=useTask(locale)
  const previous=badge?.proof||''
  const internal=previous.startsWith('work:')
  const [source,setSource]=useState<'internal'|'external'|'image'>(previous==='image'?'image':internal||(!previous&&proofWorks.length)?'internal':'external')
  const [link,setLink]=useState(previous.startsWith('https://')?previous:'')
  const [selection,setSelection]=useState(internal?previous:'')
  const selected=proofWorks.find(work=>proofKey(work)===selection)
  const picker=useRef<HTMLInputElement>(null)
  const [proofImage,setProofImage]=useState('')
  const [processing,setProcessing]=useState(false)
  const [imageError,setImageError]=useState(false)
  const unavailable=source==='image'?processing||!proofImage:source==='internal'&&!selected
  async function chooseImage(file:File){
    clear()
    setImageError(false)
    setProcessing(true)
    try{setProofImage(await encodeScreenshot(file))}
    catch{setImageError(true)}
    finally{setProcessing(false)}
  }
  return <form className="cpg-form cpg-verification sn-panel" onChange={clear} onSubmit={event=>{
      const {note,proof}=fields(event)
      if(unavailable||busy)return
      const evidence=source==='image'?{proofImage}:source==='internal'&&selected?{workId:selected.id,workVersion:selected.version}:{proof}
      void run(async()=>{await api('/api/network',{action:'apply',note,...evidence},desk.user.id);reload()})
    }}>
      <header>
        <h3>{approved?<><Badge locale={locale}/>{t.badge}</>:t.badgeApply}</h3>
        {badge?.reason&&<p>{w.feedback} · {badge.reason}</p>}
        <p>{pending?w.pending:approved?t.verified:t.badgeHelp}</p>
      </header>
      {!pending&&!approved&&<div className="cpg-fields">
        <GlassTabs size="sm" className="cpg-proof-tabs justify-self-start" aria-label={t.proofSource} value={source}
          options={[{value:'internal',label:t.proofInternal},{value:'external',label:t.proofExternal},{value:'image',label:t.proofImage}]}
          onValueChange={next=>{if(!busy){clear();setSource(next)}}}/>
        {source==='external'?<label>{t.proofExternal} (HTTPS)
          <PortalInput name="proof" type="url" pattern="https://.+" maxLength={650} required disabled={busy}
            value={link} onChange={event=>setLink(event.target.value)} placeholder="https://"/>
        </label>:source==='image'?<div className="cpg-fields" aria-busy={processing}>
          <p className="cpg-help">{t.proofPrivacy} {t.proofLimits}</p>
          {proofImage&&<img className="cpg-proof-preview" alt={w.preview} src={proofImage}/>}
          <div className="sn-actions">
            <input type="file" hidden ref={picker} accept={screenshotTypes.join(',')} aria-label={t.proofUpload}
              disabled={busy||processing} onChange={event=>{
                const file=event.currentTarget.files?.[0]
                event.currentTarget.value=''
                if(file)void chooseImage(file)
              }}/>
            <GlassButton type="button" size="sm" disabled={busy||processing} onClick={()=>picker.current?.click()}>
              <Icon name="upload" size={15}/>{processing?w.loading:proofImage?t.proofReplace:t.proofUpload}
            </GlassButton>
            {proofImage&&<GlassButton type="button" size="sm" disabled={busy||processing}
              onClick={()=>{clear();setProofImage('');setImageError(false)}}>{t.proofRemove}</GlassButton>}
          </div>
          {imageError&&<p className="cpg-error" role="alert">{t.proofError}</p>}
        </div>:proofWorks.length?<div className="cpg-fields">
          <SwanSelect aria-label={t.proofChoose} required disabled={busy} value={selected?selection:''}
            onValueChange={value=>{clear();setSelection(value)}}>
            <option value="">{t.proofChoose}</option>
            {proofWorks.map(work=><option key={proofKey(work)} value={proofKey(work)}>{work.title} · {w[work.status]} · v{work.version}</option>)}
          </SwanSelect>
          {selection&&!selected&&<p className="cpg-help" role="status">{t.proofChanged}</p>}
        </div>:<p className="cpg-help" role="status">{t.proofEmpty}</p>}
        <label>{t.note}<textarea className="sn-field" rows={3} required disabled={busy} maxLength={480} name="note" defaultValue={badge?.note}/></label>
        <footer className="sn-actions"><GlassButton size="sm" type="submit" disabled={busy||unavailable}>{t.send}</GlassButton>{message}</footer>
      </div>}
    </form>
}

export function Portfolio({locale,desk,data,reload}:Props){
  const w=words(locale),t=copyFor(locale)
  const [dialog,open]=useState<Partial<Album>>()
  const [items,choose]=useState<string[]>([])
  const [remove,ask]=useState<Album>()
  const {busy,run,message,clear}=useTask(locale)
  const edit=(album:Partial<Album>)=>{clear();open(album);choose(album.items||[])}
  function save(body:object) {
    void run(async()=>{
      await api('/api/network',body,desk.user.id)
      open(undefined);ask(undefined);reload();notifyPublication()
    })
  }
  return <>
    {!data.works.length?<Empty title={w.emptyWorks} text={w.newWork} action={()=>location.hash='new'}/>:
    <div className="sp-albums">
      {data.albums.map(album=>{
        const first=data.works.find(work=>work.id===album.items[0])
        return <div className="sp-panel" key={album.id}>
          {first&&<a href={localizedPath('/community?author='+desk.access.handle+'&album='+album.id,locale)} className="sp-album-cover">
            <WorkPreview tile work={first} locale={locale}/><span>{album.items.length}</span></a>}
          <Row title={album.title} info={album.blurb}>
            <button className="ws-mini" data-swan-hint={w.edit} onClick={()=>edit(album)}><Icon name="edit"/></button>
            <button className="ws-mini" data-swan-hint={w.remove} onClick={()=>{clear();ask(album)}}><Icon name="remove"/></button>
          </Row>
        </div>
      })}
      <button className="ws-add-work" onClick={()=>edit({})}><Icon name="albums" size={22}/>{t.albumAdd}</button>
    </div>}
    {dialog&&<Dialog wide title={dialog.id?w.edit:t.albumAdd} onClose={()=>open(undefined)}>
      <form className="sp-form" onSubmit={e=>save({...fields(e),id:dialog.id,items,action:'album'})}>
        <label>{t.albumTitle}<PortalInput name="title" required defaultValue={dialog.title} maxLength={42}/></label>
        <label>{t.note}<textarea name="blurb" maxLength={150} defaultValue={dialog.blurb}/></label>
        <p>{t.albumTip}</p>
        <div className="sp-album-pick">{data.works.map(item=><button type="button" key={item.id} aria-pressed={items.includes(item.id)}
          onClick={()=>choose(items.includes(item.id)?items.filter(id=>id!==item.id):[...items,item.id])}>
          <span>{items.includes(item.id)?items.indexOf(item.id)+1:'+'}</span>{item.title}</button>)}</div>
        {message}<footer><Action disabled={busy||!items.length}>{w.done}</Action></footer>
      </form></Dialog>}
    {remove&&<Dialog title={t.remove} onClose={()=>ask(undefined)}><p>{remove.title}</p>{message}<footer>
      <GlassButtonGroup size="sm" tempo="quick" disabled={busy} aria-label={t.remove} className="bg-surface text-foreground">
        <GlassButtonGroupItem onClick={()=>ask(undefined)}>{w.cancel}</GlassButtonGroupItem>
        <GlassButtonGroupSeparator/>
        <GlassButtonGroupItem className="text-kind-removed" onClick={()=>save({action:'removeAlbum',id:remove.id})}>{w.remove}</GlassButtonGroupItem>
      </GlassButtonGroup>
    </footer></Dialog>}
  </>
}
export function Following({locale,desk,data,reload}:Props){
  return <FollowingFeed locale={locale} desk={desk} data={data} reload={reload}/>
}
